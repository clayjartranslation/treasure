/* Review-only compatibility model; not loaded by the application.
 * Original stored records are never rewritten. Merge identity must continue to
 * use original record IDs and must not dedupe legacy and WLC by coordinates.
 * Only use this model with an authenticated/pinned old text and the actual
 * active book's numbering basis. Never infer the basis from time of save.
 */
'use strict';
const BOOK = '1-samuel';
const WLC = '1samuel-wlc-21-25';
const LEGACY = '1samuel-legacy-21-25';

function legacyToWlc(ch, v) {
  if (!Number.isInteger(ch) || !Number.isInteger(v)) return null;
  if (ch === 21 && v >= 1 && v <= 15) return { ch, v: v + 1 };
  if (ch === 23 && v === 29) return { ch: 24, v: 1 };
  if (ch === 24 && v >= 1 && v <= 22) return { ch, v: v + 1 };
  return null;
}

/* A bare incoming URL is ambiguous; display canonical text and offer this
 * alternative explicitly. A versioned legacy opt-in route can resolve
 * directly, provided the actual book is the current WLC edition. */
function linkHint(book, ch, v, activeBasis, routeBasis) {
  if (book !== BOOK || activeBasis !== WLC || routeBasis === WLC) return null;
  if (routeBasis && routeBasis !== LEGACY) return null;
  return legacyToWlc(ch, v);
}

function displayText(text) {
  return String(text || '').replace(/\{[a-z]+\}/g, '');
}
function bookmarkSnippet(text) {
  const normalized = displayText(text).replace(/\s+/g, ' ').trim();
  return normalized.length > 110
    ? normalized.slice(0, 109).replace(/\s+\S*$/, '') + '…'
    : normalized;
}

function provesQuote(rec, type, verse) {
  const text = displayText(verse);
  if (!rec.text || !text) return false;
  if (type === 'bookmark') return bookmarkSnippet(text) === rec.text;
  return type === 'highlight' && rec.text.trim().length > 0
    && Number.isInteger(rec.s) && Number.isInteger(rec.e)
    && rec.s >= 0 && rec.e > rec.s
    && text.slice(rec.s, rec.e) === rec.text;
}

/* classify unversioned rows only when paired reproducible texts exist and
 * the stored exact quote/position agrees with old text but not the WLC verse
 * at the stored coordinate. Mixed caches or unavailable data defer action. */
function project(record, type, sources) {
  const original = record;
  if (!record || record.deleted || record.book !== BOOK || !sources
      || sources.activeBasis !== WLC || typeof sources.currentVerse !== 'function') return { original, status: 'unchanged' };
  if (record.numbering === WLC) return { original, status: 'current' };
  if (record.numbering && record.numbering !== LEGACY) return { original, status: 'unchanged' };
  const mapped = legacyToWlc(record.ch, record.v);
  if (!mapped) return { original, status: 'unchanged' };
  const target = sources.currentVerse(mapped.ch, mapped.v);
  if (typeof target !== 'string' || !target) return { original, status: 'unverified' };
  if (!record.numbering) {
    if (typeof sources.legacyVerse !== 'function' || sources.priorBasis !== LEGACY) return { original, status: 'unverified' };
    const prev = sources.legacyVerse(record.ch, record.v);
    const now = sources.currentVerse(record.ch, record.v);
    // The old last verse numbered 23:29 does not exist in current WLC.
    const absent = record.ch === 23 && record.v === 29 && now === null;
    if (!absent && (typeof now !== 'string' || !now)) return { original, status: 'unverified' };
    if (!provesQuote(record, type, prev) || provesQuote(record, type, now)) return { original, status: 'unverified' };
  }
  if (type === 'bookmark') return { original, status: 'mapped', target: mapped };
  if (type !== 'highlight') return { original, status: 'unchanged' };
  const current = displayText(target);
  const start = record.text && current.indexOf(record.text);
  // Keep the quote and color in Saved if the wording changed or if placement
  // is ambiguous. A link can still take the reader to the corresponding verse.
  if (typeof start !== 'number' || start < 0
      || current.indexOf(record.text, start + 1) >= 0) {
    return { original, status: 'quote-preserved', target: mapped };
  }
  return { original, status: 'mapped', target: { ...mapped, s: start, e: start + record.text.length } };
}

module.exports = { BOOK, WLC, LEGACY, legacyToWlc, linkHint, bookmarkSnippet, project };
