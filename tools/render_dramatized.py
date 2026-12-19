#!/usr/bin/env python3
"""Free CPU renderer. Fail closed before recording any unapproved Scripture."""
import argparse, hashlib, json, math, re, subprocess, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
def load(path):
    return json.loads(path.read_text(encoding="utf-8"))
def norm(s):
    return " ".join(s.split())
def clean(s):
    return norm(re.sub(r"\{[a-z]+\}", "", s))
def require(ok, message):
    if not ok:
        raise ValueError(message)
def approved(book, chapter):
    require(bool(re.fullmatch(r"[a-z0-9-]+", book)), "Invalid book id")
    catalog = load(ROOT / "data/books.json")
    entry = next((b for b in catalog["books"] if b["id"] == book), None)
    require(entry is not None, "Unknown book")
    require(entry["translated"] == list(range(1, entry["chapterCount"] + 1)), "Whole book must be completed")
    source = ROOT / "data/books" / (book + ".json")
    review = load(ROOT / "audio/reviews.json")["books"].get(book, {})
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    require(review.get("sha256") == digest, "Book review missing or stale")
    for field in ("source_license", "originality", "text_accuracy", "voice_asset_rights"):
        require(review.get(field) == "approved", "Review not approved: " + field)
    require(bool(review.get("reviewer") and review.get("review_date") and review.get("evidence")), "Document review evidence")
    require(1 <= chapter <= entry["chapterCount"], "Invalid chapter")
    c = next(x for x in load(source)["chapters"] if x["n"] == chapter)
    script = load(ROOT / "audio/scripts" / book / (str(chapter) + ".json"))
    require(script.get("source_sha256") == digest, "Script is stale")
    segments = script["segments"]
    require(bool(segments), "Missing performance segments")
    # Compare verse by verse: no invented dialogue, omitted verses or spoken markers.
    expected = {v["v"]: clean(v["text"]) for v in c["verses"]}
    actual = {}
    last = 0
    voices = load(ROOT / "audio/cast.json")["voices"]
    for s in segments:
        v = s["verse"]
        require(v in expected and v >= last, "Verse out of order")
        require(s["speaker"] in voices, "Unknown speaker")
        require(isinstance(s["text"], str) and s["text"].strip() and not re.search(r"\{[a-z]+\}", s["text"]), "Empty text or spoken footnote")
        actual.setdefault(v, []).append(s["text"])
        last = v
    require({v: norm(" ".join(t)) for v,t in actual.items()} == expected, "Performance script differs from Bible text")
    require(script.get("casting_review") == "approved", "Speaker assignments require review")
    return segments
def render(segments, output):
    import numpy as np
    import soundfile as sf
    from kokoro import KPipeline
    import torch
    # Only exact, locally supplied, checksum-pinned original synthetic voices.
    # Never pass a preset name to Kokoro, which can trigger a fallback download.
    cast = load(ROOT / "audio/cast.json")
    voices = cast["voices"]
    pins = {
        "am_slate": "c3a56146ae166f1754a67873734fe70df71a78803c9fea87e68c055ff6946ffd",
        "af_amber": "471daa9809de3f45de5076b245db331a7fc87a306fe3400cd3356a67fc5744b2",
        "am_granite": "9d564d9fda369753e96216fe306d132286b05eea342b4378fff6399443ef4544",
    }
    require(voices.get("narrator") == "am_slate", "Male narrator must use am_slate")
    require(voices.get("father") == "am_granite", "Divine voice must use am_granite")
    tensors = {}
    for speaker in {s["speaker"] for s in segments}:
        voice = voices[speaker]
        require(voice in pins, "Voice provenance not pinned: " + voice)
        file = ROOT / "audio" / "voice-assets" / (voice + ".pt")
        require(file.is_file(), "Pinned local voice missing: " + voice)
        require(hashlib.sha256(file.read_bytes()).hexdigest() == pins[voice], "Voice checksum mismatch: " + voice)
        tensors[speaker] = torch.load(file, map_location="cpu", weights_only=True)
        require(isinstance(tensors[speaker], torch.Tensor) and bool(torch.isfinite(tensors[speaker]).all()), "Invalid voice tensor")
    pipeline = KPipeline(lang_code="a", device="cpu")
    rate = 24000
    chunks = []
    for seg in segments:
        audio = [np.asarray(a, dtype=np.float32) for _, _, a in pipeline(seg["text"], voice=tensors[seg["speaker"]], speed=1.0)]
        require(bool(audio) and all(a.size and np.isfinite(a).all() for a in audio), "Invalid synthesized segment")
        chunks.extend(audio)
        chunks.append(np.zeros(int(rate * 0.25), dtype=np.float32))
    spoken = np.concatenate(chunks)
    require(np.max(np.abs(spoken)) > 0.001, "Silent output")
    # Quiet original synthesized tonal underscore, no sampled assets.
    t = np.arange(spoken.size, dtype=np.float32) / rate
    env = np.minimum(1, np.minimum(t / 2, (len(t)/rate-t)/2))
    bed = (np.sin(2*math.pi*110*t)+0.5*np.sin(2*math.pi*164.81*t))*0.004*env
    mix = np.clip(spoken * 0.92 + bed, -1, 1)
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "mix.wav"
        sf.write(wav, mix, rate)
        subprocess.run(["ffmpeg","-nostdin","-v","error","-y","-i",str(wav),"-af","loudnorm=I=-19:TP=-2:LRA=7","-ac","1","-c:a","libmp3lame","-b:a","64k",str(output)], check=True)
    require(output.stat().st_size > 1000, "Empty output")
    subprocess.run(["ffmpeg","-nostdin","-v","error","-i",str(output),"-f","null","-"],check=True)
def main():
    p=argparse.ArgumentParser()
    p.add_argument("--smoke",action="store_true")
    p.add_argument("--check",action="store_true")
    p.add_argument("--book")
    p.add_argument("--chapter",type=int)
    p.add_argument("--output",type=Path,default=Path("audio-out/chapter.mp3"))
    a=p.parse_args()
    if a.smoke:
        require(not a.book and not a.chapter and not a.check, "Smoke mode is non-Scripture only")
        segments=[{"speaker":"narrator","text":"This is a synthetic audio production test."},{"speaker":"man","text":"The second voice has a different sound."},{"speaker":"woman","text":"The recording will now end."}]
    else:
        require(a.book and a.chapter, "Provide book and chapter")
        segments=approved(a.book,a.chapter)
    if a.check:
        print("Review and script integrity gates passed")
        return
    render(segments,a.output)
    print("Rendered and decoded:",a.output)
if __name__=="__main__":
    main()
