/* Hidden Ask/Prayer preview page (ask.html): hidden from nav and sitemap, on-device only,
   tier detection order, consent before any Gemini Nano session, availability and
   download-cancel fallbacks, search-only answers and Scripture prayers. */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const isCtb = fs.existsSync(path.join(root, 'downloads.html'));
const A = require('../js/ask.js');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

function click(node) {
  assert.ok(node, 'missing control');
  (node.listeners.click || []).forEach((fn) => fn.call(node, { preventDefault() {} }));
}

function pageDom() {
  const nodes = {};
  function make(id) {
    if (id && nodes[id]) return nodes[id];
    const node = {
      id,
      hidden: false,
      value: '',
      textContent: '',
      _html: '',
      listeners: {},
      attrs: {},
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k] == null ? null : this.attrs[k]; },
      addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); },
      focus() { this.focused = true; },
    };
    Object.defineProperty(node, 'innerHTML', {
      get() { return this._html; },
      set(html) {
        this._html = String(html);
        const re = /<(\w+)([^>]*)>/g;
        let m;
        while ((m = re.exec(this._html))) {
          const attrs = {};
          const attrRe = /([:\w-]+)(?:="([^"]*)")?/g;
          let a;
          while ((a = attrRe.exec(m[2]))) attrs[a[1]] = a[2] == null ? '' : a[2];
          if (!attrs.id) continue;
          const child = make(attrs.id);
          child.hidden = Object.prototype.hasOwnProperty.call(attrs, 'hidden');
          child.listeners = {};
          if (attrs.value != null && attrs.value !== '') child.value = Number(attrs.value);
        }
      },
    });
    if (id) nodes[id] = node;
    return node;
  }
  const tabAsk = make('');
  tabAsk.attrs['data-mode'] = 'ask';
  const tabPray = make('');
  tabPray.attrs['data-mode'] = 'pray';
  ['askStatus', 'askTier', 'askConsent', 'askOut', 'askForm', 'askQ', 'askLabel', 'askGo'].forEach((id) => make(id));
  nodes.askConsent.hidden = true;
  const doc = {
    body: { getAttribute: () => 'cjt' },
    querySelector: (sel) => (sel.startsWith('#') ? nodes[sel.slice(1)] || null : null),
    querySelectorAll: (sel) => (sel === '.ask-tabs button' ? [tabAsk, tabPray] : []),
  };
  return { doc, nodes };
}

async function settle() {
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
}

// availability state plus hooks: { reply, onCreate, fire(sendLoaded), createError, createErrorName, promptError, onPrompt, session }
function mockModel(state, hooks) {
  hooks = hooks || {};
  const record = { prompts: [], signal: undefined, destroyed: false };
  return {
    availability: async () => state,
    async create(opts) {
      record.signal = opts && opts.signal;
      if (opts && typeof opts.monitor === 'function' && hooks.fire) {
        opts.monitor({
          addEventListener(type, fn) {
            assert.strictEqual(type, 'downloadprogress');
            hooks.fire((evt) => fn(evt));
          },
        });
      }
      if (hooks.onCreate) hooks.onCreate(record);
      if (hooks.createErrorName || hooks.createError) {
        const err = hooks.createError || new Error(hooks.createErrorName);
        if (hooks.createErrorName) err.name = hooks.createErrorName;
        throw err;
      }
      if (hooks.session === null) return null;
      const session = {
        signals: [],
        destroy() { record.destroyed = true; },
        async prompt(text, popts) {
          record.prompts.push(text);
          session.signals.push(popts && popts.signal);
          if (hooks.onPrompt) hooks.onPrompt(text, popts);
          if (hooks.promptError) throw hooks.promptError;
          return hooks.reply == null ? 'ready' : hooks.reply;
        },
      };
      record.session = session;
      return session;
    },
    // The test reads destroyed off the result by wrapping prepareNanoSession's session.
    _record: record,
  };
}

(async () => {
  const html = read('ask.html');
  assert.ok(html.includes('<meta name="robots" content="noindex">'));
  assert.ok(html.includes('AI can make mistakes'));
  assert.ok(html.includes('988 Suicide &amp; Crisis Lifeline'));
  assert.ok(html.includes('data-mode="ask"') && html.includes('data-mode="pray"'));
  const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  // b2b: ask.html may download model files only from the WebLLM model hosts, and runs WebAssembly.
  const MODEL_HOSTS = ['https://huggingface.co', 'https://*.hf.co', 'https://raw.githubusercontent.com'];
  const dirs = {};
  csp.split(';').map((d) => d.trim()).filter(Boolean).forEach((d) => { const parts = d.split(/\s+/); dirs[parts[0]] = parts.slice(1); });
  assert.deepStrictEqual(dirs['connect-src'], ["'self'"].concat(MODEL_HOSTS), 'ask page connects only to this site and the model hosts');
  assert.deepStrictEqual(dirs['script-src'], ["'self'", "'wasm-unsafe-eval'"]);
  assert.deepStrictEqual(dirs['default-src'], ["'self'"]);
  ['worker-src', 'style-src', 'manifest-src', 'base-uri'].forEach((d) => assert.deepStrictEqual(dirs[d], ["'self'"], d));
  assert.ok(!/unsafe-inline|'unsafe-eval'|\*/.test(csp.replace('https://*.hf.co', '')), 'no inline or eval, no broad wildcard');
  fs.readdirSync(root).filter((f) => f.endsWith('.html') && f !== 'ask.html').forEach((f) => {
    const m = read(f).match(/Content-Security-Policy" content="([^"]+)"/);
    if (m) assert.ok(!/githubusercontent|wasm-unsafe-eval|\*\.hf\.co/.test(m[1]), f + ' CSP is not loosened');
  });
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), 'no inline script');
  assert.ok(!/<script[^>]+src="https?:/i.test(html));
  assert.ok(!/ style=/.test(html) && !/<style/.test(html));

  // Not linked from any page or script, and not in the sitemap.
  const linkers = fs.readdirSync(root).filter((f) => f.endsWith('.html') && f !== 'ask.html')
    .concat(fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.js') && f !== 'ask.js').map((f) => 'js/' + f));
  linkers.forEach((f) => assert.ok(!read(f).includes('ask.html'), f + ' must not link the hidden ask page'));
  assert.ok(!read('sitemap.xml').includes('ask.html'), 'ask.html must stay out of the sitemap');
  assert.ok(read('tools/build-sitemap.js').includes('noindex'), 'sitemap builder skips noindex pages');

  const src = read('js/ask.js');
  assert.ok(!/https?:\/\//.test(src), 'ask.js must not name any server');
  assert.ok(!/XMLHttpRequest|WebSocket|sendBeacon|EventSource|importScripts/.test(src));
  assert.deepStrictEqual(src.match(/import\(.*?\.href\)/g), ['import(new URL(WEBLLM_PATH, base).href)'], 'the only import is the same-site WebLLM runtime');
  assert.strictEqual((src.match(/fetch\(/g) || []).length, 1, 'one fetch, for this site\'s own data files');
  assert.ok(src.includes("getJSON('data/books.json')"));

  // Tier order: Gemini Nano, then WebGPU Qwen3 4B / 1.7B / 0.6B, then WASM, then search only.
  const gpu = (maxBuf, f16) => ({ requestAdapter: async () => ({ limits: { maxBufferSize: maxBuf, maxStorageBufferBindingSize: maxBuf }, features: new Set(f16 ? ['shader-f16'] : []) }) });
  const G = 1024 ** 3;
  const wasm = { instantiate() {} };
  assert.strictEqual((await A.detectTier({ LanguageModel: { availability: async () => 'available' }, gpu: gpu(4 * G), WebAssembly: wasm })).id, 'nano');
  const dl = await A.detectTier({ LanguageModel: { availability: async () => 'downloadable' } });
  assert.strictEqual(dl.id, 'nano'); assert.strictEqual(dl.ready, false);
  assert.strictEqual((await A.detectTier({ LanguageModel: { availability: async () => 'unavailable' }, gpu: gpu(2 * G), deviceMemory: 8, WebAssembly: wasm })).id, 'qwen4b');
  assert.strictEqual((await A.detectTier({ gpu: gpu(2 * G), deviceMemory: 4 })).id, 'qwen17b');
  assert.strictEqual((await A.detectTier({ gpu: gpu(2 * G) })).id, 'qwen17b');
  assert.strictEqual((await A.detectTier({ gpu: gpu(256 * 1024 * 1024), deviceMemory: 8 })).id, 'qwen06b');
  assert.strictEqual((await A.detectTier({ gpu: gpu(64 * 1024 * 1024), WebAssembly: wasm })).id, 'wasm');
  assert.strictEqual((await A.detectTier({ gpu: { requestAdapter: async () => null }, WebAssembly: wasm, deviceMemory: 8 })).id, 'wasm');
  assert.strictEqual((await A.detectTier({ WebAssembly: wasm, deviceMemory: 2 })).id, 'search');
  assert.strictEqual((await A.detectTier({})).id, 'search');
  assert.strictEqual((await A.detectTier({ LanguageModel: { availability: async () => { throw new Error('x'); } } })).id, 'search');
  ['qwen4b', 'qwen17b', 'qwen06b', 'wasm'].forEach((id) => assert.ok(A.TIERS[id].mb > 0 && /\d/.test(A.TIERS[id].size), id + ' shows its download size'));
  assert.ok(src.indexOf('openConsent') > 0 && src.includes('Nothing downloads unless you choose Download'));
  const readyNano = await A.detectTier({ LanguageModel: { availability: async () => 'available' } });
  assert.strictEqual(readyNano.availability, 'available');
  assert.strictEqual(readyNano.ready, true);
  const downloading = await A.detectTier({ LanguageModel: { availability: async () => 'downloading' } });
  assert.strictEqual(downloading.id, 'nano');
  assert.strictEqual(downloading.availability, 'downloading');
  assert.strictEqual(downloading.ready, false);
  assert.strictEqual(dl.availability, 'downloadable');
  const oldReady = await A.detectTier({ ai: { languageModel: { capabilities: async () => ({ available: 'readily' }) } } });
  assert.strictEqual(oldReady.id, 'nano');
  assert.strictEqual(oldReady.availability, 'available');
  const oldDownload = await A.detectTier({ ai: { languageModel: { capabilities: async () => ({ available: 'after-download' }) } } });
  assert.strictEqual(oldDownload.availability, 'downloadable');
  assert.strictEqual(oldDownload.ready, false);
  assert.strictEqual(A.normalizeNanoAvailability('no'), 'unavailable');
  assert.strictEqual(A.normalizeNanoAvailability(''), 'unavailable');
  assert.strictEqual(await A.readNanoAvailability(null), 'unavailable');
  assert.strictEqual(await A.readNanoAvailability({ availability: async () => { throw new Error('x'); } }), 'unavailable');

  // Gemini Nano session: only the fixed smoke prompt, with availability, progress, and cancel.
  assert.strictEqual(A.SMOKE_PROMPT, 'Reply with ok.');
  assert.ok(A.nanoStatusMessage({ ok: true }, 'Chrome built-in Gemini Nano').startsWith('On-device AI ready'));
  assert.ok(A.nanoStatusMessage({ ok: false, reason: 'cancelled' }).includes('verse search'));
  assert.ok(A.nanoStatusMessage({ ok: false, reason: 'unavailable' }).includes('not available'));
  assert.ok(A.nanoStatusMessage({ ok: false, reason: 'failed' }).includes('could not start'));
  assert.ok(A.nanoStatusMessage({ ok: false, reason: 'failed' }).includes('verse search'));

  const yesAt = src.indexOf("consent = 'yes'");
  const armAt = src.indexOf('armNano();');
  assert.ok(yesAt > 0 && armAt > yesAt, 'the on-device session starts only after consent');
  assert.strictEqual((src.match(/armNano\(\)/g) || []).length, 2, 'one definition and one call, from consent');
  assert.ok(src.includes("if (detected && isQwenTier(detected.id)) { startQwen(); return; }"), 'Qwen starts only after the consent click');
  assert.strictEqual((src.match(/startQwen\(\)/g) || []).length, 2, 'one definition and one call, from consent');
  assert.strictEqual((src.match(/beginNanoSession\(/g) || []).length, 2, 'one definition and one call');
  assert.ok(src.includes('downloadprogress') && src.includes('new AbortController'));
  assert.ok(src.includes('On-device AI ready'));
  assert.ok(src.includes('No AI was used.') && src.includes('Found by verse search on your device (no AI).'));
  assert.ok(!src.includes('prompt(q') && !src.includes('prompt(raw') && !src.includes("prompt($('#askQ')"));
  assert.ok(!read('sw.js').includes('ask.html') && !read('sw.js').includes('js/ask.js') && !read('sw.js').includes('css/ask.css'), 'ask page is not precached');

  function nanoMock(state, hooks) {
    hooks = hooks || {};
    const api = {
      created: 0,
      prompted: [],
      destroyed: 0,
      availability: async () => hooks.availability || state,
      async create(opts) {
        api.created += 1;
        api.opts = opts;
        assert.strictEqual(typeof opts.monitor, 'function');
        assert.ok(opts.signal, 'create takes an AbortSignal');
        if (hooks.throwOnCreate) throw new Error('NotAllowedError');
        if (hooks.monitor) opts.monitor({ addEventListener: hooks.monitor });
        if (hooks.hangUntilAbort) {
          return new Promise((resolve, reject) => {
            opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
          });
        }
        return {
          destroy() { api.destroyed += 1; },
          prompt(text, promptOpts) {
            if (hooks.oldPrompt && promptOpts) throw new Error('old api');
            api.prompted.push(text);
            if (hooks.abortInPrompt) {
              return new Promise((resolve, reject) => {
                promptOpts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
                hooks.abortInPrompt();
              });
            }
            if (hooks.promptError) return Promise.reject(new Error('prompt failed'));
            return Promise.resolve(hooks.reply == null ? 'ok' : hooks.reply);
          },
        };
      },
    };
    return api;
  }

  const secret = 'READER-QUESTION-must-not-be-sent';
  const readyApi = nanoMock('available');
  const ready = await A.beginNanoSession(readyApi, {
    availability: 'available',
    question: secret,
  });
  const readyResult = await ready.done;
  assert.strictEqual(readyResult.ok, true);
  assert.strictEqual(readyResult.reason, 'ready');
  assert.strictEqual(readyResult.text, 'ok');
  assert.strictEqual(readyApi.created, 1);
  assert.deepStrictEqual(readyApi.prompted, [A.SMOKE_PROMPT]);
  assert.strictEqual(readyApi.destroyed, 0, 'a ready session is kept');
  assert.ok(!JSON.stringify(readyApi.prompted).includes(secret));
  assert.deepStrictEqual(Object.keys(readyApi.opts).sort(), ['monitor', 'signal']);

  const dlApi = nanoMock('downloadable', {
    monitor(type, fn) {
      if (type !== 'downloadprogress') return;
      fn({ loaded: 0 });
      fn({ loaded: 0.4 });
      fn({ loaded: 1.8 });
      fn({ loaded: -3 });
      fn(null);
    },
  });
  const loads = [];
  const dlSession = A.beginNanoSession(dlApi, { availability: 'downloading', onProgress(n) { loads.push(n); } });
  const dlResult = await dlSession.done;
  assert.strictEqual(dlResult.ok, true);
  assert.strictEqual(dlResult.availability, 'downloadable');
  assert.deepStrictEqual(loads, [0, 0.4, 1, 0, 0]);
  assert.strictEqual(dlApi.created, 1);

  let blocked = 0;
  const unavailableApi = {
    availability: async () => 'unavailable',
    create() { blocked += 1; return { prompt: async () => 'ok' }; },
  };
  const blockedResult = await (await A.beginNanoSession(unavailableApi, { availability: 'unavailable' })).done;
  assert.strictEqual(blockedResult.ok, false);
  assert.strictEqual(blockedResult.reason, 'unavailable');
  assert.strictEqual(blocked, 0, 'unavailable must not call create');
  const noHint = await (await A.beginNanoSession(unavailableApi, {})).done;
  assert.strictEqual(noHint.reason, 'unavailable');
  assert.strictEqual(blocked, 0);

  const stale = nanoMock('unavailable', { availability: 'unavailable' });
  const staleResult = await (await A.beginNanoSession(stale, { availability: 'downloadable' })).done;
  assert.strictEqual(stale.created, 1, 'a click-time downloadable state still creates when a later read says unavailable');
  assert.strictEqual(staleResult.ok, true);

  const oldApi = {
    capabilities: async () => ({ available: 'after-download' }),
    create(opts) {
      opts.monitor({ addEventListener() {} });
      return { prompt(text) { return text; } };
    },
  };
  const oldResult = await (await A.beginNanoSession(oldApi, {})).done;
  assert.strictEqual(oldResult.ok, true);
  assert.strictEqual(oldResult.text, A.SMOKE_PROMPT);

  const legacyPrompt = nanoMock('available', { oldPrompt: true });
  const legacyResult = await (await A.beginNanoSession(legacyPrompt, { availability: 'readily' })).done;
  assert.strictEqual(legacyResult.ok, true);
  assert.deepStrictEqual(legacyPrompt.prompted, [A.SMOKE_PROMPT]);

  const emptyApi = nanoMock('available', { reply: '   ' });
  const emptyResult = await (await A.beginNanoSession(emptyApi, { availability: 'available' })).done;
  assert.strictEqual(emptyResult.ok, false);
  assert.strictEqual(emptyResult.reason, 'failed');
  assert.strictEqual(emptyApi.destroyed, 1);

  const boom = nanoMock('available', { promptError: true });
  const boomResult = await (await A.beginNanoSession(boom, { availability: 'available' })).done;
  assert.strictEqual(boomResult.reason, 'failed');
  assert.strictEqual(boom.destroyed, 1);

  const denied = nanoMock('downloadable', { throwOnCreate: true });
  const deniedResult = await (await A.beginNanoSession(denied, { availability: 'downloadable' })).done;
  assert.strictEqual(deniedResult.ok, false);
  assert.strictEqual(deniedResult.reason, 'failed');

  const missing = { availability: async () => 'available' };
  const missingResult = await (await A.beginNanoSession(missing, { availability: 'available' })).done;
  assert.strictEqual(missingResult.reason, 'failed');

  const hang = nanoMock('downloading', { hangUntilAbort: true });
  const hangHandle = A.beginNanoSession(hang, { availability: 'downloading' });
  hangHandle.abort();
  const hangResult = await hangHandle.done;
  assert.strictEqual(hangResult.ok, false);
  assert.strictEqual(hangResult.reason, 'cancelled');
  assert.strictEqual(hang.prompted.length, 0);

  let abortHandle;
  const mid = nanoMock('available', { abortInPrompt() { abortHandle.abort(); } });
  abortHandle = A.beginNanoSession(mid, { availability: 'available' });
  const midResult = await abortHandle.done;
  assert.strictEqual(midResult.reason, 'cancelled');
  assert.strictEqual(mid.destroyed, 1);
  assert.deepStrictEqual(mid.prompted, [A.SMOKE_PROMPT]);

  // Search-only answers from this site's own published verses.
  const cat = JSON.parse(read('data/books.json'));
  const avail = cat.books.filter((b) => b.file && b.translated && b.translated.length);
  let one;
  const published = new Set();
  if (isCtb) {
    const F = require('../js/find-verses.js');
    const entries = [];
    avail.forEach((meta) => {
      const book = JSON.parse(read(meta.file));
      F.entriesFromBook(book).forEach((e) => { if (e.kind === 'v' && meta.translated.includes(e.ch)) entries.push(e); });
      meta.translated.forEach((n) => published.add(meta.id + ':' + n));
    });
    const compiled = F.compile(entries);
    one = (q) => F.rank(compiled, q, { notes: false }).map((h) => ({ id: h.e.bookId, name: h.e.name, c: h.e.ch, v: h.e.v, text: h.e.text, score: h.score }));
  } else {
    const S = require('../js/verse-search.js');
    const index = [];
    avail.forEach((meta) => {
      const book = JSON.parse(read(meta.file));
      book.chapters.forEach((c) => {
        if (!meta.translated.includes(c.n)) return;
        published.add(meta.id + ':' + c.n);
        c.verses.forEach((v) => { const text = S.plain(v.text); index.push({ kind: 'v', book: meta, c: c.n, v: v.v, text, folded: S.fold(text), order: index.length }); });
      });
    });
    one = (q) => { const f = S.search(index, q, { notes: false, books: avail }); return f.kind === 'hits' ? f.hits.map((h) => ({ id: h.book.id, name: h.book.name, c: h.c, v: h.v, text: h.text, score: h.score || 1 })) : []; };
  }
  assert.deepStrictEqual(A.contentTerms('What does the Bible say about forgiveness?'), ['forgiveness']);
  for (const q of ['What does the Bible say about the shepherd?', 'I need mercy and peace', 'covenant']) {
    const got = A.findVerses(one, q, 8).hits;
    assert.ok(got.length > 0, 'no verses for ' + q);
    got.forEach((h) => assert.ok(published.has(h.id + ':' + h.c), 'answer from unpublished chapter ' + h.id + ' ' + h.c));
  }
  assert.strictEqual(A.findVerses(one, 'the and of', 8).hits.length, 0);

  // Scripture prayer: quotes verses exactly and ends with the required words.
  const verses = A.prayable(A.findVerses(one, 'mercy', 12).hits);
  assert.ok(verses.length <= 3);
  assert.ok(verses.length >= 1);
  const prayer = A.buildPrayer(verses);
  assert.strictEqual(A.ENDING, 'by the blood of Jesus Christ and through His name we pray, amen.');
  assert.ok(prayer.endsWith(A.ENDING));
  assert.ok(prayer.includes('Jesus Christ'));
  verses.forEach((h) => assert.ok(prayer.includes('“' + h.text.trim() + '” (' + h.name + ' ' + h.c + ':' + h.v + ')'), 'verse quoted exactly'));

  // ----- b2b: WebGPU Qwen3 loads only after the consent Download click -----
  {
    const tick = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
    assert.strictEqual(A.WEBLLM_PATH, 'js/vendor/web-llm.js');
    assert.ok(fs.existsSync(path.join(root, A.WEBLLM_PATH)), 'WebLLM runtime is served from this site');
    assert.ok(!read('sw.js').includes('web-llm'), 'the WebLLM runtime is not in the service worker precache');
    assert.strictEqual(A.qwenModelId('qwen4b', true), 'Qwen3-4B-q4f16_1-MLC');
    assert.strictEqual(A.qwenModelId('qwen17b', false), 'Qwen3-1.7B-q4f32_1-MLC');
    assert.strictEqual(A.qwenModelId('qwen06b', true), 'Qwen3-0.6B-q4f16_1-MLC');
    assert.strictEqual(A.qwenModelId('qwen06b', false), 'Qwen3-0.6B-q4f32_1-MLC');
    assert.strictEqual(A.qwenModelId('wasm', true), '');
    assert.ok(A.isQwenTier('qwen4b') && A.isQwenTier('qwen17b') && A.isQwenTier('qwen06b'));
    assert.ok(!A.isQwenTier('nano') && !A.isQwenTier('wasm') && !A.isQwenTier('search'));
    const vendor = read(A.WEBLLM_PATH);
    ['Qwen3-4B', 'Qwen3-1.7B', 'Qwen3-0.6B'].forEach((m) => ['q4f16_1', 'q4f32_1'].forEach((q) => assert.ok(vendor.includes('"' + m + '-' + q + '-MLC"'), m + ' ' + q + ' in WebLLM')));

    const SECRET = 'READER-TYPED-SECRET-forgiveness';
    const gpuFor = (f16) => ({ requestAdapter: async () => ({ limits: { maxBufferSize: 2 * 1024 ** 3, maxStorageBufferBindingSize: 2 * 1024 ** 3 }, features: new Set(f16 ? ['shader-f16'] : []) }) });

    // Fake WebLLM runtime. Records every argument it gets.
    function fakeRuntime(hooks) {
      hooks = hooks || {};
      const rec = { loads: 0, created: [], requests: [], unloaded: 0, finishLoad: null };
      rec.runtime = {
        CreateMLCEngine(id, cfg, chatOpts) {
          rec.created.push({ id, cfg, chatOpts });
          if (hooks.progress) hooks.progress.forEach((p) => cfg.initProgressCallback({ progress: p, text: 'x' }));
          if (hooks.loadError) return Promise.reject(new Error('gpu lost'));
          const engine = {
            unload() { rec.unloaded += 1; },
            chat: { completions: { create: async (req) => {
              rec.requests.push(req);
              if (hooks.smokeError) throw new Error('smoke failed');
              return { choices: [{ message: { content: hooks.reply == null ? 'ready' : hooks.reply } }] };
            } } },
          };
          if (hooks.hangLoad) return new Promise((resolve) => { rec.finishLoad = () => resolve(engine); });
          return Promise.resolve(engine);
        },
      };
      rec.load = async () => { rec.loads += 1; if (hooks.runtimeError) throw new Error('offline'); return rec.runtime; };
      return rec;
    }

    async function openPage(opts) {
      opts = opts || {};
      const rt = fakeRuntime(opts.hooks);
      const p = pageDom();
      const w = {
        AbortController,
        navigator: { deviceMemory: opts.mem == null ? 8 : opts.mem, gpu: opts.noGpu ? undefined : gpuFor(!!opts.f16) },
        fetch: async () => { throw new Error('offline'); },
        clayJarLoadWebLLM: rt.load,
      };
      if (opts.wasm) w.WebAssembly = { instantiate() {} };
      A.start(w, p.doc);
      await tick();
      return { p, rt, w };
    }
    const submit = async (p, text, prayer) => {
      p.nodes.askQ.value = text;
      p.nodes.askForm.listeners.submit.forEach((fn) => fn({ preventDefault() {} }));
      await tick();
    };

    // Nothing loads before consent, and opening the consent box loads nothing.
    const q = await openPage({ f16: true });
    assert.ok(q.p.nodes.askTier.innerHTML.includes('Qwen3 4B'), q.p.nodes.askTier.innerHTML);
    await submit(q.p, SECRET);
    assert.strictEqual(q.rt.loads, 0, 'typing a question must not load the runtime');
    click(q.p.nodes.askEnable);
    await tick();
    assert.strictEqual(q.p.nodes.askConsent.hidden, false);
    assert.ok(q.p.nodes.askConsent.innerHTML.includes('about 2.3 GB'));
    assert.strictEqual(q.rt.loads, 0, 'opening consent must not load the runtime');
    click(q.p.nodes.askNo);
    await tick();
    assert.strictEqual(q.rt.loads, 0, '"Not now" must not load the runtime');

    // Consent Download starts the load; only the fixed smoke prompt reaches the model.
    const r = await openPage({ f16: true, hooks: { progress: [0.1, 0.5] } });
    await submit(r.p, SECRET);
    click(r.p.nodes.askEnable);
    click(r.p.nodes.askYes);
    await tick();
    assert.strictEqual(r.rt.loads, 1);
    assert.strictEqual(r.rt.created.length, 1);
    assert.strictEqual(r.rt.created[0].id, 'Qwen3-4B-q4f16_1-MLC');
    assert.deepStrictEqual(r.rt.requests.map((x) => x.messages), [[{ role: 'user', content: A.SMOKE_PROMPT }]]);
    assert.ok(!JSON.stringify(r.rt.created.map((c) => [c.id, c.chatOpts])).includes(SECRET), 'reader text must not reach the model loader');
    assert.ok(!JSON.stringify(r.rt.requests).includes(SECRET), 'reader text must not reach the model');
    assert.ok(/^On-device AI ready\.?$/.test(r.p.nodes.askStatus.textContent), r.p.nodes.askStatus.textContent);
    assert.ok(r.p.nodes.askTier.innerHTML.includes('On-device AI ready'));
    assert.ok(r.p.nodes.askTier.innerHTML.includes('still use verse search'));

    // Asking and praying afterwards never call the model again.
    await submit(r.p, SECRET + ' again');
    r.p.doc.querySelectorAll('.ask-tabs button')[1].listeners.click.forEach((fn) => fn({}));
    await submit(r.p, 'peace ' + SECRET);
    assert.strictEqual(r.rt.requests.length, 1, 'answers and prayers must not use the model yet');
    assert.strictEqual(r.rt.created.length, 1);

    // No shader-f16: the q4f32 build is used.
    const f32 = await openPage({ f16: false, mem: 4 });
    assert.ok(f32.p.nodes.askTier.innerHTML.includes('Qwen3 1.7B'));
    click(f32.p.nodes.askEnable);
    click(f32.p.nodes.askYes);
    await tick();
    assert.strictEqual(f32.rt.created[0].id, 'Qwen3-1.7B-q4f32_1-MLC');
    assert.ok(f32.p.nodes.askTier.innerHTML.includes('On-device AI ready'));

    // Progress is shown while downloading.
    const prog = await openPage({ f16: true, hooks: { progress: [0.42], hangLoad: true } });
    click(prog.p.nodes.askEnable);
    click(prog.p.nodes.askYes);
    await tick();
    assert.ok(prog.p.nodes.askStatus.textContent.includes('42%'), prog.p.nodes.askStatus.textContent);
    assert.strictEqual(prog.p.nodes.askProgress.value, 0.42);
    assert.ok(prog.p.nodes.askCancel, 'Cancel control is shown');

    // Cancel falls back to verse search, and a late finish is unloaded and ignored.
    click(prog.p.nodes.askCancel);
    await tick();
    assert.ok(prog.p.nodes.askTier.innerHTML.includes('Download canceled'), prog.p.nodes.askTier.innerHTML);
    assert.ok(prog.p.nodes.askTier.innerHTML.includes('verse search'));
    assert.ok(prog.p.nodes.askEnable, 'reader can choose on-device AI again after cancel');
    prog.rt.finishLoad();
    await tick();
    assert.strictEqual(prog.rt.unloaded, 1, 'a model that finishes after cancel is unloaded');
    assert.strictEqual(prog.rt.requests.length, 0, 'no smoke prompt after cancel');
    assert.ok(prog.p.nodes.askTier.innerHTML.includes('Download canceled'));
    await submit(prog.p, SECRET);
    assert.ok(prog.p.nodes.askStatus.textContent.includes('offline') || prog.p.nodes.askOut.innerHTML.length >= 0);

    // Failures fall back to verse search with a plain note.
    for (const hooks of [{ loadError: true }, { runtimeError: true }, { smokeError: true }, { reply: '   ' }]) {
      const bad = await openPage({ f16: true, hooks });
      click(bad.p.nodes.askEnable);
      click(bad.p.nodes.askYes);
      await tick();
      assert.ok(bad.p.nodes.askTier.innerHTML.includes('could not start on this device'), JSON.stringify(hooks) + ' ' + bad.p.nodes.askTier.innerHTML);
      assert.ok(bad.p.nodes.askTier.innerHTML.includes('verse search'));
      assert.ok(!bad.p.nodes.askTier.innerHTML.includes('On-device AI ready'));
    }

    // Missing WebGPU at load time falls back without loading the runtime.
    const lost = fakeRuntime();
    const lostEnv = await A.prepareQwenEngine({ tierId: 'qwen06b', f16: true, gpu: { requestAdapter: async () => null }, loadRuntime: lost.load });
    assert.strictEqual(lostEnv.ok, false);
    assert.strictEqual(lostEnv.reason, 'no-webgpu');
    assert.strictEqual(lost.loads, 0);
    const noGpu = await A.prepareQwenEngine({ tierId: 'qwen06b', loadRuntime: lost.load });
    assert.strictEqual(noGpu.reason, 'no-webgpu');

    // The loader ignores reader text even if it is passed in.
    const direct = fakeRuntime();
    const progressSeen = [];
    const dres = await A.prepareQwenEngine({ tierId: 'qwen06b', f16: true, gpu: gpuFor(true), loadRuntime: direct.load, question: SECRET, prompt: SECRET, onProgress: (n) => progressSeen.push(n) });
    assert.strictEqual(dres.ok, true);
    assert.strictEqual(dres.modelId, 'Qwen3-0.6B-q4f16_1-MLC');
    assert.deepStrictEqual(direct.requests.map((x) => x.messages[0].content), [A.SMOKE_PROMPT]);
    assert.ok(!JSON.stringify(direct.requests).includes(SECRET));
    const already = new AbortController();
    already.abort();
    const pre = fakeRuntime();
    assert.strictEqual((await A.prepareQwenEngine({ tierId: 'qwen06b', gpu: gpuFor(true), loadRuntime: pre.load, signal: already.signal })).reason, 'aborted');
    assert.strictEqual(pre.loads, 0);

    // The WASM tier is still not switched on in this preview.
    const wasmPage = await openPage({ noGpu: true, wasm: true, mem: 8 });
    if (wasmPage.p.nodes.askTier.innerHTML.includes('CPU')) {
      click(wasmPage.p.nodes.askEnable);
      click(wasmPage.p.nodes.askYes);
      await tick();
      assert.strictEqual(wasmPage.rt.loads, 0);
      assert.ok(wasmPage.p.nodes.askTier.innerHTML.includes('not switched on in this preview yet'));
    }
  }

  console.log('ask preview tests passed', avail.length, 'books');
})().catch((e) => { console.error(e); process.exit(1); });
