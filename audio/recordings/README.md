# Treasure Bible recordings

The first release adds Oak and Mica solo narration for Genesis 1–5. Each chapter has a mono MP3 and a verse-start timing sidecar. The reader selects a recording only when the sidecar and index match the on-screen chapter text. Other chapters keep the reader's existing fallback. No new dramatized track is included in this batch.

Audio is generated from the Clay Jar Treasure Bible text at source blob `49a002d324b45f197e2a6f3878fc2eefaca30007`. The displayed Bible text is unchanged. Narration omits footnote markers, and documented pronunciation adjustments affect only spoken audio.

- Synthesis: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), Apache 2.0, using [Kokoro ONNX v1.0 CPU int8](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0), model SHA-256 `6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb`.
- Voices: [original synthetic CC0 voice components](https://github.com/n33kos/kokoro-voices/tree/bbf160ee12f887b872d4f7f18ec0c29ce186086c). Oak is a custom blend (58% Granite, 27% Slate, 15% Ash); Mica uses `af_mica`. No identifiable person was targeted or cloned.
- Name checks reference the [Adult Bible Studies Guide to Pronunciation](https://www.adultbiblestudies.com/files/uploads/AdultBibleStudiesGuidetoPronunciation.pdf).
