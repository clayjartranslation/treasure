# English narration pronunciation backend

One lookup for both Clay Jar editions: `english-pronunciations.json` documents context, IPA, human cue and source. `pronunciation.py` applies it immediately before speech synthesis. The same library is runnable for original Clay Jar or Treasure chapters because their verse data use the same structure. This is a renderer tool, not browser-side text rewriting or a new web service. Nothing here changes Scripture text or already-published files.

## Generator and test

With Python 3 and the production renderer environment (`kokoro-onnx==0.4.9`, `espeakng-loader==0.2.4`, CPU ONNX), run from this directory:

```sh
python -m unittest test_pronunciation -v
python lexicon_cli.py --book ../../data/books/genesis.json --chapter 3 --verse 22
python lexicon_cli.py --text 'A live broadcast about those who live forever.'
python lexicon_cli.py --book ../../data/books/genesis.json --chapter 3 --verse 22 \
  --model /path/to/kokoro-v1.0.int8.onnx --voices /path/to/approved-voices.npz \
  --voice am_oak --speed 1.02 --wav /new/path/genesis-3-22.wav
```

The first CLI command reports the source text, original and corrected phonemes, and whether the rule matched. The WAV command calls the same `pronunciation.speak(engine, speech_text, style, speed)` used in the batch fix; it requires existing local weights and an approved voice, never downloads assets, and will not overwrite a WAV. For a chapter or dramatization production pipeline, call that function for each cleaned verse or spoken role, include `pronunciation.digest([speech_text])` in per-verse cache keys, and include `pronunciation.digest(chapter_texts)` in the chapter sidecar. Keep unchanged voices, the existing rendering controls and effects, and record the edition's exact source digest. Update media and timing files together after validation. See [actor guide](ACTOR-GUIDE.md).

## Add rules without changing the renderer

Add an entry with a unique lowercase `id`, a lowercase `word`, explicit adjacent `next_words`, replacement `kokoro_phonemes` and standard `ipa`, `known_engine_phonemes`, an `actor_cue` and a reference. Provide positive and negative usage examples. The loader rejects duplicated IDs, missing context, overlapping phrase prefixes and conflicts with older proper-name rules. The synthesizer refuses an unsupported replacement token instead of silently dropping it. The tests load an extra test-only rule without Python changes to the runtime; it is not active in production.

## Reference production recipe and limits

- Kokoro‑82M model (Apache 2.0) exported to [ONNX v1.0 CPU int8](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0), model SHA-256 `6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb`.
- Treasure Oak uses the existing synthetic blend of 58% Granite, 27% Slate and 15% Ash at speed 1.02, style SHA-256 `4cc2340f52e155c0dc1fd4e55aa9eb4f376a67badda73c3805f07664e560671f`. Treasure Mica uses the pinned af_mica published style at speed 1.0, voice-file SHA-256 `3f7ecf859dddcc64e3d04bb4c5d0d99751c991bcd864a3019abbeaf6ba68c6a3`. These are synthetic CC0 style assets from [the voice publisher’s pinned source](https://github.com/n33kos/kokoro-voices/tree/bbf160ee12f887b872d4f7f18ec0c29ce186086c).
- Original Clay Jar's public audio catalog declares `af_heart` and `am_michael` for its two solo tracks; do not change or infer a documented speed, model build, phonemizer or full-cast voice from a label. Use verified edition-specific settings before replacing published assets. The lexicon recognizes its Genesis 3:22 wording separately from Treasure's.

## Preflight and reference guide

Run the [preflight scanner](PREFLIGHT.md) before a batch to get exact references for names and context-dependent words. See [the first audition queue](PREFLIGHT-PRIORITIES.md). This is triage, not an audio accuracy guarantee. Add a sourced literal proper-name entry under `proper_names` in the JSON for consistent future synthesis. Do not treat a common spelling with multiple senses as a proper name; use a positive-context rule instead.
