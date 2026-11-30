/* Resolve a subscriber's country from their IANA time zone, match national
   patriotic days by recurring rule, and prefer Christian holidays over
   patriotic days. Used by the daily devotional email. The websites stay
   on the ordinary calendar; only the email may swap in a regional
   devotional. */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DEFAULT_COUNTRY = 'US';
const PRAYER_ENDING = 'by the blood of Jesus Christ and through His name we pray, amen.';
const COUNTRY_ORDER = ['CA', 'GB', 'AU', 'PH', 'NG', 'IN', 'MX', 'BR'];

function loadRegional(file) {
  const p = file || path.join(ROOT, 'data', 'regional-devotionals.json');
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function zoneIndex(data) {
  const index = new Map();
  const countries = (data && data.countries) || {};
  Object.keys(countries).forEach((code) => {
    (countries[code].timeZones || []).forEach((tz) => {
      index.set(tz, code);
    });
  });
  return index;
}

function countryForTimeZone(timeZone, data) {
  if (!data || !data._zoneIndex) {
    throw new Error('countryForTimeZone requires regional data');
  }
  const name = String(timeZone || '');
  return data._zoneIndex.get(name) || DEFAULT_COUNTRY;
}

function attachIndex(data) {
  if (data && !data._zoneIndex) {
    Object.defineProperty(data, '_zoneIndex', {
      value: zoneIndex(data),
      enumerable: false,
      writable: false,
    });
  }
  return data;
}

function parseIsoDate(isoDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ''));
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  return {
    year,
    month,
    day,
    key: String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0'),
    iso: m[1] + '-' + m[2] + '-' + m[3],
  };
}

function nthWeekday(year, month, weekday, nth) {
  if (nth === -1) {
    const last = new Date(Date.UTC(year, month, 0));
    const dow = last.getUTCDay();
    const sub = (dow - weekday + 7) % 7;
    return last.getUTCDate() - sub;
  }
  const first = new Date(Date.UTC(year, month - 1, 1));
  const dow = first.getUTCDay();
  return 1 + ((weekday - dow + 7) % 7) + (nth - 1) * 7;
}

function ruleMatches(rule, year, month, day) {
  if (!rule || !rule.kind) return false;
  if (rule.kind === 'fixed') {
    return rule.month === month && rule.day === day;
  }
  if (rule.kind === 'nthWeekday') {
    return rule.month === month && day === nthWeekday(year, month, rule.weekday, rule.nth);
  }
  return false;
}

function dateFromRule(rule, year) {
  if (!rule || !rule.kind) return null;
  if (rule.kind === 'fixed') {
    const day = rule.day;
    const month = rule.month;
    return {
      year,
      month,
      day,
      key: String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0'),
      iso: year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0'),
    };
  }
  if (rule.kind === 'nthWeekday') {
    const day = nthWeekday(year, rule.month, rule.weekday, rule.nth);
    const month = rule.month;
    return {
      year,
      month,
      day,
      key: String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0'),
      iso: year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0'),
    };
  }
  return null;
}

function westernEaster(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

function addDays(year, month, day, offset) {
  const dt = new Date(Date.UTC(year, month - 1, day));
  dt.setUTCDate(dt.getUTCDate() + offset);
  return {
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
  };
}

function christianHoliday(isoDate) {
  const p = parseIsoDate(isoDate);
  if (!p) return null;
  if (p.month === 12 && p.day === 24) return 'Christmas Eve';
  if (p.month === 12 && p.day === 25) return 'Christmas Day';
  if (p.month === 1 && p.day === 6) return 'Epiphany';
  const easter = westernEaster(p.year);
  const offsets = [
    [-46, 'Ash Wednesday'],
    [-7, 'Palm Sunday'],
    [-3, 'Maundy Thursday'],
    [-2, 'Good Friday'],
    [-1, 'Holy Saturday'],
    [0, 'Easter Sunday'],
    [1, 'Easter Monday'],
    [39, 'Ascension Day'],
    [49, 'Pentecost'],
  ];
  for (let i = 0; i < offsets.length; i++) {
    const d = addDays(p.year, easter.month, easter.day, offsets[i][0]);
    if (d.year === p.year && d.month === p.month && d.day === p.day) {
      return offsets[i][1];
    }
  }
  return null;
}

function findDaily(entries, key) {
  return (entries || []).find((e) => e && e.date === key) || null;
}

function patrioticDay(country, isoDate, data) {
  if (!country || country === DEFAULT_COUNTRY) return null;
  const p = parseIsoDate(isoDate);
  if (!p) return null;
  const list = (data && data.devotionals) || [];
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e && e.country === country && ruleMatches(e.rule, p.year, p.month, p.day)) {
      return e;
    }
  }
  return null;
}

function countryName(data, code) {
  if (code === DEFAULT_COUNTRY) return 'United States';
  const info = data && data.countries && data.countries[code];
  return (info && info.name) || code;
}

function chooseEntry(dailyEntries, isoDate, timeZone, data, findDailyFn) {
  const prepared = attachIndex(data);
  const p = parseIsoDate(isoDate);
  const key = p ? p.key : null;
  const lookup = findDailyFn || findDaily;
  const daily = key ? lookup(dailyEntries, key) : null;
  const country = countryForTimeZone(timeZone, prepared);
  const christian = christianHoliday(isoDate);
  if (christian) {
    return {
      entry: daily,
      source: daily ? 'christian' : null,
      country,
      holidayName: christian,
      regional: false,
    };
  }
  const regional = patrioticDay(country, isoDate, prepared);
  if (regional) {
    const entry = Object.assign({}, regional, {
      date: key,
      regional: true,
      holidayName: regional.name,
      countryName: countryName(prepared, country),
      country,
    });
    return {
      entry,
      source: 'regional',
      country,
      holidayName: regional.name,
      regional: true,
    };
  }
  return {
    entry: daily,
    source: daily ? 'daily' : null,
    country,
    holidayName: null,
    regional: false,
  };
}

function previewForDate(isoDate, dailyEntries, data, findDailyFn) {
  const prepared = attachIndex(data);
  const countries = prepared.countries || {};
  const codes = COUNTRY_ORDER.filter((c) => countries[c])
    .concat(Object.keys(countries).filter((c) => COUNTRY_ORDER.indexOf(c) === -1));
  const rows = [{
    code: DEFAULT_COUNTRY,
    name: 'United States and other regions',
    timeZone: 'America/New_York',
    zoneCount: null,
  }];
  codes.forEach((code) => {
    const info = countries[code];
    const zones = info.timeZones || [];
    rows.push({
      code,
      name: info.name,
      timeZone: zones[0] || '',
      zoneCount: zones.length,
    });
  });
  return rows.map((row) => {
    const picked = chooseEntry(dailyEntries, isoDate, row.timeZone, prepared, findDailyFn);
    let summary;
    if (picked.source === 'regional') {
      summary = picked.holidayName + ' — "' + picked.entry.title + '"';
    } else if (picked.source === 'christian') {
      summary = picked.holidayName + ' (Christian holiday keeps the daily) — "' + picked.entry.title + '"';
    } else if (picked.entry) {
      summary = 'daily — "' + picked.entry.title + '"';
    } else {
      const key = (parseIsoDate(isoDate) || {}).key || isoDate;
      summary = 'daily (none written for ' + key + ')';
    }
    return {
      country: row.code,
      name: row.name,
      timeZone: row.timeZone,
      zoneCount: row.zoneCount,
      source: picked.source,
      holidayName: picked.holidayName,
      title: picked.entry ? picked.entry.title : null,
      summary,
    };
  });
}

function formatPreview(isoDates, dailyEntries, data, findDailyFn) {
  const dates = (Array.isArray(isoDates) ? isoDates : String(isoDates || '').split(','))
    .map((s) => String(s || '').trim())
    .filter(Boolean);
  const lines = ['Preview (no email is sent)', ''];
  dates.forEach((iso) => {
    const parsed = parseIsoDate(iso);
    if (!parsed) {
      lines.push(iso + ': not a valid YYYY-MM-DD date');
      lines.push('');
      return;
    }
    lines.push(parsed.iso);
    previewForDate(parsed.iso, dailyEntries, data, findDailyFn).forEach((row) => {
      let label = row.name;
      if (row.zoneCount && row.zoneCount > 1) {
        label += ' (' + row.timeZone + ' and ' + (row.zoneCount - 1) + ' other zone' + (row.zoneCount - 1 === 1 ? '' : 's') + ')';
      } else if (row.timeZone && row.country !== DEFAULT_COUNTRY) {
        label += ' (' + row.timeZone + ')';
      }
      lines.push('  ' + label + ': ' + row.summary);
    });
    lines.push('');
  });
  return lines.join('\n').trim() + '\n';
}

function parsePreviewDates(env) {
  const raw = env && (env.PREVIEW_DATES || env.PREVIEW_DATE);
  if (!raw) return [];
  return String(raw).split(',').map((s) => s.trim()).filter(Boolean);
}

module.exports = {
  DEFAULT_COUNTRY,
  PRAYER_ENDING,
  COUNTRY_ORDER,
  loadRegional,
  attachIndex,
  countryForTimeZone,
  parseIsoDate,
  nthWeekday,
  ruleMatches,
  dateFromRule,
  westernEaster,
  christianHoliday,
  findDaily,
  patrioticDay,
  chooseEntry,
  previewForDate,
  formatPreview,
  parsePreviewDates,
};
