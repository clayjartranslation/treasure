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

(async () => {
  const html = read('ask.html');
  assert.ok(html.includes('<meta name="robots" content="noindex">'));
  assert.ok(html.includes('AI can make mistakes'));
  assert.ok(html.includes('988 Suicide &amp; Crisis Lifeline'));
  assert.ok(html.includes('data-mode="ask"') && html.includes('data-mode="pray"'));
  const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert.ok(/connect-src 'self';/.test(csp), 'ask page may only connect to this site');
  assert.ok(!/https?:/.test(csp) && !/unsafe-(inline|eval)/.test(csp));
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
  assert.ok(!/XMLHttpRequest|WebSocket|sendBeacon|EventSource|importScripts|import\(/.test(src));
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

  console.log('ask preview tests passed', avail.length, 'books');
})().catch((e) => { console.error(e); process.exit(1); });
