/* Clay Jar Treasure Bible (CTB) reader. Plain JavaScript, no dependencies, no tracking. */
(function () {
  'use strict';

  const $ = (sel, el = document) => el.querySelector(sel);
  const main = $('#main');
  const root = document.documentElement;
  const NAME = 'Clay Jar Treasure Bible';
  const TM = '';

  // ---------- Settings ----------
  const settings = Object.assign({ theme: 'auto', size: 19, notes: true, resume: false, rate: 1, voice: '', autoNext: true, sleepChoice: 'off', sleepCustom: 20 }, readJSON('ctb-settings'));
  if (settings.theme !== 'auto' && settings.theme !== 'light' && settings.theme !== 'dark') settings.theme = 'auto';
  if (typeof settings.size !== 'number' || settings.size < 14 || settings.size > 30) settings.size = 19;
  function readJSON(k) { try { const v = JSON.parse(localStorage.getItem(k) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (e) { return {}; } }
  function safePlace(p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
    if (typeof p.book !== 'string' || !/^[a-z0-9-]{1,80}$/.test(p.book)) return null;
    const ch = Number(p.ch);
    const v = Number(p.v);
    if (!Number.isInteger(ch) || ch < 1 || ch > 200) return null;
    const verse = Number.isInteger(v) && v >= 0 && v <= 200 ? v : 0;
    return { book: p.book, name: typeof p.name === 'string' ? p.name.slice(0, 80) : '', ch: ch, v: verse };
  }
  function saveSettings() { try { localStorage.setItem('ctb-settings', JSON.stringify(settings)); } catch (e) {} }
  function emailCallout() {
    if (!window.ctbDevotionalEmailReady || !window.ctbDevotionalEmailReady()) return '';
    return `<aside class="callout email-callout">
        <strong>Get it by email</strong>
        <p>The daily devotional can arrive each morning, free. No ads. Unsubscribe any time.</p>
        <a class="btn" href="devotional.html#email-signup">Get it by email</a>
      </aside>`;
  }
  function accountsConfigured() {
    return !!(window.ClayJarSync && ClayJarSync.configEnabled && ClayJarSync.configEnabled(window.CLAYJAR_ACCOUNTS));
  }
  if (accountsConfigured()) {
    document.documentElement.dataset.accounts = 'on';
    const sb = document.getElementById('settingsBtn');
    if (sb) sb.setAttribute('aria-label', 'Menu: reading settings, bookmarks, highlights, account');
  }
  function noteSync(kind) {
    try {
      if (window.CTBSync && CTBSync.applying) return;
      if (window.ClayJarAccounts && ClayJarAccounts.noteChange) ClayJarAccounts.noteChange(kind);
    } catch (e) {}
  }
  function touchAudioSettings() {
    settings.audioSettingsT = Date.now();
    saveSettings();
    noteSync('audioSettings');
  }
  function writeLast(obj) {
    if (!obj || typeof obj.book !== 'string' || !/^[a-z0-9-]{1,80}$/.test(obj.book)) return;
    const ch = Number(obj.ch);
    const v = Number(obj.v);
    if (!Number.isInteger(ch) || ch < 1 || ch > 200) return;
    const verse = Number.isInteger(v) && v >= 0 && v <= 200 ? v : 0;
    const prev = readJSON('ctb-last');
    const next = { book: obj.book, name: typeof obj.name === 'string' ? obj.name.slice(0, 80) : '', ch: ch, v: verse, t: Date.now() };
    if (prev.book === next.book && prev.ch === next.ch && (prev.v || 0) === next.v && prev.t) return;
    try { localStorage.setItem('ctb-last', JSON.stringify(next)); } catch (e) {}
    noteSync('reading');
  }
  function applySettings() {
    if (settings.theme === 'auto') delete root.dataset.theme; else root.dataset.theme = settings.theme;
    root.style.setProperty('--read-size', settings.size + 'px');
    root.classList.toggle('notes-off', !settings.notes);
    $('#sizeOut').textContent = settings.size;
    $('#notesToggle').checked = settings.notes;
    $('#resumeToggle').checked = !!settings.resume;
    document.querySelectorAll('[data-theme-opt]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themeOpt === settings.theme)));
    const dark = settings.theme === 'dark' || (settings.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#1d1410' : '#fff9eb'));
  }
  $('#sizeDown').addEventListener('click', () => { settings.size = Math.max(14, settings.size - 1); applySettings(); saveSettings(); });
  $('#sizeUp').addEventListener('click', () => { settings.size = Math.min(30, settings.size + 1); applySettings(); saveSettings(); });
  $('#notesToggle').addEventListener('change', (e) => { settings.notes = e.target.checked; applySettings(); saveSettings(); });
  $('#resumeToggle').addEventListener('change', (e) => { settings.resume = e.target.checked; saveSettings(); });
  document.querySelectorAll('[data-theme-opt]').forEach((b) => b.addEventListener('click', () => { settings.theme = b.dataset.themeOpt; applySettings(); saveSettings(); }));
  const settingsBtn = $('#settingsBtn'), settingsPanel = $('#settings');
  function toggleSettings(open) {
    const o = open === undefined ? settingsPanel.hidden : open;
    settingsPanel.hidden = !o; settingsBtn.setAttribute('aria-expanded', String(o));
  }
  settingsBtn.addEventListener('click', () => toggleSettings());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeSheet(); toggleSettings(false); hideBar(); } });
  applySettings();

  // ---------- Data ----------
  let catalog = null, front = null;
  const bookCache = {};
  const getJSON = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); });
  async function loadCatalog() { return catalog || (catalog = await getJSON('data/books.json')); }
  async function loadFront() { return front || (front = await getJSON('data/front-matter.json')); }
  async function loadBook(id) {
    if (bookCache[id]) return bookCache[id];
    const cat = await loadCatalog();
    const b = cat.books.find((x) => x.id === id);
    if (!b || !b.file) return null;
    return (bookCache[id] = await getJSON(b.file));
  }

  // ---------- Helpers ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plain = (t) => t.replace(/\{[a-z]+\}/g, '');
  const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').toLowerCase();
  const DIV_NOTES = {
    'Old Testament': 'The 39 books of the Hebrew Bible, translated from the Hebrew and Aramaic and checked against the Dead Sea Scrolls, the Septuagint, and the Samaritan Pentateuch.',
    Apocrypha: 'Books accepted as Scripture by Catholic and Orthodox churches, translated mainly from the Septuagint and early Hebrew and Aramaic finds.',
    'New Testament': 'The 27 books of the New Testament, translated from the Greek with the earliest papyri and codices.',
    Pseudepigrapha: 'Ancient Jewish and Christian writings included for study. 1 Enoch and Jubilees are in the Ethiopian Orthodox canon.',
  };
  function setTitle(text, onClick) {
    const t = $('#barTitle');
    if (!text) { t.hidden = true; t.onclick = null; return; }
    t.hidden = false; t.textContent = text; t.onclick = onClick;
    t.setAttribute('aria-label', text + ': choose another chapter');
  }
  function render(html, title) {
    main.innerHTML = html;
    document.title = title ? title + ' · CTB' : NAME;
  }

  // ---------- Routes ----------
  let routeBooted = false, fromSync = false;
  async function route() {
    closeSheet(); toggleSettings(false); hideBar(); readerCtx = null;
    if (routeBooted && !fromSync) { sessionStorage.setItem('ctb-moved', '1'); sessionStorage.removeItem('ctb-follow'); }
    fromSync = false;
    routeBooted = true;
    const hash = location.hash.replace(/^#\/?/, '');
    const [path, query] = hash.split('?');
    const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
    try {
      if (au.active && !au.advancing && parts[0] !== 'read') stopAudio();
      if (!parts.length) await home();
      else if (parts[0] === 'books') await books(parts[1]);
      else if (parts[0] === 'read') await reader(parts[1], +parts[2] || 1, +parts[3] || 0);
      else if (parts[0] === 'saved') await savedPage(parts[1]);
      else if (parts[0] === 'account') await accountPage();
      else if (parts[0] === 'search') await search(new URLSearchParams(query || '').get('q') || '');
      else if (parts[0] === 'about') await about(parts[1]);
      else await home();
    } catch (err) {
      console.error(err);
      render('<p class="empty">This page could not be loaded. If you are offline, open it once while online so it can be saved for offline reading.</p>');
    }
  }
  window.addEventListener('hashchange', () => { route().then(() => { if (!/\/read\/.+\/\d+\/\d+/.test(location.hash) && !/#\/about\/./.test(location.hash)) window.scrollTo(0, 0); }); });

  // ----- Home -----
  async function home() {
    const [fm, cat] = await Promise.all([loadFront(), loadCatalog()]);
    const prayer = fm.sections.find((s) => s.id === 'prayer');
    const done = cat.books.filter((b) => b.translated.length);
    const totalCh = cat.books.reduce((n, b) => n + (parseInt(b.chapterCount, 10) || 0), 0);
    const doneCh = cat.books.reduce((n, b) => n + b.translated.length, 0);
    const first = done[0];
    const place = safePlace(readJSON('ctb-last'));
    setTitle('');
    const prayerHtml = prayer.blocks.filter((b) => b.type === 'text').map((b) => `<p>${esc(b.text)}</p>`).join('');
    render(`
      <section class="hero" aria-labelledby="homeTitle">
        <img class="hero-logo" src="icons/ctb-logo-720.jpg" width="330" height="330"
             alt="Clay Jar Treasure Bible™ logo: a terracotta clay jar holding a scroll, with rays of light rising from it.">
        <h1 id="homeTitle">${NAME}<span class="tm">™</span></h1>
        <p class="tag">The Bible in clear, everyday English. Free to read, with no sign-up and no ads.</p>
        <p class="free-line"><strong>Free forever:</strong> no sign-up and no ads.</p>
        <div class="cta">
          ${place ? `<a class="btn primary" href="#/read/${encodeURIComponent(place.book)}/${place.ch}${place.v > 1 ? '/' + place.v : ''}">Continue ${esc(place.name)} ${place.ch}${place.v > 1 ? ':' + place.v : ''}</a>` : ''}
          ${first ? `<a class="btn ${place ? '' : 'primary'}" href="#/read/${encodeURIComponent(first.id)}/${first.translated[0]}">Start reading ${esc(first.name)}</a>` : ''}
          <a class="btn" href="#/books">All books</a>
        </div>
        <p class="home-help"><a href="how-to-use.html">New here? How to use</a></p>
        <aside class="help-finish" aria-labelledby="helpFinishTitle">
          <h2 id="helpFinishTitle">Help finish this Bible</h2>
          <p>This Bible is a labor of love, built so everyone can read God’s Word for free, with no ads and no paywalls. Genesis through Isaiah are ready, and I’m still translating Jeremiah through the rest of the Old Testament, then the Apocrypha, the New Testament, and the Pseudepigrapha. I cover every cost myself on a limited income, so progress comes slowly, a little at a time. With your help, the remaining work can be finished sooner and kept free for everyone. Thank you for reading, and for any help you can give. May the Lord bless you and keep you. <span class="help-sign">— Jose</span></p>
          <p class="home-help"><a class="btn" href="https://paypal.me/Pdogg35" target="_blank" rel="noopener noreferrer">Donate with PayPal</a></p>
          <p class="help-small">Gifts are voluntary and non-refundable, and they are not tax-deductible.</p>
        </aside>
        <p class="verse-quote">God’s treasure, carried in clay jars like us.<br><small>Based on 2 Corinthians 4:7</small></p>
        ${emailCallout()}
      </section>

      <section class="card prayer" aria-labelledby="prayerTitle">
        <h2 id="prayerTitle">${esc(prayer.heading)}</h2>
        ${prayerHtml}
      </section>

      <section class="card progress" aria-labelledby="progTitle">
        <h2 id="progTitle" class="section-h">Progress</h2>
        <p class="muted tight">${done.map((b) => `${esc(b.name)} ${rangeText(b.translated)}`).join(', ') || 'Nothing yet'} translated so far: ${doneCh} of about ${totalCh} chapters in ${cat.books.length} books.</p>
        <div class="meter" role="img" aria-label="${doneCh} of about ${totalCh} chapters translated"><i id="progressFill"></i></div>
      </section>

      <section class="card share" aria-labelledby="shareTitle">
        <h2 id="shareTitle" class="section-h">Download and share</h2>
        <p class="muted share-copy">This Bible is free to read online, and this site works offline once you have opened it. It is copyrighted. You may quote brief passages with credit (see the copyright page). <a href="downloads.html">Downloads</a> explains how to keep it on your phone.</p>
        <div class="cta cta-flush">
          <button class="btn" type="button" id="shareBtn">Share this Bible</button>
        </div>
      </section>

      <ul class="links" aria-label="More">
        <li><a href="#/saved">Bookmarks and highlights <span>${store.bm.length} bookmark${store.bm.length === 1 ? '' : 's'}, ${store.hl.length} highlight${store.hl.length === 1 ? '' : 's'}</span></a></li>
        ${accountsConfigured() ? '<li><a href="#/account">Account <span>optional, saves your place on other devices</span></a></li>' : ''}
        <li><a href="#/about">About this Bible <span>name, copyright, style, sources</span></a></li>
        <li><a href="#/about/approach">How we translate <span>thought for thought, in plain English</span></a></li>
        <li><a href="#/about/copyright">Copyright and quoting <span>how you may share it</span></a></li>
      </ul>`);
    const fill = document.getElementById('progressFill');
    if (fill && totalCh) fill.style.width = Math.max(1, (doneCh / totalCh) * 100).toFixed(2) + '%';
    $('#shareBtn').addEventListener('click', async () => {
      const data = { title: NAME, text: 'The Bible in clear, everyday English. Free to read.', url: location.href.split('#')[0] };
      if (navigator.share) { try { await navigator.share(data); } catch (e) {} return; }
      try { await navigator.clipboard.writeText(data.url); $('#shareBtn').textContent = 'Link copied'; } catch (e) { prompt('Copy this link:', data.url); }
    });
  }
  function rangeText(arr) {
    if (!arr.length) return '';
    const out = []; let s = arr[0], p = arr[0];
    for (const n of arr.slice(1).concat([null])) { if (n === p + 1) { p = n; continue; } out.push(s === p ? `${s}` : `${s}–${p}`); s = p = n; }
    return out.join(', ');
  }

  // ----- Book list -----
  async function books(openId) {
    const cat = await loadCatalog();
    let active = sessionStorage.getItem('ctb-div') || 'Old Testament';
    if (openId) { const b = cat.books.find((x) => x.id === openId); if (b) active = b.division; }
    setTitle('');
    const draw = () => {
      const list = cat.books.filter((b) => b.division === active);
      const tabs = cat.divisions.map((d) => {
        const n = cat.books.filter((b) => b.division === d).length;
        return `<button class="tab" role="tab" id="tab-${d.replace(/\s/g, '')}" aria-controls="bookPanel" aria-selected="${d === active}" tabindex="${d === active ? 0 : -1}" data-div="${esc(d)}">${esc(d)}<small>${n}</small></button>`;
      }).join('');
      const rows = list.map((b) => {
        const total = parseInt(b.chapterCount, 10);
        if (!b.translated.length) {
          return `<li><div class="book-row soon" aria-disabled="true"><span class="bname">${esc(b.name)}</span><span class="meta"><span class="pill">Coming soon</span></span></div></li>`;
        }
        const open = b.id === openId || (list.filter((x) => x.translated.length).length === 1 && !openId);
        let grid = '';
        if (!isNaN(total)) for (let i = 1; i <= total; i++) grid += b.translated.includes(i) ? `<a href="#/read/${encodeURIComponent(b.id)}/${i}" aria-label="${esc(b.name)} chapter ${i}">${i}</a>` : `<span aria-hidden="true">${i}</span>`;
        return `<li><button class="book-row" type="button" aria-expanded="${open}" aria-controls="ch-${esc(b.id)}" data-book="${esc(b.id)}"><span class="bname">${esc(b.name)}</span><span class="meta"><b>${b.translated.length}</b> of ${esc(b.chapterCount)} chapters ready</span></button>
          <div class="chapters" id="ch-${esc(b.id)}" ${open ? '' : 'hidden'} role="group" aria-label="${esc(b.name)} chapters">${grid}</div></li>`;
      }).join('');
      render(`<h1>Books</h1>
        <div class="tabs" role="tablist" aria-label="Collections">${tabs}</div>
        <div id="bookPanel" role="tabpanel" aria-labelledby="tab-${active.replace(/\s/g, '')}">
          <p class="division-note">${esc(DIV_NOTES[active] || '')}</p>
          <ul class="book-list">${rows}</ul>
        </div>`, 'Books');
      main.querySelectorAll('.tab').forEach((t) => {
        t.addEventListener('click', () => { active = t.dataset.div; sessionStorage.setItem('ctb-div', active); draw(); $('.tab[aria-selected="true"]').focus(); });
        t.addEventListener('keydown', (e) => {
          const i = cat.divisions.indexOf(active);
          const j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null;
          if (j === null) return;
          active = cat.divisions[(j + cat.divisions.length) % cat.divisions.length]; sessionStorage.setItem('ctb-div', active); draw(); $('.tab[aria-selected="true"]').focus();
        });
      });
      main.querySelectorAll('.book-row[data-book]').forEach((btn) => btn.addEventListener('click', () => {
        const g = $('#ch-' + btn.dataset.book); g.hidden = !g.hidden; btn.setAttribute('aria-expanded', String(!g.hidden));
      }));
    };
    draw();
  }

  // ----- Reader -----
  async function reader(id, n, verse) {
    const [cat, book] = [await loadCatalog(), await loadBook(id)];
    if (!book) return books();
    const ch = book.chapters.find((c) => c.n === n) || book.chapters[0];
    const idx = book.chapters.indexOf(ch);
    const prev = book.chapters[idx - 1], next = book.chapters[idx + 1];
    const notesBy = {}; ch.notes.forEach((x) => (notesBy[x.m] = x));
    const starts = ch.paras.concat([ch.verses.length + 1]);
    const fnHtml = (t) => esc(t).replace(/\{([a-z]+)\}/g, (_, m) => notesBy[m] ? `<button type="button" class="fn" data-m="${m}" aria-label="Footnote ${m}" aria-haspopup="dialog">${m}</button>` : '');
    // Optional chapter heading (e.g., the five books of Psalms) and title (a psalm's superscription).
    const pre = (ch.heading ? `<h2 class="ch-heading">${esc(ch.heading)}</h2>` : '') + (ch.title ? `<p class="ch-title">${fnHtml(ch.title)}</p>` : '');
    const paras = ch.paras.map((s, pi) => {
      const vs = ch.verses.slice(s - 1, starts[pi + 1] - 1).map((v) => {
        const body = esc(v.text).replace(/\{([a-z]+)\}/g, (_, m) => {
          const note = notesBy[m];
          return note ? `<button type="button" class="fn" data-m="${m}" aria-label="Footnote ${m}" aria-haspopup="dialog">${m}</button>` : '';
        });
        const isFirst = v.v === 1;
        const sup = `<sup class="vnum${isFirst ? ' first' : ''}" role="button" tabindex="0" aria-label="Verse ${v.v}: bookmark or highlight">${v.v}</sup>`;
        // Poetry: a verse text may contain line breaks ("\n"); each becomes its own indented line.
        if (body.includes('\n')) {
          const lines = body.split('\n').map((l, li) => `<span class="pl">${li === 0 ? sup : ''}${l.trim()}</span>`).join('');
          return `<span class="verse" id="v${v.v}" data-v="${v.v}">${lines}</span>`;
        }
        return `<span class="verse" id="v${v.v}" data-v="${v.v}">${sup}${body}</span>`;
      }).join(' ');
      const poem = ch.verses.slice(s - 1, starts[pi + 1] - 1).some((v) => v.text.includes('\n'));
      const sub = ch.subheads && ch.subheads[s] ? `<h3 class="ch-sub">${esc(ch.subheads[s])}</h3>` : '';
      return `${sub}<p${poem ? ' class="poem"' : ''}>${vs}</p>`;
    }).join('');
    const notes = ch.notes.map((x) => `<li id="note-${esc(x.m)}"><span class="m">${esc(x.m)}</span><a class="r" href="#/read/${encodeURIComponent(id)}/${ch.n}/${encodeURIComponent(String(x.ref).split(':')[1] || '')}">${esc(x.ref)}</a><span>${esc(x.text)}</span></li>`).join('');
    const bookMeta = cat.books.find((b) => b.id === id);
    setTitle(`${book.name} ${ch.n}`, () => { location.hash = '#/books/' + id; });
    render(`
      <article aria-labelledby="chTitle">
        <header class="reader-head">
          <p class="eyebrow">${esc(book.division)}</p>
          <h1 id="chTitle">${esc(book.name)} <span class="chapter-num">Chapter ${ch.n}</span></h1>
          ${(SPEECH || window.Audio) ? '<button type="button" class="btn listen-btn" id="listenBtn"></button>' : '<p class="muted listen-na">Listening is not available in this browser.</p>'}
        </header>
        <div class="scripture">${pre}${paras}</div>
        <section class="notes" aria-labelledby="notesTitle">
          <h2 id="notesTitle">Footnotes to ${esc(book.name)} ${ch.n}</h2>
          <ol>${notes}</ol>
        </section>
        ${book.sourceNote && !next ? `<p class="source-note">${esc(book.sourceNote)}</p>` : ''}
        <nav class="pager" aria-label="Chapters">
          <a class="btn" ${prev ? `href="#/read/${encodeURIComponent(id)}/${prev.n}"` : 'aria-disabled="true" tabindex="-1"'}>← ${prev ? esc(book.name) + ' ' + prev.n : ''}</a>
          <a class="btn" ${next ? `href="#/read/${encodeURIComponent(id)}/${next.n}"` : 'aria-disabled="true" tabindex="-1"'}>${next ? esc(book.name) + ' ' + next.n : ''} →</a>
        </nav>
        ${!next && bookMeta && bookMeta.translated.length < parseInt(bookMeta.chapterCount, 10) ? `<p class="empty">${esc(book.name)} ${ch.n + 1} and following are coming soon.</p>` : ''}
      </article>`, `${book.name} ${ch.n}`);
    main.querySelectorAll('.fn').forEach((b) => b.addEventListener('click', () => openSheet(notesBy[b.dataset.m], b)));
    readerCtx = { id, name: book.name, ch };
    writeLast({ book: id, name: book.name, ch: ch.n, v: verse || 0 });
    afterReaderRender(book, ch, idx, verse);
    if (verse) {
      const el = $('#v' + verse);
      if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600); }
    } else window.scrollTo(0, 0);
  }

  // ---------- Footnote sheet ----------
  const sheet = $('#sheet'), backdrop = $('#sheetBackdrop');
  let lastTrigger = null;
  function openSheet(note, trigger) {
    if (!note) return;
    lastTrigger = trigger;
    document.querySelectorAll('.fn.active').forEach((x) => x.classList.remove('active'));
    trigger.classList.add('active');
    $('#sheetRef').textContent = `Note ${note.m} · ${note.ref}`;
    $('#sheetText').textContent = note.text;
    sheet.hidden = false; backdrop.hidden = false;
    $('#sheetClose').focus();
  }
  function closeSheet() {
    if (sheet.hidden) return;
    sheet.hidden = true; backdrop.hidden = true;
    document.querySelectorAll('.fn.active').forEach((x) => x.classList.remove('active'));
    if (lastTrigger && document.body.contains(lastTrigger)) lastTrigger.focus();
  }
  $('#sheetClose').addEventListener('click', closeSheet);
  backdrop.addEventListener('click', closeSheet);
  sheet.addEventListener('keydown', (e) => { if (e.key === 'Tab') { e.preventDefault(); $('#sheetClose').focus(); } });

  // ----- Search -----
  async function search(q) {
    setTitle('');
    const cat = await loadCatalog();
    const avail = cat.books.filter((b) => b.file);
    render(`<h1>Search</h1>
      <form class="search-box" role="search" id="searchForm">
        <label for="q" class="visually-hidden">Search the translated text</label>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="q" type="search" placeholder="Search words, a topic, or a reference, e.g. Genesis 3:15" value="${esc(q)}" autocomplete="off" enterkeyhint="search">
      </form>
      <div class="search-opts"><label><input type="checkbox" id="inNotes"> Include footnotes</label></div>
      <p class="search-note">A topic also finds related words, such as shepherd with sheep and flock, or rainbow with bow and covenant. What you type stays on this device.</p>
      <p class="count" id="count" aria-live="polite"></p>
      <ul class="results" id="results"></ul>`, 'Search');
    const input = $('#q'), inNotes = $('#inNotes');
    inNotes.checked = sessionStorage.getItem('ctb-innotes') === '1';
    const loaded = await Promise.all(avail.map((b) => loadBook(b.id)));
    const entries = [];
    loaded.forEach((book) => { if (book) entries.push.apply(entries, CTBFind.entriesFromBook(book)); });
    const compiled = CTBFind.compile(entries);
    const run = () => {
      const raw = input.value.trim();
      history.replaceState(null, '', '#/search' + (raw ? '?q=' + encodeURIComponent(raw) : ''));
      const out = $('#results'), count = $('#count');
      if (raw.length < 2) { out.innerHTML = ''; count.textContent = raw ? 'Type at least two letters.' : `Searching ${avail.map((b) => b.name + ' ' + rangeText(b.translated)).join(', ')}.`; return; }
      // Reference lookup, e.g. "gen 3:15" or "Genesis 3"
      const ref = CTBFind.parseReference(raw);
      if (ref) {
        const nm = CTBFind.fold(ref.name).replace(/\s+/g, '');
        const b = avail.find((x) => CTBFind.fold(x.name).replace(/\s+/g, '').startsWith(nm));
        if (b && b.translated.includes(ref.chapter)) {
          count.textContent = '';
          out.innerHTML = `<li><a href="#/read/${encodeURIComponent(b.id)}/${ref.chapter}${ref.verse ? '/' + ref.verse : ''}"><span class="ref">Go to ${esc(b.name)} ${ref.chapter}${ref.verse ? ':' + ref.verse : ''}</span></a></li>`;
          return;
        }
      }
      const terms = CTBFind.termsOf(raw);
      const hits = CTBFind.rank(compiled, raw, { notes: inNotes.checked });
      const related = hits.some((h) => h.related);
      count.textContent = hits.length ? `${hits.length} result${hits.length === 1 ? '' : 's'}${hits.length > 200 ? ', showing the best 200' : ''}${related ? ', including related words' : ''}` : 'No matches in the chapters translated so far.';
      out.innerHTML = hits.slice(0, 200).map((h) => {
        const e = h.e;
        const refText = `${e.name} ${e.ch}:${e.v}`;
        const note = e.kind === 'n' && /^[a-z0-9]+$/i.test(String(e.m || '')) ? ` <small>footnote ${esc(e.m)}</small>` : '';
        const rel = h.related && h.via.length ? ` <small>related: ${esc(h.via.slice(0, 3).join(', '))}</small>` : '';
        return `<li><a href="#/read/${encodeURIComponent(e.bookId)}/${e.ch}/${e.v}"><span class="ref">${esc(refText)}${note}${rel}</span><span class="txt">${CTBFind.highlight(e.text, { terms: terms, words: h.via })}</span></a></li>`;
      }).join('');
    };
    let timer;
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 120); });
    inNotes.addEventListener('change', () => { sessionStorage.setItem('ctb-innotes', inNotes.checked ? '1' : '0'); run(); });
    $('#searchForm').addEventListener('submit', (e) => { e.preventDefault(); run(); input.blur(); });
    run();
    if (!q) input.focus();
  }

  // ----- Front matter -----
  async function about(anchor) {
    const fm = await loadFront();
    setTitle('');
    const block = (b, level) => {
      switch (b.type) {
        case 'text': return `<p>${esc(b.text)}</p>`;
        case 'callout': {
          const tone = b.tone === 'info' ? ' info' : '';
          return `<div class="callout${tone}" role="note"><strong>${esc(b.lead)}</strong><p>${esc(b.text)}</p></div>`;
        }
        case 'properties': return `<dl class="props">${b.items.map((i) => `<dt>${esc(i.label)}</dt><dd>${esc(i.value)}</dd>`).join('')}</dl>`;
        case 'steps': return `<ol class="steps">${b.steps.map((s) => `<li><b>${esc(s.title)}</b><span>${esc(s.detail)}</span></li>`).join('')}</ol>`;
        case 'table': return `<div class="table-wrap" tabindex="0" role="region" aria-label="Table"><table class="stack"><thead><tr>${b.columns.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c, i) => `<td${b.columns[i] ? ` data-label="${esc(b.columns[i])}"` : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
        case 'section': {
          const h = Math.min(level, 4);
          const sid = typeof b.id === 'string' && /^[a-z0-9-]{1,80}$/.test(b.id) ? b.id : '';
          return `<section${sid ? ` id="${sid}"` : ''}><h${h}>${esc(b.heading)}</h${h}>${(b.blocks || []).map((x) => block(x, level + 1)).join('')}</section>`;
        }
      }
      return '';
    };
    render(`<div class="fm prose">
      <p class="eyebrow">Front matter</p>
      <h1>${NAME}</h1>
      <p class="muted">${esc(fm.summary)}</p>
      <nav class="toc" aria-label="Sections">${fm.sections.map((s) => `<a href="#/about/${encodeURIComponent(s.id)}">${esc(s.heading)}</a>`).join('')}</nav>
      ${fm.sections.map((s) => block(s, 2)).join('')}
    </div>`, 'About');
    if (anchor) { const el = document.getElementById(anchor); if (el) el.scrollIntoView(); }
    else window.scrollTo(0, 0);
  }

  function backupPanelHtml() {
    return `<section class="card account-backup" aria-labelledby="backupTitle">
      <h2 id="backupTitle">Backup file</h2>
      <p>No account needed. The file stays on this device until you save or share it. It holds bookmarks, highlights, your place in the text, listening progress, and settings. Importing merges that file with what is already on this device. Nothing is uploaded.</p>
      <div class="account-actions">
        <button type="button" class="btn" id="acctExport">Save backup file</button>
        <label class="btn" for="acctImport">Import backup file</label>
        <input id="acctImport" type="file" accept="application/json,.json" class="visually-hidden">
      </div>
      <p class="account-status" id="acctBackupMsg" role="status"></p>
    </section>`;
  }
  function wireBackupPanel() {
    const msg = (t) => { const el = $('#acctBackupMsg'); if (el) el.textContent = t; };
    const exp = $('#acctExport');
    if (exp) exp.addEventListener('click', () => { downloadBackup(); msg('Backup file saved. On an iPhone, look in Downloads.'); });
    const imp = $('#acctImport');
    if (imp) imp.addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const r = importData(await f.text());
      e.target.value = '';
      msg(r.err || `Merged ${r.nb} bookmark${r.nb === 1 ? '' : 's'} and ${r.nh} highlight${r.nh === 1 ? '' : 's'}. Your place, listening progress, and settings were merged too.`);
    });
  }
  function renderOfflineAccount() {
    render(`<h1>On this device</h1>
      <p class="muted">Sign-in is not turned on for this copy of the site. Reading, listening, bookmarks, and highlights stay on this device.</p>
      ${backupPanelHtml()}
      <p class="account-legal-links"><a href="terms.html">Terms of Service</a><a href="privacy.html">Privacy Policy</a></p>`, 'On this device');
    wireBackupPanel();
  }

  async function accountPage() {
    setTitle('');
    if (!accountsConfigured()) { renderOfflineAccount(); return; }
    render('<h1>Account</h1><p class="loading">Loading account…</p>', 'Account');
    const api = window.ClayJarAccounts;
    if (api && api.whenReady) await api.whenReady();
    if (api && api.renderAccount) api.renderAccount(main);
    else render('<p class="empty">Account tools did not load. Refresh and try again. Reading on this device still works.</p>', 'Account');
  }

  // =====================================================================
  // Bookmarks, highlights, listening. On this device always; in the account when signed in.
  // =====================================================================
  const COLORS = ['yellow', 'green', 'blue', 'pink'];
  const loadArr = (k) => { try { const a = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  function savedList(key, cleaner) {
    const raw = loadArr(key).slice(0, 5000);
    const clean = window.ClayJarSync && ClayJarSync[cleaner];
    if (typeof clean !== 'function') return raw;
    const out = [];
    raw.forEach((item) => {
      const row = clean(item);
      if (row && !row.deleted) out.push(row);
    });
    return out;
  }
  const store = { bm: savedList('ctb-bookmarks', 'cleanBookmark'), hl: savedList('ctb-highlights', 'cleanHighlight') };
  const tombs = readJSON('ctb-tombs');
  if (!tombs.bm || typeof tombs.bm !== 'object' || Array.isArray(tombs.bm)) tombs.bm = {};
  if (!tombs.hl || typeof tombs.hl !== 'object' || Array.isArray(tombs.hl)) tombs.hl = {};
  let readerCtx = null;       // { id, name, ch } for the chapter on screen
  let storeWarned = false;
  function saveTombs() {
    const trim = (bag) => {
      const keys = Object.keys(bag);
      if (keys.length <= 400) return;
      keys.sort((a, b) => (bag[a] || 0) - (bag[b] || 0)).slice(0, keys.length - 400).forEach((k) => { delete bag[k]; });
    };
    trim(tombs.bm); trim(tombs.hl);
    try { localStorage.setItem('ctb-tombs', JSON.stringify(tombs)); } catch (e) {}
  }
  function rememberTomb(kind, id, t) {
    if (!id) return;
    (kind === 'bm' ? tombs.bm : tombs.hl)[id] = t || Date.now();
    saveTombs();
  }
  function forgetTomb(kind, id) {
    const bag = kind === 'bm' ? tombs.bm : tombs.hl;
    if (!bag[id]) return;
    delete bag[id];
    saveTombs();
  }
  function persist() {
    try {
      localStorage.setItem('ctb-bookmarks', JSON.stringify(store.bm));
      localStorage.setItem('ctb-highlights', JSON.stringify(store.hl));
    } catch (e) {
      if (!storeWarned) { storeWarned = true; toast('Your phone would not let this page save. Bookmarks and highlights may be lost when you close it.'); }
    }
    noteSync('library');
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const snip = (t, n = 110) => { t = plain(t).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };

  // ---------- Toast ----------
  const toastEl = $('#toast');
  let toastTimer;
  function toast(msg, action) {
    toastEl.innerHTML = `<span></span>${action ? '<button type="button" class="toast-act"></button>' : ''}`;
    toastEl.firstChild.textContent = msg;
    if (action) { const b = $('.toast-act', toastEl); b.textContent = action.label; b.addEventListener('click', () => { toastEl.hidden = true; action.fn(); }); }
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, action ? 6000 : 2600);
  }
  window.addEventListener('ctb-toast', (e) => { if (e.detail) toast(e.detail); });

  // ---------- Verse text and offsets ----------
  // A verse's "highlight text" is its visible words only: verse numbers and footnote markers are skipped.
  function textNodes(el) {
    const out = [];
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement && n.parentElement.closest('.vnum,.fn') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    let n; while ((n = w.nextNode())) out.push(n);
    return out;
  }
  const verseText = (el) => textNodes(el).map((n) => n.data).join('');
  // Number of visible characters in the verse before the point (node, off).
  function offsetAt(el, node, off) {
    let total = 0;
    const p = document.createRange(); p.setStart(node, off); p.collapse(true);
    for (const t of textNodes(el)) {
      const r = document.createRange(); r.selectNodeContents(t);
      const c = r.comparePoint(node, off);
      if (c < 0) return total;
      if (c === 0) {
        if (node === t) return total + off;
        if (p.compareBoundaryPoints(Range.START_TO_START, r) === 0) return total;
      }
      total += t.data.length;
    }
    return total;
  }

  // ---------- Highlights ----------
  function unpaint(el) {
    const ms = el.querySelectorAll('mark.hl');
    if (!ms.length) return;
    ms.forEach((m) => m.replaceWith(...m.childNodes));
    el.normalize();
  }
  function paintVerse(el) {
    if (!readerCtx) return;
    unpaint(el);
    const v = +el.dataset.v;
    const list = store.hl.filter((h) => h.book === readerCtx.id && h.ch === readerCtx.ch.n && h.v === v);
    if (!list.length) return;
    const nodes = textNodes(el); let pos = 0;
    const recs = nodes.map((n) => { const r = { n, s: pos, e: pos + n.data.length }; pos = r.e; return r; });
    const full = nodes.map((n) => n.data).join('');
    let dirty = false;
    list.sort((a, b) => b.s - a.s);
    for (const h of list) {
      let { s, e } = h;
      if (full.slice(s, e) !== h.text) {            // the translation text changed: find the words again
        const i = h.text ? full.indexOf(h.text) : -1;
        if (i < 0) continue;
        s = h.s = i; e = h.e = i + h.text.length; dirty = true;
      }
      for (let k = recs.length - 1; k >= 0; k--) {
        const r = recs[k], len = r.n.data.length;
        const a = Math.max(s, r.s) - r.s, b = Math.min(e, r.e) - r.s;
        if (b <= a || a >= len) continue;
        try {
          const rg = document.createRange(); rg.setStart(r.n, a); rg.setEnd(r.n, Math.min(b, len));
          const m = document.createElement('mark');
          m.className = 'hl hl-' + h.color; m.dataset.hid = h.id;
          rg.surroundContents(m);
        } catch (err) { /* skip a piece that cannot be wrapped */ }
      }
    }
    if (dirty) persist();
  }
  function paintAll() { main.querySelectorAll('.scripture .verse').forEach(paintVerse); }
  // Remove the characters s..e of a verse from every saved highlight there (splitting highlights as needed).
  function carve(book, ch, v, s, e) {
    const before = new Set(store.hl.filter((h) => h.book === book && h.ch === ch && h.v === v).map((h) => h.id));
    const out = [];
    const now = Date.now();
    for (const h of store.hl) {
      if (h.book !== book || h.ch !== ch || h.v !== v || h.e <= s || h.s >= e) { out.push(h); continue; }
      if (h.s < s) out.push(Object.assign({}, h, { e: s, text: h.text.slice(0, s - h.s), whole: false, t: now }));
      if (h.e > e) out.push(Object.assign({}, h, { id: uid(), s: e, text: h.text.slice(e - h.s), whole: false, t: now }));
    }
    store.hl = out;
    const after = new Set(store.hl.map((h) => h.id));
    before.forEach((id) => { if (!after.has(id)) rememberTomb('hl', id, now); });
  }
  function addHighlight(a, color, whole) {
    const ctx = readerCtx;
    carve(ctx.id, ctx.ch.n, a.v, a.s, a.e);
    store.hl.push({ id: uid(), book: ctx.id, name: ctx.name, ch: ctx.ch.n, v: a.v, s: a.s, e: a.e, color, text: a.text, whole: !!whole, t: Date.now() });
  }

  // ---------- Bookmarks ----------
  const findBm = (book, ch, v) => store.bm.find((b) => b.book === book && b.ch === ch && b.v === v);
  function markBookmarks() {
    if (!readerCtx) return;
    main.querySelectorAll('.scripture .verse').forEach((el) => {
      const on = !!findBm(readerCtx.id, readerCtx.ch.n, +el.dataset.v);
      el.classList.toggle('bm', on);
      const sup = $('.vnum', el);
      if (sup) sup.setAttribute('aria-label', `Verse ${el.dataset.v}${on ? ', bookmarked' : ''}: bookmark or highlight`);
    });
  }
  function toggleBookmark(v) {
    const ctx = readerCtx; if (!ctx) return;
    const ex = findBm(ctx.id, ctx.ch.n, v);
    if (ex) {
      store.bm = store.bm.filter((b) => b !== ex); rememberTomb('bm', ex.id, Date.now()); persist(); markBookmarks();
      toast(`Bookmark removed: ${ctx.name} ${ctx.ch.n}:${v}`, { label: 'Undo', fn: () => { forgetTomb('bm', ex.id); store.bm.push(ex); persist(); markBookmarks(); } });
    } else {
      const verse = ctx.ch.verses.find((x) => x.v === v);
      store.bm.push({ id: uid(), book: ctx.id, name: ctx.name, ch: ctx.ch.n, v, text: snip(verse ? verse.text : ''), t: Date.now() });
      persist(); markBookmarks();
      toast(`Bookmarked ${ctx.name} ${ctx.ch.n}:${v}`);
    }
  }

  // ---------- Floating toolbar (tap a verse, tap a highlight, or select words) ----------
  const bar = $('#hlbar');
  const tb = { mode: null, anchors: [], hid: null, verse: 0, touching: false, hideTimer: null };
  const scriptureEl = () => $('.scripture', main);

  function anchorsFromRange(range) {
    const root = scriptureEl(); if (!root || !readerCtx) return [];
    const host = range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
    if (!host || !root.contains(host)) return [];
    const out = [];
    root.querySelectorAll('.verse').forEach((el) => {
      if (!range.intersectsNode(el)) return;
      const text = verseText(el);
      let s = el.contains(range.startContainer) ? offsetAt(el, range.startContainer, range.startOffset) : 0;
      let e = el.contains(range.endContainer) ? offsetAt(el, range.endContainer, range.endOffset) : text.length;
      while (s < e && /\s/.test(text[s])) s++;
      while (e > s && /\s/.test(text[e - 1])) e--;
      if (e > s) out.push({ v: +el.dataset.v, s, e, text: text.slice(s, e), el });
    });
    return out;
  }
  function positionBar(rect, below) {
    bar.style.visibility = 'hidden'; bar.hidden = false;
    const w = bar.offsetWidth, h = bar.offsetHeight;
    const vw = document.documentElement.clientWidth;
    const left = Math.min(Math.max(8, rect.left + rect.width / 2 - w / 2), vw - w - 8) + window.scrollX;
    let top = rect.bottom + window.scrollY + below;
    if (rect.bottom + below + h > window.innerHeight - 8 && rect.top - h - 8 > 60) top = rect.top + window.scrollY - h - (below > 12 ? 52 : 8);
    bar.style.left = left + 'px'; bar.style.top = Math.max(top, 0) + 'px'; bar.style.visibility = '';
  }
  function showBar(mode, info) {
    clearTimeout(tb.hideTimer);
    Object.assign(tb, { mode }, info);
    const v = tb.mode === 'selection' ? tb.anchors[0].v : tb.verse;
    const bmOn = !!findBm(readerCtx.id, readerCtx.ch.n, v);
    const bb = $('#tbBm'); bb.setAttribute('aria-pressed', String(bmOn)); bb.setAttribute('aria-label', bmOn ? `Remove bookmark on verse ${v}` : `Bookmark verse ${v}`);
    $('#tbLabel').textContent = tb.mode === 'selection' ? 'Highlight selected words' : tb.mode === 'mark' ? 'Change or remove this highlight' : `Verse ${v}`;
    bar.querySelectorAll('.tb-color').forEach((b) => b.setAttribute('aria-label', (tb.mode === 'verse' ? 'Highlight whole verse ' : tb.mode === 'mark' ? 'Change highlight to ' : 'Highlight ') + b.dataset.color));
    $('#tbListen').hidden = !SPEECH;
    $('#tbShare').setAttribute('aria-label', tb.mode === 'selection' ? 'Share the selected verses' : `Share verse ${v}`);
    main.querySelectorAll('.verse.picked').forEach((x) => x.classList.remove('picked'));
    if (tb.mode === 'verse') { const el = $('#v' + v, main); if (el) el.classList.add('picked'); }
  }
  function hideBar() {
    if (bar.hidden && !tb.mode) return;
    bar.hidden = true; tb.mode = null; tb.anchors = []; tb.hid = null;
    main.querySelectorAll('.verse.picked').forEach((x) => x.classList.remove('picked'));
  }
  function openVerseBar(verseEl, viaKeyboard) {
    const v = +verseEl.dataset.v;
    if (tb.mode === 'verse' && tb.verse === v && !viaKeyboard) return hideBar();
    showBar('verse', { verse: v, anchors: [], hid: null });
    const rects = verseEl.getClientRects();
    const r = rects[0] || verseEl.getBoundingClientRect();
    positionBar(r, 6);
    if (viaKeyboard) $('#tbBm').focus();
  }
  function openMarkBar(markEl) {
    const hid = markEl.dataset.hid; const h = store.hl.find((x) => x.id === hid); if (!h) return;
    if (tb.mode === 'mark' && tb.hid === hid) return hideBar();
    showBar('mark', { hid, verse: h.v, anchors: [] });
    positionBar(markEl.getClientRects()[0] || markEl.getBoundingClientRect(), 6);
  }
  // Selection handling. iOS shows its own Copy menu above the words, so ours appears below them.
  let selTimer;
  function evaluateSelection() {
    if (!readerCtx) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      if (tb.mode === 'selection' && !tb.touching) { clearTimeout(tb.hideTimer); tb.hideTimer = setTimeout(() => { if (tb.mode === 'selection' && !tb.touching) hideBar(); }, 350); }
      return;
    }
    const range = sel.getRangeAt(0);
    const anchors = anchorsFromRange(range);
    if (!anchors.length) { if (tb.mode === 'selection') hideBar(); return; }
    showBar('selection', { anchors, hid: null });
    const rs = range.getClientRects();
    const r = rs.length ? rs[rs.length - 1] : range.getBoundingClientRect();
    positionBar(r, 34);
  }
  document.addEventListener('selectionchange', () => { clearTimeout(selTimer); selTimer = setTimeout(evaluateSelection, 180); });
  // Keep the selection alive while a finger or pointer is on the toolbar.
  const touchOn = () => { tb.touching = true; clearTimeout(tb.hideTimer); };
  const touchOff = () => { setTimeout(() => { tb.touching = false; }, 700); };
  bar.addEventListener('touchstart', touchOn, { passive: true });
  bar.addEventListener('touchend', touchOff, { passive: true });
  bar.addEventListener('pointerdown', touchOn);
  bar.addEventListener('pointerup', touchOff);
  bar.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });

  function endAction(msg) {
    const sel = window.getSelection(); if (sel) sel.removeAllRanges();
    hideBar(); toast(msg);
  }
  function applyColor(color) {
    const ctx = readerCtx; if (!ctx) return;
    if (tb.mode === 'selection') {
      tb.anchors.forEach((a) => addHighlight(a, color, false));
      persist(); tb.anchors.forEach((a) => paintVerse(a.el)); endAction('Highlighted in ' + color);
    } else if (tb.mode === 'verse') {
      const el = $('#v' + tb.verse, main); const text = verseText(el);
      addHighlight({ v: tb.verse, s: 0, e: text.length, text }, color, true);
      persist(); paintVerse(el); endAction('Verse highlighted in ' + color);
    } else if (tb.mode === 'mark') {
      const h = store.hl.find((x) => x.id === tb.hid); if (!h) return hideBar();
      h.color = color; h.t = Date.now(); persist(); paintVerse($('#v' + h.v, main)); endAction('Highlight changed to ' + color);
    }
  }
  function clearHighlights() {
    const ctx = readerCtx; if (!ctx) return;
    let verses = [];
    if (tb.mode === 'selection') { tb.anchors.forEach((a) => carve(ctx.id, ctx.ch.n, a.v, a.s, a.e)); verses = tb.anchors.map((a) => a.el); }
    else if (tb.mode === 'verse') { const el = $('#v' + tb.verse, main); carve(ctx.id, ctx.ch.n, tb.verse, 0, 1e9); verses = [el]; }
    else if (tb.mode === 'mark') { const h = store.hl.find((x) => x.id === tb.hid); if (h) { rememberTomb('hl', h.id, Date.now()); store.hl = store.hl.filter((x) => x !== h); verses = [$('#v' + h.v, main)]; } }
    persist(); verses.forEach(paintVerse); endAction('Highlight removed');
  }
  bar.querySelectorAll('.tb-color').forEach((b) => b.addEventListener('click', () => applyColor(b.dataset.color)));
  $('#tbClear').addEventListener('click', clearHighlights);
  $('#tbBm').addEventListener('click', () => { const v = tb.mode === 'selection' ? tb.anchors[0].v : tb.verse; const sel = window.getSelection(); if (sel) sel.removeAllRanges(); hideBar(); toggleBookmark(v); });
  $('#tbShare').addEventListener('click', () => {
    const ctx = readerCtx; if (!ctx || !window.ScriptureShare) return;
    const nums = tb.mode === 'selection' ? Array.from(new Set(tb.anchors.map((a) => a.v))) : [tb.verse];
    const verses = nums.map((n) => ctx.ch.verses.find((x) => x.v === n)).filter(Boolean);
    const sel = window.getSelection(); if (sel) sel.removeAllRanges();
    hideBar();
    window.ScriptureShare.open({ bookId: ctx.id, bookName: ctx.name, ch: ctx.ch.n, verses });
  });
  $('#tbListen').addEventListener('click', () => { const v = tb.mode === 'selection' ? tb.anchors[0].v : tb.verse; const sel = window.getSelection(); if (sel) sel.removeAllRanges(); hideBar(); listenFrom(v); });

  // Taps in the scripture: footnote buttons keep their own handler; highlights and verses open the toolbar.
  main.addEventListener('click', (e) => {
    if (!readerCtx || e.target.closest('.fn')) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;               // finishing a selection, not a tap
    const mk = e.target.closest('mark.hl');
    if (mk) return openMarkBar(mk);
    const vs = e.target.closest('.scripture .verse');
    if (vs) return openVerseBar(vs, false);
    if (!e.target.closest('.hlbar')) hideBar();
  });
  main.addEventListener('keydown', (e) => {
    const sup = e.target.closest && e.target.closest('.vnum[role="button"]');
    if (sup && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openVerseBar(sup.closest('.verse'), true); }
  });
  document.addEventListener('click', (e) => { if (tb.mode && !e.target.closest('.hlbar') && !e.target.closest('#main')) hideBar(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && tb.mode) { const f = tb.mode === 'verse' ? $('#v' + tb.verse, main) : null; hideBar(); if (f) { const s = $('.vnum', f); s && s.focus(); } } });

  // ---------- Listening (Web Speech API) ----------
  const SPEECH = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  const synth = SPEECH ? window.speechSynthesis : null;
  const sl = { endAt: 0, eoc: false, fading: false, iv: 0, volOk: null };   // sleep timer state
  const au = { active: false, playing: false, items: [], i: 0, c: 0, token: 0, advancing: false, utt: null, t0: 0, book: null, ch: null, voices: [], rt: 0, lastEl: null, mode: 'tts', rec: null, times: [], switching: false };
  const player = $('#player');

  function chunkText(text) {
    const sentences = text.match(/[^.!?;:]+(?:[.!?;:]+["'”’)\]]*|$)\s*/g) || [text];
    const out = []; let buf = '';
    const flush = () => { if (buf.trim()) out.push(buf.trim()); buf = ''; };
    for (const s of sentences) {
      if (s.length > 220) {                              // very long sentence: split at spaces
        flush();
        let rest = s;
        while (rest.length > 220) { let k = rest.lastIndexOf(' ', 220); if (k < 60) k = 220; out.push(rest.slice(0, k).trim()); rest = rest.slice(k); }
        buf = rest; continue;
      }
      if (buf && (buf + s).length > 220) flush();
      buf += s;
    }
    flush();
    return out.length ? out : [text];
  }
  function buildItems(book, ch) {
    const items = [{ v: 0, kind: 'intro', text: `${book.name}, chapter ${ch.n}.` }];
    if (ch.title) items.push({ v: 0, kind: 'title', text: plain(ch.title).replace(/\s+/g, ' ').trim() });
    ch.verses.forEach((x) => items.push({ v: x.v, kind: 'verse', text: plain(x.text).replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim() }));
    items.forEach((it) => { it.chunks = chunkText(it.text); });
    return items.filter((it) => it.text);
  }
  const itemEl = (it) => (it.kind === 'verse' ? document.getElementById('v' + it.v) : it.kind === 'title' ? $('.ch-title', main) : null);
  function markSpeaking() {
    main.querySelectorAll('.speaking').forEach((x) => x.classList.remove('speaking'));
    const it = au.items[au.i];
    if (!au.active || !it || !readerCtx || readerCtx.id !== au.book || readerCtx.ch.n !== au.ch) return;
    const el = itemEl(it);
    if (!el) return;
    el.classList.add('speaking');
    const r = el.getBoundingClientRect(), top = 70, bottom = window.innerHeight - 150;
    if (r.top < top || r.bottom > bottom) el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function voiceList() {
    const all = synth ? synth.getVoices() : [];
    const en = all.filter((v) => /^en([-_]|$)/i.test(v.lang));
    return en.length ? en : all;
  }
  // Rank voices: Premium / Enhanced / Natural / Neural / Siri / Google / Microsoft Online first, novelty and robotic voices last.
  const NOVELTY = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;
  const FAMILIAR = /\b(ava|zoe|evan|nathan|allison|susan|samantha|alex|daniel|karen|moira|serena|tessa|tom|nicky|aaron|jenny|aria|guy|davis|libby|ryan|sonia)\b/i;
  function voiceTier(v) {
    const t = (v.name || '') + ' ' + (v.voiceURI || '');
    if (/premium/i.test(t)) return 'Premium';
    if (/enhanced/i.test(t)) return 'Enhanced';
    if (/natural|neural/i.test(t)) return 'Natural';
    if (/siri/i.test(t)) return 'Siri';
    if (/^microsoft.*online/i.test(v.name || '') || /online/i.test(v.name || '')) return 'Online';
    if (/^google/i.test(v.name || '')) return 'Google';
    return '';
  }
  function voiceScore(v) {
    const tier = voiceTier(v), n = v.name || '';
    let s = { Premium: 60, Enhanced: 52, Natural: 58, Siri: 54, Online: 46, Google: 36 }[tier] || 0;
    if (FAMILIAR.test(n)) s += 12;
    if (/espeak|compact|robot/i.test(n + ' ' + (v.voiceURI || ''))) s -= 25;
    if (NOVELTY.test(n)) s -= 80;
    const lg = (v.lang || '').replace('_', '-');
    s += /^en-US$/i.test(lg) ? 8 : /^en-(GB|AU|CA|IE|IN)$/i.test(lg) ? 5 : /^en/i.test(lg) ? 2 : 0;
    if (v.localService) s += 2;
    if (v.default) s += 1;
    return s;
  }
  function rankVoices(list) { return list.slice().sort((a, b) => voiceScore(b) - voiceScore(a) || String(a.name).localeCompare(String(b.name))); }
  function bestVoice(list) { return rankVoices(list)[0] || null; }
  function pickVoice() {
    const list = voiceList();
    if (settings.voice) {
      const v = list.find((x) => x.voiceURI === settings.voice) || (settings.voiceName && list.find((x) => x.name === settings.voiceName));
      if (v) return v;
    }
    return bestVoice(list);
  }
  function fillVoices() {
    const sel = $('#plVoice'); if (!sel) return;
    const list = rankVoices(voiceList());
    const best = list[0] || null;
    const label = (v) => `${v.name}${voiceTier(v) && !new RegExp(voiceTier(v), 'i').test(v.name) ? ' · ' + voiceTier(v) : ''} (${v.lang})`;
    sel.innerHTML = `<option value="">Automatic${best ? ' (' + esc(best.name) + ')' : ''}</option>` + list.map((v) => `<option value="${esc(v.voiceURI)}">${esc(label(v))}</option>`).join('');
    sel.value = list.some((v) => v.voiceURI === settings.voice) ? settings.voice : '';
    const cur = pickVoice(), hq = cur && voiceScore(cur) >= 46 && voiceTier(cur);
    const hint = $('#plHq');
    if (hint) hint.textContent = !cur ? 'No voices found yet.' : hq ? `Using ${cur.name} (${voiceTier(cur)}).` : `Only basic voices found. Using ${cur.name}.`;
  }
  if (SPEECH) {
    fillVoices();
    if (synth.addEventListener) synth.addEventListener('voiceschanged', fillVoices); else synth.onvoiceschanged = fillVoices;
    // Safari on iPhone often loads voices late and may never send "voiceschanged": look a few more times.
    let tries = 0;
    const poll = setInterval(() => { tries++; if (synth.getVoices().length || tries > 20) { fillVoices(); clearInterval(poll); } }, 400);
  }

  function speakNow() {
    if (!au.active) return;
    const it = au.items[au.i];
    if (!it) return finishChapter();
    const text = it.chunks[au.c];
    const tok = ++au.token;
    markSpeaking(); updatePlayer();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = Number(settings.rate) || 1;
    const v = pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-US';
    u.onend = () => { if (tok === au.token && au.playing) stepForward(); };
    u.onerror = (e) => {
      if (tok !== au.token) return;
      if (e && (e.error === 'interrupted' || e.error === 'canceled')) return;
      pauseAudio(); toast('The voice stopped. Tap play to try again.');
    };
    au.utt = u;                        // keep a reference: Safari can drop an utterance that is garbage-collected mid-speech
    au.t0 = Date.now();
    try { synth.speak(u); } catch (err) { pauseAudio(); }
  }
  function stepForward() {
    const it = au.items[au.i];
    if (it && au.c + 1 < it.chunks.length) au.c++;
    else { au.i++; au.c = 0; }
    if (au.i >= au.items.length) return finishChapter();
    speakNow();
  }
  // Cancel the current speech, then (optionally) speak again after a short pause. iOS drops a speak() that comes right after cancel().
  function restartSoon() {
    au.token++; clearTimeout(au.rt);
    try { synth.cancel(); } catch (e) {}
    if (au.playing) au.rt = setTimeout(speakNow, 90);
  }
  function startAudio(fromVerse) {
    const ctx = readerCtx; if (!ctx) return;
    const saved = fromVerse == null ? savedAudioHere() : null;
    const verse = fromVerse || (saved && saved.v) || 0;
    const atTime = saved && saved.mode === 'rec' && saved.time ? saved.time : undefined;
    clearTimeout(au.rt);
    if (SPEECH && (synth.speaking || synth.pending)) { try { synth.cancel(); } catch (e) {} }
    au.items = buildItems({ name: ctx.name }, ctx.ch);
    au.book = ctx.id; au.ch = ctx.ch.n; au.c = 0;
    au.i = 0;
    if (verse) { const k = au.items.findIndex((it) => it.kind === 'verse' && it.v === verse); if (k >= 0) au.i = k; }
    au.active = true; au.playing = true;
    player.hidden = false; document.body.classList.add('has-player');
    if (startNarration(ctx, verse, atTime)) return;   // a recording, when there is one for this chapter
    if (!SPEECH) { stopAudio(); toast('Listening is not available for this chapter on this browser.'); return; }
    au.mode = 'tts';
    speakNow();                        // called straight from the tap, as iOS requires
  }
  function listenFrom(v) { startAudio(v); }
  function pauseAudio() {
    if (!au.active) return;
    writeAudioPosition(true);
    if (au.mode === 'rec') return pauseRec();
    au.playing = false; au.token++; clearTimeout(au.rt);
    try { synth.cancel(); } catch (e) {}
    updatePlayer();
  }
  function resumeAudio() {            // starts the current sentence again: more dependable on iOS than synth.resume()
    if (!au.active) return;
    if (au.mode === 'rec') return resumeRec();
    au.playing = true; speakNow();
  }
  function stopAudio() {
    if (au.active) writeAudioPosition(true);
    au.active = false; au.playing = false; au.token++; clearTimeout(au.rt);
    stopRec();
    if (SPEECH) { try { synth.cancel(); } catch (e) {} }
    player.hidden = true; document.body.classList.remove('has-player');
    main.querySelectorAll('.speaking').forEach((x) => x.classList.remove('speaking'));
    updatePlayer();
  }
  function togglePlay() { if (!au.active) startAudio(); else if (au.playing) pauseAudio(); else resumeAudio(); }
  function skipVerse(dir) {
    if (!au.active) return;
    if (au.mode === 'rec') { skipRec(dir); writeAudioPosition(true); return; }
    let k = au.i + dir;
    while (k >= 0 && k < au.items.length && au.items[k].kind !== 'verse') k += dir;
    if (k < 0 || k >= au.items.length) { if (dir > 0) return finishChapter(); k = 0; }
    au.i = k; au.c = 0;
    if (au.playing) { markSpeaking(); restartSoon(); } else { markSpeaking(); updatePlayer(); }
    writeAudioPosition(true);
  }
  // Where does listening go after the last verse? The next chapter, or the next book that has chapters ready.
  function nextTarget() {
    if (!catalog || au.book == null) return null;
    const b = catalog.books.find((x) => x.id === au.book);
    const later = b.translated.filter((n) => n > au.ch).sort((x, y) => x - y)[0];
    if (later) return `#/read/${b.id}/${later}`;
    const k = catalog.books.findIndex((x) => x.id === au.book);
    const nb = catalog.books.slice(k + 1).find((x) => x.translated.length && x.file);
    return nb ? `#/read/${nb.id}/${nb.translated[0]}` : null;
  }
  function finishChapter() {
    if (sl.eoc) { sleepReset(); stopAudio(); toast('Sleep timer: stopped at the end of the chapter.'); return; }
    if (sl.endAt && Date.now() >= sl.endAt) { sleepFire(); return; }
    const nxt = settings.autoNext ? nextTarget() : null;
    if (!nxt) { stopAudio(); toast('Finished the chapter.'); return; }
    if (isDub(au.rec?.voice)) {
      const target = /^#\/read\/([^/]+)\/(\d+)/.exec(nxt);
      if (!target || !dubs.indexed(dubCatalog, au.rec.voice, target[1], Number(target[2]))) {
        stopAudio(); toast('There’s no translated recording for the next chapter.'); return;
      }
    }
    au.advancing = true; au.token++;
    chainRec(nxt);                      // recordings roll straight into the next chapter, even with the screen locked
    location.hash = nxt;                // reader() starts the new chapter when it has drawn it
  }
  function updatePlayer() {
    const it = au.items[au.i];
    const label = au.playing ? 'Pause' : au.active ? 'Resume' : 'Listen';
    const pb = $('#plPlay'); if (pb) { pb.setAttribute('aria-label', label === 'Listen' ? 'Play' : label); pb.dataset.state = au.playing ? 'playing' : 'paused'; }
    const lb = $('#listenBtn');
    if (lb) {
      const here = au.active && readerCtx && readerCtx.id === au.book && readerCtx.ch.n === au.ch;
      const saved = !here ? savedAudioHere() : null;
      const resumeAt = saved ? ('▶ Resume at ' + saved.ch + ':' + (saved.v || 1)) : '';
      lb.textContent = here ? (au.playing ? (au.mode === 'rec' && !au.rec ? 'Preparing audio…' : '❚❚ Pause') : '▶ Resume listening') : (resumeAt || '▶ Listen to this chapter');
      lb.setAttribute('aria-pressed', String(!!(here && au.playing)));
    }
    const now = $('#plNow');
    if (now && au.active) {
      const bk = catalog && catalog.books.find((x) => x.id === au.book);
      now.textContent = `${bk ? bk.name : ''} ${au.ch}${it && it.kind === 'verse' ? ':' + it.v : ''}${au.playing ? '' : ' (paused)'}${au.spk && au.mode === 'rec' ? ' · ' + au.spk : ''}${sleepSuffix()}`;
    }
  }
  $('#plPlay').addEventListener('click', togglePlay);
  $('#plStop').addEventListener('click', stopAudio);
  $('#plPrev').addEventListener('click', () => skipVerse(-1));
  $('#plNext').addEventListener('click', () => skipVerse(1));
  $('#plOpts').addEventListener('click', () => { const o = $('#plOptions'); o.hidden = !o.hidden; $('#plOpts').setAttribute('aria-expanded', String(!o.hidden)); });
  $('#plRate').value = String(settings.rate);
  if ($('#plRate').value === '') $('#plRate').value = '1';
  $('#plRate').addEventListener('change', (e) => { settings.rate = parseFloat(e.target.value) || 1; touchAudioSettings(); if (au.mode === 'rec') audioEl.playbackRate = settings.rate; else if (au.active && au.playing) restartSoon(); });
  $('#plVoice').addEventListener('change', (e) => { settings.voice = e.target.value; const pv = voiceList().find((x) => x.voiceURI === settings.voice); settings.voiceName = pv ? pv.name : ''; fillVoices(); touchAudioSettings(); if (au.active && au.playing && au.mode !== 'rec') restartSoon(); });
  $('#plAuto').checked = settings.autoNext !== false;
  $('#plAuto').addEventListener('change', (e) => { settings.autoNext = e.target.checked; touchAudioSettings(); });
  main.addEventListener('click', (e) => { if (e.target.closest('#listenBtn')) togglePlay(); });
  // If the phone silently stopped speaking (screen lock, a call, Siri), show Play instead of pretending to play.
  document.addEventListener('visibilitychange', () => {
    if (!SPEECH || au.mode === 'rec' || !au.active || document.hidden || !au.playing) return;
    setTimeout(() => { if (au.playing && !synth.speaking && !synth.pending) pauseAudio(); }, 400);
  });
  window.addEventListener('pagehide', () => { writeAudioPosition(true); if (SPEECH) try { synth.cancel(); } catch (e) {} });
  // Safety net: some browsers never send "end" for a sentence. If nothing is speaking for a while, move on.
  setInterval(() => {
    if (!SPEECH || au.mode === 'rec' || !au.active || !au.playing || document.hidden) return;
    if (!synth.speaking && !synth.pending && Date.now() - au.t0 > 2500) { au.token++; stepForward(); }
  }, 1500);

  // ---------- Recorded narration (local MP3 or Hugging Face Opus) ----------
  // Natural recordings (Kokoro-82M, Apache-2.0) live in a public dataset. A chapter plays from its recording only when the
  // recording's source-text hash matches the text on screen; otherwise the device voice reads it (see /audio README).
  const REC_BASE = 'https://huggingface.co/datasets/pdoggjoe/clay-jar-treasure-audio/resolve/main/';
  const LOCAL_REC_BASE = 'audio/recordings/';
  const LOCAL_REC_VOICES = ['am_oak', 'af_mica']; // Full cast paused pending pronunciation QA.
  const REC_VOICES = { am_oak: 'Single narration (male) · Oak', af_mica: 'Single narration (female) · Mica', drama_cast: 'Dramatized narration · Full cast', af_heart: 'Single narration (female) · Legacy recording', am_michael: 'Single narration (male) · Legacy recording', drama_f: 'Dramatized narration · Female narrator', drama_m: 'Dramatized narration · Male narrator' };
  // A dramatized chapter that is not recorded yet plays in the matching plain recorded voice (and that falls back to the device voice).
  const REC_FALLBACK = { drama_f: 'af_heart', drama_m: 'am_michael' };
  const audioEl = document.createElement('audio');
  audioEl.id = 'plAudio'; audioEl.preload = 'auto'; audioEl.setAttribute('playsinline', ''); audioEl.hidden = true;
  player.appendChild(audioEl);
  function savedAudioHere() {
    const a = readJSON('ctb-audio');
    if (!readerCtx || !a || a.book !== readerCtx.id || a.ch !== readerCtx.ch.n) return null;
    if (!(a.v > 0 || a.time > 0)) return null;
    return a;
  }
  let audioSavedAt = 0;
  function writeAudioPosition(force) {
    if (!au.book || au.ch == null) return;
    const it = au.items[au.i];
    const v = it && it.kind === 'verse' ? it.v : 0;
    const time = au.mode === 'rec' ? Math.round((audioEl.currentTime || 0) * 10) / 10 : 0;
    const now = Date.now();
    if (!force && now - audioSavedAt < 20000) return;
    const prev = readJSON('ctb-audio');
    if (!force && prev.book === au.book && prev.ch === au.ch && (prev.v || 0) === v && Math.abs((prev.time || 0) - time) < 1 && prev.mode === (au.mode === 'rec' ? 'rec' : 'tts')) return;
    audioSavedAt = now;
    const bk = catalog && catalog.books.find((x) => x.id === au.book);
    const rec = {
      book: au.book, name: bk ? bk.name : (readerCtx && readerCtx.id === au.book ? readerCtx.name : (prev.name || '')),
      ch: au.ch, v, time, mode: au.mode === 'rec' ? 'rec' : 'tts', narr: settings.narr || '', t: now
    };
    try { localStorage.setItem('ctb-audio', JSON.stringify(rec)); } catch (e) {}
    noteSync('audio');
  }
  // ---- Sleep timer: counts down by the clock (Date.now), so it stays right if the screen locks.
  // Fades the recording's volume over the last few seconds where the browser allows it (not iPhone), then pauses.
  const SLEEP_FADE_MS = 8000;
  const sleepActive = () => sl.endAt > 0 || sl.eoc;
  function sleepFmt(ms) {
    const t = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
  }
  function sleepSuffix() { return sl.eoc ? ' · Sleep: end of chapter' : sl.endAt ? ' · Sleep ' + sleepFmt(sl.endAt - Date.now()) : ''; }
  function volumeAdjustable() {                        // iPhone and iPad ignore element.volume
    if (sl.volOk == null) { try { const v = audioEl.volume; audioEl.volume = 0.5; sl.volOk = Math.abs(audioEl.volume - 0.5) < 0.01; audioEl.volume = v; } catch (e) { sl.volOk = false; } }
    return sl.volOk;
  }
  function sleepRestoreVolume() { sl.fading = false; try { audioEl.volume = 1; } catch (e) {} }
  function sleepRender() {
    const go = $('#plSleepGo'), left = $('#plSleepLeft'); if (!go || !left) return;
    const on = sleepActive();
    go.textContent = on ? 'Cancel timer' : 'Start timer';
    left.textContent = sl.eoc ? 'Stops at the end of this chapter.' : sl.endAt ? 'Stops in ' + sleepFmt(sl.endAt - Date.now()) : 'Sleep timer is off.';
    const c = $('#plSleep').value === 'custom'; $('#plSleepCustom').hidden = !c;
    if (au.active) updatePlayer();
  }
  function sleepReset() {                              // forget the running timer; keeps the remembered choice
    sl.endAt = 0; sl.eoc = false; clearInterval(sl.iv); sl.iv = 0;
    if (sl.fading) sleepRestoreVolume();
    sleepRender();
  }
  function sleepCancel() {
    const was = sleepActive(); sleepReset();
    if (was) toast('Sleep timer cancelled.');
  }
  function sleepFire() {
    sleepReset();
    if (au.active && au.playing) pauseAudio();
    sleepRestoreVolume();
    toast('Sleep timer ended. Playback paused.');
  }
  function sleepCheck() {
    if (!sl.endAt) return;
    const left = sl.endAt - Date.now();
    if (left <= 0) return sleepFire();
    if (left <= SLEEP_FADE_MS && au.active && au.playing && au.mode === 'rec' && volumeAdjustable()) {
      sl.fading = true;
      try { audioEl.volume = Math.max(0, Math.min(1, left / SLEEP_FADE_MS)); } catch (e) {}
    }
    sleepRender();
  }
  function sleepStartMs(ms) {
    sleepReset();
    sl.endAt = Date.now() + ms;
    sl.iv = setInterval(sleepCheck, 500);
    sleepRender();
  }
  function sleepShowErr(msg) { const e = $('#plSleepErr'); e.textContent = msg || ''; e.hidden = !msg; }
  function sleepChoose(start) {                        // read the select (and custom box), then start or cancel
    const v = $('#plSleep').value; sleepShowErr('');
    settings.sleepChoice = v; touchAudioSettings();
    if (v === 'off') { sleepCancel(); return; }
    if (v === 'eoc') { sleepReset(); sl.eoc = true; sleepRender(); toast('Sleep timer: stops at the end of this chapter.'); return; }
    let min;
    if (v === 'custom') {
      if (!start) { sleepRender(); return; }
      const raw = $('#plSleepMin').value.trim();
      min = /^\d+$/.test(raw) ? parseInt(raw, 10) : NaN;
      if (!(min >= 1 && min <= 600)) { sleepShowErr('Enter a whole number of minutes from 1 to 600.'); return; }
      settings.sleepCustom = min; touchAudioSettings();
    } else min = parseInt(v, 10);
    sleepStartMs(min * 60000);
    toast(`Sleep timer set for ${min} minute${min === 1 ? '' : 's'}.`);
  }
  (function initSleep() {
    const sel = $('#plSleep'); if (!sel) return;
    sel.value = [...sel.options].some((o) => o.value === settings.sleepChoice) ? settings.sleepChoice : 'off';
    $('#plSleepMin').value = String(settings.sleepCustom || 20);
    sel.addEventListener('change', () => { sleepChoose(sleepActive() && sel.value !== 'custom'); });
    $('#plSleepGo').addEventListener('click', () => { if (sleepActive()) sleepCancel(); else if (sel.value === 'off') sleepShowErr('Pick a time first.'); else sleepChoose(true); });
    $('#plSleepMin').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); sleepChoose(true); } });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) sleepCheck(); });
    audioEl.addEventListener('timeupdate', sleepCheck);         // keeps firing in the background while audio plays
    audioEl.addEventListener('play', () => { if (!sl.fading) try { audioEl.volume = 1; } catch (e) {} });
    sleepRender();
  })();
  let recIndex = null, customRecordings = []; const recCache = new Map();
  let pendingLocalIndex = true, pendingRemoteIndex = true, recRemoteP;
  function loadRecIndex() {
    const sync = (base) => fetch(base + 'index.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const local = { base: LOCAL_REC_BASE, origin: 'local', voices: null };
    const remote = { base: REC_BASE, origin: 'hugging-face', voices: null };
    customRecordings = [local, remote];
    function install(entry, data) {
      entry.voices = data && data.voices;
      const voices = Object.assign({}, remote.voices);
      for (const voice of Object.keys(voices)) if (/^drama(?:_|$)/.test(voice)) delete voices[voice];
      for (const voice of LOCAL_REC_VOICES) {
        delete voices[voice];
        if (customRecordings.some(({ voices: catalog }) => catalog && catalog[voice] &&
          Object.values(catalog[voice]).some((chapters) => chapters && Object.values(chapters)
            .some((hash) => typeof hash === 'string' && /^[0-9a-f]{12}$/.test(hash))))) voices[voice] = true;
      }
      if (Object.keys(voices).length) { recIndex = { voices }; fillNarr(); }
    }
    // Start both requests, but don't gate the same-site MP3s on the external host.
    recRemoteP = sync(REC_BASE).then((data) => { pendingRemoteIndex = false; install(remote, data); });
    return sync(LOCAL_REC_BASE).then((data) => { pendingLocalIndex = false; install(local, data); return recIndex; });
  }
  const recIndexP = loadRecIndex();
  const dubs = window.BibleAudioDubs;
  let dubCatalog = null, dubPending = true;
  const isDub = (voice) => !!dubs?.isDub(voice);
  const dubIndexP = dubs ? dubs.loadIndex(fetch).then((catalog) => {
    dubCatalog = catalog; dubPending = false; fillNarr();
  }) : Promise.resolve().then(() => { dubPending = false; });
  const dubNote = 'Machine-assisted audio translation. The official Bible text is in English.';
  const dubUnavailable = 'This translated audio isn’t available here. Choose another narration in Audio settings.';
  function showDubProblem(message) {
    stopAudio(); updateNarrNote();
    player.hidden = false; document.body.classList.add('has-player');
    $('#plNow').textContent = message; toast(message);
  }
  function indexedLocalVoice(ctx) {
    const local = customRecordings.find((source) => source.origin === 'local');
    if (!ctx || !local || !local.voices) return '';
    for (const voice of ['am_oak', 'af_mica']) {
      const hash = local.voices[voice]?.[ctx.id]?.[String(ctx.ch.n)];
      if (typeof hash === 'string' && /^[0-9a-f]{12}$/.test(hash)) return voice;
    }
    return '';
  }
  function narrVoice() {
    if (/^drama(?:_|$)/.test(settings.narr || '')) settings.narr = '';
    if (isDub(settings.narr)) return settings.narr;
    if (!recIndex) return '';
    const c = settings.narr;
    if (c === 'device') return '';
    if (c && recIndex.voices[c]) return c;
    const covered = indexedLocalVoice(readerCtx);
    if (covered) return covered;
    return recIndex.voices.af_heart ? 'af_heart' : recIndex.voices.am_oak ? 'am_oak' : recIndex.voices.af_mica ? 'af_mica' : recIndex.voices.am_michael ? 'am_michael' : '';
  }
  function fillNarr() {
    const sel = $('#plNarr'), wrap = $('#plNarrWrap'); if (!sel || !wrap) return;
    const vs = Object.keys(REC_VOICES).filter((v) => !/^drama(?:_|$)/.test(v) && recIndex && recIndex.voices[v]);
    const localized = readerCtx ? (dubs?.available(dubCatalog, readerCtx.id, readerCtx.ch.n) || []) : [];
    const chosen = settings.narr;
    if (isDub(chosen) && !localized.includes(chosen)) localized.push(chosen);
    vs.push(...localized);
    if (!vs.length) { wrap.hidden = true; return; }
    sel.innerHTML = vs.map((v) => `<option value="${v}"${isDub(v) ? ' translate="no" class="notranslate"' : ''}>${REC_VOICES[v] || dubs.labels[v]}</option>`).join('') + '<option value="device">Device voice</option>';
    sel.value = narrVoice() || 'device'; wrap.hidden = false; $('#plNarrNote').hidden = false; updateNarrNote();
  }
  async function sha12(str) {
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return Array.from(new Uint8Array(d)).slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  const chapterHash = (ch) => sha12(ch.verses.map((v) => v.text).join('\n') + (ch.title ? '\n' + ch.title : ''));
  function recFor(bookId, ch, voice) {
    voice = voice || narrVoice(); if (!voice || /^drama(?:_|$)/.test(voice)) return null;
    const key = voice + '/' + bookId + '/' + ch.n;
    const cached = recCache.get(key);
    if (cached && (!cached.done || !cached.retry)) return cached;
    if (isDub(voice)) {
      const ent = { done: false, info: null, promise: null, fellBack: false };
      ent.promise = dubIndexP.then(() => dubs.recording(dubCatalog, voice, bookId, ch, chapterHash, fetch))
        .catch(() => null).then((info) => { ent.done = true; ent.info = info; return info; });
      recCache.set(key, ent); return ent;
    }
    const first = recOne(bookId, ch, voice), fb = REC_FALLBACK[voice];
    if (!fb) { recCache.set(key, first); return first; }
    const ent = { done: false, info: null, promise: null, fellBack: false, retry: false };
    const fin = (info, fell) => { ent.info = info ? Object.assign({}, info, { sel: voice }) : null; ent.fellBack = !!(info && fell); ent.done = true; return ent.info; };
    ent.promise = first.promise.then((i) => {
      if (i) return fin(i, false);
      const fallback = recOne(bookId, ch, fb);
      return fallback.promise.then((j) => {
        ent.retry = first.retry || fallback.retry;
        return fin(j, true);
      });
    }).catch(() => fin(null, false));
    recCache.set(key, ent); return ent;
  }
  function recOne(bookId, ch, voice) {
    const key = 'r/' + voice + '/' + bookId + '/' + ch.n;
    const cached = recCache.get(key);
    if (cached && (!cached.done || !cached.retry)) return cached;
    const ent = { done: false, info: null, promise: null, retry: false };
    const custom = LOCAL_REC_VOICES.includes(voice);
    const sources = custom ? customRecordings : [{ base: REC_BASE, origin: 'hugging-face', voices: recIndex && recIndex.voices }];
    const indexed = sources.map(({ base, origin, voices }) => ({
      base, origin, want: voices?.[voice]?.[bookId]?.[String(ch.n)]
    })).filter(({ want }) => typeof want === 'string' && /^[0-9a-f]{12}$/.test(want));
    if (!indexed.length || !(window.crypto && crypto.subtle)) { ent.done = true; ent.promise = Promise.resolve(null); }
    else ent.promise = (async () => {
      const h = await chapterHash(ch);
      const matches = indexed.filter(({ want }) => want === h);
      for (const source of matches) {
        try {
          const base = source.base + voice + '/' + bookId + '/' + ch.n;
          const r = await fetch(base + '.json');
          if (!r.ok) {
            // A prefetch made while the connection was interrupted must not
            // permanently blacklist a valid recording for the next chapter.
            if (r.status >= 500 || r.status === 408 || r.status === 429) ent.retry = true;
            continue;
          }
          const meta = await r.json(); if (meta.h !== h) continue;
          if (custom) {
            // Each version has its own complete time map. Never apply another version's offsets.
            let prev = -1;
            if (!meta.v || !ch.verses.every(({ v }) => {
              const start = meta.v[String(v)];
              if (typeof start !== 'number' || !Number.isFinite(start) || start < 0 || start <= prev) return false;
              prev = start; return true;
            })) continue;
            if (meta.duration != null && (typeof meta.duration !== 'number' || !Number.isFinite(meta.duration) || meta.duration <= prev)) continue;
          }
          const mp3 = custom && (source.origin === 'local' || meta.format === 'mp3');
          ent.retry = false;
          ent.info = { url: base + (mp3 ? '.mp3' : '.opus'), meta, book: bookId, ch: ch.n, voice, origin: source.origin };
          return ent.info;
        } catch (e) { ent.retry = true; /* interrupted fetch: try other sources or a later lookup */ }
      }
      return null;
    })().catch(() => null).then((i) => { ent.done = true; return i; });
    recCache.set(key, ent); return ent;
  }
  function nextFor(id, n) {
    if (!catalog) return null;
    const b = catalog.books.find((x) => x.id === id); if (!b) return null;
    const later = b.translated.filter((m) => m > n).sort((x, y) => x - y)[0];
    if (later) return { id, n: later };
    const k = catalog.books.findIndex((x) => x.id === id);
    const nb = catalog.books.slice(k + 1).find((x) => x.translated.length && x.file);
    return nb ? { id: nb.id, n: nb.translated[0] } : null;
  }
  function prefetchNext(id, n) {
    if (!settings.autoNext || !recIndex) return;
    const nx = nextFor(id, n); if (!nx) return;
    loadBook(nx.id).then((bk) => { const c = bk && bk.chapters.find((x) => x.n === nx.n); if (c) recFor(nx.id, c); }).catch(() => {});
  }
  async function prepNarration(book, ch) {
    try {
      if (isDub(settings.narr)) await dubIndexP; else await recIndexP;
      fillNarr();
      const e = recFor(book.id, ch);
      if (e) await e.promise;
      updateNarrNote();
      if (e && e.info) prefetchNext(book.id, ch.n);
    } catch (err) {}
  }
  function updateNarrNote() {
    const n = $('#plNarrNote'); if (!n) return;
    if (isDub(settings.narr)) {
      const ctx = readerCtx;
      const ent = ctx && recCache.get(settings.narr + '/' + ctx.id + '/' + ctx.ch.n);
      const ready = ctx && dubs.indexed(dubCatalog, settings.narr, ctx.id, ctx.ch.n);
      n.textContent = !dubPending && (!ready || (ent && ent.done && !ent.info)) ? dubUnavailable : dubNote;
      return;
    }
    if (!recIndex) return;
    const v = narrVoice();
    if (!v) { n.textContent = 'Reading with your device voice.'; return; }
    if (!readerCtx) { n.textContent = ''; return; }
    const e = recCache.get(v + '/' + readerCtx.id + '/' + readerCtx.ch.n);
    n.textContent = e && e.done ? (e.info ? (e.fellBack ? 'No matching dramatized recording for this chapter. A single recorded narrator will read it.' : 'A matching recording is ready for this chapter.') : 'No matching recording for this chapter. Your device voice will read it.') : 'Recordings vary by chapter.';
  }
  function startNarration(ctx, fromVerse, atTime, mayRetry = true) {
    if (isDub(settings.narr)) {
      const e = recFor(ctx.id, ctx.ch, settings.narr);
      const play = (info) => {
        if (!info) { showDubProblem(dubUnavailable); return; }
        // Saved seconds from a differently timed recording are not portable.
        playRec(info, fromVerse);
      };
      au.mode = 'rec';
      if (e.done) play(e.info);
      else {
        au.rec = null; au.times = []; au.spk = '';
        if (!audioEl.paused) { try { audioEl.pause(); } catch (err) {} }
        const token = ++au.token;
        updatePlayer();
        e.promise.then((info) => {
          if (au.token !== token || !au.active || !au.playing) return;
          if (sl.endAt && Date.now() >= sl.endAt) { sleepFire(); return; }
          play(info);
        });
      }
      return true;
    }
    const voice = narrVoice();
    const explicitRemote = settings.narr && !LOCAL_REC_VOICES.includes(settings.narr);
    const needRemote = explicitRemote || (!settings.narr && !indexedLocalVoice(ctx)) || !voice;
    const waitForIndex = settings.narr === 'device' ? null : pendingLocalIndex ? recIndexP :
      pendingRemoteIndex && needRemote ? recRemoteP : null;
    if (waitForIndex) {
      au.mode = 'rec';
      const token = ++au.token;
      updatePlayer();
      waitForIndex.then(() => {
        if (token !== au.token || !au.active || !au.playing) return;
        if (startNarration(ctx, fromVerse, atTime, mayRetry)) return;
        if (SPEECH) speakNow(); else stopAudio();
      });
      return true;
    }
    const e = recFor(ctx.id, ctx.ch);
    if (!e || (e.done && !e.info)) { au.mode = 'tts'; return false; }
    au.mode = 'rec';
    if (e.info) { playRec(e.info, fromVerse, atTime); return true; }
    const tok = ++au.token;                                             // still checking the recording: wait for it
    updatePlayer();
    e.promise.then((info) => {
      if (tok !== au.token || !au.active) return;
      if (info) { playRec(info, fromVerse, atTime); return; }
      if (mayRetry && e.retry && startNarration(ctx, fromVerse, atTime, false)) return;
      au.mode = 'tts'; if (SPEECH) speakNow(); else stopAudio();
    });
    return true;
  }
  const recTimes = (info) => au.items.map((it) => (it.kind === 'verse' ? info.meta.v[String(it.v)] : info.meta[it.kind]));
  function playRec(info, fromVerse, atTime) {
    au.rec = info; au.times = recTimes(info); au.i = 0;
    let start = 0;
    if (fromVerse) { const k = au.items.findIndex((it) => it.kind === 'verse' && it.v === fromVerse); if (k >= 0 && au.times[k] != null) { au.i = k; start = au.times[k]; } }
    if (typeof atTime === 'number' && atTime > start) start = atTime;
    au.switching = true; au.mode = 'rec';
    if (audioEl.getAttribute('data-src') !== info.url) { audioEl.src = info.url; audioEl.setAttribute('data-src', info.url); }
    audioEl.playbackRate = Number(settings.rate) || 1;
    const seek = () => { try { audioEl.currentTime = start; } catch (e) {} };
    if (audioEl.readyState >= 1) seek(); else audioEl.addEventListener('loadedmetadata', seek, { once: true });
    au.playing = true;
    const pr = audioEl.play();
    if (pr && pr.catch) pr.catch((err) => { if (au.mode === 'rec' && au.active && err && err.name !== 'AbortError') { pauseRec(); toast('The recording could not start. Tap play to try again.'); } });
    au.switching = false;
    setMediaSession(); markSpeaking(); updatePlayer();
    prefetchNext(info.book, info.ch);
  }
  function pauseRec() { au.playing = false; au.token++; try { audioEl.pause(); } catch (e) {} updatePlayer(); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused'; }
  function resumeRec() {
    if (!au.rec) { startAudio(); return; }
    au.playing = true; updatePlayer();
    const pr = audioEl.play();
    if (pr && pr.catch) pr.catch(() => { pauseRec(); toast('The recording could not start. Tap play to try again.'); });
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
  }
  function stopRec() {
    if (au.mode !== 'rec' && !au.rec) return;
    try { audioEl.pause(); } catch (e) {}
    au.mode = 'tts'; au.rec = null; au.times = []; au.spk = '';
    if ('mediaSession' in navigator) { try { navigator.mediaSession.playbackState = 'none'; } catch (e) {} }
  }
  function skipRec(dir) {
    let k = au.i + dir;
    const cur = au.items[au.i];
    if (dir < 0 && cur && cur.kind === 'verse' && au.times[au.i] != null && audioEl.currentTime - au.times[au.i] > 2.5) k = au.i;   // first tap goes back to the start of this verse
    else while (k >= 0 && k < au.items.length && (au.items[k].kind !== 'verse' || au.times[k] == null)) k += dir;
    if (k >= au.items.length) return finishChapter();
    if (k < 0) { try { audioEl.currentTime = 0; } catch (e) {} au.i = 0; }
    else { try { audioEl.currentTime = au.times[k]; } catch (e) {} au.i = k; }
    markSpeaking(); updatePlayer();
  }
  function chainRec(nxt) {
    if (au.mode !== 'rec' || !au.rec) return;
    const m = /^#\/read\/([^/]+)\/(\d+)/.exec(nxt); if (!m) return;
    const e = recCache.get((au.rec.sel || au.rec.voice) + '/' + m[1] + '/' + m[2]);
    if (!e || !e.info) return;
    au.book = m[1]; au.ch = +m[2]; au.items = []; au.i = 0;
    playRec(e.info);
  }
  function syncRecItems(ch) {
    au.items = buildItems({ name: readerCtx.name }, ch); au.times = recTimes(au.rec); au.i = 0;
    markSpeaking(); updatePlayer();
  }
  function setMediaSession() {
    if (!('mediaSession' in navigator) || !au.rec) return;
    try {
      const bk = catalog && catalog.books.find((x) => x.id === au.book);
      const ms = navigator.mediaSession;
      ms.metadata = new MediaMetadata({ title: `${bk ? bk.name : ''} ${au.ch}`, artist: NAME, album: NAME, artwork: [{ src: new URL('icons/icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }] });
      ms.playbackState = 'playing';
      ms.setActionHandler('play', () => { if (au.active) resumeAudio(); });
      ms.setActionHandler('pause', () => pauseAudio());
      ms.setActionHandler('previoustrack', () => skipVerse(-1));
      ms.setActionHandler('nexttrack', () => skipVerse(1));
    } catch (e) {}
  }
  // Dramatized recordings carry meta.sp = [[seconds, speaker name or ''], ...]; the name of the voice speaking is shown next to the verse.
  function updateSpeaker() {
    const sp = au.mode === 'rec' && au.active && au.rec && au.rec.meta && au.rec.meta.sp;
    let n = '';
    if (sp) { const t = audioEl.currentTime + 0.05; for (let i = 0; i < sp.length; i++) { if (sp[i][0] <= t) n = sp[i][1] || ''; else break; } }
    if (n !== (au.spk || '')) { au.spk = n; updatePlayer(); }
  }
  audioEl.addEventListener('timeupdate', () => {
    updateSpeaker();
    if (au.mode !== 'rec' || !au.active || !au.times.length) return;
    const t = audioEl.currentTime + 0.05; let k = -1;
    for (let i = 0; i < au.times.length; i++) if (au.times[i] != null && au.times[i] <= t) k = i;
    if (k >= 0 && k !== au.i) { au.i = k; markSpeaking(); updatePlayer(); writeAudioPosition(true); }
    else writeAudioPosition(false);
  });
  audioEl.addEventListener('ended', () => { if (au.mode === 'rec' && au.active && au.playing) finishChapter(); });
  audioEl.addEventListener('pause', () => {            // lock screen, headphones, a phone call
    if (au.mode === 'rec' && au.active && au.playing && !audioEl.ended && !au.switching) { au.playing = false; updatePlayer(); }
  });
  audioEl.addEventListener('play', () => { if (au.mode === 'rec' && au.active && !au.playing) { au.playing = true; updatePlayer(); } });
  audioEl.addEventListener('error', () => {            // the recording is unreachable: carry on with the device voice
    if (au.mode !== 'rec' || !au.active) return;
    if (isDub(au.rec?.voice || settings.narr)) {
      showDubProblem('The translated recording couldn’t load. Tap play to try again.'); return;
    }
    const was = au.playing; au.mode = 'tts'; au.rec = null; au.times = [];
    if (SPEECH && was) { au.items = au.items.length ? au.items : buildItems({ name: readerCtx.name }, readerCtx.ch); speakNow(); }
    else { stopAudio(); toast('The recording could not be loaded.'); }
  });
  $('#plNarr').addEventListener('change', (e) => {
    settings.narr = e.target.value;
    if (readerCtx && isDub(settings.narr)) prepNarration({ id: readerCtx.id }, readerCtx.ch);
     touchAudioSettings();
    if (au.active) {
      const it = au.items[au.i], v = it && it.kind === 'verse' ? it.v : 0, was = au.playing;
      stopAudio(); if (was) startAudio(v || undefined);
    }
    updateNarrNote();
  });

  // Called by reader() after it draws a chapter.
  function afterReaderRender(book, ch, idx, verse) {
    paintAll(); markBookmarks();
    // Leaving the chapter that is being read aloud stops the voice, unless this is the automatic move to the next chapter.
    if (au.active && !au.advancing && !(au.book === book.id && au.ch === ch.n)) stopAudio();
    updatePlayer();
    prepNarration(book, ch);
    if (au.active && au.book === book.id && au.ch === ch.n) markSpeaking();
    if (au.advancing) {
      au.advancing = false;
      if (au.active && au.mode === 'rec' && au.rec && au.book === book.id && au.ch === ch.n) syncRecItems(ch);
      else if (au.active && au.playing) startAudio();
      else if (au.active) stopAudio();  // pause or sleep won the race with loading the next chapter
    }
    trackPosition();
  }

  // ---------- Where I left off ----------
  let posTimer;
  function trackPosition() {
    clearTimeout(posTimer);
    const root = scriptureEl(); if (!root || !readerCtx) return;
    posTimer = setTimeout(() => {
      if (!readerCtx) return;
      const vs = main.querySelectorAll('.scripture .verse');
      let cur = 0;
      for (const el of vs) { if (el.getBoundingClientRect().bottom > 90) { cur = +el.dataset.v; break; } }
      if (window.scrollY < 120) cur = 0;
      writeLast({ book: readerCtx.id, name: readerCtx.name, ch: readerCtx.ch.n, v: cur });
    }, 500);
  }
  window.addEventListener('scroll', () => { if (readerCtx) trackPosition(); }, { passive: true });

  // ---------- Saved page: bookmarks, highlights, backup ----------
  const ICON_DEL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/></svg>';
  async function savedPage(tab) {
    tab = ['bookmarks', 'highlights', 'backup'].includes(tab) ? tab : 'bookmarks';
    setTitle('');
    const cat = await loadCatalog();
    const order = (b) => cat.books.findIndex((x) => x.id === b);
    const bookName = (id, fb) => { const b = cat.books.find((x) => x.id === id); return b ? b.name : fb || id; };
    const cmp = (a, b) => order(a.book) - order(b.book) || a.ch - b.ch || a.v - b.v || (a.s || 0) - (b.s || 0);
    const tabs = [['bookmarks', 'Bookmarks', store.bm.length], ['highlights', 'Highlights', store.hl.length], ['backup', 'Backup', null]]
      .map(([k, l, n]) => `<a class="tab" href="#/saved/${k}" role="tab" aria-selected="${k === tab}">${l}${n === null ? '' : `<small>${n}</small>`}</a>`).join('');
    let body = '';
    if (tab === 'bookmarks') {
      const place = safePlace(readJSON('ctb-last'));
      const items = store.bm.slice().sort(cmp).map((b) => {
        const ref = `${bookName(b.book, b.name)} ${b.ch}:${b.v}`;
        return `<li class="saved-item"><a class="saved-link" href="#/read/${encodeURIComponent(b.book)}/${b.ch}/${b.v}"><span class="ref">${esc(ref)}</span><span class="txt">${esc(b.text || '')}</span></a>
          <button type="button" class="saved-del" data-del-bm="${esc(b.id)}" aria-label="Delete bookmark ${esc(ref)}">${ICON_DEL}</button></li>`;
      }).join('');
      body = `${place ? `<div class="card resume-card"><div><strong>Where I left off</strong><p class="muted">${esc(place.name)} ${place.ch}${place.v > 1 ? ':' + place.v : ''}</p></div><a class="btn" href="#/read/${encodeURIComponent(place.book)}/${place.ch}${place.v > 1 ? '/' + place.v : ''}">Continue</a></div>` : ''}
        <label class="switch resume-switch" for="resumeToggle2"><span class="setting-label">Open the app where I left off</span><input type="checkbox" id="resumeToggle2" role="switch"${settings.resume ? ' checked' : ''}><span class="track" aria-hidden="true"></span></label>
        ${items ? `<ul class="saved-list">${items}</ul>` : '<p class="empty">No bookmarks yet. While reading, tap a verse and then the ribbon button.</p>'}`;
    } else if (tab === 'highlights') {
      const f = sessionStorage.getItem('ctb-hlfilter') || 'all';
      const chips = ['all'].concat(COLORS).map((c) => `<button type="button" class="chip${c === f ? ' on' : ''}" data-filter="${c}" aria-pressed="${c === f}">${c === 'all' ? 'All' : `<i class="dot hl-${c}"></i>${c[0].toUpperCase() + c.slice(1)}`}</button>`).join('');
      const items = store.hl.filter((h) => f === 'all' || h.color === f).sort(cmp).map((h) => {
        const ref = `${bookName(h.book, h.name)} ${h.ch}:${h.v}`;
        const color = COLORS.includes(h.color) ? h.color : 'yellow';
        return `<li class="saved-item"><a class="saved-link" href="#/read/${encodeURIComponent(h.book)}/${h.ch}/${h.v}"><span class="ref"><i class="dot hl-${color}"></i>${esc(ref)}${h.whole ? ' <small>whole verse</small>' : ''}</span><span class="txt"><span class="hl-sample hl-${color}">${esc(h.text)}</span></span></a>
          <button type="button" class="saved-del" data-del-hl="${esc(h.id)}" aria-label="Delete ${esc(h.color)} highlight in ${esc(ref)}">${ICON_DEL}</button></li>`;
      }).join('');
      body = `<div class="chips" role="group" aria-label="Filter by color">${chips}</div>
        ${items ? `<ul class="saved-list">${items}</ul>` : `<p class="empty">${store.hl.length ? 'No highlights in this color.' : 'No highlights yet. While reading, select some words or tap a verse, then pick a color.'}</p>`}`;
    } else {
      const lead = accountsConfigured()
        ? 'Everything stays on this device until you sign in. The backup file needs no account. It includes bookmarks, highlights, your place, listening progress, and settings. Importing merges it with what is already here.'
        : 'Your reading stays on this device. The backup file needs no account. It includes bookmarks, highlights, your place, listening progress, and settings. Importing merges it with what is already here.';
      body = `<p class="muted">${lead}</p>
        <div class="cta cta-backup">
          <button type="button" class="btn primary" id="expBtn">Save backup file</button>
          <button type="button" class="btn" id="shareBk" hidden>Share backup…</button>
          <label class="btn" for="impFile">Restore from file</label><input type="file" id="impFile" accept="application/json,.json" class="visually-hidden">
        </div>
        <details class="paste"><summary>Copy or paste backup text instead</summary>
          <textarea id="bkText" rows="5" spellcheck="false" aria-label="Backup text"></textarea>
          <div class="cta cta-flush"><button type="button" class="btn" id="copyBk">Copy backup text</button><button type="button" class="btn" id="pasteBk">Restore from this text</button></div>
        </details>
        <p class="count" id="bkMsg" role="status" aria-live="polite">${store.bm.length} bookmark${store.bm.length === 1 ? '' : 's'} and ${store.hl.length} highlight${store.hl.length === 1 ? '' : 's'} saved on this device.</p>`;
    }
    render(`<h1>Bookmarks and highlights</h1><nav class="tabs saved-tabs" role="tablist" aria-label="Saved items">${tabs}</nav><div class="saved-body">${body}</div>`, 'Bookmarks and highlights');
    window.scrollTo(0, 0);
    const again = () => savedPage(tab);
    main.querySelectorAll('[data-del-bm]').forEach((b) => b.addEventListener('click', () => {
      const ex = store.bm.find((x) => x.id === b.dataset.delBm); store.bm = store.bm.filter((x) => x !== ex); rememberTomb('bm', ex && ex.id, Date.now()); persist(); again();
      toast('Bookmark deleted', { label: 'Undo', fn: () => { if (ex) { forgetTomb('bm', ex.id); store.bm.push(ex); persist(); again(); } } });
    }));
    main.querySelectorAll('[data-del-hl]').forEach((b) => b.addEventListener('click', () => {
      const ex = store.hl.find((x) => x.id === b.dataset.delHl); store.hl = store.hl.filter((x) => x !== ex); rememberTomb('hl', ex && ex.id, Date.now()); persist(); again();
      toast('Highlight deleted', { label: 'Undo', fn: () => { if (ex) { forgetTomb('hl', ex.id); store.hl.push(ex); persist(); again(); } } });
    }));
    main.querySelectorAll('[data-filter]').forEach((b) => b.addEventListener('click', () => { sessionStorage.setItem('ctb-hlfilter', b.dataset.filter); again(); }));
    const rt2 = $('#resumeToggle2');
    if (rt2) rt2.addEventListener('change', () => { settings.resume = rt2.checked; saveSettings(); applySettings(); });
    if (tab === 'backup') wireBackup();
  }
  const backupData = () => ({
    format: 'ctb-saved', version: 2, exportedAt: new Date().toISOString(),
    bookmarks: store.bm, highlights: store.hl, lastRead: readJSON('ctb-last'), audio: readJSON('ctb-audio'),
    settings: {
      theme: settings.theme, size: settings.size, notes: settings.notes !== false, resume: !!settings.resume,
      rate: Number(settings.rate) || 1, voice: settings.voice || '', voiceName: settings.voiceName || '',
      autoNext: settings.autoNext !== false, narr: settings.narr || '',
      sleepChoice: settings.sleepChoice || 'off', sleepCustom: settings.sleepCustom || 20,
      audioSettingsT: settings.audioSettingsT || 0
    }
  });
  const backupText = () => JSON.stringify(backupData(), null, 1);
  const backupName = () => `ctb-backup-${new Date().toISOString().slice(0, 10)}.json`;
  function applyAppearance(s) {
    if (!s || typeof s !== 'object') return;
    if (s.theme === 'auto' || s.theme === 'light' || s.theme === 'dark') settings.theme = s.theme;
    if (typeof s.size === 'number' && s.size >= 14 && s.size <= 30) settings.size = Math.round(s.size);
    if (typeof s.notes === 'boolean') settings.notes = s.notes;
    if (typeof s.resume === 'boolean') settings.resume = s.resume;
  }
  function importData(text) {
    if (typeof text !== 'string' || text.length > 2000000) return { err: 'That file is too large to be a backup.' };
    let d; try { d = JSON.parse(text); } catch (e) { return { err: 'That does not look like a backup file.' }; }
    if (!d || typeof d !== 'object' || Array.isArray(d)) return { err: 'That file is not a Clay Jar Treasure Bible backup.' };
    const built = window.ClayJarSync && ClayJarSync.backupToSnapshot && ClayJarSync.backupToSnapshot(d);
    if (!built || built.error) return { err: (built && built.error) || 'That file is not a Clay Jar Treasure Bible backup.' };
    const beforeBm = new Set(store.bm.map((b) => b.id));
    const beforeHl = new Set(store.hl.map((h) => h.id));
    const merged = ClayJarSync.mergeSnapshots(syncSnapshot(), built.snapshot);
    commitMerged(merged);
    if (built.settings) { applyAppearance(built.settings); saveSettings(); applySettings(); }
    noteSync('library');
    const nb = merged.bookmarks.filter((b) => !beforeBm.has(b.id)).length;
    const nh = merged.highlights.filter((h) => !beforeHl.has(h.id)).length;
    return { nb, nh };
  }
  function downloadBackup() {
    const blob = new Blob([backupText()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = backupName(); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function wireBackup() {
    const msg = (t) => { const m = $('#bkMsg'); if (m) m.textContent = t; };
    const done = (r) => msg(r.err || `Merged ${r.nb} bookmark${r.nb === 1 ? '' : 's'} and ${r.nh} highlight${r.nh === 1 ? '' : 's'}${r.nb + r.nh === 0 ? ' (nothing new: they were already here)' : ''}. Your place, listening progress, and settings were merged too.`);
    const fname = backupName;
    $('#expBtn').addEventListener('click', () => {
      downloadBackup();
      msg('Backup file saved. On an iPhone, look in Downloads, or use Share backup to put it in Files or Notes.');
    });
    try {
      const f = new File([backupText()], fname(), { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        const sb = $('#shareBk'); sb.hidden = false;
        sb.addEventListener('click', async () => { try { await navigator.share({ files: [new File([backupText()], fname(), { type: 'application/json' })], title: 'CTB bookmarks and highlights' }); } catch (e) {} });
      }
    } catch (e) {}
    $('#impFile').addEventListener('change', async (e) => { const f = e.target.files[0]; if (!f) return; done(importData(await f.text())); e.target.value = ''; });
    $('#copyBk').addEventListener('click', async () => {
      const ta = $('#bkText'); ta.value = backupText();
      try { await navigator.clipboard.writeText(ta.value); msg('Backup text copied. Paste it somewhere safe, like Notes.'); } catch (e) { ta.select(); msg('Select the text above and copy it.'); }
    });
    $('#pasteBk').addEventListener('click', () => done(importData($('#bkText').value)));
  }
  function syncSnapshot() {
    return {
      bookmarks: store.bm.slice(),
      highlights: store.hl.slice(),
      tombs: { bm: Object.assign({}, tombs.bm), hl: Object.assign({}, tombs.hl) },
      reading: readJSON('ctb-last'),
      audio: readJSON('ctb-audio'),
      audioSettings: {
        rate: Number(settings.rate) || 1, voice: settings.voice || '', voiceName: settings.voiceName || '',
        autoNext: settings.autoNext !== false, narr: settings.narr || '',
        sleepChoice: settings.sleepChoice || 'off', sleepCustom: settings.sleepCustom || 20,
        t: settings.audioSettingsT || 0
      }
    };
  }
  function applyAudioControls(prev) {
    const rateChanged = prev.rate !== settings.rate, voiceChanged = prev.voice !== settings.voice;
    const rateEl = $('#plRate');
    if (rateEl) { rateEl.value = String(settings.rate); if (rateEl.value === '') rateEl.value = '1'; }
    fillVoices();
    const auto = $('#plAuto');
    if (auto) auto.checked = settings.autoNext !== false;
    fillNarr();
    const sleep = $('#plSleep');
    if (sleep) {
      sleep.value = [...sleep.options].some((o) => o.value === settings.sleepChoice) ? settings.sleepChoice : 'off';
      const custom = $('#plSleepCustom');
      if (custom) custom.hidden = sleep.value !== 'custom';
      const min = $('#plSleepMin');
      if (min) min.value = String(settings.sleepCustom || 20);
    }
    if (au.mode === 'rec' && rateChanged) audioEl.playbackRate = Number(settings.rate) || 1;
    else if (au.active && au.playing && au.mode !== 'rec' && (rateChanged || voiceChanged)) restartSoon();
    updatePlayer();
  }
  function commitMerged(merged) {
    const prevAudio = { rate: settings.rate, voice: settings.voice || '', narr: settings.narr || '' };
    store.bm = merged.bookmarks || [];
    store.hl = merged.highlights || [];
    tombs.bm = (merged.tombs && merged.tombs.bm) || {};
    tombs.hl = (merged.tombs && merged.tombs.hl) || {};
    try {
      localStorage.setItem('ctb-bookmarks', JSON.stringify(store.bm));
      localStorage.setItem('ctb-highlights', JSON.stringify(store.hl));
      localStorage.setItem('ctb-tombs', JSON.stringify(tombs));
      if (merged.reading) localStorage.setItem('ctb-last', JSON.stringify(merged.reading));
      if (merged.audio) localStorage.setItem('ctb-audio', JSON.stringify(merged.audio));
    } catch (e) {}
    if (merged.audioSettings && (merged.audioSettings.t || 0) >= (settings.audioSettingsT || 0)) {
      const a = merged.audioSettings;
      settings.rate = a.rate; settings.voice = a.voice || ''; settings.voiceName = a.voiceName || '';
      settings.autoNext = a.autoNext !== false; settings.narr = a.narr || '';
      settings.sleepChoice = a.sleepChoice || 'off'; settings.sleepCustom = a.sleepCustom || 20;
      settings.audioSettingsT = a.t || 0;
      saveSettings();
      applyAudioControls(prevAudio);
    } else updatePlayer();
    if (readerCtx) { paintAll(); markBookmarks(); }
  }
  function applySync(merged) {
    const prevReading = readJSON('ctb-last');
    commitMerged(merged);
    const next = merged.reading;
    const onHome = !location.hash || location.hash === '#' || location.hash === '#/';
    if (onHome && next && (prevReading.book !== next.book || prevReading.ch !== next.ch || (prevReading.v || 0) !== (next.v || 0))) home();
    else if (/^#\/saved/.test(location.hash)) savedPage((location.hash.split('/')[2] || 'bookmarks'));
    if (readerCtx && next && !au.active && sessionStorage.getItem('ctb-follow') === '1' && (next.t || 0) > (prevReading.t || 0)) {
      if (readerCtx.id !== next.book || readerCtx.ch.n !== next.ch) {
        fromSync = true;
        location.hash = '#/read/' + encodeURIComponent(next.book) + '/' + next.ch + (next.v > 1 ? '/' + next.v : '');
      } else if (next.v > 1) {
        const el = document.getElementById('v' + next.v);
        if (el) el.scrollIntoView({ block: 'center' });
        sessionStorage.removeItem('ctb-follow');
      }
    }
  }
  function clearProgress() {
    store.bm = []; store.hl = []; tombs.bm = {}; tombs.hl = {};
    try {
      localStorage.removeItem('ctb-bookmarks');
      localStorage.removeItem('ctb-highlights');
      localStorage.removeItem('ctb-tombs');
      localStorage.removeItem('ctb-last');
      localStorage.removeItem('ctb-audio');
      localStorage.removeItem('ctb-sync-owner');
    } catch (e) {}
    delete settings.audioSettingsT;
    saveSettings();
    if (readerCtx) { paintAll(); markBookmarks(); }
    updatePlayer();
    if (/^#\/saved/.test(location.hash)) savedPage(location.hash.split('/')[2] || 'bookmarks');
    else if (!location.hash || location.hash === '#' || location.hash === '#/') home();
  }
  window.CTBSync = {
    snapshot: syncSnapshot, apply: applySync, clearProgress, applying: false, accountsConfigured,
    backupText, downloadBackup, importBackup: importData,
    backupPanelHtml, wireBackupPanel
  };

  // Optional: open the app where the reader left off (only when the app is started fresh).
  (function resumeOnLaunch() {
    const blank = !location.hash || location.hash === '#' || location.hash === '#/';
    if (blank) sessionStorage.setItem('ctb-follow', '1');
    if (!settings.resume || sessionStorage.getItem('ctb-resumed')) return;
    sessionStorage.setItem('ctb-resumed', '1');
    if (location.hash && location.hash !== '#' && location.hash !== '#/') return;
    const l = safePlace(readJSON('ctb-last'));
    if (l) history.replaceState(null, '', `#/read/${encodeURIComponent(l.book)}/${l.ch}${l.v > 1 ? '/' + l.v : ''}`);
  })();

  function offlineBadge() {
    let b = $('.offline-badge');
    if (navigator.onLine) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.className = 'offline-badge'; b.setAttribute('role', 'status'); b.textContent = 'Offline: reading saved copy'; document.body.appendChild(b); }
  }
  window.addEventListener('online', offlineBadge); window.addEventListener('offline', offlineBadge);

  route();
})();
