# AI study helper

- [x] a. Find verses search on Search page (keyword/meaning, all devices, offline, no AI model)
- [ ] b. AI Ask & Prayer tabs with WebGPU tiers (Gemini Nano, then Qwen3 4B / 1.7B / 0.6B), consent prompt showing download size, WASM CPU fallback
  - [x] b1 hidden Ask/Prayer page with tier detection, consent prompt, search-only + Scripture-prayer fallback (ask.html: noindex, not in menus or sitemap, connects only to this site)
  - [x] b2a Gemini Nano (Chrome built-in Prompt API: `LanguageModel`, with `self.ai.languageModel` as a fallback check) after consent: create the on-device session, handle unavailable / downloadable / downloading / available, show download progress, cancel with AbortController, smoke prompt shows “On-device AI ready”; failures fall back to search-only + Scripture prayer
  - [x] b2b WebGPU Qwen3 4B / 1.7B / 0.6B after consent: after the reader clicks Download, the page loads WebLLM (`js/vendor/web-llm.js`) from this site, downloads the Qwen3 model sized for the device (q4f32 build when the GPU lacks `shader-f16`; model files from Hugging Face `mlc-ai`, compiled model library from `raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs`), shows download progress with Cancel, and runs only the fixed smoke prompt to show "On-device AI ready". Cancel, failure, or missing WebGPU falls back to search-only and Scripture prayer. The model is not used for answers or prayers yet. ask.html stays hidden. Only ask.html's CSP changed: `connect-src` adds the model hosts `https://huggingface.co`, `https://*.hf.co`, `https://raw.githubusercontent.com`, and `script-src` adds `'wasm-unsafe-eval'`. The runtime is not in the service-worker precache.
  - [ ] b2c WASM CPU fallback
  - [ ] b2d CSP/self-hosting for those model files, plus cache and remove-model control
  - [ ] b3 grounded answers and AI prayers: answer only from retrieved verses with verse links, prayers end with the required closing, crisis/safety guardrails
  - [ ] b4 real-device testing (iPhone, Android, Windows, Mac, Linux), memory/crash fallback to search-only, then check off b
- [ ] c. Prompt tuning + topic synonyms verified against a test set
- [ ] d. AI sections in Terms & Privacy + How to Use page, published together with AI go-live
