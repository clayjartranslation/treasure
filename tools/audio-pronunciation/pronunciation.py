"""Audio-only English pronunciation lexicon. Written Bible text is never changed."""
import hashlib,json,re
from pathlib import Path
SOURCE='https://www.adultbiblestudies.com/files/uploads/AdultBibleStudiesGuidetoPronunciation.pdf'
# Abingdon's published voice guide: PIE-shon, GEE-hon, LAH-meck,
# Meh-THOO-zeh-lah, Mel-KIH-zuh-dek, Mah-HAH-luh-lel.
IPA={
    'Pishon':'pˈaɪʃɑːn',
    'Gihon':'ɡˈiːhɑːn',
    'Lamech':'lˈɑːmɛk',
    'Methuselah':'mɛθˈuːzɛlɑː',
    'Melchizedek':'mɛlkˈɪzədɛk',
    'Mahalalel':'mɑːhˈɑːləlɛl',
    # English readings in Abingdon's Guide, pp. 5, 9 and 12.
    'Ephraim':'ˈiːfɹɑːiːm',
    'Manasseh':'mənˈæsə',
    'Potiphera':'poʊtˈɪfəɹə',
    # Strong H621 and H6847: preserve final consonants while reading
    # the English forms printed in the Treasure text.
    'Asenath':'ɑːsɛnˈæθ',
    'Zaphenath-paneah':'zɑːfənˈæθ pɑːnˈeɪəx',
}

# The JSON is the pronunciation ruleset shared with the actor guide.
# "next_words" contains positive neighboring context and may never be empty.
LEXICON = json.loads(Path(__file__).with_name("english-pronunciations.json").read_text(encoding="utf-8"))
def load_proper_names(lexicon, existing):
    """Load additional literal names, not ordinary words with competing meanings."""
    values = lexicon.get("proper_names", [])
    if not isinstance(values, list):
        raise ValueError("proper_names must be a JSON list")
    result = dict(existing)
    seen = {k.casefold() for k in result}
    for entry in values:
        if not isinstance(entry, dict):
            raise ValueError("each proper name must be a JSON object")
        n, ipa, cue, source = (entry.get(k) for k in ("name", "ipa", "actor_cue", "source"))
        if (not isinstance(n,str) or not re.fullmatch(r"[A-Z][A-Za-z]*(?:-[A-Za-z]+)*",n)
                or n.casefold() in seen or not isinstance(ipa,str) or not ipa or re.search(r"[\s\d{}<>]", ipa)
                or not isinstance(cue,str) or not cue or not isinstance(source,str) or not source.startswith("https://")):
            raise ValueError(f"invalid or duplicate proper-name rule: {n!r}")
        result[n] = ipa
        seen.add(n.casefold())
    return result

IPA = load_proper_names(LEXICON, IPA)
RX = re.compile(r"\b(" + "|".join(re.escape(k) for k in sorted(IPA, key=lambda k: -len(k))) + r")([’']s)?\b")
LIVE_WRONG = "lˈaɪv"
LIVE_VERB = "lˈɪv"
_SAFE_ID = re.compile(r"[a-z][a-z0-9-]+\Z")
_WORD = re.compile(r"[A-Za-z]+(?:['’-][A-Za-z]+)*\Z")
_PHONES = re.compile(r"[^\s\d{}<>]+\Z")
_PUNCTUATION = r"[^\s,.!?;:…’”)]"

def load_rules(lexicon):
    """Validate and compile an en-US list of exact token + next-word context rules."""
    if not isinstance(lexicon,dict) or lexicon.get("schema") != 1 or lexicon.get("language") != "en-US":
        raise ValueError("Expected pronunciation lexicon schema 1 in en-US")
    values = lexicon.get("rules")
    if not isinstance(values,list):
        raise ValueError("rules must be a JSON list")
    seen_ids = set()
    contexts = {}
    result = []
    for r in values:
        if not isinstance(r,dict):
            raise ValueError("each rule must be an object")
        id_ = r.get("id","")
        word = r.get("word","")
        next_words = r.get("next_words")
        phones = r.get("kokoro_phonemes","")
        before = r.get("known_engine_phonemes")
        if not isinstance(id_,str) or not _SAFE_ID.fullmatch(id_) or id_ in seen_ids:
            raise ValueError(f"invalid or duplicate rule id: {id_!r}")
        if not isinstance(word,str) or not _WORD.fullmatch(word) or word.lower() != word:
            raise ValueError(f"{id_}: word must be one lowercase word token")
        if word in {n.lower() for n in IPA}:
            raise ValueError(f"{id_}: do not shadow the existing proper-name overrides")
        if not isinstance(next_words,list) or not next_words:
            raise ValueError(f"{id_}: requires explicit next-word context")
        if not isinstance(phones,str) or not _PHONES.fullmatch(phones):
            raise ValueError(f"{id_}: one replacement phoneme word required")
        if (not isinstance(before,list) or not before or
                any(not isinstance(p,str) or not _PHONES.fullmatch(p) for p in before)):
            raise ValueError(f"{id_}: provide known existing-engine readings")
        if not isinstance(r.get("ipa"),str) or not r["ipa"] or not isinstance(r.get("actor_cue"),str) or not r["actor_cue"]:
            raise ValueError(f"{id_}: IPA and a spoken cue are required")
        seen_ids.add(id_)
        for phrase in next_words:
            if (not isinstance(phrase,str) or not phrase or phrase != " ".join(phrase.lower().split())
                    or not all(_WORD.fullmatch(part) for part in phrase.split())):
                raise ValueError(f"{id_}: invalid next-word context: {phrase!r}")
            key = f"{word} {phrase}"
            for prior in contexts.setdefault(word,[]):
                if key==prior or key.startswith(prior+" ") or prior.startswith(key+" "):
                    raise ValueError(f"{id_}: ambiguous context {key!r} overlaps {prior!r}")
            contexts[word].append(key)
            cue = r"\s+".join(re.escape(token) for token in phrase.split())
            literal = re.compile(r"(?<![\w'’-])" + re.escape(word) + r"(?=\s+" + cue + r"\b)", re.IGNORECASE)
            result.append((key,phrase,literal,phones,tuple(dict.fromkeys((phones,*before)))))
    return tuple(result)

CONTEXT_RULES = load_rules(LEXICON)

def context_hits(text, rules=CONTEXT_RULES):
    for key,cue,literal,phones,before in rules:
        for m in literal.finditer(text):
            yield (m.start(),m.end(),key,phones,cue,before)

def changes(texts, rules=CONTEXT_RULES):
    found = {}
    for t in texts:
        for m in RX.finditer(t):
            found[m[1]] = IPA[m[1]]
        for _a,_b,key,phone,_cue,_old in context_hits(t,rules):
            found[key] = phone
    return {k:found[k] for k in sorted(found)}

def digest(texts, rules=CONTEXT_RULES):
    d=changes(texts,rules)
    return hashlib.sha256(json.dumps(d,sort_keys=True).encode()).hexdigest() if d else None

def apply_in_place(tokenizer, result, hits):
    """Prefer exact phoneme-only change so other words keep their stress and timing."""
    rules = {}
    for _a,_b,key,phonemes,cue,before in hits:
        anchor = tokenizer.phonemize(cue)
        # Different stress or word joining in context does not change the vowel.
        a = ''.join(r"[ ˈˌ]?" + re.escape(c) for c in anchor if c not in "ˈˌ ")
        variants = sorted({re.sub(r"[ˈˌ]","",p) for p in before},key=lambda p:(-len(p),p))
        word = "(?:"+"|".join("".join(r"[ˈˌ]?" + re.escape(c) for c in p) for p in variants)+")"
        r = re.compile(r"(?<!\S)" + word + r"(?=\s+"+a+r"(?!"+_PUNCTUATION+r"))")
        rules[key] = [r, rules[key][1]+1 if key in rules else 1, phonemes]
    # Reserve match spans on the unmodified input. Never let one rule activate another.
    replacements = []
    for r, expected, phonemes in rules.values():
        found = list(r.finditer(result))
        if len(found) != expected:
            return None
        replacements.extend((m.start(),m.end(),phonemes) for m in found)
    if len({(a,b) for a,b,_ in replacements}) != len(replacements):
        return None
    for a,b,p in sorted(replacements,reverse=True):
        result = result[:a]+p+result[b:]
    return result

def phonemes(tokenizer,text,rules=CONTEXT_RULES):
    contexts=list(context_hits(text,rules))
    names=list(RX.finditer(text))
    for _a,_b,key,p,_cue,_before in contexts:
        if any(c not in tokenizer.vocab for c in p):
            raise ValueError(f"{key}: engine cannot synthesize phonemes {p!r}")
    if contexts and not names:
        direct=apply_in_place(tokenizer,tokenizer.phonemize(text),contexts)
        if direct is not None:
            return direct
    hits=[(m.start(),m.end(),m[1],IPA[m[1]]+('s' if IPA[m[1]].endswith('k') else 'z') if m[2] else IPA[m[1]]) for m in names]
    hits.extend(hit[:4] for hit in contexts)
    parts=[]; pos=0
    for start,end,key,p in sorted(hits):
        left=tokenizer.phonemize(text[pos:start])
        if left: parts.append(left)
        assert all(c in tokenizer.vocab for c in p), (key,p)
        parts.append(p); pos=end
    right=tokenizer.phonemize(text[pos:])
    if right: parts.append(right)
    result=' '.join(parts)
    return re.sub(r'\s+([,.!?;:])',r'\1',result)

def speak(engine,text,style,speed,rules=CONTEXT_RULES):
    if RX.search(text) or any(context_hits(text,rules)):
        return engine.create(phonemes(engine.tokenizer,text,rules),voice=style,speed=speed,lang='en-us',is_phonemes=True)
    return engine.create(text,voice=style,speed=speed,lang='en-us')
