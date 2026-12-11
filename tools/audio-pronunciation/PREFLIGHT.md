# English audio pronunciation preflight

This offline scanner reads only published chapter JSON named in this repository’s `data/books.json` and files under `data/books/`. It never changes Bible text, playback, cache, or recordings. It skips footnote content and markers, unavailable chapters, and blank or explicit placeholder verses; spoken chapter titles are labeled as such. It ranks common English heteronyms from an auditable list and potential proper names/places from capitalization, spelling, and nearby cues. A hit is a prompt to inspect one short clip, not evidence that a voice is wrong.

## Offline setup

Download Carnegie Mellon’s English Pronouncing Dictionary from the pinned revision and keep the BSD-style notice alongside the dictionary. The scanner itself uses Python 3.9+ standard library only. Do not commit the dictionary, downloaded scripture snapshots, or generated full reports unless intentionally distributing them in compliance with their licenses.

```sh
CMU=74790861f652b15e4ac49015a90074ad62a27690
URL="https://raw.githubusercontent.com/cmusphinx/cmudict/$CMU"
D=.cache/pronunciation
mkdir -p "$D"
curl --fail --location "$URL/cmudict.dict" -o "$D/cmudict.dict"
curl --fail --location "$URL/LICENSE" -o "$D/CMU-LICENSE"
printf '%s\n' \
  '81917843c7f44ce2b094ac63873c2c7a4cf802040792c455ba3ca406891c3d22  .cache/pronunciation/cmudict.dict' \
  'bd4ce8e44170a5f9f481310ca85c51de3c4f851a65e679b40e603b143bd3542a  .cache/pronunciation/CMU-LICENSE' | sha256sum -c -
```

Reference for human reading: [Abingdon Adult Bible Studies Guide to Pronunciation](https://www.adultbiblestudies.com/files/uploads/AdultBibleStudiesGuidetoPronunciation.pdf). The guide is linked, not copied or required by the software. It may omit names particular to an expanded canon. When alternate readings exist, use the documented project convention and verify the candidate in context; CMU reflects North American English and does not establish biblical or source-language correctness.

## Run from either repository root

```sh
python3 tools/audio-pronunciation/scan_preflight.py --root . \
  --cmu .cache/pronunciation/cmudict.dict \
  --expect-cmu-sha256 81917843c7f44ce2b094ac63873c2c7a4cf802040792c455ba3ca406891c3d22 \
  --source-revision "$(git rev-parse HEAD)" \
  --lexicon tools/audio-pronunciation/english-pronunciations.json \
  --strict --book genesis --book exodus --format json --limit 30
python3 -m unittest discover -s tools/audio-pronunciation -p test_scan_preflight.py
```

Omit `--book` to scan all published books, and use `--limit 0 --examples 0` for a complete candidate report. For a compact review, omit `--format` to show ranked rows with exact verse references. Use `--strict` to fail on missing published chapter data. Reports carry source revision, dictionary checksum, optional pronunciation-rules checksum, counts, and precise references.

`--lexicon` is optional and only annotates matching **text** with the existing positive-context rule ID. It does not import Kokoro, test phonemes, verify regenerated sound, or change render instructions. In JSON, `groups[].occurrences[].lexicon_rule` means there is an approved textual rule to use when rendering an exact match. Existing proper-name overrides in `pronunciation.py` are separate and are not represented by this field. The actual narration module and actor guide remain authoritative for audio.

## Review a clip, not a whole chapter

1. Pick one or two exact references per high-priority term/meaning from [the starter list](PREFLIGHT-PRIORITIES.md). When the published chapter’s recording hash matches the current Scripture chapter, seek to the verse using its timing sidecar; otherwise compare a short local synthesis of that verse.
2. For Kokoro, use the existing `lexicon_cli.py --book data/books/<book>.json --chapter N --verse N` to compare baseline vs rule-controlled phonemes after the renderer dependencies are available. If needed, export just that verse as WAV using the local approved model and voice.
3. Confirm unusual names against a human reference; confirm homographs with grammar and intent, then compare the actual voice clip. Avoid changing every spelling instance. Re-render only affected chapters and verify audio timings before publishing. A rule annotation does not mean an existing published file already uses it.

Do not turn automatic context guesses into renderer rules without a verified spoken error. Weak cues can be wrong; lower-priority candidates include uncommon English words, variant stress, and dialect spellings.

GitHub Actions runs the text preflight on main when published books or pronunciation rules change. Its log contains a ranked shortlist; a manual run is available from **Actions → English audio pronunciation preflight**. It reads public data only and doesn't generate, change, or publish recordings.
