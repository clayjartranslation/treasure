const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const dubs = require('../js/audio-dubs.js');
const { isDub } = dubs;

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const json = file => JSON.parse(read(file));
const source = read('js/app.js');
function between(first, after) {
  const begin = source.indexOf(first), end = source.indexOf(after, begin);
  assert.ok(begin >= 0 && end > begin, first);
  return source.slice(begin, end);
}
const functions = between('  async function sha12(', '  function nextFor(') +
  between('  function startNarration(', '  const recTimes');

const book = 'genesis', ch = json('data/books/genesis.json').chapters.find(c => c.n === 2);
const base = 'audio/recordings/', voice = 'am_oak';
const meta = json(base + voice + '/genesis/2.json');
const index = json(base + 'index.json');

function harness(outcome) {
  const au = { token: 0, active: true, playing: true, mode: 'rec' };
  let requests = 0;
  const plays = [], speech = [];
  const c = vm.createContext({
    isDub, au, settings: { narr: voice }, narrVoice: () => voice,
    recCache: new Map(), customRecordings: [{ base, origin: 'local', voices: index.voices }],
    LOCAL_REC_VOICES: [voice], pendingLocalIndex: false, pendingRemoteIndex: false,
    REC_FALLBACK: {}, window: { crypto: webcrypto }, crypto: webcrypto, TextEncoder,
    SPEECH: true, updatePlayer() {}, playRec: info => plays.push(info), speakNow: () => speech.push(true),
    fetch: async url => {
      assert.equal(url, base + voice + '/genesis/2.json');
      return outcome(++requests);
    },
  });
  vm.runInContext(functions + '\nthis.recFor = recFor; this.startNarration = startNarration;', c);
  return { ...c, au, plays, speech, requests: () => requests };
}
const ok = { ok: true, json: async () => meta };
async function settled(condition) {
  const end = Date.now() + 3000;
  while (!condition() && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 5));
  assert.ok(condition(), 'recording handoff never settled');
}

// The chapter boundary still honors both the explicit setting and either timer mode.
function boundary({ auto = true, eoc = false, endAt = 0, dub = false, dubNext = false } = {}) {
  const calls = [];
  const location = { hash: '#/read/genesis/1' };
  const au = { token: 1, advancing: false, rec: dub ? {voice: "dub_es_419"} : null };
  const context = vm.createContext({
    isDub, dubs, dubCatalog: dubNext ? {voices: {dub_es_419: {genesis: {2: "aaaa1111bbbb"}}}} : null, au, location, settings: { autoNext: auto }, sl: { eoc, endAt },
    Date: { now: () => 5000 }, nextTarget: () => '#/read/genesis/2',
    sleepReset: () => calls.push('reset'), stopAudio: () => calls.push('stop'),
    sleepFire: () => calls.push('timer'), toast() {}, chainRec: target => calls.push(target),
  });
  vm.runInContext(between('  function finishChapter(', '  function updatePlayer(') + '\nfinishChapter();', context);
  return { hash: location.hash, calls };
}
assert.deepEqual(boundary(), { hash: '#/read/genesis/2', calls: ['#/read/genesis/2'] });
assert.deepEqual(boundary({ auto: false }), { hash: '#/read/genesis/1', calls: ['stop'] });
assert.deepEqual(boundary({ eoc: true }), { hash: '#/read/genesis/1', calls: ['reset', 'stop'] });
assert.deepEqual(boundary({ endAt: 5000 }), { hash: '#/read/genesis/1', calls: ['timer'] });
assert.deepEqual(boundary({ dub: true }), { hash: '#/read/genesis/1', calls: ['stop'] });
assert.deepEqual(boundary({ dub: true, dubNext: true }), { hash: '#/read/genesis/2', calls: ['#/read/genesis/2'] });

(async () => {
  const recovered = harness(n => n === 1 ? { ok: false, status: 503 } : ok);
  // The chapter-one advance prefetch got a temporary 503. Chapter two really is indexed.
  assert.equal(await recovered.recFor(book, ch).promise, null);
  assert.ok(recovered.startNarration({ id: book, ch }));
  await settled(() => recovered.plays.length);
  assert.match(recovered.plays[0].url, /am_oak\/genesis\/2\.mp3$/);
  assert.equal(recovered.requests(), 2);
  assert.equal(recovered.speech.length, 0);

  let release;
  const slow = harness(n => n === 1 ? new Promise(resolve => { release = resolve; }) : ok);
  slow.recFor(book, ch);
  assert.ok(slow.startNarration({ id: book, ch }));
  await settled(() => release);
  release({ ok: false, status: 503 });
  await settled(() => slow.plays.length);
  assert.equal(slow.requests(), 2);
  assert.equal(slow.speech.length, 0);

  let complete;
  const paused = harness(n => n === 1 ? { ok: false, status: 503 } : new Promise(resolve => { complete = resolve; }));
  assert.ok(paused.startNarration({ id: book, ch }));
  await settled(() => complete);
  paused.au.playing = false;
  paused.au.token++;  // pauseAudio/sleepFire invalidates the pending playback request.
  complete(ok);
  await paused.recCache.get(voice + '/genesis/2').promise;
  assert.equal(paused.plays.length, 0);
  assert.equal(paused.speech.length, 0);

  const missing = harness(() => ({ ok: false, status: 404 }));
  assert.equal(await missing.recFor(book, ch).promise, null);
  assert.equal(await missing.recFor(book, ch).promise, null);
  assert.equal(missing.requests(), 1, 'a genuinely missing recording should stay cached');
  console.log('recorded autoplay tests ok');
})().catch(error => { console.error(error); process.exitCode = 1; });
