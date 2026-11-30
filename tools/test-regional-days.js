const assert = require('assert');
const fs = require('fs');
const path = require('path');
const regional = require('./regional-days');
const mail = require('./send-devotional-email');
const daily = require('../data/devotionals.json');

const root = path.join(__dirname, '..');
const data = regional.attachIndex(regional.loadRegional());
const books = JSON.parse(fs.readFileSync(path.join(root, 'data/books.json'), 'utf8'));
const byId = Object.fromEntries(books.books.map((b) => [b.id, b]));

assert.strictEqual(regional.westernEaster(2024).month, 3);
assert.strictEqual(regional.westernEaster(2024).day, 31);
assert.strictEqual(regional.westernEaster(2025).month, 4);
assert.strictEqual(regional.westernEaster(2025).day, 20);
assert.strictEqual(regional.westernEaster(2026).month, 4);
assert.strictEqual(regional.westernEaster(2026).day, 5);
assert.strictEqual(regional.westernEaster(2027).month, 3);
assert.strictEqual(regional.westernEaster(2027).day, 28);
assert.strictEqual(regional.westernEaster(2028).month, 4);
assert.strictEqual(regional.westernEaster(2028).day, 16);

assert.strictEqual(regional.christianHoliday('2026-12-24'), 'Christmas Eve');
assert.strictEqual(regional.christianHoliday('2026-12-25'), 'Christmas Day');
assert.strictEqual(regional.christianHoliday('2027-01-06'), 'Epiphany');
assert.strictEqual(regional.christianHoliday('2027-02-10'), 'Ash Wednesday');
assert.strictEqual(regional.christianHoliday('2027-03-26'), 'Good Friday');
assert.strictEqual(regional.christianHoliday('2027-03-28'), 'Easter Sunday');
assert.strictEqual(regional.christianHoliday('2027-05-06'), 'Ascension Day');
assert.strictEqual(regional.christianHoliday('2027-05-16'), 'Pentecost');
assert.strictEqual(regional.christianHoliday('2027-07-01'), null);
assert.strictEqual(regional.christianHoliday('2027-01-26'), null);

assert.strictEqual(regional.nthWeekday(2027, 2, 1, 1), 1, 'first Monday of Feb 2027');
assert.strictEqual(regional.nthWeekday(2026, 2, 1, 1), 2, 'first Monday of Feb 2026');
assert.strictEqual(regional.nthWeekday(2027, 8, 1, -1), 30, 'last Monday of Aug 2027');
assert.strictEqual(regional.nthWeekday(2026, 8, 1, -1), 31, 'last Monday of Aug 2026');
assert.strictEqual(regional.nthWeekday(2027, 11, 0, 2), 14, 'second Sunday of Nov 2027');
assert.strictEqual(regional.nthWeekday(2026, 11, 0, 2), 8, 'second Sunday of Nov 2026');

assert.strictEqual(regional.countryForTimeZone('America/Toronto', data), 'CA');
assert.strictEqual(regional.countryForTimeZone('Canada/Eastern', data), 'CA');
assert.strictEqual(regional.countryForTimeZone('America/Mexico_City', data), 'MX');
assert.strictEqual(regional.countryForTimeZone('Asia/Manila', data), 'PH');
assert.strictEqual(regional.countryForTimeZone('Asia/Kolkata', data), 'IN');
assert.strictEqual(regional.countryForTimeZone('Asia/Calcutta', data), 'IN');
assert.strictEqual(regional.countryForTimeZone('Africa/Lagos', data), 'NG');
assert.strictEqual(regional.countryForTimeZone('Europe/London', data), 'GB');
assert.strictEqual(regional.countryForTimeZone('Europe/Guernsey', data), 'GB');
assert.strictEqual(regional.countryForTimeZone('Australia/Sydney', data), 'AU');
assert.strictEqual(regional.countryForTimeZone('America/Sao_Paulo', data), 'BR');
assert.strictEqual(regional.countryForTimeZone('America/New_York', data), 'US');
assert.strictEqual(regional.countryForTimeZone('America/Phoenix', data), 'US', 'Arizona is US, not a shared Canadian zone');
assert.strictEqual(regional.countryForTimeZone('Pacific/Auckland', data), 'US', 'unlisted zones default to US');
assert.strictEqual(regional.countryForTimeZone('', data), 'US');

const expectedDates = {
  'ph-rizal-day': '2026-12-30',
  'ng-armed-forces': '2027-01-15',
  'ph-republic-day': '2027-01-23',
  'in-republic-day': '2027-01-26',
  'mx-constitution-day': '2027-02-01',
  'ca-flag-day': '2027-02-15',
  'mx-flag-day': '2027-02-24',
  'ca-vimy-ridge': '2027-04-09',
  'ph-day-of-valor': '2027-04-09',
  'au-anzac-day': '2027-04-25',
  'mx-cinco-de-mayo': '2027-05-05',
  'ph-independence': '2027-06-12',
  'ca-canada-day': '2027-07-01',
  'in-independence': '2027-08-15',
  'ph-heroes-day': '2027-08-30',
  'br-independence': '2027-09-07',
  'mx-independence': '2027-09-16',
  'ng-independence': '2027-10-01',
  'ca-remembrance': '2027-11-11',
  'au-remembrance': '2027-11-11',
  'uk-remembrance': '2027-11-14',
  'br-republic': '2027-11-15',
  'ph-bonifacio': '2027-11-30',
};

const ids = new Set();
data.devotionals.forEach((entry) => {
  assert.ok(!ids.has(entry.id), 'duplicate id ' + entry.id);
  ids.add(entry.id);
  assert.ok(expectedDates[entry.id], 'unexpected id ' + entry.id);
  const got = regional.dateFromRule(entry.rule, 2027);
  if (entry.id === 'ph-rizal-day') {
    const d2026 = regional.dateFromRule(entry.rule, 2026);
    assert.strictEqual(d2026.iso, '2026-12-30');
  } else {
    assert.ok(got, entry.id);
    assert.strictEqual(got.iso, expectedDates[entry.id], entry.id);
  }
  if (entry.id !== 'ph-rizal-day') {
    // also confirm 2027 match via patrioticDay
  }
  assert.ok(entry.title.trim());
  assert.ok(entry.reference);
  assert.ok(entry.text);
  assert.ok(entry.reflection);
  assert.ok(entry.prayer);
  const rw = entry.reflection.trim().split(/\s+/).filter(Boolean).length;
  const pw = entry.prayer.trim().split(/\s+/).filter(Boolean).length;
  assert.ok(rw >= 300 && rw <= 400, entry.id + ' reflection words ' + rw);
  assert.ok(pw >= 100 && pw <= 150, entry.id + ' prayer words ' + pw);
  assert.ok(entry.prayer.trim().endsWith(regional.PRAYER_ENDING), entry.id + ' prayer ending');
  assert.ok(entry.reflection.includes('Jesus'), entry.id + ' must discuss Jesus Christ');
  const meta = byId[entry.book];
  assert.ok(meta && meta.file, 'unknown book ' + entry.book);
  const book = JSON.parse(fs.readFileSync(path.join(root, meta.file), 'utf8'));
  const ch = book.chapters.find((c) => c.n === entry.chapter);
  assert.ok(ch, entry.book + ' chapter ' + entry.chapter);
  const verse = ch.verses.find((v) => v.v === entry.verse);
  assert.ok(verse, entry.reference);
  assert.strictEqual(entry.text, verse.text, 'quote mismatch ' + entry.id + ' ' + entry.reference);
  assert.ok(entry.reference.indexOf(String(entry.chapter)) !== -1, entry.reference);
});
assert.strictEqual(ids.size, Object.keys(expectedDates).length);

// Canada Day: Canadian zones get the patriotic entry; US stays on the daily (none for 07-01).
const canada = regional.chooseEntry(daily.entries, '2027-07-01', 'America/Toronto', data);
assert.strictEqual(canada.source, 'regional');
assert.strictEqual(canada.holidayName, 'Canada Day');
assert.strictEqual(canada.entry.title, 'Joyful Is the Country');
assert.ok(canada.entry.regional);
const usJuly = regional.chooseEntry(daily.entries, '2027-07-01', 'America/New_York', data);
assert.strictEqual(usJuly.source, null);
assert.strictEqual(usJuly.entry, null);
assert.strictEqual(usJuly.country, 'US');

// 2027-01-26: India gets Republic Day; Australia (skipped as contested) and the US keep the daily.
const india = regional.chooseEntry(daily.entries, '2027-01-26', 'Asia/Kolkata', data);
assert.strictEqual(india.source, 'regional');
assert.strictEqual(india.holidayName, 'Republic Day');
const australia = regional.chooseEntry(daily.entries, '2027-01-26', 'Australia/Sydney', data);
assert.strictEqual(australia.source, 'daily');
assert.ok(australia.entry);
assert.strictEqual(australia.entry.date, '01-26');
const usJan = regional.chooseEntry(daily.entries, '2027-01-26', 'America/New_York', data);
assert.strictEqual(usJan.source, 'daily');
assert.strictEqual(usJan.entry.date, '01-26');

// Two countries, same date, different devotionals.
const vimy = regional.chooseEntry(daily.entries, '2027-04-09', 'America/Toronto', data);
const valor = regional.chooseEntry(daily.entries, '2027-04-09', 'Asia/Manila', data);
assert.strictEqual(vimy.holidayName, 'Vimy Ridge Day');
assert.strictEqual(valor.holidayName, 'Day of Valor');
assert.notStrictEqual(vimy.entry.id, valor.entry.id);

// Christmas keeps the daily, even if a patriotic day were ever to fall on it.
const christmasPh = regional.chooseEntry(daily.entries, '2026-12-25', 'Asia/Manila', data);
assert.strictEqual(christmasPh.source, 'christian');
assert.strictEqual(christmasPh.holidayName, 'Christmas Day');
assert.strictEqual(christmasPh.entry.date, '12-25');
assert.ok(!christmasPh.regional);

// Philippines Rizal Day, including 2026.
const rizal = regional.chooseEntry(daily.entries, '2026-12-30', 'Asia/Manila', data);
assert.strictEqual(rizal.source, 'regional');
assert.strictEqual(rizal.holidayName, 'Rizal Day');
const usDec30 = regional.chooseEntry(daily.entries, '2026-12-30', 'America/New_York', data);
assert.strictEqual(usDec30.source, 'daily');

// Email build for a regional entry does not point at the US daily page.
const email = mail.buildEmail(canada.entry, '2027-07-01', mail.unsubscribeUrl('reader@example.com'));
assert.strictEqual(email.name, 'CTB devotional 2027-07-01 (Canada Day)');
assert.ok(email.subject.includes('Canada Day'));
assert.ok(email.text.includes(canada.entry.text), 'plain text keeps the verse exactly');
assert.ok(email.html.includes(canada.entry.text.split('\n')[0]), 'html keeps the verse');
assert.ok(email.text.includes('https://clayjartranslation.github.io/treasure/devotional.html'));
assert.ok(!email.text.includes('?d=07-01'), 'regional email must not link the US daily date');
assert.ok(!email.html.includes('?d=07-01'));
assert.ok(!email.html.includes('<script'));
assert.ok(!email.text.includes('{{ unsubscribe }}'));

const preview = regional.formatPreview(['2027-07-01', '2027-01-26', '2026-12-30'], daily.entries, data);
assert.ok(preview.includes('Preview (no email is sent)'));
assert.ok(preview.includes('Canada Day'));
assert.ok(preview.includes('Republic Day'));
assert.ok(preview.includes('Rizal Day'));
assert.ok(preview.includes('2027-07-01'));
assert.ok(preview.includes('daily (none written for 07-01)'), preview);
assert.ok(preview.includes('daily — "'), 'Australia and the US keep the Jan 26 daily');

console.log('regional-days tests passed', data.devotionals.length, 'entries');
