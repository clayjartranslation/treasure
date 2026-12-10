(function (root) {
      var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
      var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

      function isLeap(year) {
        return (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
      }

      /* Day index in UTC so a daylight-saving shift cannot move the date. Feb 29 in a non-leap year sits halfway between Feb 28 and Mar 1. */
      function dayIndex(month, day, year) {
        var dt = new Date(Date.UTC(year, month - 1, day));
        if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
          return dayIndex(2, 28, year) + 0.5;
        }
        return Math.round((dt.getTime() - Date.UTC(year, 0, 1)) / 86400000);
      }

      function validKey(key) {
        var m = /^(\d{2})-(\d{2})$/.exec(key || '');
        if (!m) return false;
        var month = +m[1], day = +m[2];
        if (month < 1 || month > 12 || day < 1) return false;
        var dt = new Date(Date.UTC(2024, month - 1, day));
        return dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
      }

      function monthDay(date) {
        var month = date.getMonth() + 1;
        var day = date.getDate();
        return (month < 10 ? '0' : '') + month + '-' + (day < 10 ? '0' : '') + day;
      }

      function formatLong(date) {
        return DAYS[date.getDay()] + ', ' + MONTHS[date.getMonth()] + ' ' + date.getDate() + ', ' + date.getFullYear();
      }

      function formatKey(key) {
        var parts = String(key).split('-');
        return MONTHS[(+parts[0]) - 1] + ' ' + (+parts[1]);
      }

      function nearestKey(keys, month, day, year) {
        var span = isLeap(year) ? 366 : 365;
        var today = dayIndex(month, day, year);
        var best = keys[0];
        var bestDist = Infinity;
        var bestBack = Infinity;
        for (var i = 0; i < keys.length; i++) {
          var parts = keys[i].split('-');
          var idx = dayIndex(+parts[0], +parts[1], year);
          var forward = ((idx - today) % span + span) % span;
          var back = ((today - idx) % span + span) % span;
          var dist = Math.min(forward, back);
          if (dist < bestDist || (dist === bestDist && back < bestBack)) {
            best = keys[i];
            bestDist = dist;
            bestBack = back;
          }
        }
        return best;
      }

      function usable(entry) {
        return !!(entry && validKey(entry.date) &&
          typeof entry.title === 'string' && entry.title &&
          typeof entry.reference === 'string' && entry.reference &&
          typeof entry.text === 'string' && entry.text &&
          typeof entry.reflection === 'string' && entry.reflection &&
          typeof entry.prayer === 'string' && entry.prayer);
      }

      /* mode: today | nearest | picked | missing | empty */
      function choose(entries, now, param) {
        var by = {};
        var keys = [];
        (entries || []).forEach(function (entry) {
          if (!usable(entry) || by[entry.date]) return;
          by[entry.date] = entry;
          keys.push(entry.date);
        });
        keys.sort();
        var todayKey = monthDay(now);
        var mode = 'empty';
        var selected = null;
        if (!keys.length) {
          return { keys: keys, by: by, selected: null, mode: mode, todayKey: todayKey };
        }
        if (param && validKey(param)) {
          if (by[param]) {
            selected = by[param];
            mode = param === todayKey ? 'today' : 'picked';
          } else {
            var asked = param.split('-');
            selected = by[nearestKey(keys, +asked[0], +asked[1], now.getFullYear())];
            mode = 'missing';
          }
        } else if (by[todayKey]) {
          selected = by[todayKey];
          mode = 'today';
        } else {
          selected = by[nearestKey(keys, now.getMonth() + 1, now.getDate(), now.getFullYear())];
          mode = 'nearest';
        }
        return { keys: keys, by: by, selected: selected, mode: mode, todayKey: todayKey };
      }

      function audioParts(entry) {
        function clean(value) { return String(value || '').replace(/\{[A-Za-z]+\}/g, '').replace(/\s+/g, ' ').trim(); }
        return [entry.title, entry.reference, entry.text]
          .concat(String(entry.reflection || '').split(/\n\n+/), ['Prayer', entry.prayer])
          .map(clean).filter(Boolean);
      }

      // Keep utterances short because several device voices stop partway through long ones.
      function speechChunks(parts) {
        var chunks = [];
        parts.forEach(function (paragraph) {
          var rest = paragraph;
          while (rest.length > 170) {
            var lead = rest.slice(0, 171);
            var sentence = /[.!?][”"')\]]*\s/g, match, boundary = 0;
            while ((match = sentence.exec(lead))) boundary = match.index + match[0].length;
            var cut = boundary > 35 ? boundary : lead.lastIndexOf(' ');
            if (cut < 1) cut = 170;
            // Do not split a UTF-16 surrogate pair.
            if (/^[\uDC00-\uDFFF]/.test(rest.slice(cut))) cut--;
            chunks.push(rest.slice(0, cut).trim());
            rest = rest.slice(cut).trim();
          }
          if (rest) chunks.push(rest);
        });
        return chunks;
      }

      root.Devo = {
        choose: choose,
        formatLong: formatLong,
        formatKey: formatKey,
        monthDay: monthDay,
        validKey: validKey,
        audioParts: audioParts,
        speechChunks: speechChunks
      };
    })(typeof window !== 'undefined' ? window : globalThis);

(function () {
      var note = document.getElementById('note');
      var entryEl = document.getElementById('entry');
      var archive = document.getElementById('archive');
      var pageTitle = document.getElementById('pageTitle');

      function readHref(entry) {
        if (!/^[a-z0-9-]+$/.test(entry.book || '')) return '';
        var chapter = Number(entry.chapter);
        var verse = Number(entry.verse);
        if (!Number.isInteger(chapter) || !Number.isInteger(verse) || chapter < 1 || verse < 1) return '';
        return './#/read/' + entry.book + '/' + chapter + '/' + verse;
      }

      function showNote(choice, now, param) {
        note.hidden = false;
        note.replaceChildren();
        var selected = choice.selected;
        if (choice.mode === 'nearest') {
          note.textContent = 'There is no devotional for ' + Devo.formatLong(now) + ' yet. Here is the nearest one.';
          return;
        }
        if (choice.mode === 'missing') {
          note.appendChild(document.createTextNode('There is no devotional for ' + Devo.formatKey(param) + '. Here is the nearest one. '));
        } else if (choice.mode === 'picked' && selected) {
          note.appendChild(document.createTextNode('Showing the reading for ' + Devo.formatKey(selected.date) + '. '));
        } else {
          note.hidden = true;
          return;
        }
        var back = document.createElement('a');
        back.href = 'devotional.html';
        back.textContent = "Today's devotional";
        note.appendChild(back);
      }

      function offerAudio(entry) {
        var box = document.getElementById('devoAudioControls');
        if (!box) return;
        var button = document.getElementById('devoListen');
        var selector = document.getElementById('devoVoice');
        var message = document.getElementById('devoAudioStatus');
        var voiceWrap = document.getElementById('devoVoiceWrap');
        var recording = document.getElementById('devoRecording');
        var synth = window.speechSynthesis;
        var device = !!(synth && window.SpeechSynthesisUtterance);
        var parts = Devo.audioParts(entry);
        var chunks = Devo.speechChunks(parts);
        var releases = {};
        var voices = { am_oak: 'Oak (recorded male)', af_mica: 'Mica (recorded female)' };
        var running = false, index = 0, utterance = null, activeMode = null, token = 0;
        var base = 'audio/recordings/devotionals/';
        function choose(value, label) {
          var opt = document.createElement('option');
          opt.value = value;
          opt.textContent = label;
          selector.appendChild(opt);
        }
        function stop(reason) {
          token++;
          running = false;
          if (activeMode === 'device') synth.cancel();
          if (activeMode === 'recording') recording.pause();
          activeMode = null;
          utterance = null;
          button.textContent = 'Listen to devotional';
          message.textContent = reason || '';
        }
        function speak(id) {
          if (!running || id !== token) return;
          if (index >= chunks.length) return stop('Devotional finished.');
          var u = new SpeechSynthesisUtterance(chunks[index++]);
          u.lang = 'en-US';
          // Prefer a local English voice when the device has one. Do not label it Oak or Mica.
          var available = synth.getVoices ? synth.getVoices() : [];
          var local = available.find(function (v) { return v.localService && /^en(?:-|_|$)/i.test(v.lang); });
          if (local) u.voice = local;
          utterance = u;
          u.onend = function () { if (id === token && utterance === u) speak(id); };
          u.onerror = function () {
            if (id === token && utterance === u) stop('Device narration stopped. Tap Listen to start again.');
          };
          try { synth.speak(u); } catch (error) { stop('This browser could not start device narration.'); }
        }
        box.hidden = false;
        if (device) {
          choose('device', 'Device voice');
          button.hidden = false;
          message.textContent = 'Reads the verse, reflection, and prayer aloud using your device.';
        } else {
          message.textContent = 'Device narration is not supported in this browser.';
        }
        selector.addEventListener('change', function () {
          stop(selector.value === 'device' ? 'Device voice selected.' : 'Recorded voice selected.');
        });
        button.addEventListener('click', function () {
          if (running) return stop('Listening stopped.');
          var source = releases[selector.value];
          if (!source && !device) return;
          running = true;
          var id = ++token;
          button.textContent = 'Stop listening';
          if (source) {
            activeMode = 'recording';
            message.textContent = 'Playing the selected recording.';
            recording.src = source;
            try {
              var started = recording.play();
              if (started && started.catch) started.catch(function () {
                if (id === token && activeMode === 'recording') stop('Recording could not play. Try again' + (device ? ' or choose Device voice.' : '.'));
              });
            } catch (error) { stop('This browser could not start the recording.'); }
          } else {
            activeMode = 'device';
            message.textContent = 'Reading with your device voice.';
            index = 0;
            speak(id);
          }
        });
        recording.addEventListener('ended', function () {
          if (running && activeMode === 'recording') stop('Devotional finished.');
        });
        recording.addEventListener('error', function () {
          if (running && activeMode === 'recording') stop('Recording could not play. Try again' + (device ? ' or choose Device voice.' : '.'));
        });
        window.addEventListener('pagehide', function () { stop(); });
        if (!window.crypto || !crypto.subtle || !window.TextEncoder) return;
        // A recording can only appear if its release index matches the exact spoken script.
        // This is optional and never blocks the device button.
        Promise.all([
          fetch(base + 'index.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }),
          crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.join('\n')))
        ]).then(function (results) {
          var catalog = results[0];
          if (!catalog || !catalog.voices) return;
          var hash = Array.from(new Uint8Array(results[1])).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
          Object.keys(voices).forEach(function (voice) {
            var dates = catalog.voices[voice];
            if (!dates || dates[entry.date] !== hash) return;
            releases[voice] = base + voice + '/' + entry.date + '.mp3?h=' + hash;
            choose(voice, voices[voice]);
          });
          if (!Object.keys(releases).length) return;
          voiceWrap.hidden = false;
          button.hidden = false;
          if (!running) message.textContent = 'Choose a narration voice, then tap Listen.';
        }).catch(function () { /* optional recordings unavailable; device control stays usable */ });
      }

      function showEntry(choice, now) {
        var selected = choice.selected;
        var todayView = choice.mode === 'today' || choice.mode === 'nearest';
        pageTitle.textContent = todayView ? "Today's devotional" : 'Daily devotional';
        document.title = (todayView
          ? "Today's devotional"
          : Devo.formatKey(selected.date) + ' · Daily devotional') + ' · Clay Jar Treasure Bible';
        document.getElementById('entryDate').textContent = choice.mode === 'today'
          ? Devo.formatLong(now)
          : Devo.formatKey(selected.date);
        document.getElementById('entryTitle').textContent = selected.title;
        document.getElementById('entryText').textContent = String(selected.text || '').replace(/\{[a-z]+\}/g, '');
        var caption = document.getElementById('entryRef');
        caption.replaceChildren();
        var href = readHref(selected);
        if (href) {
          var link = document.createElement('a');
          link.href = href;
          link.textContent = selected.reference;
          caption.appendChild(link);
        } else {
          caption.appendChild(document.createTextNode(selected.reference));
        }
        caption.appendChild(document.createTextNode(', Clay Jar Treasure Bible'));
        var body = document.getElementById('entryBody');
        body.replaceChildren();
        selected.reflection.split(/\n\n+/).forEach(function (part) {
          var p = document.createElement('p');
          p.textContent = part;
          body.appendChild(p);
        });
        document.getElementById('entryPrayer').textContent = selected.prayer;
        var chapterLink = document.getElementById('entryLink');
        if (href) {
          chapterLink.hidden = false;
          chapterLink.href = href;
          chapterLink.textContent = 'Read ' + selected.reference;
        } else {
          chapterLink.hidden = true;
        }
        offerAudio(selected);
        entryEl.hidden = false;
      }

      function showArchive(choice) {
        archive.replaceChildren();
        choice.keys.forEach(function (key) {
          var item = choice.by[key];
          var li = document.createElement('li');
          var a = document.createElement('a');
          a.href = 'devotional.html?d=' + key;
          if (choice.selected && choice.selected.date === key) a.setAttribute('aria-current', 'page');
          var name = document.createElement('b');
          name.textContent = item.title;
          var when = document.createElement('span');
          when.textContent = Devo.formatKey(key);
          a.appendChild(name);
          a.appendChild(when);
          li.appendChild(a);
          archive.appendChild(li);
        });
      }

      var now = new Date();
      var param = new URLSearchParams(location.search).get('d');
      fetch('data/devotionals.json').then(function (res) {
        if (!res.ok) throw new Error('bad status');
        return res.json();
      }).then(function (data) {
        var choice = Devo.choose(data && data.entries, now, param);
        if (!choice.selected) {
          note.textContent = 'No devotionals have been added yet.';
          return;
        }
        showNote(choice, now, param);
        showEntry(choice, now);
        showArchive(choice);
      }).catch(function () {
        note.textContent = 'The devotionals could not be loaded. Open this page once while online, and it can be read offline afterward.';
      });
    })();
