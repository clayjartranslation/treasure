"""Apply the English audio lexicon or use it to synthesize a WAV; no network access."""
import argparse
import json
from pathlib import Path
import re
import wave
import pronunciation as lexicon

def bible_verse(p, chapter, verse):
    c = next(c for c in json.loads(p.read_text(encoding="utf-8"))["chapters"] if c["n"] == chapter)
    return next(v["text"] for v in c["verses"] if v["v"] == verse)

def main():
    cli = argparse.ArgumentParser(description=__doc__)
    source = cli.add_mutually_exclusive_group(required=True)
    source.add_argument("--text", help="Verbatim narration text or a dramatized line.")
    source.add_argument("--book", type=Path, help="Local repo data/books/<book-id>.json.")
    cli.add_argument("--chapter", type=int)
    cli.add_argument("--verse", type=int)
    cli.add_argument("--wav", type=Path, help="Optional local mono signed-PCM WAV.")
    cli.add_argument("--model", type=Path, help="Local Kokoro ONNX weights.")
    cli.add_argument("--voices", type=Path, help="Local approved style tensor bundle in NPZ format.")
    cli.add_argument("--voice", help="Exact approved style ID in the NPZ bundle.")
    cli.add_argument("--speed", type=float, default=1.0)
    a = cli.parse_args()
    if a.book and not (a.chapter and a.verse):
        cli.error("--book requires --chapter and --verse")
    if a.wav and not (a.model and a.voices and a.voice):
        cli.error("--wav requires --model, --voices and --voice")
    plain = a.text if a.text is not None else bible_verse(a.book, a.chapter, a.verse)
    spoken = re.sub(r"\{[A-Za-z]+\}", "", plain).strip()
    if not spoken:
        cli.error("The selected text is empty after removing footnote markers")
    from kokoro_onnx.tokenizer import Tokenizer
    t = Tokenizer()
    old = t.phonemize(spoken)
    new = lexicon.phonemes(t, spoken)
    result = {"plain_text":plain,"speech_text":spoken,"original_phonemes":old,"speech_phonemes":new,
              "applied_rules":lexicon.changes([spoken]),"pronunciation_sha256":lexicon.digest([spoken])}
    if a.wav:
        import hashlib
        import numpy as np
        from kokoro_onnx import Kokoro
        asset = np.load(a.voices, allow_pickle=False)
        if a.voice not in asset.files:
            cli.error("Chosen voice is not in the approved voice bundle")
        style = asset[a.voice].astype("<f4")
        engine = Kokoro(str(a.model),str(a.voices))
        pcm, rate = lexicon.speak(engine, spoken, style, a.speed)
        if rate != 24000 or len(pcm) == 0 or not np.isfinite(pcm).all():
            raise ValueError("The synthesis result is invalid")
        if a.wav.exists():
            cli.error("Refusing to overwrite the destination WAV")
        with wave.open(str(a.wav),"wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(rate)
            w.writeframes((np.clip(pcm,-.99,.99)*32767).astype("<i2").tobytes())
        result["output"] = {"file":str(a.wav),"duration":len(pcm)/rate,"voice":a.voice,"speed":a.speed,
            "voice_style_sha256":hashlib.sha256(style.tobytes()).hexdigest(),
            "model_sha256":hashlib.sha256(a.model.read_bytes()).hexdigest(),
            "wav_sha256":hashlib.sha256(a.wav.read_bytes()).hexdigest()}
    print(json.dumps(result,indent=2,ensure_ascii=False))
if __name__ == "__main__":
    main()
