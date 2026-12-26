/* Hidden preview: Ask and Prayer on this site's own verses (ask.html, not linked from the site).
   Everything runs in the reader's browser. Nothing typed is sent to any server or cloud AI.
   After the reader consents, Gemini Nano (window.LanguageModel, or the older
   self.ai.languageModel) can create an on-device session, show download progress, and
   cancel that download. A fixed smoke prompt then shows "On-device AI ready".
   Questions and prayers still come from verse search and exact Scripture quotes.
   After the same consent, a WebGPU device can load Qwen3 4B / 1.7B / 0.6B with WebLLM
   (js/vendor/web-llm.js, loaded from this site only then); the model files come from
   Hugging Face (mlc-ai) and the compiled model library from raw.githubusercontent.com (mlc-ai).
   That model is also only checked with the fixed smoke prompt.
   b2c: when WebGPU is missing, or the WebGPU load fails (not when the reader cancels it),
   the reader can agree to a separate consent showing the download size and load a small
   CPU model (SmolLM2 135M, 4-bit ONNX) through WebAssembly with transformers.js and
   ONNX Runtime Web (js/vendor/, loaded from this site only then); the model files come
   from Hugging Face. It is also only checked with the fixed smoke prompt. If WebAssembly
   is missing or the CPU load fails, Ask and Prayer use verse search and Scripture prayer. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ClayJarAsk = api;
  if (typeof document !== 'undefined' && document.getElementById('askApp')) api.start(root, document);
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var ENDING = 'by the blood of Jesus Christ and through His name we pray, amen.';
  var GB = 1024 * 1024 * 1024;
  var MB = 1024 * 1024;
  // Fixed on-device check. Never the reader's question, and never sent off the device.
  var SMOKE_PROMPT = 'Reply with ok.';

  // Model tiers, best first. Sizes are approximate one-time downloads.
  var TIERS = {
    nano: { id: 'nano', name: 'Chrome built-in Gemini Nano', engine: 'Prompt API', mb: 0, size: 'about 2 to 4 GB, downloaded once by Chrome and shared with other sites' },
    qwen4b: { id: 'qwen4b', name: 'Qwen3 4B', engine: 'WebGPU', mb: 2300, size: 'about 2.3 GB' },
    qwen17b: { id: 'qwen17b', name: 'Qwen3 1.7B', engine: 'WebGPU', mb: 1000, size: 'about 1 GB' },
    qwen06b: { id: 'qwen06b', name: 'Qwen3 0.6B', engine: 'WebGPU', mb: 450, size: 'about 450 MB' },
    wasm: { id: 'wasm', name: 'SmolLM2 135M (CPU)', engine: 'WebAssembly', mb: 200, size: 'about 200 MB (a 185 MB model plus a 15 MB runtime from this site)' },
    search: { id: 'search', name: 'Verse search only', engine: 'none', mb: 0, size: 'no download' },
  };

  function tier(id, extra) {
    var t = {};
    var base = TIERS[id];
    for (var k in base) t[k] = base[k];
    for (var e in extra || {}) t[e] = extra[e];
    return t;
  }

  // Pick a WebGPU size from device memory (GB, Chrome only; capped at 8) and adapter limits.
  function pickGpuTier(mem, limits) {
    var buf = Math.min((limits && limits.maxBufferSize) || 0, (limits && limits.maxStorageBufferBindingSize) || 0);
    if (buf < 128 * MB) return null;
    if (mem >= 8 && buf >= GB) return 'qwen4b';
    if ((mem >= 4 || (!mem && buf >= GB)) && buf >= 512 * MB) return 'qwen17b';
    return 'qwen06b';
  }

  // Current Prompt API: unavailable / downloadable / downloading / available.
  // Older Chrome: capabilities().available is readily / after-download / no.
  function normalizeNanoAvailability(a) {
    if (a === 'available' || a === 'readily') return 'available';
    if (a === 'downloadable' || a === 'after-download') return 'downloadable';
    if (a === 'downloading') return 'downloading';
    return 'unavailable';
  }

  async function readNanoAvailability(LM) {
    if (!LM) return 'unavailable';
    var raw = '';
    try {
      if (typeof LM.availability === 'function') raw = await LM.availability();
      else if (typeof LM.capabilities === 'function') {
        var caps = await LM.capabilities();
        raw = caps && caps.available;
      }
    } catch (e) { raw = ''; }
    return normalizeNanoAvailability(raw);
  }

  function destroySession(session) {
    if (!session || typeof session.destroy !== 'function') return;
    try { session.destroy(); } catch (e) {}
  }

  function promptOnce(session, text, signal) {
    return Promise.resolve().then(function () {
      if (!signal) return session.prompt(text);
      try {
        return session.prompt(text, { signal: signal });
      } catch (e) {
        return session.prompt(text);
      }
    });
  }

  function nanoStatusMessage(result, modelName) {
    if (result && result.ok) {
      return 'On-device AI ready. ' + (modelName || 'Gemini Nano') + ' is on this device. Answers in this preview still come from verse search.';
    }
    if (result && result.reason === 'cancelled') return 'Cancelled. Ask and Prayer use verse search.';
    if (result && result.reason === 'unavailable') return 'The on-device AI is not available on this device right now. Ask and Prayer use verse search.';
    return 'The on-device AI could not start. Ask and Prayer use verse search.';
  }

  function nanoResult(ok, reason, availability, session, text) {
    var out = { ok: ok, reason: reason, availability: availability || 'unavailable' };
    if (session) out.session = session;
    if (text != null) out.text = text;
    return out;
  }

  // Start Gemini Nano only after consent. Call this from the consent click so
  // create() still has the browser's user gesture when a download is required.
  // opts.availability is that click-time state. A later availability() call can
  // say 'unavailable' just because the gesture expired; that does not abort a
  // session the click already started. The only prompt is SMOKE_PROMPT.
  function beginNanoSession(LM, opts) {
    opts = opts || {};
    var controller = new AbortController();
    var signal = controller.signal;
    var onProgress = opts.onProgress;
    var hint = opts.availability ? normalizeNanoAvailability(opts.availability) : '';
    var createPromise = null;

    function attachMonitor(m) {
      if (!m || typeof m.addEventListener !== 'function') return;
      m.addEventListener('downloadprogress', function (e) {
        var loaded = e && typeof e.loaded === 'number' && e.loaded >= 0 ? e.loaded : 0;
        if (loaded > 1) loaded = 1;
        if (typeof onProgress !== 'function') return;
        try { onProgress(loaded); } catch (err) {}
      });
    }

    function startCreate() {
      if (createPromise) return createPromise;
      if (signal.aborted || !LM || typeof LM.create !== 'function') {
        createPromise = Promise.reject(new Error(signal.aborted ? 'aborted' : 'no-create'));
      } else {
        try {
          createPromise = Promise.resolve(LM.create({ monitor: attachMonitor, signal: signal }));
        } catch (err) {
          createPromise = Promise.reject(err);
        }
      }
      createPromise.catch(function () {});
      return createPromise;
    }

    if (hint && hint !== 'unavailable') startCreate();

    function failed(availability) {
      return nanoResult(false, signal.aborted ? 'cancelled' : 'failed', availability);
    }

    async function cancelled(availability) {
      if (createPromise) {
        try { destroySession(await createPromise); } catch (e) {}
      }
      return nanoResult(false, 'cancelled', availability);
    }

    var done = hint === 'unavailable'
      ? Promise.resolve(nanoResult(false, 'unavailable', 'unavailable'))
      : (async function () {
          try {
            if (signal.aborted) return cancelled(hint || 'unavailable');
            var fresh = await readNanoAvailability(LM);
            if (signal.aborted) return cancelled(hint || fresh);
            var availability = fresh;
            if (!hint) {
              if (fresh === 'unavailable') return nanoResult(false, 'unavailable', 'unavailable');
            } else if (fresh === 'unavailable') {
              availability = hint;
            }
            if (signal.aborted) return cancelled(availability);
            var session;
            try {
              session = await startCreate();
            } catch (e) {
              return failed(availability);
            }
            if (!session || typeof session.prompt !== 'function' || signal.aborted) {
              destroySession(session);
              return signal.aborted ? nanoResult(false, 'cancelled', availability) : failed(availability);
            }
            var text;
            try {
              text = await promptOnce(session, SMOKE_PROMPT, signal);
            } catch (e) {
              destroySession(session);
              return failed(availability);
            }
            if (signal.aborted || text == null || !String(text).trim()) {
              destroySession(session);
              return signal.aborted ? nanoResult(false, 'cancelled', availability) : failed(availability);
            }
            return nanoResult(true, 'ready', availability, session, String(text));
          } catch (e) {
            return failed(hint || 'unavailable');
          }
        })();

    return {
      abort: function () { try { controller.abort(); } catch (e) {} },
      done: done,
    };
  }

  // env: { LanguageModel, ai, gpu, deviceMemory, WebAssembly }. Never downloads anything.
  async function detectTier(env) {
    env = env || {};
    var LM = env.LanguageModel || (env.ai && env.ai.languageModel);
    if (LM) {
      var availability = await readNanoAvailability(LM);
      if (availability === 'available') return tier('nano', { ready: true, availability: availability, size: 'no download, already on this device' });
      if (availability === 'downloadable' || availability === 'downloading') return tier('nano', { ready: false, availability: availability });
    }
    var mem = +env.deviceMemory || 0;
    if (env.gpu && typeof env.gpu.requestAdapter === 'function') {
      var adapter = null;
      try { adapter = await env.gpu.requestAdapter(); } catch (e) { adapter = null; }
      if (adapter) {
        var pick = pickGpuTier(mem, adapter.limits);
        if (pick) return tier(pick, { f16: !!(adapter.features && adapter.features.has && adapter.features.has('shader-f16')) });
      }
    }
    if (wasmTierOk(env)) return tier('wasm');
    return tier('search');
  }

  var STOP = {};
  ('a an and are as at be but by can do does did for from god has have how i if in is it its me my of on or our say says ' +
    'so tell that the this to us was we what when where which who why will with you your about bible verse verses ' +
    'scripture scriptures please pray prayer help want need show find give some any there their they them his her ' +
    'he she am been being would could should shall into than then also just more most very').split(' ').forEach(function (w) { STOP[w] = 1; });

  function fold(s) {
    return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").toLowerCase();
  }
  function contentTerms(raw) {
    var seen = {};
    return fold(raw).split(/[^a-z0-9']+/).map(function (w) { return w.replace(/^'+|'+$/g, '').replace(/'s$/, ''); })
      .filter(function (w) {
        if (w.length < 3 || STOP[w] || seen[w]) return false;
        seen[w] = 1;
        return true;
      });
  }

  // searchOne(term) returns [{ id, name, c, v, text, score }] for one keyword query.
  function findVerses(searchOne, raw, max) {
    max = max || 8;
    var terms = contentTerms(raw);
    if (!terms.length) return { terms: terms, hits: [] };
    var all = terms.length > 1 ? searchOne(terms.join(' ')) : [];
    if (all.length >= 3) return { terms: terms, hits: all.slice(0, max) };
    var byKey = {};
    var list = [];
    all.forEach(function (h) { var k = h.id + ' ' + h.c + ':' + h.v; byKey[k] = { h: h, n: terms.length + 1, s: h.score || 0, o: list.length }; list.push(byKey[k]); });
    terms.forEach(function (t) {
      searchOne(t).slice(0, 60).forEach(function (h) {
        var k = h.id + ' ' + h.c + ':' + h.v;
        if (byKey[k]) { byKey[k].n++; byKey[k].s += h.score || 0; return; }
        byKey[k] = { h: h, n: 1, s: h.score || 0, o: list.length };
        list.push(byKey[k]);
      });
    });
    list.sort(function (a, b) { return b.n - a.n || b.s - a.s || a.o - b.o; });
    return { terms: terms, hits: list.slice(0, max).map(function (x) { return x.h; }) };
  }

  function refOf(h) { return h.name + ' ' + h.c + ':' + h.v; }

  // For prayers, prefer verses without words like no, not, never ("there is no peace"); keep three.
  function prayable(hits) {
    var neg = /\b(no|not|nothing|never|none|nor|without|cannot)\b|n't\b/i;
    var good = hits.filter(function (h) { return !neg.test(h.text); });
    return (good.length ? good : hits).slice(0, 3);
  }

  // A prayer that quotes the verses exactly and always ends with ENDING.
  function buildPrayer(verses) {
    var parts = ['Heavenly Father, we come to You in the name of Jesus Christ, Your Son.'];
    verses.forEach(function (h, i) {
      parts.push((i ? 'You also say, ' : 'Your word says, ') + '“' + h.text.trim() + '” (' + refOf(h) + ').');
    });
    parts.push('Thank You that in Jesus Christ every one of Your promises is yes. Help us to trust Your word, to walk in it today, and to rest in Your love; ' + ENDING);
    return parts.join(' ');
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function linkOf(h) { return './#/read/' + encodeURIComponent(h.id) + '/' + h.c + '/' + h.v; }

  // ----- b2b: WebGPU Qwen3 (WebLLM), loaded only after the consent click -----
  var QWEN_TIERS = { qwen4b: '4B', qwen17b: '1.7B', qwen06b: '0.6B' };
  // The WebLLM runtime (js/vendor/web-llm.js) is fetched from this site only, after consent.
  var WEBLLM_PATH = 'js/vendor/web-llm.js';
  // Small context window keeps GPU memory low. The smoke check needs only a few tokens.
  var QWEN_CONTEXT = 1024;

  function isQwenTier(id) { return Object.prototype.hasOwnProperty.call(QWEN_TIERS, id); }

  // q4f16 needs the shader-f16 GPU feature; otherwise use the q4f32 build.
  function qwenModelId(tierId, f16) {
    if (!isQwenTier(tierId)) return '';
    return 'Qwen3-' + QWEN_TIERS[tierId] + '-' + (f16 ? 'q4f16_1' : 'q4f32_1') + '-MLC';
  }

  function qwenFallbackText(reason) {
    if (reason === 'aborted') return 'Download canceled. Ask and Prayer use verse search.';
    return 'The on-device AI helper could not start on this device, so Ask and Prayer use verse search. Nothing you type leaves this device.';
  }

  function clampProgress(n) {
    if (typeof n !== 'number' || n !== n) return 0;
    return n < 0 ? 0 : n > 1 ? 1 : n;
  }

  function unloadEngine(engine) {
    if (!engine || typeof engine.unload !== 'function') return;
    try { Promise.resolve(engine.unload()).catch(function () {}); } catch (e) { /* already gone */ }
  }

  // WebLLM has no AbortSignal, so a cancel stops waiting: the result is dropped (and unloaded) if it arrives later.
  function untilAborted(promise, signal) {
    if (!signal) return promise;
    return new Promise(function (resolve, reject) {
      var onAbort = function () {
        promise.then(unloadEngine, function () {});
        var err = new Error('aborted');
        err.name = 'AbortError';
        reject(err);
      };
      if (signal.aborted) { onAbort(); return; }
      signal.addEventListener('abort', onAbort, { once: true });
      promise.then(resolve, reject);
    });
  }

  // Import the runtime from this site's own origin (ask.html is in the site root).
  function loadWebLlm(doc) {
    var base = (doc && doc.baseURI) || '/';
    return import(new URL(WEBLLM_PATH, base).href);
  }

  // Load one Qwen3 model on this device and run only the fixed smoke prompt.
  // env: { tierId, f16, gpu, loadRuntime(), signal, onProgress(loaded 0..1) }. Never receives reader text.
  async function prepareQwenEngine(env) {
    env = env || {};
    var signal = env.signal;
    function stopped(engine) {
      unloadEngine(engine);
      return { ok: false, fallback: true, reason: 'aborted' };
    }
    function failed(reason, engine) {
      unloadEngine(engine);
      return { ok: false, fallback: true, reason: reason };
    }
    if (signal && signal.aborted) return stopped();
    var modelId = qwenModelId(env.tierId, !!env.f16);
    if (!modelId) return failed('unsupported');
    if (!env.gpu || typeof env.gpu.requestAdapter !== 'function') return failed('no-webgpu');
    var adapter = null;
    try { adapter = await env.gpu.requestAdapter(); } catch (e) { adapter = null; }
    if (!adapter) return failed('no-webgpu');
    if (signal && signal.aborted) return stopped();
    var W;
    try { W = await untilAborted(Promise.resolve().then(function () { return env.loadRuntime(); }), signal); } catch (e1) {
      return signal && signal.aborted ? stopped() : failed('runtime-failed');
    }
    if (!W || typeof W.CreateMLCEngine !== 'function') return failed('runtime-failed');
    if (signal && signal.aborted) return stopped();
    var engine;
    try {
      engine = await untilAborted(Promise.resolve().then(function () {
        return W.CreateMLCEngine(modelId, {
          initProgressCallback: function (r) {
            if ((signal && signal.aborted) || typeof env.onProgress !== 'function') return;
            try { env.onProgress(clampProgress(r && r.progress)); } catch (e2) { /* a display error must not stop the load */ }
          },
        }, { context_window_size: QWEN_CONTEXT });
      }), signal);
    } catch (e3) {
      return signal && signal.aborted ? stopped() : failed('load-failed');
    }
    if (signal && signal.aborted) return stopped(engine);
    if (!engine || !engine.chat || !engine.chat.completions || typeof engine.chat.completions.create !== 'function') return failed('load-failed', engine);
    var reply;
    try {
      var out = await untilAborted(Promise.resolve().then(function () {
        return engine.chat.completions.create({ messages: [{ role: 'user', content: SMOKE_PROMPT }], max_tokens: 16, temperature: 0 });
      }), signal);
      reply = out && out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content;
    } catch (e4) {
      return signal && signal.aborted ? stopped() : failed('smoke-failed', engine);
    }
    if (signal && signal.aborted) return stopped(engine);
    if (typeof reply !== 'string' || !reply.trim()) return failed('empty', engine);
    return { ok: true, fallback: false, reason: '', modelId: modelId, reply: reply.trim(), engine: engine };
  }

  // ----- b2c: WebAssembly CPU fallback (transformers.js + ONNX Runtime Web), loaded only after consent -----
  // Small CPU model: SmolLM2 135M Instruct, 4-bit ONNX (q4), about 185 MB of model files from Hugging Face.
  var WASM_MODEL = 'HuggingFaceTB/SmolLM2-135M-Instruct';
  var WASM_DTYPE = 'q4';
  // The runtime is fetched from this site only: transformers.js 4.3.2 and ONNX Runtime Web 1.31 (about 15 MB).
  var TRANSFORMERS_PATH = 'js/vendor/transformers.min.js';
  var ORT_WASM_MJS = 'js/vendor/ort-wasm-simd-threaded.mjs';
  var ORT_WASM_BIN = 'js/vendor/ort-wasm-simd-threaded.wasm';

  function wasmSupported(WA) {
    return !!(WA && typeof WA.instantiate === 'function');
  }

  // A smaller CPU model fits in less memory than the old 600 MB tier, so 2 GB devices may use it.
  function wasmTierOk(env) {
    var mem = +env.deviceMemory || 0;
    return wasmSupported(env.WebAssembly) && (!mem || mem >= 2);
  }

  function loadTransformers(doc) {
    var base = (doc && doc.baseURI) || '/';
    return import(new URL(TRANSFORMERS_PATH, base).href);
  }

  function wasmFallbackText(reason) {
    if (reason === 'aborted') return 'Download canceled. Ask and Prayer use verse search.';
    return 'The on-device AI helper could not start on this device, so Ask and Prayer use verse search. Nothing you type leaves this device.';
  }

  function disposeGenerator(gen) {
    if (!gen || typeof gen.dispose !== 'function') return;
    try { Promise.resolve(gen.dispose()).catch(function () {}); } catch (e) { /* already gone */ }
  }

  // WebLLM's untilAborted unloads engines; this one disposes transformers.js pipelines instead.
  function untilAbortedGen(promise, signal) {
    if (!signal) return promise;
    return new Promise(function (resolve, reject) {
      var onAbort = function () {
        promise.then(disposeGenerator, function () {});
        var err = new Error('aborted');
        err.name = 'AbortError';
        reject(err);
      };
      if (signal.aborted) { onAbort(); return; }
      signal.addEventListener('abort', onAbort, { once: true });
      promise.then(resolve, reject);
    });
  }

  // Combine per-file download reports into one 0..1 value.
  function wasmProgressTracker(onProgress) {
    var files = {};
    return function (p) {
      if (!p || typeof p !== 'object' || !p.file) return;
      var f = files[p.file] || (files[p.file] = { loaded: 0, total: 0 });
      if (p.status === 'progress') {
        if (+p.total > 0) f.total = +p.total;
        if (+p.loaded >= 0) f.loaded = +p.loaded;
      } else if (p.status === 'done') {
        if (f.total > 0) f.loaded = f.total;
        else if (f.loaded > 0) f.total = f.loaded;
      }
      var loaded = 0;
      var total = 0;
      Object.keys(files).forEach(function (k) {
        if (files[k].total > 0) { loaded += Math.min(files[k].loaded, files[k].total); total += files[k].total; }
      });
      if (total > 0 && typeof onProgress === 'function') {
        try { onProgress(clampProgress(loaded / total)); } catch (e) { /* a display error must not stop the load */ }
      }
    };
  }

  function wasmReplyText(out) {
    var g = out && out[0] && out[0].generated_text;
    if (typeof g === 'string') return g;
    if (Array.isArray(g) && g.length) {
      var last = g[g.length - 1];
      if (typeof last === 'string') return last;
      if (last && typeof last.content === 'string') return last.content;
    }
    return '';
  }

  // Load the small CPU model on this device and run only the fixed smoke prompt.
  // env: { WebAssembly, baseURI, loadRuntime(), signal, onProgress(loaded 0..1) }. Never receives reader text.
  async function prepareWasmModel(env) {
    env = env || {};
    var signal = env.signal;
    function stopped(gen) {
      disposeGenerator(gen);
      return { ok: false, fallback: true, reason: 'aborted' };
    }
    function failed(reason, gen) {
      disposeGenerator(gen);
      return { ok: false, fallback: true, reason: reason };
    }
    if (signal && signal.aborted) return stopped();
    if (!wasmSupported(env.WebAssembly)) return failed('no-wasm');
    var T;
    try { T = await untilAbortedGen(Promise.resolve().then(function () { return env.loadRuntime(); }), signal); } catch (e1) {
      return signal && signal.aborted ? stopped() : failed('runtime-failed');
    }
    if (!T || typeof T.pipeline !== 'function' || !T.env) return failed('runtime-failed');
    if (signal && signal.aborted) return stopped();
    var base = env.baseURI || '/';
    try {
      // Model files come only from Hugging Face. The ONNX Runtime files come only from this site,
      // never from the default CDN. The WASM cache is off because it loads the runtime through a
      // blob: URL, which ask.html's security policy does not allow.
      T.env.allowLocalModels = false;
      T.env.allowRemoteModels = true;
      T.env.useBrowserCache = true;
      T.env.useWasmCache = false;
      var wasmEnv = T.env.backends && T.env.backends.onnx && T.env.backends.onnx.wasm;
      if (!wasmEnv) return failed('runtime-failed');
      wasmEnv.wasmPaths = {
        mjs: new URL(ORT_WASM_MJS, base).href,
        wasm: new URL(ORT_WASM_BIN, base).href,
      };
      wasmEnv.numThreads = 1;
      wasmEnv.proxy = false;
    } catch (e2) {
      return failed('runtime-failed');
    }
    var track = wasmProgressTracker(env.onProgress);
    var gen;
    try {
      gen = await untilAbortedGen(Promise.resolve().then(function () {
        return T.pipeline('text-generation', WASM_MODEL, {
          device: 'wasm',
          dtype: WASM_DTYPE,
          progress_callback: function (p) { if (!(signal && signal.aborted)) track(p); },
        });
      }), signal);
    } catch (e3) {
      return signal && signal.aborted ? stopped() : failed('load-failed');
    }
    if (signal && signal.aborted) return stopped(gen);
    if (typeof gen !== 'function') return failed('load-failed', gen);
    var reply;
    try {
      var out = await untilAbortedGen(Promise.resolve().then(function () {
        return gen([{ role: 'user', content: SMOKE_PROMPT }], { max_new_tokens: 8, do_sample: false });
      }), signal);
      reply = wasmReplyText(out);
    } catch (e4) {
      return signal && signal.aborted ? stopped() : failed('smoke-failed', gen);
    }
    if (signal && signal.aborted) return stopped(gen);
    if (typeof reply !== 'string' || !reply.trim()) return failed('empty', gen);
    return { ok: true, fallback: false, reason: '', modelId: WASM_MODEL, reply: reply.trim(), generator: gen };
  }

  // ----- Browser page -----

  // b2d (partial): keep downloaded model files, and let the reader remove them.
  // WebLLM stores Qwen3 files in Cache Storage under webllm/model, webllm/wasm, and webllm/config.
  // transformers.js stores the CPU model in transformers-cache. The site's own offline cache is never touched.
  var MODEL_CACHE_NAMES = ['webllm/model', 'webllm/wasm', 'webllm/config', 'transformers-cache'];

  function isModelCacheName(name) {
    if (typeof name !== 'string') return false;
    if (MODEL_CACHE_NAMES.indexOf(name) !== -1) return true;
    return name.indexOf('webllm/') === 0;
  }

  async function storedModelCacheNames(cacheStorage) {
    if (!cacheStorage || typeof cacheStorage.keys !== 'function') return [];
    var keys = await cacheStorage.keys();
    return (keys || []).filter(isModelCacheName);
  }

  async function removeStoredModels(cacheStorage) {
    var names = await storedModelCacheNames(cacheStorage);
    var removed = [];
    for (var i = 0; i < names.length; i++) {
      var ok = await cacheStorage.delete(names[i]);
      if (ok !== false) removed.push(names[i]);
    }
    return removed;
  }

  function start(win, doc) {
    var $ = function (s) { return doc.querySelector(s); };
    var site = doc.body.getAttribute('data-site');
    var mode = 'ask';
    var detected = null;
    var consent = '';
    var corpus = null;
    var nanoState = '';
    var nanoNote = '';
    var nanoSession = null;
    var nanoBusy = false;
    var qwenPhase = '';
    var qwenAbort = null;
    var qwenEngine = null;
    var qwenReason = '';
    var qwenPct = -1;
    var wasmPhase = '';
    var wasmAbort = null;
    var wasmGen = null;
    var wasmReason = '';
    var wasmPct = -1;
    var wasmOffered = false; // the CPU option is offered after a WebGPU failure
    var wasmDeclined = false;

    function status(t) { $('#askStatus').textContent = t; }

    async function getJSON(url) {
      var res = await fetch(url);
      if (!res.ok) throw new Error(url + ' ' + res.status);
      return res.json();
    }

    // Only published chapters: books with a file, chapters in their "translated" list.
    async function loadCorpus() {
      if (corpus) return corpus;
      var cat = await getJSON('data/books.json');
      var avail = cat.books.filter(function (b) { return b.file && b.translated && b.translated.length; });
      var books = await Promise.all(avail.map(function (b) { return getJSON(b.file); }));
      var one;
      if (site === 'ctb') {
        var F = win.CTBFind;
        var entries = [];
        books.forEach(function (book, i) {
          var ok = avail[i].translated;
          F.entriesFromBook(book).forEach(function (e) { if (e.kind === 'v' && ok.indexOf(e.ch) !== -1) entries.push(e); });
        });
        var compiled = F.compile(entries);
        one = function (q) {
          return F.rank(compiled, q, { notes: false }).map(function (h) { return { id: h.e.bookId, name: h.e.name, c: h.e.ch, v: h.e.v, text: h.e.text, score: h.score }; });
        };
      } else {
        var S = win.CJT_SEARCH;
        var index = [];
        var order = 0;
        books.forEach(function (book, i) {
          var meta = avail[i];
          book.chapters.forEach(function (c) {
            if (meta.translated.indexOf(c.n) === -1) return;
            c.verses.forEach(function (v) {
              var text = S.plain(v.text);
              index.push({ kind: 'v', book: meta, c: c.n, v: v.v, text: text, folded: S.fold(text), order: order++ });
            });
          });
        });
        one = function (q) {
          var found = S.search(index, q, { notes: false, books: avail });
          if (found.kind !== 'hits') return [];
          return found.hits.map(function (h) { return { id: h.book.id, name: h.book.name, c: h.c, v: h.v, text: h.text, score: h.score || 1 }; });
        };
      }
      corpus = { one: one };
      return corpus;
    }

    function verseList(hits) {
      return '<ul class="ask-verses">' + hits.map(function (h) {
        return '<li><a href="' + esc(linkOf(h)) + '"><span class="ref">' + esc(refOf(h)) + '</span><span class="txt">' + esc(h.text) + '</span></a></li>';
      }).join('') + '</ul>';
    }

    async function run(q) {
      status('Searching this site’s verses on your device…');
      var c = await loadCorpus();
      var found = findVerses(c.one, q, mode === 'pray' ? 12 : 8);
      var hits = mode === 'pray' ? prayable(found.hits) : found.hits;
      var out = $('#askOut');
      var note = '';
      if (mode === 'pray') {
        if (!hits.length) {
          var fallbacks = ['mercy', 'peace', 'love', 'light'];
          for (var i = 0; i < fallbacks.length && !hits.length; i++) hits = prayable(c.one(fallbacks[i]).slice(0, 12));
          note = '<p class="ask-note">No verses matched those words, so this prayer uses verses about God’s mercy and peace.</p>';
        }
        if (!hits.length) { out.innerHTML = '<p class="ask-note">No verses found to pray with yet.</p>'; status(''); return; }
        out.innerHTML = note + '<div class="ask-card"><h2>Pray with these verses</h2><p class="ask-prayer">' + esc(buildPrayer(hits)) +
          '</p><p class="ask-engine">Built straight from the verses below, quoted exactly. No AI was used.</p></div>' + verseList(hits);
      } else if (!hits.length) {
        out.innerHTML = '<p class="ask-note">No verses matched. Try other words, such as forgive, shepherd, or peace.</p>';
      } else {
        out.innerHTML = '<div class="ask-card"><h2>Verses for your question</h2><p class="ask-engine">Found by verse search on your device (no AI). Read each verse in context.</p></div>' + verseList(hits);
      }
      status('');
    }

    function focusMsg() {
      var msg = $('#askNanoMsg');
      if (msg && msg.focus) msg.focus();
    }

    function renderTier() {
      if (nanoState === 'starting' || qwenPhase === 'working' || wasmPhase === 'working') return;
      var t = detected;
      var box = $('#askTier');
      if (!t) return;
      var qwen = isQwenTier(t.id);
      var offer = wasmOffered && !wasmDeclined;
      // b2c: the CPU (WebAssembly) model, chosen directly or offered after a WebGPU failure.
      if (wasmPhase) {
        var wl;
        if (wasmPhase === 'ready') {
          wl = '<p class="ask-note"><strong>On-device AI ready.</strong> The CPU model stays on this device. In this preview, Ask and Prayer still use verse search.</p>';
        } else if (wasmPhase === 'canceled') {
          wl = '<p class="ask-note">' + esc(wasmFallbackText('aborted')) + '</p><p><button class="btn" type="button" id="askEnableWasm">Try the CPU model…</button></p>';
        } else {
          wl = '<p>' + esc(wasmFallbackText(wasmReason)) + '</p>';
        }
        box.innerHTML = wl;
        bindWasmOffer();
        focusTier();
        return;
      }
      if (qwen && qwenPhase === 'fallback') {
        box.innerHTML = '<p>' + esc(qwenFallbackText(qwenReason)) + '</p>' + (offer ? wasmOfferHtml() : '');
        if (offer) bindWasmOffer();
        focusTier();
        return;
      }
      if (t.id === 'nano' && nanoState === 'ready' && nanoSession) {
        var full = nanoStatusMessage({ ok: true }, t.name);
        var lead = 'On-device AI ready.';
        var rest = full.slice(lead.length).replace(/^\s+/, '');
        box.innerHTML = '<p id="askNanoMsg" tabindex="-1"><strong>' + esc(lead) + '</strong> ' + esc(rest) + '</p>';
        focusMsg();
        return;
      }
      if (t.id === 'nano' && nanoState === 'fallback') {
        box.innerHTML = '<p id="askNanoMsg" tabindex="-1">' + esc(nanoNote) + '</p>';
        focusMsg();
        return;
      }
      if (t.id === 'search') {
        box.innerHTML = '<p>This device can’t run the on-device AI helper, so Ask and Prayer use verse search. Everything still works offline.</p>';
        return;
      }
      var line = '<p>This device could run <strong>' + esc(t.name) + '</strong> (' + esc(t.engine) + '). Download: ' + esc(t.size) + '.</p>';
      if (qwen && qwenPhase === 'ready') line += '<p class="ask-note"><strong>On-device AI ready.</strong> It stays on this device. In this preview, Ask and Prayer still use verse search.</p>';
      else if (qwen && qwenPhase === 'canceled') line += '<p class="ask-note">' + esc(qwenFallbackText('aborted')) + '</p><p><button class="btn" type="button" id="askEnable">Use on-device AI…</button></p>';
      else if (t.id === 'wasm' && consent === 'no') line += '<p class="ask-note">No problem. Nothing was downloaded. Ask and Prayer use verse search.</p>';
      else if (consent === 'yes') line += '<p class="ask-note">Thank you. The on-device model is not switched on in this preview yet, so nothing was downloaded. Answers use verse search for now.</p>';
      else if (consent === 'no') line += '<p class="ask-note">No problem. Nothing was downloaded. Ask and Prayer use verse search.</p>';
      else line += '<p><button class="btn" type="button" id="askEnable">Use on-device AI…</button></p>';
      box.innerHTML = line;
      var b = $('#askEnable');
      if (b) b.addEventListener('click', function () { openConsent(); });
    }

    function finishNano(result) {
      nanoBusy = false;
      if (result && result.ok && result.session) {
        nanoState = 'ready';
        nanoSession = result.session;
        nanoNote = nanoStatusMessage(result, detected && detected.name);
        showTier();
        status('On-device AI ready.');
        return;
      }
      if (result && result.session) destroySession(result.session);
      nanoSession = null;
      nanoState = 'fallback';
      nanoNote = nanoStatusMessage(result, detected && detected.name);
      showTier();
      status('');
    }

    function focusTier() {
      var box = $('#askTier');
      if (box && box.setAttribute) {
        box.setAttribute('tabindex', '-1');
        if (box.focus) box.focus();
      }
    }

    function endQwen(phase, reason) {
      qwenPhase = phase;
      qwenReason = reason || '';
      qwenAbort = null;
      // b2c: a failed WebGPU load (not a cancel) can offer the CPU model, with its own consent.
      if (phase === 'fallback' && wasmCpuAvailable()) wasmOffered = true;
      if (phase === 'ready') status('On-device AI ready.');
      else if (phase === 'canceled' || phase === 'fallback') status(qwenFallbackText(phase === 'canceled' ? 'aborted' : reason));
      else status('');
      showTier();
      focusTier();
    }

    function showQwenProgress(loaded) {
      if (qwenPhase !== 'working') return;
      var pct = Math.round(loaded * 100);
      var bar = $('#askProgress');
      var work = $('#askWork');
      if (bar) {
        bar.hidden = false;
        bar.value = loaded;
        bar.textContent = pct + '%';
      }
      var label = pct >= 100 ? 'Finishing the on-device model…' : 'Downloading the on-device model… ' + pct + '%';
      if (work) work.textContent = label;
      if (pct !== 100 && qwenPct >= 0 && pct - qwenPct < 5) return;
      qwenPct = pct;
      status(label);
    }

    // Called only from the consent "Download" button, and only for a Qwen3 WebGPU tier.
    function startQwen() {
      removeNote = '';
      if (qwenPhase === 'working') return;
      unloadEngine(qwenEngine);
      qwenEngine = null;
      var controller;
      try { controller = new win.AbortController(); } catch (e) {
        endQwen('fallback', 'unsupported');
        return;
      }
      qwenAbort = controller;
      qwenPhase = 'working';
      qwenPct = -1;
      var tierId = detected.id;
      var f16 = !!detected.f16;
      $('#askTier').innerHTML = '<p id="askWork">Downloading the on-device model… 0%</p>' +
        '<progress class="ask-progress" id="askProgress" max="1" value="0" aria-labelledby="askWork">0%</progress>' +
        '<p class="ask-actions"><button class="btn ghost" type="button" id="askCancel">Cancel</button></p>';
      $('#askCancel').addEventListener('click', function () {
        if (qwenAbort) qwenAbort.abort();
        status('Canceling the download…');
      });
      $('#askCancel').focus();
      status('Downloading the on-device model… 0%');
      prepareQwenEngine({
        tierId: tierId,
        f16: f16,
        gpu: (win.navigator || {}).gpu,
        loadRuntime: function () { return typeof win.clayJarLoadWebLLM === 'function' ? win.clayJarLoadWebLLM() : loadWebLlm(doc); },
        signal: controller.signal,
        onProgress: showQwenProgress,
      }).then(function (result) {
        if (qwenAbort !== controller) return;
        if (controller.signal.aborted || (result && result.reason === 'aborted')) {
          unloadEngine(result && result.engine);
          qwenEngine = null;
          endQwen('canceled', 'aborted');
          return;
        }
        if (result && result.ok) {
          qwenEngine = result.engine;
          endQwen('ready');
          return;
        }
        qwenEngine = null;
        endQwen('fallback', result && result.reason);
      }).catch(function () {
        if (qwenAbort !== controller) return;
        qwenEngine = null;
        endQwen(controller.signal.aborted ? 'canceled' : 'fallback');
      });
    }

    function armNano() {
      if (nanoBusy) return;
      var LM = win.LanguageModel || (win.ai && win.ai.languageModel);
      if (!LM) { finishNano({ ok: false, reason: 'unavailable' }); return; }
      nanoBusy = true;
      nanoState = 'starting';
      var hint = detected && detected.availability;
      var downloading = hint === 'downloadable' || hint === 'downloading';
      var box = $('#askTier');
      box.innerHTML = '<p id="askNanoMsg" tabindex="-1">' + (downloading ? 'Downloading the on-device model… 0%' : 'Starting the on-device AI…') + '</p>' +
        '<progress class="ask-progress" id="askProgress" max="1" value="0" aria-label="On-device model download"' + (downloading ? '' : ' hidden') + '>0%</progress>' +
        '<p class="ask-actions"><button class="btn ghost" type="button" id="askCancel">Cancel</button></p>';
      focusMsg();
      status(downloading ? 'Downloading the on-device model… 0%' : 'Starting the on-device AI…');
      var handle = beginNanoSession(LM, {
        availability: hint,
        onProgress: function (loaded) {
          var pct = Math.round(loaded * 100);
          var line = 'Downloading the on-device model… ' + pct + '%';
          var p = $('#askProgress');
          if (p) { p.hidden = false; p.value = loaded; p.textContent = pct + '%'; }
          var m = $('#askNanoMsg');
          if (m) m.textContent = line;
          status(line);
        },
      });
      var cancel = $('#askCancel');
      if (cancel) cancel.addEventListener('click', function () {
        if (nanoState !== 'starting') return;
        cancel.disabled = true;
        handle.abort();
        status('Cancelling…');
      });
      handle.done.then(finishNano, function () { finishNano({ ok: false, reason: 'failed' }); });
    }

    function wasmCpuAvailable() {
      var nav = win.navigator || {};
      return wasmTierOk({ WebAssembly: win.WebAssembly, deviceMemory: nav.deviceMemory });
    }

    function wasmOfferHtml() {
      var w = TIERS.wasm;
      return '<p class="ask-note">You can try a smaller on-device model that runs on this device’s processor instead: <strong>' +
        esc(w.name) + '</strong> (' + esc(w.engine) + '). Download: ' + esc(w.size) + '.</p>' +
        '<p><button class="btn" type="button" id="askEnableWasm">Try the CPU model…</button></p>';
    }

    function bindWasmOffer() {
      var b = $('#askEnableWasm');
      if (b) b.addEventListener('click', function () { openConsent(tier('wasm')); });
    }

    function endWasm(phase, reason) {
      wasmPhase = phase;
      wasmReason = reason || '';
      wasmAbort = null;
      if (phase === 'ready') status('On-device AI ready.');
      else if (phase === 'canceled' || phase === 'fallback') status(wasmFallbackText(phase === 'canceled' ? 'aborted' : reason));
      else status('');
      showTier();
      var box = $('#askTier');
      if (box && phase && box.setAttribute) {
        box.setAttribute('tabindex', '-1');
        if (box.focus) box.focus();
      }
    }

    function showWasmProgress(loaded) {
      if (wasmPhase !== 'working') return;
      var pct = Math.round(loaded * 100);
      var bar = $('#askProgress');
      var work = $('#askWork');
      if (bar) {
        bar.hidden = false;
        bar.value = loaded;
        bar.textContent = pct + '%';
      }
      var label = pct >= 100 ? 'Finishing the on-device model…' : 'Downloading the on-device model… ' + pct + '%';
      if (work) work.textContent = label;
      if (pct !== 100 && wasmPct >= 0 && pct - wasmPct < 5) return;
      wasmPct = pct;
      status(label);
    }

    // Called only from the consent "Download" button, and only for the CPU (WebAssembly) tier.
    function startWasm() {
      removeNote = '';
      if (wasmPhase === 'working') return;
      disposeGenerator(wasmGen);
      wasmGen = null;
      var controller;
      try { controller = new win.AbortController(); } catch (e) {
        endWasm('fallback', 'unsupported');
        return;
      }
      wasmAbort = controller;
      wasmPhase = 'working';
      wasmPct = -1;
      $('#askTier').innerHTML = '<p id="askWork">Downloading the on-device model… 0%</p>' +
        '<progress class="ask-progress" id="askProgress" max="1" value="0" aria-labelledby="askWork">0%</progress>' +
        '<p class="ask-actions"><button class="btn ghost" type="button" id="askCancel">Cancel</button></p>';
      $('#askCancel').addEventListener('click', function () {
        if (wasmAbort) wasmAbort.abort();
        status('Canceling the download…');
      });
      $('#askCancel').focus();
      status('Downloading the on-device model… 0%');
      prepareWasmModel({
        WebAssembly: win.WebAssembly,
        baseURI: doc.baseURI,
        loadRuntime: function () { return typeof win.clayJarLoadTransformers === 'function' ? win.clayJarLoadTransformers() : loadTransformers(doc); },
        signal: controller.signal,
        onProgress: showWasmProgress,
      }).then(function (result) {
        if (wasmAbort !== controller) return;
        if (controller.signal.aborted || (result && result.reason === 'aborted')) {
          disposeGenerator(result && result.generator);
          wasmGen = null;
          endWasm('canceled', 'aborted');
          return;
        }
        if (result && result.ok) {
          wasmGen = result.generator;
          endWasm('ready');
          return;
        }
        wasmGen = null;
        endWasm('fallback', result && result.reason);
      }).catch(function () {
        if (wasmAbort !== controller) return;
        wasmGen = null;
        endWasm(controller.signal.aborted ? 'canceled' : 'fallback');
      });
    }

    // t is the CPU tier when the reader chose "Try the CPU model…"; otherwise the detected tier.

    var storedModels = false;
    var removeNote = '';

    function cacheStore() {
      try { return win.caches || null; } catch (e) { return null; }
    }

    function refreshStoredModels() {
      return storedModelCacheNames(cacheStore()).then(function (names) {
        storedModels = names.length > 0;
        return storedModels;
      }).catch(function () { return storedModels; });
    }

    function attachRemoveControl() {
      if (nanoState === 'starting' || qwenPhase === 'working' || wasmPhase === 'working') return;
      var box = $('#askTier');
      if (!box) return;
      if (removeNote) {
        box.innerHTML += '<p class="ask-note" id="askRemoveNote">' + esc(removeNote) + '</p>';
        return;
      }
      var ready = qwenPhase === 'ready' || wasmPhase === 'ready' || storedModels;
      if (!ready) return;
      box.innerHTML += '<p><button class="btn ghost" type="button" id="askRemoveModel">Remove downloaded model</button></p>';
      var b = $('#askRemoveModel');
      if (!b) return;
      b.addEventListener('click', function () {
        b.disabled = true;
        unloadEngine(qwenEngine);
        qwenEngine = null;
        disposeGenerator(wasmGen);
        wasmGen = null;
        removeStoredModels(cacheStore()).then(function () {
          return refreshStoredModels();
        }).then(function (still) {
          if (still) {
            removeNote = 'The downloaded model could not be removed from this device.';
          } else {
            removeNote = 'The downloaded model was removed from this device. Ask and Prayer still use verse search.';
            if (qwenPhase === 'ready') qwenPhase = '';
            if (wasmPhase === 'ready') wasmPhase = '';
            if (consent === 'yes') consent = '';
            storedModels = false;
          }
          showTier();
        }).catch(function () {
          removeNote = 'The downloaded model could not be removed from this device.';
          showTier();
        });
      });
    }

    function showTier() {
      renderTier();
      attachRemoveControl();
    }

    function openConsent(t) {
      t = t && t.id === 'wasm' ? t : detected;
      var box = $('#askConsent');
      box.innerHTML = '<h2 id="askConsentTitle">Download the AI helper?</h2>' +
        '<p>' + esc(t.name) + ' runs on this device. ' + (t.ready ? 'It is already on this device.' : 'It needs a one-time download of ' + esc(t.size) + '. Wi-Fi is recommended.') + '</p>' +
        '<p>Your questions and prayers never leave this device. Nothing downloads unless you choose Download.</p>' +
        '<p class="ask-actions"><button class="btn" type="button" id="askYes">' + (t.ready ? 'Turn on' : 'Download') + '</button> <button class="btn ghost" type="button" id="askNo">Not now</button></p>';
      box.hidden = false;
      $('#askYes').focus();
      $('#askYes').addEventListener('click', function () {
        if (this.disabled) return;
        this.disabled = true;
        consent = 'yes';
        box.hidden = true;
        if (t.id === 'wasm') { startWasm(); return; }
        if (detected && detected.id === 'nano') { armNano(); return; }
        if (detected && isQwenTier(detected.id)) { startQwen(); return; }
        showTier();
      });
      $('#askNo').addEventListener('click', function () {
        box.hidden = true;
        if (t.id === 'wasm' && wasmOffered) { wasmDeclined = true; showTier(); return; }
        consent = 'no';
        showTier();
      });
    }


    function setMode(m) {
      mode = m;
      doc.querySelectorAll('.ask-tabs button').forEach(function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-mode') === m)); });
      $('#askLabel').textContent = m === 'pray' ? 'What would you like to pray about?' : 'Ask a question about the Bible';
      $('#askGo').textContent = m === 'pray' ? 'Pray' : 'Ask';
      $('#askOut').innerHTML = '';
    }

    doc.querySelectorAll('.ask-tabs button').forEach(function (b) { b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); }); });
    $('#askForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var q = $('#askQ').value.trim();
      if (q.length < 2) { status('Type a few words first.'); return; }
      run(q).catch(function (err) { status('Something went wrong: ' + (err && err.message || err)); });
    });
    setMode('ask');
    var nav = win.navigator || {};
    detectTier({ LanguageModel: win.LanguageModel, ai: win.ai, gpu: nav.gpu, deviceMemory: nav.deviceMemory, WebAssembly: win.WebAssembly })
      .catch(function () { return tier('search'); })
      .then(function (t) { detected = t; showTier(); refreshStoredModels().then(function () { showTier(); }); });
  }

  return {
    ENDING: ENDING,
    TIERS: TIERS,
    pickGpuTier: pickGpuTier,
    detectTier: detectTier,
    SMOKE_PROMPT: SMOKE_PROMPT,
    normalizeNanoAvailability: normalizeNanoAvailability,
    readNanoAvailability: readNanoAvailability,
    beginNanoSession: beginNanoSession,
    isQwenTier: isQwenTier,
    qwenModelId: qwenModelId,
    prepareQwenEngine: prepareQwenEngine,
    prepareWasmModel: prepareWasmModel,
    wasmSupported: wasmSupported,
    wasmTierOk: wasmTierOk,
    wasmFallbackText: wasmFallbackText,
    wasmProgressTracker: wasmProgressTracker,
    WASM_MODEL: WASM_MODEL,
    TRANSFORMERS_PATH: TRANSFORMERS_PATH,
    qwenFallbackText: qwenFallbackText,
    WEBLLM_PATH: WEBLLM_PATH,
    nanoStatusMessage: nanoStatusMessage,
    contentTerms: contentTerms,
    findVerses: findVerses,
    buildPrayer: buildPrayer,
    prayable: prayable,
    start: start,
    MODEL_CACHE_NAMES: MODEL_CACHE_NAMES,
    isModelCacheName: isModelCacheName,
    storedModelCacheNames: storedModelCacheNames,
    removeStoredModels: removeStoredModels,
  };
});
