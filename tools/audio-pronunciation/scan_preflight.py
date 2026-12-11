#!/usr/bin/env python3
"""Rank pronunciation review candidates against a published scripture catalog; never edits scripture."""
import argparse
from collections import Counter, defaultdict
import hashlib
import html
import json
from pathlib import Path
import re

CMU_REV = '74790861f652b15e4ac49015a90074ad62a27690'
GUIDE = 'https://www.adultbiblestudies.com/files/uploads/AdultBibleStudiesGuidetoPronunciation.pdf'
TOKEN = re.compile(r"[^\W\d_]+(?:[-’'][^\W\d_]+)*", re.UNICODE)
MARKER = re.compile(r"\{[A-Za-z0-9]+\}|<[^>]+>")
PLACEHOLDER = re.compile(r"^(?:[\[({]\s*)?(?:(?:not yet|not currently) translated|translation (?:forthcoming|not yet available|pending|in progress)|coming soon|untranslated|placeholder|todo)[.!…]*(?:\s*[\])}])?[.!…]*$", re.I)
HOMOGRAPHS = frozenset('lead read bow wind tear live close dove present wound'.split())
COMMON_CAPITALS = frozenset('amen angel book christ god holy father lord master messiah mother most psalm king prince princess queen son spirit will wisdom word creator law heaven earth north south east west'.split())
# Independently selected from project audition notes and scripture, not copied from a pronunciation guide.
AUDITION = frozenset('yahweh pishon gihon havilah lamech methuselah melchizedek nephilim eliezer abimelech beharoth beelzebul cenchreae chedorlaomer chidon doeg ebenezer ephrathah elishah ephron hammurabi hezekiah kedorlaomer mahanaim maher-shalal-hash-baz mephibosheth meribah midian mizraim onan peniel penuel potiphar puah rephidim shiphrah shechem shiloh succoth tigris euphrates tirhakah tzipporah zipporah yom-kippur zerubbabel'.split())
KNOWN_NONPLACES = frozenset('yahweh lamech methuselah melchizedek eliezer abimelech hezekiah mephibosheth potiphar puah shiphrah zipporah tzipporah zerubbabel'.split())
KNOWN_PLACES = frozenset('pishon gihon havilah meribah peniel penuel rephidim tigris euphrates'.split())
CLAUSE_END = re.compile(r'[.!?;:]')
GEO_BEFORE = re.compile(r"(?:rivers?|lands?|waters?|valleys?|wilderness|plains?|mount(?:ain)?|seas?|oaks?|cities|city|towns?|territory|region|desert|hill|forests?|caves?|springs?|kingdom)\s+(?:called\s+|named\s+|of\s+|the\s+)?$", re.I)
GEO_AFTER = re.compile(r"^\s+(?:is|was) (?:an? |the )?(?:river|city|town|region|valley|mountain|place)\b", re.I)
PEOPLE_BEFORE = re.compile(r"(?:son|sons|daughter|daughters|father|mother|birth|wife|husband|family|brother|sister|tribe|tribes|servant)\s+(?:of\s+|named\s+|called\s+)?$", re.I)

def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def norm(s):
    return s.lower().replace('’', "'")

def base_name(s):
    n = norm(s)
    return n[:-2] if n.endswith("'s") else n

def clean(s):
    return ' '.join(MARKER.sub('', html.unescape(s)).split())

def read_dict(path):
    out = defaultdict(set)
    for row in path.read_text(encoding='utf-8').splitlines():
        row = row.split('#', 1)[0].strip()
        if not row or row.startswith(';'):
            continue
        key, split, phones = row.partition(' ')
        if split:
            out[re.sub(r'\(\d+\)$', '', norm(key))].add(tuple(phones.split()))
    return out

def ambiguity(forms):
    # Weak alternate stress alone is useful for QA, not proof of a different word sense.
    stress_free = {tuple(re.sub(r'[012]$', '', p) for p in variant) for variant in forms}
    return 'different_phone_sequences' if len(stress_free) > 1 else 'stress_only' if len(forms) > 1 else 'none'

def sense(term, before, after):
    prior = ' '.join(before)
    later = ' '.join(after)
    prev = before[-1] if before else ''
    following = after[0] if after else ''
    next2 = after[1] if len(after) > 1 else ''
    if term == 'lead':
        if re.search(r'\b(?:like|of|as) lead$', prior + ' lead') or following in ('metal', 'weights'):
            return 'metal (rhymes with red)'
        if prev in ('to', 'will', 'would', 'shall', 'could', 'can', 'must', 'may', 'should') or following in ('us','you','him','her','them','me','away','astray','out','back'):
            return 'guide (rhymes with need)'
    elif term == 'read':
        if prev in ('have','has','had','already','yesterday') or following == 'yesterday' or (prev == 'and' and any(x in before for x in ('picked','took','opened','brought','unrolled'))):
            return 'past tense (rhymes with red)'
        if prev in ('to','will','shall','would','can','could','may','should','must','please','mustn\'t') or (not before and following in ('this','these','the','aloud','it')):
            return 'present/imperative (rhymes with need)'
    elif term == 'bow':
        if following in ('down','before') or (following == 'your' and next2 in ('head','heads')):
            return 'bend (rhymes with now)'
        if any(x in before+after for x in ('arrow','arrows','archer','archers','quiver','weapon','weapons','cloud','clouds')) or re.match(r'and (?:his|their|your)? ?arrows\b', later):
            return 'weapon/rainbow (rhymes with go)'
        if 'ship' in before + after or 'boats' in after:
            return 'front of a ship (rhymes with now)'
    elif term == 'wind':
        if prev in ('strong','east','west','north','south','stormy','violent','rushing','great','mighty','hot','roaring','the','a') or following in ('blew','blows','died','stopped','from'):
            return 'moving air (short i)'
        if following in ('around','up') and (not before or prev in ('to','will','and','then')):
            return 'twist (rhymes with kind)'
    elif term == 'tear':
        if following in ('up','off','away','apart','down','out') or (prev in ('to','will','would','shall') and following in ('it','them','us','my','your','their','his','her')):
            return 'rip (rhymes with care)'
        if 'eyes' in before+after or prev in ('shed','single','every'):
            return 'drop from an eye (rhymes with near)'
    elif term == 'live':
        if following in ('coal','goat','animal','fish','bird','animals','birds','broadcast'):
            return 'living or active adjective (rhymes with five)'
        if prev in ('to','will','would','shall','can','may','must','could','should') or following in ('in','among','with','forever','there','long','by') or after[:2] in (['without','end'],['for','ever']):
            return 'verb (rhymes with give)'
    elif term == 'close':
        if following in ('to','by','together','behind') or prev == 'very':
            return 'near (ends with s sound)'
        if following in ('your','the','his','her','their','it','their','up') and prev in ('to','will','and','shall','would','must'):
            return 'shut (ends with z sound)'
    elif term == 'dove':
        if prev in ('a','the','like','turtledove') or following in ('returned','came','went'):
            return 'bird (rhymes with love)'
        if following in ('into','under','off'):
            return 'past tense of dive (rhymes with stove)'
    elif term == 'present':
        if prev in ('to','shall','will','must','then'):
            return 'verb (stress on second syllable)'
        if following in ('at','when') or prev in ('a','the','were','was','are','all','this'):
            return 'gift/current/presence (stress on first syllable)'
    elif term == 'wound':
        if prev in ('a','the','his','her','their','severe','deep') or following in ('healed','heals','bleeds'):
            return 'injury (vowel as in moon)'
        if following in ('up','around','about'):
            return 'past tense of wind (vowel as in now)'
    return 'context unresolved'

def local_words(matches, index, text):
    before, after = [], []
    for i in range(index-1, max(-1,index-7), -1):
        if CLAUSE_END.search(text[matches[i].end():matches[i+1].start()]):
            break
        before.insert(0, norm(matches[i].group()))
    for i in range(index+1, min(len(matches),index+7)):
        if CLAUSE_END.search(text[matches[i-1].end():matches[i].start()]):
            break
        after.append(norm(matches[i].group()))
    return before, after

def lexicon_cues(path):
    data = json.loads(path.read_text(encoding='utf-8'))
    if data.get('schema') != 1 or data.get('language') != 'en-US':
        raise ValueError('Expected pronunciation lexicon schema 1 in en-US')
    cues = defaultdict(list)
    for rule in data['rules']:
        word = rule['word']
        for phrase in rule['next_words']:
            literal = r"\s+".join(re.escape(token) for token in phrase.split())
            if not literal:
                continue
            cues[word].append((rule['id'], re.compile(r"^\s+"+literal+r"\b",re.I)))
    return cues

def scan(root, dictionary, books=None, cues=None):
    base = root.resolve()
    catalog = json.loads((base / 'data/books.json').read_text(encoding='utf-8'))
    totals = dict(catalog_books=0, file_books=0, catalog_chapters=0, scanned_chapters=0, scanned_verses=0,
                  empty_or_placeholder_verses=0, unpublished_books=0, skipped_unlisted_chapters=0, scanned_titles=0)
    issues, prepared = [], []
    for b in catalog['books']:
        bid, title, filename = b['id'],b['name'],b.get('file')
        if books and bid not in books:
            continue
        totals['catalog_books'] += 1
        expected = set(b.get('translated') or [])
        totals['catalog_chapters'] += len(expected)
        if not expected:
            totals['unpublished_books'] += 1
            continue
        if not filename:
            issues.append(f'{bid}: catalog marks chapters published but has no file')
            continue
        filepath = (base / filename).resolve()
        if not filepath.is_relative_to(base / 'data/books'):
            issues.append(f'{bid}: unexpected book path')
            continue
        try:
            data = json.loads(filepath.read_text(encoding='utf-8'))
        except (OSError, ValueError) as e:
            issues.append(f'{bid}: {type(e).__name__}')
            continue
        totals['file_books'] += 1
        seen = set()
        for ch in data['chapters']:
            n = ch['n']
            if n not in expected:
                totals['skipped_unlisted_chapters'] += 1
                continue
            if n in seen:
                issues.append(f'{bid} {n}: duplicate chapter')
                continue
            seen.add(n)
            totals['scanned_chapters'] += 1
            for v in ch.get('verses', []):
                t = clean(v.get('text') or '')
                if not t or PLACEHOLDER.fullmatch(t):
                    totals['empty_or_placeholder_verses'] += 1
                    continue
                totals['scanned_verses'] += 1
                prepared.append((bid,title,n,v['v'],t))
            t = clean(ch.get('title') or '')
            if t and not PLACEHOLDER.fullmatch(t):
                totals['scanned_titles'] += 1
                prepared.append((bid,title,n,None,t))
        for n in sorted(expected-seen):
            issues.append(f'{bid} {n}: catalog chapter missing from source')
    if books:
        for key in sorted(set(books)-{b['id'] for b in catalog['books']}):
            issues.append(f'{key}: not in catalog')
    interior, lower = Counter(), Counter()
    for _,_,_,_,content in prepared:
        for i,m in enumerate(TOKEN.finditer(content)):
            raw, token = m.group(), base_name(m.group())
            if raw[0].isupper():
                if i and not re.search(r"[.!?:][\"'”’)\]]*\s*$", content[:m.start()]):
                    interior[token] += 1
            else:
                lower[token] += 1
    grouped = defaultdict(list)
    for bid,title,n,v,text in prepared:
        matches = list(TOKEN.finditer(text))
        for i,m in enumerate(matches):
            raw = m.group()
            key = base_name(raw)
            if len(key) < 2:
                continue
            forms = dictionary.get(key, set())
            prefix, suffix = text[max(0,m.start()-65):m.start()], text[m.end():m.end()+65]
            geo = key in KNOWN_PLACES or (key not in KNOWN_NONPLACES and bool(GEO_BEFORE.search(prefix) or GEO_AFTER.search(suffix)))
            personal = bool(PEOPLE_BEFORE.search(prefix))
            if key in HOMOGRAPHS and ambiguity(forms) != 'none' and not (raw[0].isupper() and (geo or personal)):
                before, after = local_words(matches,i,text)
                intended = sense(key,before,after)
                weight = 57 if intended != 'context unresolved' else 42
                if key in ('lead','read','bow','wind','tear','live'):
                    weight += 8
                group = ('homograph',key,intended)
                reason = 'CMU pronunciation variants; local context only suggests the intended sense'
            elif raw[0].isupper() and key not in COMMON_CAPITALS and (
                key in AUDITION or (not forms and (interior[key] or geo or personal) and lower[key] == 0)
                or (ambiguity(forms) == 'different_phone_sequences' and interior[key] >= 2 and (geo or personal) and lower[key] == 0)
            ):
                category = 'place_candidate' if geo else 'name_candidate'
                weight = 47 + (24 if key in AUDITION else 0) + (9 if not forms else 0) + (7 if geo or personal else 0)
                intended = 'place cue' if geo else 'person/family cue' if personal else 'capitalization and spelling'
                group = (category,key,'')
                reason = 'project audition vocabulary; confirm spelling and spoken form' if key in AUDITION else 'possible proper noun; dictionary/capitalization evidence, not an audio error'
            else:
                continue
            ref = f'{title} {n}:{v}' if v is not None else f'{title} {n} (title)'
            grouped[group].append({
                'book':bid,'chapter':n,'verse':v,'reference':ref,'token':raw,
                'lexicon_rule': next((rule for rule, pattern in (cues or {}).get(key,[]) if pattern.search(suffix)),None) if norm(raw)==key else None,
                'context': ('…' if m.start()>65 else '') + prefix + raw + suffix + ('…' if m.end()+65<len(text) else ''),
                'signal':intended,'score':weight,'reason':reason,
            })
    result = []
    for (category,word,context), occurrences in grouped.items():
        occurrences.sort(key=lambda r:-r['score'])  # catalog order for tied evidence
        count = len(occurrences)
        priority = max(o['score'] for o in occurrences) + min(15, count.bit_length()*2)
        result.append({'category':category,'word':word,'context_guess':context or None,'score':priority,
                       'occurrence_count':count,'cmu_variants':len(dictionary.get(word,[])),
                       'cmu_ambiguity':ambiguity(dictionary.get(word,[])), 'occurrences':occurrences})
    result.sort(key=lambda g:(-g['score'],-g['occurrence_count'],g['word'],g['category'],g['context_guess'] or ''))
    return totals,issues,result

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--root', type=Path, required=True, help='checkout root with data/books.json and data/books/')
    ap.add_argument('--cmu', type=Path, required=True, help='offline cmudict.dict; keep its LICENSE alongside')
    ap.add_argument('--source-revision', default=None)
    ap.add_argument('--expect-cmu-sha256', help='fail closed if the local dictionary differs from its pinned checksum')
    ap.add_argument('--lexicon', type=Path, help='optional offline English rules JSON; annotates positive textual coverage only')
    ap.add_argument('--book', action='append', help='catalog book ID, repeatable')
    ap.add_argument('--format', choices=['json','text'], default='text')
    ap.add_argument('--limit', type=int, default=25, help='top candidate groups; use 0 for all')
    ap.add_argument('--examples', type=int, default=3, help='examples per group; use 0 for all')
    ap.add_argument('--strict', action='store_true', help='exit status 2 if a published chapter could not be scanned')
    o = ap.parse_args()
    if o.limit<0 or o.examples<0:
        ap.error('--limit and --examples must be nonnegative')
    digest=sha256(o.cmu)
    if o.expect_cmu_sha256 and digest != o.expect_cmu_sha256.lower():
        ap.error('dictionary checksum mismatch')
    totals, issues, groups = scan(o.root, read_dict(o.cmu), o.book, lexicon_cues(o.lexicon) if o.lexicon else None)
    by_category = Counter()
    for group in groups:
        by_category[group['category']] += group['occurrence_count']
    report = {'source_revision':o.source_revision,'dictionary_sha256':digest,
              'lexicon_sha256':sha256(o.lexicon) if o.lexicon else None,
              'reference_guide':GUIDE,'notice':'Text-only candidates, not verified mispronunciations.',
              'coverage':totals,'issues':issues,'group_count':len(groups),
              'occurrences_by_category':dict(by_category)}
    show=groups[:o.limit or None]
    if o.examples:
        show=[dict(g,occurrences=g['occurrences'][:o.examples]) for g in show]
    if o.format=='json':
        print(json.dumps(dict(report,groups=show),ensure_ascii=False,indent=2))
    else:
        print(report['notice'])
        print(f"{totals['scanned_chapters']}/{totals['catalog_chapters']} published chapters; "
              f"{totals['scanned_verses']} verses; {len(groups)} candidate groups.")
        for issue in issues:
            print('COVERAGE:',issue)
        for g in show:
            print(f"{g['score']:2} {g['word']:26} {g['category']:16} {g['occurrence_count']:5}  " +
                  ', '.join(r['reference'] for r in g['occurrences']))
    return 2 if issues and o.strict else 0
if __name__=='__main__':
    raise SystemExit(main())
