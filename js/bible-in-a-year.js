/* Bible in a Year: today's readings (Old Testament, Psalms, Proverbs, New Testament,
   and the extra books) and the whole 365-day plan from data/bible-in-a-year.json. "Today" is the date in
   America/New_York on the reader's clock; ?d=MM-DD shows another day. February 29 uses
   the February 28 portion. Continuous play walks that day's portions in order and
   stops at the last one. No third-party scripts, no tracking. */
(function (factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document !== 'undefined') api.mount();
})(function () {
  'use strict';

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var KINDS = [['ot', 'Old Testament'], ['ps', 'Psalms'], ['pr', 'Proverbs'], ['nt', 'New Testament'], ['ex', 'Extra books']];
  var CJT_REC = 'https://huggingface.co/datasets/pdoggjoe/clay-jar-translation-audio/resolve/main/';
  var CTB_REC = 'https://huggingface.co/datasets/pdoggjoe/clay-jar-treasure-audio/resolve/main/';
  var CTB_LOCAL_REC = 'audio/recordings/';
  var CTB_LOCAL_VOICES = ['am_oak', 'af_mica', 'drama_cast'];
  var REC_FALLBACK = { drama_f: 'af_heart', drama_m: 'am_michael' };
  var BIAY_NARRATION_KEY = 'ctb-biay-narration';
  var NARRATION_LABELS = { drama: 'Dramatized narration (when available)', drama_f: 'Dramatized narration · Female narrator', drama_m: 'Dramatized narration · Male narrator', af_heart: 'Single narration (female) · Legacy recording', am_michael: 'Single narration (male) · Legacy recording', am_oak: 'Single narration (male) · Oak', af_mica: 'Single narration (female) · Mica', drama_cast: 'Dramatized narration · Full cast' };
  var PREFERENCE_LABELS = { drama: 'Dramatized narration (when available)', am_michael: 'Single narration (male) · Oak when available', af_heart: 'Single narration (female) · Mica when available' };
  var sessionNarration = null;
  function normalizeNarration(value) {
    return value === 'af_heart' || value === 'am_michael' ? value : 'drama';
  }
  function narrationChoices(value) {
    var choice = normalizeNarration(value);
    return choice === 'drama' ? ['drama_f', 'drama_m', 'af_heart', 'am_michael'] : [choice];
  }
  function treasureNarrationChoices(value) {
    var choice = normalizeNarration(value);
    if (choice === 'am_michael') return ['am_oak', 'am_michael'];
    if (choice === 'af_heart') return ['af_mica', 'af_heart'];
    return ['drama_cast', 'drama_f', 'drama_m', 'am_oak', 'af_mica', 'af_heart', 'am_michael'];
  }
  function speechPortion(book, seg) {
    if (!book || !seg) return [];
    var ch = (book.chapters || []).find(function (x) { return x.n === seg.ch; });
    if (!ch || !Array.isArray(ch.verses)) return [];
    var start = ch.verses.findIndex(function (v) { return v.v === seg.startV; });
    var end = ch.verses.findIndex(function (v) { return v.v === seg.endV; });
    if (start < 0 || end < start) return [];
    return ch.verses.slice(start, end + 1).map(function (v) {
      var section = (ch.sections || []).find(function (s) {
        return s.kind === 'textual-appendix' && v.v === Math.max(seg.startV, s.start) && v.v <= s.end;
      });
      var cue = section ? section.label + '. ' : '';
      return { v: v.v, text: cue + String(v.text || '').replace(/\{[a-z]+\}/gi, '').replace(/\s+/g, ' ').trim() };
    }).filter(function (v) { return v.text; });
  }
  function readBiayNarration() {
    if (sessionNarration !== null) return sessionNarration;
    try { return normalizeNarration(localStorage.getItem(BIAY_NARRATION_KEY)); }
    catch (e) { return 'drama'; }
  }
  function saveBiayNarration(value) {
    sessionNarration = normalizeNarration(value);
    try { localStorage.setItem(BIAY_NARRATION_KEY, sessionNarration); } catch (e) {}
  }
  var SETTINGS_KEY = { cjt: 'cjt-settings', ctb: 'ctb-settings' };
  var CACHE_VERSION = 'ctb-v115';

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nyToday(now) {
    try {
      var parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now || new Date());
      var o = {};
      parts.forEach(function (p) { o[p.type] = p.value; });
      return { key: o.month + '-' + o.day, year: +o.year };
    } catch (e) {
      var d = now || new Date();
      return { key: String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), year: d.getFullYear() };
    }
  }
  function niceDate(key, year) {
    var m = +key.slice(0, 2), d = +key.slice(3);
    var dt = new Date(Date.UTC(year, m - 1, d, 12));
    var wd = dt.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    return wd + ', ' + MONTHS[m - 1] + ' ' + d;
  }
  function shortDate(key) { return MONTHS[+key.slice(0, 2) - 1].slice(0, 3) + ' ' + (+key.slice(3)); }

  function chapterVerseNumbers(book, ch) {
    if (!book || !Array.isArray(book.chapters)) return [];
    var c = book.chapters.filter(function (x) { return x.n === ch; })[0];
    return c && Array.isArray(c.verses) ? c.verses.map(function (v) { return Number(v.v); }) : [];
  }
  function chapterVerseCount(book, ch) {
    return chapterVerseNumbers(book, ch).length;
  }

  function bookNameOf(book, id) { return (book && book.name) || id; }

  function segmentLabel(book, id, ch, startV, endV, lastV) {
    var name = bookNameOf(book, id);
    if (startV <= 1 && endV >= lastV) return name + ' ' + ch;
    if (startV === endV) return name + ' ' + ch + ':' + startV;
    return name + ' ' + ch + ':' + startV + '–' + endV;
  }

  function expandItem(item, book) {
    var segments = [];
    if (!item) return segments;
    var ch = Number(item.ch) || 1;
    var v = Number(item.v) || 1;
    var remaining = Number(item.verses);
    if (!remaining || remaining < 1) {
      remaining = chapterVerseNumbers(book, ch).filter(function (n) { return n >= v; }).length;
    }
    var guard = 0;
    while (remaining > 0 && guard < 200) {
      guard += 1;
      var nums = chapterVerseNumbers(book, ch);
      var offset = nums.indexOf(v);
      if (!nums.length || offset < 0) break;
      var picked = nums.slice(offset, offset + remaining);
      var take = picked.length;
      var last = nums[nums.length - 1];
      var end = picked[take - 1];
      if (take <= 0) break;
      segments.push({
        book: item.book,
        bookName: bookNameOf(book, item.book),
        ch: ch,
        startV: v,
        endV: end,
        lastV: last,
        verseCount: take,
        fullChapter: offset === 0 && end === last,
        label: segmentLabel(book, item.book, ch, v, end, last),
        portionLabel: item.label || ''
      });
      remaining -= take;
      ch += 1;
      v = 1;
    }
    return segments;
  }

  function kindLabelFor(bookId, catalog) {
    if (bookId === 'psalms') return 'Psalms';
    if (bookId === 'proverbs') return 'Proverbs';
    var books = catalog && catalog.books;
    if (books) {
      for (var i = 0; i < books.length; i++) {
        if (books[i].id === bookId) return books[i].division || '';
      }
    } else if (catalog && catalog[bookId]) {
      var b = catalog[bookId];
      if (typeof b === 'string') return b;
      if (b && b.division) return b.division;
    }
    return '';
  }

  function portionGroups(day, catalog) {
    var groups = [];
    if (!day) return groups;
    KINDS.forEach(function (k) {
      (day[k[0]] || []).forEach(function (item) {
        var label = kindLabelFor(item.book, catalog) || k[1];
        var last = groups[groups.length - 1];
        if (last && last.kind === k[0] && last.kindLabel === label) last.items.push(item);
        else groups.push({ kind: k[0], kindLabel: label, items: [item] });
      });
    });
    return groups;
  }

  function dayPlaylist(day, booksById, catalog) {
    var list = [];
    if (!day) return list;
    KINDS.forEach(function (k) {
      (day[k[0]] || []).forEach(function (item) {
        var segs = expandItem(item, booksById && booksById[item.book]);
        segs.forEach(function (s) {
          s.kind = k[0];
          s.kindLabel = kindLabelFor(s.book, catalog) || k[1];
          list.push(s);
        });
      });
    });
    return list;
  }

  function clipDuration(meta) {
    if (!meta) return null;
    if (meta.d != null && meta.d !== '') return Number(meta.d);
    if (meta.dur != null && meta.dur !== '') return Number(meta.dur);
    if (meta.duration != null && meta.duration !== '') return Number(meta.duration);
    return null;
  }

  function nextVerseNumber(meta, endV) {
    if (meta && Array.isArray(meta.verseNumbers)) {
      for (var i = 0; i < meta.verseNumbers.length; i++) if (meta.verseNumbers[i] > endV) return meta.verseNumbers[i];
      return null;
    }
    return Number(endV) + 1;
  }
  function clipTimes(meta, startV, endV) {
    if (!meta || !meta.v) return null;
    var start = meta.v[String(startV)];
    if (start == null || start === '') return null;
    var end = meta.v[String(nextVerseNumber(meta, endV))];
    if (end == null || end === '') end = clipDuration(meta);
    return { start: Number(start), end: end == null || end === '' || isNaN(Number(end)) ? null : Number(end), timed: true };
  }

  // Full chapters play from the start of the file (including the intro) until
  // the audio element's native "ended" event. Using verse 1 as the start, or
  // the timing file's duration as the end, cuts off the intro and the last
  // words at a chapter or reading transition — especially on iPhone Safari,
  // which also fires "ended" when the src is swapped early.
  function playbackWindow(seg, meta) {
    var clip = meta ? clipTimes(meta, seg.startV, seg.endV) : null;
    var full = !!(seg && seg.fullChapter);
    var usedFull = !full && !clip;
    if (full || usedFull) {
      return { start: 0, end: null, timed: false, usedFullChapter: usedFull };
    }
    // Start a short lead-in before the first verse so a late iOS seek does not
    // clip the first word. Do not reach back into the previous verse's start.
    var start = clip.start;
    var lead = 0.15;
    var prev = meta && meta.v ? meta.v[String(Number(seg.startV) - 1)] : null;
    var floor = 0;
    if (prev != null && prev !== '' && !isNaN(Number(prev))) {
      floor = Number(prev) + Math.max(0.2, (clip.start - Number(prev)) * 0.7);
    }
    start = Math.max(floor, clip.start - lead, 0);
    return { start: seg.startV === 1 ? 0 : start, end: seg.endV === seg.lastV ? null : clip.end, timed: true, usedFullChapter: false };
  }

  function shouldAdvanceAtTime(currentTime, clipEnd, playing) {
    if (!playing || clipEnd == null || clipEnd === '') return false;
    var t = Number(currentTime), end = Number(clipEnd);
    if (isNaN(t) || isNaN(end)) return false;
    // Wait until the next verse's timestamp, not 50ms early, so the last
    // words of this portion are not cut off.
    return t >= end;
  }

  function portionItems(meta, startV, endV) {
    var items = [];
    if (startV <= 1 && meta && meta.intro != null && meta.intro !== '') items.push({ kind: 'intro', v: 0 });
    if (startV <= 1 && meta && meta.title != null && meta.title !== '') items.push({ kind: 'title', v: 0 });
    for (var v = startV; v <= endV; v++) {
      if (!meta || !Array.isArray(meta.verseNumbers) || meta.verseNumbers.indexOf(v) !== -1) items.push({ kind: 'verse', v: v });
    }
    return items;
  }

  // Same mapping the chapter pages use: verse times from meta.v, intro/title from meta.intro / meta.title.
  function recTimes(meta, items) {
    return (items || []).map(function (it) {
      if (it.kind === 'verse') {
        var ts = meta && meta.v && meta.v[String(it.v)];
        return (ts == null || ts === '') ? null : Number(ts);
      }
      var t = meta && meta[it.kind];
      return (t == null || t === '') ? null : Number(t);
    });
  }

  function itemIndexAtTime(times, currentTime) {
    // Follow the recording's actual playhead without anticipating the next verse.
    var t = Number(currentTime), k = -1;
    if (isNaN(t)) return -1;
    for (var i = 0; i < times.length; i++) if (times[i] != null && !isNaN(times[i]) && times[i] <= t) k = i;
    return k;
  }

  function timingsReliable(meta, startV, endV) {
    if (!meta || !meta.v) return false;
    var prev = -Infinity, have = 0, need = 0;
    for (var v = startV; v <= endV; v++) {
      if (Array.isArray(meta.verseNumbers) && meta.verseNumbers.indexOf(v) === -1) continue;
      need += 1;
      var ts = meta.v[String(v)];
      if (ts == null || ts === '' || !Number.isFinite(Number(ts))) continue;
      ts = Number(ts);
      if (ts < 0 || ts <= prev) return false;
      prev = ts;
      have += 1;
    }
    if (!have) return false;
    return have >= need;
  }

  function inClipWindow(currentTime, clipStart, clipEnd) {
    var t = Number(currentTime);
    if (isNaN(t)) return false;
    if (clipStart != null && clipStart !== '' && t < Number(clipStart) - 0.35) return false;
    if (clipEnd != null && clipEnd !== '' && t >= Number(clipEnd)) return false;
    return true;
  }

  // Highlight target at an audio currentTime. Returns null when the playhead is
  // outside this portion (seek not finished, leftover time from the previous
  // chapter) or when the timings are not safe to use.
  function highlightForPlayback(meta, currentTime, startV, endV, opts) {
    opts = opts || {};
    if (opts.usedFullChapter) return null;
    if (!timingsReliable(meta, startV, endV)) return null;
    if (!inClipWindow(currentTime, opts.clipStart, opts.clipEnd)) return null;
    var items = portionItems(meta, startV, endV);
    var times = recTimes(meta, items);
    var k = itemIndexAtTime(times, currentTime);
    if (k < 0) return null;
    return items[k];
  }

  function verseAtTime(meta, time, startV, endV) {
    var hit = highlightForPlayback(meta, time, startV, endV, {
      clipStart: meta && meta.v ? meta.v[String(startV)] : null
    });
    return hit && hit.kind === 'verse' ? hit.v : null;
  }

  function speakingTarget(meta, time, startV, endV) {
    var clipStart = null;
    if (startV <= 1) clipStart = 0;
    else if (meta && meta.v && meta.v[String(startV)] != null) clipStart = meta.v[String(startV)];
    return highlightForPlayback(meta, time, startV, endV, { clipStart: clipStart });
  }

  function portionScripture(book, chNum, startV, endV, opts) {
    opts = opts || {};
    if (!book) return '';
    var ch = (book.chapters || []).filter(function (x) { return x.n === chNum; })[0];
    if (!ch || !Array.isArray(ch.verses)) return '';
    var verses = ch.verses.filter(function (v) { return v.v >= startV && v.v <= endV; });
    if (!verses.length) return '';
    var usedMarks = {};
    function bodyOf(text) {
      return esc(text).replace(/\{([a-z]+)\}/g, function (_, m) {
        usedMarks[m] = true;
        return '<sup class="fn-mark">' + m + '</sup>';
      });
    }
    var paraStarts = (Array.isArray(ch.paras) && ch.paras.length) ? ch.paras.slice() : [ch.verses[0].v];
    if (Array.isArray(ch.omittedVerses) && ch.omittedVerses.length) {
      paraStarts = paraStarts.map(function (position) { return ch.verses[position - 1].v; });
    }
    var ends = paraStarts.concat([ch.verses[ch.verses.length - 1].v + 1]);
    var blocks = [];
    if (startV <= 1 && ch.heading) blocks.push('<h3 class="ch-heading">' + esc(ch.heading) + '</h3>');
    if (startV <= 1 && ch.title) blocks.push('<p class="ch-title">' + bodyOf(ch.title) + '</p>');
    for (var pi = 0; pi < paraStarts.length; pi++) {
      var fromV = paraStarts[pi];
      var toV = ends[pi + 1] - 1;
      var slice = ch.verses.filter(function (v) { return v.v >= fromV && v.v <= toV && v.v >= startV && v.v <= endV; });
      if (!slice.length) continue;
      var poem = slice.some(function (v) { return String(v.text).indexOf('\n') >= 0; });
      var sub = ch.subheads && ch.subheads[fromV] && fromV >= startV ? '<h3 class="ch-sub">' + esc(ch.subheads[fromV]) + '</h3>' : '';
      var html = slice.map(function (v) {
        var body = bodyOf(v.text);
        var isFirst = v.v === 1;
        var sup = '<sup class="vnum' + (isFirst ? ' first' : '') + '">' + v.v + '</sup>';
        if (body.indexOf('\n') >= 0) {
          var lines = body.split('\n').map(function (l, li) {
            return '<span class="pl">' + (li === 0 ? sup : '') + l.trim() + '</span>';
          }).join('');
          return '<span class="verse" id="biay-v' + v.v + '" data-v="' + v.v + '">' + lines + '</span>';
        }
        return '<span class="verse" id="biay-v' + v.v + '" data-v="' + v.v + '">' + sup + body + '</span>';
      }).join(' ');
      var section = (ch.sections || []).find(function (s) {
        return s.kind === 'textual-appendix' && slice[0].v === Math.max(startV, s.start) && slice[0].v <= s.end;
      });
      if (section) sub = '<h3 class="ch-sub">' + esc(section.label) + '</h3>';
      blocks.push(sub + '<p' + (poem ? ' class="poem"' : '') + '>' + html + '</p>');
    }
    var notes = (ch.notes || []).filter(function (n) { return usedMarks[n.m]; });
    if (notes.length) {
      blocks.push('<ol class="biay-fn">' + notes.map(function (n) {
        return '<li><span class="m">' + esc(n.m) + '</span> ' + esc(n.text) + '</li>';
      }).join('') + '</ol>');
    }
    var label = opts.label || ((book.name || '') + ' ' + chNum);
    var head = '<header class="biay-reading-head"><p class="eyebrow">' + esc(opts.kindLabel || 'Reading') + '</p><h3>' + esc(label) + '</h3>';
    if (opts.fellBack) head += '<p class="muted biay-source-note">Text and audio are from the Clay Jar Translation.</p>';
    head += '</header>';
    return head + '<div class="scripture biay-scripture-text">' + blocks.join('') + '</div>';
  }

  function textSource(site, info, seg) {
    // Treasure Bible pages never render a different edition.
    if (site === 'ctb') return 'ctb';
    return 'cjt';
  }

  function mergeBooks(primary, fallback) {
    if (!primary) return fallback;
    if (!fallback) return primary;
    var have = {};
    (primary.chapters || []).forEach(function (c) { have[c.n] = true; });
    var extra = (fallback.chapters || []).filter(function (c) { return !have[c.n]; });
    if (!extra.length) return primary;
    return {
      id: primary.id || fallback.id,
      name: primary.name || fallback.name,
      chapters: (primary.chapters || []).concat(extra)
    };
  }

  function bookNeedsFallback(bk, items) {
    if (!bk) return true;
    for (var i = 0; i < (items || []).length; i++) {
      var segs = expandItem(items[i], bk);
      var got = 0;
      segs.forEach(function (sg) { got += sg.verseCount; });
      var want = Number(items[i].verses) || 0;
      if (!segs.length || (want > 0 && got < want)) return true;
    }
    return false;
  }

  function readSettings(site) {
    try {
      var raw = JSON.parse(localStorage.getItem(SETTINGS_KEY[site] || 'cjt-settings') || '{}');
      raw = raw && typeof raw === 'object' ? raw : {};
      if (site === 'ctb') raw.biayNarr = readBiayNarration();
      return raw;
    } catch (e) { return site === 'ctb' ? { biayNarr: readBiayNarration() } : {}; }
  }

  function chosenVoice(settings, recIndex) {
    var c = settings && settings.narr;
    if (c === 'device') return '';
    if (c && recIndex && recIndex.voices && recIndex.voices[c]) return c;
    if (recIndex && recIndex.voices && recIndex.voices.af_heart) return 'af_heart';
    if (recIndex && recIndex.voices && recIndex.voices.am_michael) return 'am_michael';
    return c || '';
  }

  function indexHas(recIndex, voice, bookId, ch) {
    return !!(recIndex && recIndex.voices && recIndex.voices[voice] && recIndex.voices[voice][bookId] && recIndex.voices[voice][bookId][String(ch)]);
  }

  function wantedHash(recIndex, voice, bookId, ch) {
    return indexHas(recIndex, voice, bookId, ch) ? recIndex.voices[voice][bookId][String(ch)] : '';
  }

  async function sha12(str) {
    var d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return Array.from(new Uint8Array(d)).slice(0, 6).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }

  function chapterHashText(ch) {
    return ch.verses.map(function (v) { return v.text; }).join('\n') + (ch.title ? '\n' + ch.title : '');
  }

  function mount() {
    var main = typeof document !== 'undefined' ? document.getElementById('biay') : null;
    if (!main) return;
    var site = main.getAttribute('data-site') || 'cjt';
    var bookCache = {};
    var recIndexes = {};
    var audioCache = {};
    var player = {
      list: [],
      i: 0,
      playing: false,
      token: 0,
      clipEnd: null,
      usedFullChapter: false,
      skipped: [],
      fallbackNotes: [],
      audio: null,
      advancing: false,
      meta: null,
      canHighlight: false,
      seekPending: false,
      seekDeadline: 0,
      seekIssuedAt: 0,
      times: [],
      renderedToken: null,
      retry: false,
      speaking: null
    };

    function recBase(which) { return which === 'local' ? CTB_LOCAL_REC : which === 'ctb' ? CTB_REC : CJT_REC; }
    function bookUrl(which, id) {
      if (site === 'ctb' && which !== 'ctb') throw new Error('Treasure Bible edition only');
      return 'data/books/' + id + '.json';
    }

    function loadBook(which, id) {
      var key = which + ':' + id;
      if (bookCache[key]) return bookCache[key];
      bookCache[key] = fetch(bookUrl(which, id)).then(function (r) {
        if (!r.ok) throw new Error('book');
        return r.json();
      }).catch(function () { return null; });
      return bookCache[key];
    }

    function loadIndex(which) {
      if (recIndexes[which] && recIndexes[which].then) return recIndexes[which];
      recIndexes[which] = fetch(recBase(which) + 'index.json', { cache: 'no-cache' }).then(function (r) {
        return r.ok ? r.json() : null;
      }).catch(function () { return null; });
      return recIndexes[which];
    }

    async function resolveOne(seg, which, voice) {
      if (!voice || !window.crypto || !crypto.subtle) return null;
      var local = which === 'ctb' && CTB_LOCAL_VOICES.indexOf(voice) >= 0;
      var recordingSource = local ? 'local' : which;
      var idx = await loadIndex(recordingSource);
      var v = voice;
      if (site !== 'ctb' && !indexHas(idx, v, seg.book, seg.ch) && REC_FALLBACK[v]) v = REC_FALLBACK[v];
      var want = wantedHash(idx, v, seg.book, seg.ch);
      if (!want) return null;
      var book = await loadBook(which, seg.book);
      if (!book) return null;
      var ch = (book.chapters || []).filter(function (x) { return x.n === seg.ch; })[0];
      if (!ch) return null;
      var h = await sha12(chapterHashText(ch));
      if (h !== want) return null;
      var base = recBase(recordingSource) + v + '/' + seg.book + '/' + seg.ch;
      var res = await fetch(base + '.json', { cache: 'no-cache' });
      if (!res.ok) return null;
      var meta = await res.json();
      if (meta.h !== want) return null;
      meta.verseNumbers = ch.verses.map(function (v) { return Number(v.v); });
      var lastV = meta.verseNumbers[meta.verseNumbers.length - 1];
      if (local && (!timingsReliable(meta, meta.verseNumbers[0], lastV)
          || typeof meta.duration !== 'number' || !Number.isFinite(meta.duration)
          || meta.duration <= Number(meta.v[String(lastV)]))) return null;
      if (meta.verseNumbers.indexOf(seg.startV) < 0 || meta.verseNumbers.indexOf(seg.endV) < 0) return null;
      var nextV = nextVerseNumber(meta, seg.endV);
      var actualSeg = Object.assign({}, seg, { lastV: lastV, fullChapter: seg.startV === 1 && seg.endV === lastV });
      var win = playbackWindow(actualSeg, meta);
      // Never guess the end of a partial recording without a valid boundary.
      if (!actualSeg.fullChapter && (!timingsReliable(meta, seg.startV, seg.endV) ||
          (seg.endV < lastV && (!meta.v || meta.v[String(nextV)] == null || meta.v[String(nextV)] === '' || !Number.isFinite(Number(meta.v[String(nextV)])) ||
           Number(meta.v[String(nextV)]) <= Number(meta.v[String(seg.endV)]))))) return null;
      return {
        url: base + (local ? '.mp3?v=' : '.opus?v=') + await sha12(JSON.stringify(meta)),
        meta: meta,
        voice: v,
        source: which,
        start: win.start,
        end: win.end,
        timed: win.timed,
        usedFullChapter: win.usedFullChapter,
        label: seg.label
      };
    }

    async function resolveAudio(seg, settings) {
      var choice = site === 'ctb' ? normalizeNarration(settings && settings.biayNarr) : ((settings && settings.narr) || '');
      var key = [site, seg.book, seg.ch, seg.startV, seg.endV, choice].join(':');
      if (audioCache[key]) return audioCache[key];
      var p = (async function () {
        if (site === 'ctb') {
          if (!seg.ctbPublished) return null;
          var voices = treasureNarrationChoices(choice);
          for (var n = 0; n < voices.length; n++) {
            var info = null;
            try { info = await resolveOne(seg, 'ctb', voices[n]); } catch (e) {}
            if (info) {
              info.narrationLabel = NARRATION_LABELS[info.voice];
              info.narrationFallback = choice === 'drama' && !/^drama_/.test(info.voice);
              return info;
            }
          }
          return null;
        }
        var idx = await loadIndex('cjt');
        return resolveOne(seg, 'cjt', chosenVoice(settings, idx));
      })();
      audioCache[key] = p;
      // Failed lookups can be retried after a new recording is published.
      p.then(function (info) { if (!info && audioCache[key] === p) delete audioCache[key]; },
        function () { if (audioCache[key] === p) delete audioCache[key]; });
      return p;
    }

    function setMediaSession(seg) {
      if (!('mediaSession' in navigator)) return;
      try {
        var ms = navigator.mediaSession;
        var title = (seg && (seg.label || (seg.bookName + ' ' + seg.ch))) || 'Bible in a Year';
        var artist = site === 'ctb' ? 'Clay Jar Treasure Bible' : 'Clay Jar Translation';
        ms.metadata = new MediaMetadata({
          title: title,
          artist: artist,
          album: 'Bible in a Year',
          artwork: [{ src: new URL('icons/icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }]
        });
        ms.playbackState = player.playing ? 'playing' : 'paused';
        ms.setActionHandler('play', function () { resumePlay(); });
        ms.setActionHandler('pause', function () { pausePlay(); });
        ms.setActionHandler('previoustrack', function () { skip(-1); });
        ms.setActionHandler('nexttrack', function () { skip(1); });
        ms.setActionHandler('stop', function () { stopPlay(); });
      } catch (e) {}
    }

    function nowEl() { return document.getElementById('biayNow'); }
    function noteEl() { return document.getElementById('biayNote'); }
    function barEl() { return document.getElementById('biayPlayerBar'); }
    function toggleBtn() { return document.getElementById('biayToggle'); }
    function scriptureEl() { return document.getElementById('biayScripture'); }

    function setPlayerChrome(on) {
      var bar = barEl();
      if (bar) bar.hidden = !on;
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.toggle('biay-has-player', !!on);
      }
    }

    function clearSpeaking() {
      var root = scriptureEl();
      if (!root) return;
      Array.prototype.forEach.call(root.querySelectorAll('.speaking'), function (x) { x.classList.remove('speaking'); });
    }

    function markSpeaking() {
      var root = scriptureEl();
      if (!root) return;
      clearSpeaking();
      if (!player.canHighlight || player.advancing || player.seekPending || player.renderedToken !== player.token) return;
      var seg = player.list[player.i];
      var audio = player.audio;
      if (!seg || !audio || audio.seeking || audio.readyState < 1) return;
      var target = highlightForPlayback(player.meta, audio.currentTime, seg.startV, seg.endV, {
        clipStart: player.clipStart,
        clipEnd: player.clipEnd,
        usedFullChapter: !!player.clipUsedFull
      });
      if (!target) return;
      var el = target.kind === 'title' ? root.querySelector('.ch-title') : target.kind === 'intro' ? root.querySelector('.biay-reading-head h3') : root.querySelector('#biay-v' + target.v);
      if (!el) return;
      el.classList.add('speaking');
      var bar = barEl();
      var header = document.querySelector('header.bar');
      var top = ((header && header.getBoundingClientRect().bottom) || 70) + 8;
      var bottom = (bar && !bar.hidden ? bar.getBoundingClientRect().top : window.innerHeight) - 8;
      var r = el.getBoundingClientRect();
      if (r.top < top || r.bottom > bottom) {
        var reduce = false;
        try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
        el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
      }
    }

    function renderPortion(seg, info, tok) {
      var pane = scriptureEl();
      if (!pane || !seg) return Promise.resolve();
      var which = textSource(site, info, seg);
      return loadBook(which, seg.book).then(function (book) {
        if (tok !== player.token) return { stale: true };
        return book;
      }).then(function (book) {
        if (tok !== player.token || (book && book.stale)) return;
        var html = portionScripture(book, seg.ch, seg.startV, seg.endV, {
          label: seg.label,
          kindLabel: seg.kindLabel
        });
        pane.innerHTML = html || '<p class="muted">The text for this portion could not be loaded.</p>';
        pane.hidden = false;
        player.renderedToken = tok;
        markSpeaking();
      });
    }

    function updateUi() {
      var bar = barEl();
      if (bar && player.list.length === 0) bar.hidden = true;
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.toggle('biay-has-player', !!(bar && !bar.hidden));
      }
      var seg = player.list[player.i];
      var now = nowEl();
      if (now) {
        if (!seg) now.textContent = '';
        else now.textContent = (seg.kindLabel ? seg.kindLabel + ': ' : '') + seg.label + (player.playing ? '' : ' (paused)');
      }
      var tb = toggleBtn();
      if (tb) {
        tb.textContent = player.playing ? 'Pause' : 'Play';
        tb.setAttribute('aria-label', player.playing ? 'Pause' : 'Play');
      }
      var note = noteEl();
      if (note) {
        var bits = [];
        if (player.usedFullChapter) bits.push('A verse range in this day’s readings has no verse timings, so the full chapter is playing.');
        if (player.fallbackNotes.length) bits.push(player.fallbackNotes[player.fallbackNotes.length - 1]);
        if (player.skipped.length && !player.playing && player.i >= player.list.length) bits.push('Skipped ' + player.skipped.join(', ') + ' (no matching recording or verse timings).');
        note.textContent = bits.join(' ');
      }
      if (seg) setMediaSession(seg);
    }

    function stopClock() {
      if (player.clock) {
        clearInterval(player.clock);
        player.clock = null;
      }
    }

    function syncPlaybackStart(a) {
      if (!player.seekPending) return true;
      if (a.readyState < 1) return false;
      var tolerance = player.seekIssuedAt ? 0.5 : 0.12;
      if (!a.seeking && Math.abs(a.currentTime - player.clipStart) <= tolerance) {
        player.seekPending = false;
        return true;
      }
      var now = Date.now();
      if (!player.advancing && !player.seekDeadline) player.seekDeadline = now + 2000;
      if (player.seekDeadline && now >= player.seekDeadline) {
        playbackFailed('Audio could not reach the start of this reading.');
      } else if (!a.seeking && now - player.seekIssuedAt >= 250) {
        player.seekIssuedAt = now;
        try { a.currentTime = player.clipStart; } catch (e) {}
      }
      return false;
    }

    // Never advance with the previous source's playhead or during a seek.
    function updatePlayback() {
      if (expireSleep()) return;
      var a = player.audio;
      if (!player.playing || !a || player.advancing || a.readyState < 1 || a.paused) return;
      if (!syncPlaybackStart(a) || a.seeking) return;
      if (shouldAdvanceAtTime(a.currentTime, player.clipEnd, true)) {
        advance(1, false);
        return;
      }
      markSpeaking();
    }

    function startClock() {
      stopClock();
      player.clock = setInterval(updatePlayback, 50);
    }

    function cancelSpeech() {
      if (!player.speaking) return;
      var speaking = player.speaking;
      player.speaking = null;
      speaking.onstart = speaking.onend = speaking.onerror = null;
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }

    async function playDevicePortion(seg, tok, settings) {
      if (site !== 'ctb' || !seg.ctbPublished || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return false;
      var book = await loadBook('ctb', seg.book);
      if (tok !== player.token) return true;
      var verses = speechPortion(book, seg);
      if (!verses.length) return false;
      player.canHighlight = false;
      await renderPortion(seg, { source: 'ctb' }, tok);
      if (tok !== player.token) return true;
      player.advancing = false;
      player.seekPending = false;
      player.fallbackNotes = ['No matching recording yet. Reading the Treasure Bible with your device voice.'];
      updateUi();
      function next(offset) {
        if (tok !== player.token || !player.playing || expireSleep()) return;
        if (offset >= verses.length) {
          player.speaking = null;
          advance(1, false);
          return;
        }
        var verse = verses[offset];
        var u = new window.SpeechSynthesisUtterance(verse.text);
        u.lang = 'en-US';
        u.rate = Math.min(2, Math.max(.5, Number(settings.rate) || 1));
        player.speaking = u;
        u.onstart = function () {
          if (tok !== player.token || player.speaking !== u) return;
          clearSpeaking();
          var element = document.getElementById('biay-v' + verse.v);
          if (element) element.classList.add('speaking');
        };
        u.onend = function () { if (tok === player.token && player.speaking === u) next(offset + 1); };
        u.onerror = function () { if (tok === player.token && player.speaking === u) playbackFailed('Device narration was interrupted.'); };
        try { window.speechSynthesis.speak(u); }
        catch (e) { playbackFailed('Device narration could not start.'); }
      }
      next(0);
      return true;
    }

    function playbackFailed(message) {
      player.token += 1;
      cancelSpeech();
      player.playing = false;
      player.advancing = false;
      player.seekPending = false;
      player.retry = true;
      stopClock();
      try { player.audio.pause(); } catch (e) {}
      clearSpeaking();
      updateUi();
      var note = noteEl();
      if (note) note.textContent = message + ' Tap Play to retry this reading.';
    }

    function ensureAudio() {
      if (player.audio) return player.audio;
      var a = document.getElementById('biayAudio');
      if (!a) {
        a = document.createElement('audio');
        a.id = 'biayAudio';
        a.setAttribute('playsinline', '');
        a.setAttribute('preload', 'auto');
        a.hidden = true;
        var host = document.getElementById('biayPlayer') || main;
        host.appendChild(a);
      }
      a.addEventListener('ended', function () {
        // Ignore ended that fires when we swap src, or a stale ended from the
        // previous file after the token has moved on.
        if (!player.playing || player.advancing) return;
        if (String(a.getAttribute('data-play-token') || '') !== String(player.token) || !a.ended || a.seeking || player.seekPending) return;
        advance(1, false);
      });
      a.addEventListener('timeupdate', updatePlayback);
      a.addEventListener('seeked', updatePlayback);
      a.addEventListener('error', function () {
        if (!player.playing || !a.error ||
            String(a.getAttribute('data-play-token') || '') !== String(player.token)) return;
        playbackFailed('Audio was interrupted.');
      });
      player.audio = a;
      return a;
    }

    async function playIndex(i, fromStart) {
      var tok = ++player.token;
      cancelSpeech();
      player.advancing = true;
      player.playing = true;
      player.retry = false;
      player.renderedToken = null;
      stopClock();
      clearSpeaking();
      if (player.audio) player.audio.pause();
      var settings = readSettings(site);
      var list = player.list;
      while (i >= 0 && i < list.length) {
        var seg = list[i];
        player.i = i;
        updateUi();
        var info = null;
        try { info = await resolveAudio(seg, settings); } catch (e) { info = null; }
        if (tok !== player.token || expireSleep()) return;
        if (info) {
          player.i = i;
          if (info.usedFullChapter) player.usedFullChapter = true;
          player.fallbackNotes = [];
          if (info.narrationLabel) {
            player.fallbackNotes.push(info.narrationFallback ?
              'No matching dramatized recording for this passage yet. Playing the Treasure Bible with the ' + info.narrationLabel.toLowerCase() + '.' :
              'Treasure Bible · ' + info.narrationLabel + '.');
          }
          var audio = ensureAudio();
          var start = fromStart === false ? (audio.currentTime || info.start || 0) : (info.start || 0);
          if (fromStart !== false) start = info.start || 0;
          player.meta = info.meta || null;
          player.clipStart = start;
          player.clipEnd = info.end;
          player.clipUsedFull = !!info.usedFullChapter;
          player.canHighlight = timingsReliable(player.meta, seg.startV, seg.endV) && !info.usedFullChapter;
          player.times = recTimes(player.meta, portionItems(player.meta, seg.startV, seg.endV));
          player.seekPending = true;
          player.seekDeadline = 0;
          player.seekIssuedAt = 0;
          var sameSrc = !audio.error && audio.getAttribute('data-src') === info.url;
          if (!sameSrc) {
            try { audio.pause(); } catch (e) {}
            audio.src = info.url;
            audio.setAttribute('data-src', info.url);
            // Do not call audio.load() here: on iPhone Safari it can drop the
            // start of the next file when the playlist advances.
          }
          audio.setAttribute('data-play-token', String(tok));
          audio.playbackRate = Number(settings.rate) || 1;
          var prepareStart = function () {
            if (tok === player.token) syncPlaybackStart(audio);
          };
          var onPlaying = function () {
            if (tok !== player.token) return;
            player.advancing = false;
            updatePlayback();
          };
          if (audio.readyState >= 1) prepareStart();
          else audio.addEventListener('loadedmetadata', prepareStart, { once: true });
          audio.addEventListener('playing', onPlaying, { once: true });
          player.playing = true;
          updateUi();
          startClock();
          renderPortion(seg, info, tok).then(function () { if (tok === player.token) markSpeaking(); });
          var pr = audio.play();
          if (pr && pr.then) {
            pr.then(onPlaying).catch(function (err) {
              if (err && err.name === 'AbortError') return;
              if (tok !== player.token) return;
              playbackFailed('Audio could not start.');
            });
          }
          prefetch(i + 1, settings);
          return;
        }
        if (await playDevicePortion(seg, tok, settings)) return;
        if (tok !== player.token) return;
        player.skipped.push(seg.label);
        i += 1;
        fromStart = true;
      }
      player.i = Math.max(0, list.length - 1);
      player.playing = false;
      player.advancing = false;
      stopClock();
      try { ensureAudio().pause(); } catch (e) {}
      if ('mediaSession' in navigator) { try { navigator.mediaSession.playbackState = 'none'; } catch (e) {} }
      var note = noteEl();
      clearSleep();
      var endMsg = 'End of today’s readings.';
      if (player.skipped.length) endMsg += ' Skipped ' + player.skipped.join(', ') + ' (no recording yet).';
      if (note) note.textContent = endMsg;
      var now = nowEl();
      if (now && !player.playing) now.textContent = 'End of today’s readings';
      var tb = toggleBtn();
      if (tb) { tb.textContent = 'Play'; tb.setAttribute('aria-label', 'Play'); }
      clearSpeaking();
    }

    function prefetch(i, settings) {
      var seg = player.list[i];
      if (!seg) return;
      resolveAudio(seg, settings).catch(function () {});
    }

    function advance(dir, manual) {
      if (expireSleep() || (player.advancing && !manual)) return;
      var next = player.i + (dir || 1);
      player.advancing = true;
      try { ensureAudio().pause(); } catch (e) {}
      if (next < 0) {
        var audio = ensureAudio();
        try { audio.currentTime = 0; } catch (e) {}
        player.i = 0;
        player.advancing = false;
        updateUi();
        return;
      }
      if (next >= player.list.length) {
        clearSleep();
        player.token += 1;
        cancelSpeech();
        player.playing = false;
        player.advancing = false;
        player.clipEnd = null;
        stopClock();
        try { ensureAudio().pause(); } catch (e) {}
        if ('mediaSession' in navigator) { try { navigator.mediaSession.playbackState = 'none'; } catch (e) {} }
        var now = nowEl();
        if (now) now.textContent = 'End of today’s readings';
        var note = noteEl();
        if (note) note.textContent = 'End of today’s readings.' + (player.skipped.length ? ' Skipped ' + player.skipped.join(', ') + ' (no matching recording or verse timings).' : '');
        var tb = toggleBtn();
        if (tb) { tb.textContent = 'Play'; tb.setAttribute('aria-label', 'Play'); }
        clearSpeaking();
        return;
      }
      playIndex(next, true);
    }

    function pausePlay() {
      if (player.speaking || player.advancing || player.seekPending) {
        player.token += 1;
        player.advancing = false;
        player.seekPending = false;
        player.retry = true;
      }
      player.playing = false;
      cancelSpeech();
      stopClock();
      try { ensureAudio().pause(); } catch (e) {}
      if ('mediaSession' in navigator) { try { navigator.mediaSession.playbackState = 'paused'; } catch (e) {} }
      updateUi();
    }

    function resumePlay() {
      if (!player.list.length || expireSleep()) return;
      var audio = ensureAudio();
      if (player.retry || audio.error) { playIndex(player.i, true); return; }
      if (audio.getAttribute('data-src')) {
        player.playing = true;
        updateUi();
        startClock();
        var tok = player.token;
        var pr = audio.play();
        if (pr && pr.catch) pr.catch(function (err) { if (tok === player.token && player.playing && (!err || err.name !== 'AbortError')) playbackFailed('Audio could not resume.'); });
        return;
      }
      playIndex(player.i, false);
    }

    function stopPlay() {
      player.retry = true;
      player.token += 1;
      cancelSpeech();
      player.playing = false;
      player.advancing = false;
      player.clipEnd = null;
      player.seekPending = false;
      stopClock();
      try { ensureAudio().pause(); } catch (e) {}
      if ('mediaSession' in navigator) { try { navigator.mediaSession.playbackState = 'none'; } catch (e) {} }
      clearSpeaking();
      updateUi();
    }

    function skip(dir) {
      var audio = ensureAudio();
      if (dir < 0 && !player.speaking && audio.currentTime > (player.clipStart || 0) + 2.5) {
        try { audio.currentTime = player.clipStart || 0; } catch (e) {}
        return;
      }
      advance(dir, true);
    }


    function startFrom(kind) {
      var list = player.list;
      var i = 0;
      if (kind) {
        var found = -1;
        for (var k = 0; k < list.length; k++) if (list[k].kind === kind) { found = k; break; }
        if (found >= 0) i = found;
      }
      player.skipped = [];
      player.fallbackNotes = [];
      player.usedFullChapter = false;
      setPlayerChrome(true);
      playIndex(i, true);
    }

    // The timer follows wall-clock time across recorded and device-voice portions.
    // Loading the page or starting a timer never starts playback.
    var sleepDeadline = 0, sleepWake = null;
    function setSleepStatus(text) {
      var status = document.getElementById('biaySleepStatus');
      var cancel = document.getElementById('biaySleepCancel');
      if (status) status.textContent = text;
      if (cancel) cancel.hidden = !sleepDeadline;
    }
    function clearSleep(text) {
      if (sleepWake !== null) clearTimeout(sleepWake);
      sleepWake = null;
      sleepDeadline = 0;
      setSleepStatus(text || 'Sleep timer is off.');
    }
    function expireSleep() {
      if (!sleepDeadline || Date.now() < sleepDeadline) return false;
      var wasPlaying = player.playing || player.advancing;
      clearSleep('Sleep timer ended.');
      if (wasPlaying) {
        pausePlay();
        var note = noteEl();
        if (note) note.textContent = 'Sleep timer ended. Playback paused.';
      }
      return wasPlaying;
    }
    function scheduleSleep() {
      sleepWake = null;
      if (!sleepDeadline || expireSleep() || !sleepDeadline) return;
      sleepWake = setTimeout(scheduleSleep, Math.max(1, sleepDeadline - Date.now()));
    }
    function attachSleepSettings() {
      var select = document.getElementById('biaySleep');
      var input = document.getElementById('biaySleepMinutes');
      var custom = document.getElementById('biaySleepCustom');
      var start = document.getElementById('biaySleepStart');
      var cancel = document.getElementById('biaySleepCancel');
      if (!select || !input || !custom || !start || !cancel) return;
      function choose() {
        var raw = String(select.value === 'custom' ? input.value : select.value).trim();
        var minutes = /^\d+$/.test(raw) ? Number(raw) : NaN;
        if (!Number.isInteger(minutes) || minutes < 1 || minutes > 600) {
          setSleepStatus('Enter a whole number of minutes from 1 to 600.' + (sleepDeadline ? ' The current timer is still active.' : ''));
          return;
        }
        clearSleep();
        sleepDeadline = Date.now() + minutes * 60000;
        setSleepStatus('Sleep timer set for ' + minutes + ' minute' + (minutes === 1 ? '' : 's') + '.');
        scheduleSleep();
      }
      select.addEventListener('change', function () {
        custom.hidden = select.value !== 'custom';
      });
      input.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') { event.preventDefault(); choose(); }
      });
      start.addEventListener('click', choose);
      cancel.addEventListener('click', function () { clearSleep('Sleep timer cancelled.'); });
    }

    function attachNarrationSettings() {
      if (site !== 'ctb') return;
      var button = document.getElementById('biaySettingsBtn');
      var panel = document.getElementById('biaySettings');
      var select = document.getElementById('biayNarration');
      var done = document.getElementById('biaySettingsDone');
      if (!button || !panel || !select || !done) return;
      attachSleepSettings();
      function setOpen(open) {
        panel.hidden = !open;
        button.setAttribute('aria-expanded', String(open));
        if (open) select.focus();
        else button.focus();
      }
      select.value = readBiayNarration();
      button.disabled = false;
      button.addEventListener('click', function () { setOpen(panel.hidden); });
      done.addEventListener('click', function () { setOpen(false); });
      panel.addEventListener('keydown', function (event) { if (event.key === 'Escape') setOpen(false); });
      select.addEventListener('change', function () {
        saveBiayNarration(select.value);
        var wasPlaying = player.playing;
        var hasStarted = player.speaking || (player.audio && (player.audio.getAttribute('data-src') || player.advancing));
        player.fallbackNotes = [];
        if (hasStarted) {
          // A new narrator has different verse timings: restart this portion, never reuse its old playhead.
          if (wasPlaying) playIndex(player.i, true);
          else { stopPlay(); player.retry = true; }
        }
        var hint = document.getElementById('biayNarrationSelected');
        if (hint) hint.textContent = 'Narration: ' + PREFERENCE_LABELS[readBiayNarration()];
      });
    }

    function attachPlayer(playlist) {
      player.list = playlist;
      player.i = 0;
      ensureAudio();
      if (document.addEventListener) document.addEventListener('visibilitychange', expireSleep);
      if (window.addEventListener) window.addEventListener('pagehide', function () {
        clearSleep();
        player.token += 1;
        stopClock();
        cancelSpeech();
        if (player.audio) player.audio.pause();
      });
      var playDay = document.getElementById('biayPlayDay');
      if (playDay) {
        playDay.disabled = !playlist.length;
        playDay.addEventListener('click', function () { startFrom(null); });
      }
      var toggle = document.getElementById('biayToggle');
      if (toggle) toggle.addEventListener('click', function () { if (player.playing) pausePlay(); else resumePlay(); });
      var prev = document.getElementById('biayPrev');
      if (prev) prev.addEventListener('click', function () { skip(-1); });
      var next = document.getElementById('biayNext');
      if (next) next.addEventListener('click', function () { skip(1); });
      var stop = document.getElementById('biayStop');
      if (stop) stop.addEventListener('click', function () { clearSleep(); stopPlay(); });
      Array.prototype.forEach.call(document.querySelectorAll('[data-biay-play]'), function (btn) {
        btn.addEventListener('click', function () { startFrom(btn.getAttribute('data-biay-play')); });
      });
    }

    function playerMarkup() {
      return '<div class="biay-player" id="biayPlayer">' +
        '<audio id="biayAudio" preload="auto" playsinline hidden></audio>' +
        '<button type="button" class="btn primary" id="biayPlayDay">Play all today’s readings</button>' +
        '<p class="muted" id="biayPlayHint">Tap Play to hear today’s passages in order. Where no matching recording is available, your device voice reads the published Treasure Bible text.</p>' +
        (site === 'ctb' ? '<p class="muted" id="biayNarrationSelected">Narration: ' + esc(PREFERENCE_LABELS[readBiayNarration()]) + '</p>' : '') +
        '<p class="muted" id="biayPlayerVersion">Player ' + CACHE_VERSION + '</p>' +
        '<div class="biay-scripture" id="biayScripture" hidden></div>' +
        '<div class="biay-player-bar" id="biayPlayerBar" hidden>' +
        '<p class="player-now" id="biayNow" aria-live="polite"></p>' +
        '<div class="biay-player-btns">' +
        '<button type="button" class="btn" id="biayPrev">Previous</button>' +
        '<button type="button" class="btn primary" id="biayToggle" aria-label="Pause">Pause</button>' +
        '<button type="button" class="btn" id="biayNext">Next</button>' +
        '<button type="button" class="btn" id="biayStop">Stop</button>' +
        '</div>' +
        '<p class="muted" id="biayNote"></p>' +
        '</div></div>';
    }

    Promise.all([
      fetch('data/bible-in-a-year.json').then(function (r) { if (!r.ok) throw new Error('plan'); return r.json(); }),
      fetch('data/books.json').then(function (r) { if (!r.ok) throw new Error('books'); return r.json(); })
    ]).then(function (res) {
      var plan = res[0], cat = res[1];
      var done = {};
      var needed = {};
      cat.books.forEach(function (b) { done[b.id] = {}; (b.translated || []).forEach(function (c) { done[b.id][c] = true; }); });
      var byKey = {};
      plan.days.forEach(function (d) { byKey[d.date] = d; });
      function link(p) {
        var path = '#/read/' + encodeURIComponent(p.book) + '/' + p.ch + (p.v > 1 ? '/' + p.v : '');
        if (site === 'ctb' && !(done[p.book] && done[p.book][p.ch])) {
          return esc(p.label) + ' <small class="muted">(Treasure Bible translation not yet available)</small>';
        }
        return '<a href="./' + path + '">' + esc(p.label) + '</a>';
      }
      function portion(day, k) { return day[k].map(link).join('; '); }
      var now = nyToday();
      var q = new URLSearchParams(location.search).get('d');
      var key = /^\d\d-\d\d$/.test(q || '') ? q : now.key;
      var real = key === '02-29' ? '02-28' : key;
      var day = byKey[real];
      if (!day) { key = now.key; real = key === '02-29' ? '02-28' : key; day = byKey[real]; }
      var idx = plan.days.indexOf(day);
      var prev = plan.days[(idx + 364) % 365].date, next = plan.days[(idx + 1) % 365].date;
      var isToday = key === now.key;
      KINDS.forEach(function (k) {
        (day[k[0]] || []).forEach(function (p) {
          if (!needed[p.book]) needed[p.book] = [];
          needed[p.book].push(p);
        });
      });
      var loads = Object.keys(needed).map(function (id) {
        return loadBook(site === 'ctb' ? 'ctb' : 'cjt', id).then(function (bk) {
          if (site === 'ctb' && bk) {
            bk = Object.assign({}, bk, { chapters: (bk.chapters || []).filter(function (chapter) { return !!(done[id] && done[id][chapter.n]); }) });
          }
          return [id, bk];
        });
      });
      return Promise.all(loads).then(function (pairs) {
        var booksById = {};
        pairs.forEach(function (pair) { if (pair[1]) booksById[pair[0]] = pair[1]; });
        var unavailable = [];
        if (site === 'ctb') KINDS.forEach(function (k) {
          (day[k[0]] || []).forEach(function (p) {
            if (bookNeedsFallback(booksById[p.book], [p])) unavailable.push(p.label);
          });
        });
        var playlist = dayPlaylist(day, booksById, cat);
        playlist.forEach(function (seg) { seg.ctbPublished = !!(done[seg.book] && done[seg.book][seg.ch]); });
        var html = '<section class="card biay-today" aria-labelledby="biayDay">' +
          '<p class="eyebrow">' + (isToday ? 'Today' : 'Day ' + (idx + 1) + ' of 365') + '</p>' +
          '<h2 id="biayDay">' + esc(niceDate(key, now.year)) + '</h2>' +
          (key === '02-29' ? '<p class="muted">Leap day: read the February 28 portion again, or catch up on a day you missed.</p>' : '') +
          '<ul class="biay-portions">' + portionGroups(day, cat).map(function (g) {
            return '<li><strong>' + esc(g.kindLabel) + ':</strong> ' + g.items.map(link).join('; ') +
              (playlist.some(function (seg) { return seg.kind === g.kind; }) ? ' <button type="button" class="btn biay-play-part" data-biay-play="' + g.kind + '">Play from here</button>' : '') + '</li>';
          }).join('') + '</ul>' +
          (unavailable.length ? '<p class="muted">Treasure Bible text not yet available for all of: ' + esc(unavailable.join('; ')) + '. No other translation will be substituted.</p>' : '') +
          playerMarkup() +
          '<p class="biay-nav"><a class="btn" href="?d=' + prev + '">← ' + esc(shortDate(prev)) + '</a> ' +
          (isToday ? '' : '<a class="btn" href="bible-in-a-year.html">Today</a> ') +
          '<a class="btn" href="?d=' + next + '">' + esc(shortDate(next)) + ' →</a></p></section>';
        html += '<h2 id="biayYear">The whole year</h2><p class="muted">Each day has a reading from the Old Testament, the Psalms, Proverbs, the New Testament, and the extra books in this edition (the Apocrypha and the Pseudepigrapha). Each of those sections is spread evenly over the year and finishes on December 31. Long chapters are split by verse when that keeps the days even. Labels follow this Bible’s book groups, so a book such as 4 Maccabees or Jubilees is not called Old or New Testament. Tap a reading to open it.</p>';
        for (var m = 0; m < 12; m++) {
          var mm = String(m + 1).padStart(2, '0');
          var rows = plan.days.filter(function (d) { return d.date.slice(0, 2) === mm; });
          html += '<details class="biay-month"' + (mm === real.slice(0, 2) ? ' open' : '') + '><summary>' + MONTHS[m] + '</summary><ol class="biay-list">' +
            rows.map(function (d) {
              return '<li id="d' + d.date + '"' + (d.date === real ? ' class="biay-current" aria-current="date"' : '') + '><a class="biay-date" href="?d=' + d.date + '">' + esc(shortDate(d.date)) + '</a> ' +
                KINDS.map(function (k) { return portion(d, k[0]); }).join(' · ') + '</li>';
            }).join('') + (mm === '02' ? '<li><span class="biay-date">Feb 29</span> <span class="muted">Leap day: repeat February 28 or catch up.</span></li>' : '') + '</ol></details>';
        }
        main.innerHTML = html;
        main.removeAttribute('aria-busy');
        attachPlayer(playlist);
        attachNarrationSettings();
        // Warm the first few audio lookups so a tap can start promptly.
        var settings = readSettings(site);
        playlist.slice(0, 3).forEach(function (s) { resolveAudio(s, settings).catch(function () {}); });
      });
    }).catch(function () {
      main.removeAttribute('aria-busy');
      main.innerHTML = '<p class="muted">The reading plan could not be loaded. If you are offline, open this page once while online so it can be saved.</p>';
    });
    if (site === 'cjt' && navigator.serviceWorker) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      });
    }
  }

  return {
    KINDS: KINDS,
    esc: esc,
    nyToday: nyToday,
    niceDate: niceDate,
    shortDate: shortDate,
    chapterVerseCount: chapterVerseCount,
    expandItem: expandItem,
    kindLabelFor: kindLabelFor,
    portionGroups: portionGroups,
    dayPlaylist: dayPlaylist,
    clipTimes: clipTimes,
    clipDuration: clipDuration,
    playbackWindow: playbackWindow,
    shouldAdvanceAtTime: shouldAdvanceAtTime,
    CACHE_VERSION: CACHE_VERSION,
    portionItems: portionItems,
    recTimes: recTimes,
    itemIndexAtTime: itemIndexAtTime,
    timingsReliable: timingsReliable,
    inClipWindow: inClipWindow,
    highlightForPlayback: highlightForPlayback,
    portionScripture: portionScripture,
    verseAtTime: verseAtTime,
    speakingTarget: speakingTarget,
    speechPortion: speechPortion,
    treasureNarrationChoices: treasureNarrationChoices,
    textSource: textSource,
    mergeBooks: mergeBooks,
    bookNeedsFallback: bookNeedsFallback,
    chosenVoice: chosenVoice,
    normalizeNarration: normalizeNarration,
    narrationChoices: narrationChoices,
    mount: mount
  };
});
