'use strict';
(function (root) {
  const labels = Object.freeze({
    dub_es_419: 'Español latinoamericano · Voz femenina (beta)',
    dub_es_419_m: 'Español latinoamericano · Voz masculina (beta)',
    dub_pt_br: 'Português (Brasil) · Voz feminina (beta)',
    dub_pt_br_m: 'Português (Brasil) · Voz masculina (beta)',
    dub_fr: 'Français · Voix féminine (bêta)',
    dub_fr_m: 'Français · Voix masculine (bêta)'
  });
  const isDub = (voice) => Object.hasOwn(labels, voice);
  const base = 'audio/dubs/';
  const hashOk = (h) => typeof h === 'string' && /^[0-9a-f]{12}$/.test(h);
  function indexed(catalog, voice, book, chapter) {
    if (!isDub(voice) || !/^[a-z0-9-]+$/.test(book) || !Number.isInteger(chapter) || chapter < 1) return '';
    const h = catalog?.voices?.[voice]?.[book]?.[chapter];
    return hashOk(h) ? h : '';
  }
  const available = (catalog, book, chapter) => Object.keys(labels).filter((voice) => indexed(catalog, voice, book, chapter));
  function validate(meta, ch, hash) {
    if (!hashOk(hash) || meta?.h !== hash || meta.format !== 'mp3' ||
      !Number.isFinite(meta.duration) || meta.duration <= 0 || !ch.verses.length ||
      Object.keys(meta.v || {}).length !== ch.verses.length) return false;
    let last = -1;
    return ch.verses.every(({ v }) => {
      const t = meta.v[String(v)];
      if (!Number.isFinite(t) || t < 0 || t <= last || t >= meta.duration) return false;
      last = t; return true;
    });
  }
  const getJSON = async (path, fetchFn) => {
    try { const r = await fetchFn(path, { cache: 'no-cache' }); return r.ok ? await r.json() : null; }
    catch (err) { return null; }
  };
  const loadIndex = (fetchFn) => getJSON(base + 'index.json', fetchFn);
  async function recording(catalog, voice, book, ch, chapterHash, fetchFn) {
    const want = indexed(catalog, voice, book, ch.n);
    if (!want) return null;
    try {
      if (await chapterHash(ch) !== want) return null;
      const path = base + voice + '/' + book + '/' + ch.n;
      const meta = await getJSON(path + '.json', fetchFn);
      return validate(meta, ch, want) ? { url: path + '.mp3', meta, book, ch: ch.n, voice, origin: 'local' } : null;
    } catch (err) { return null; }
  }
  const api = { labels, isDub, indexed, available, validate, loadIndex, recording };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BibleAudioDubs = api;
})(typeof window !== 'undefined' ? window : globalThis);
