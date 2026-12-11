import copy
import hashlib
import json
import unittest
from kokoro_onnx.tokenizer import Tokenizer
import pronunciation as lexicon

class LexiconTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.t = Tokenizer()

    def test_source_phrases(self):
        for phrase, cue in (("eat from it, and live without end.", "live without end"),
                             ("and eat, and live forever…", "live forever")):
            with self.subTest(phrase=phrase):
                old = self.t.phonemize(phrase)
                expected = old.replace(lexicon.LIVE_WRONG, lexicon.LIVE_VERB)
                self.assertIn(lexicon.LIVE_VERB, expected)
                self.assertEqual(lexicon.phonemes(self.t, phrase), expected)
                self.assertEqual(lexicon.changes([phrase]), {cue:lexicon.LIVE_VERB})

    def test_adjective_not_verb(self):
        for label in ("a live broadcast", "a live concert", "went live", "alive forever", "a live-animal feed"):
            self.assertEqual(lexicon.changes([label]),{})
            self.assertEqual(lexicon.phonemes(self.t,label),self.t.phonemize(label))

    def test_mixed_context(self):
        src = "A live broadcast about those who live forever."
        out = lexicon.phonemes(self.t,src)
        self.assertEqual(out.count(lexicon.LIVE_WRONG),1)
        self.assertEqual(out.count(lexicon.LIVE_VERB),1)

    def test_name_only_cache_key_is_compatible(self):
        expected={"Gihon":"ɡˈiːhɑːn","Pishon":"pˈaɪʃɑːn"}
        self.assertEqual(lexicon.changes(["Pishon and Gihon"]),expected)
        self.assertEqual(lexicon.digest(["Pishon and Gihon"]),hashlib.sha256(json.dumps(expected,sort_keys=True).encode()).hexdigest())

    def test_generic_extra_json_rule(self):
        d=copy.deepcopy(lexicon.LEXICON)
        d["rules"].append({"id":"lead-metal-fixture","word":"lead","next_words":["pipe"],"ipa":"lɛd",
            "kokoro_phonemes":"lˈɛd","known_engine_phonemes":["lˈiːd"],"actor_cue":"The metal name."})
        rules=lexicon.load_rules(d)
        self.assertEqual(lexicon.changes(["a lead pipe; lead the way"],rules),{"lead pipe":"lˈɛd"})
        self.assertIn("lˈɛd",lexicon.phonemes(self.t,"a lead pipe",rules))
        self.assertEqual(lexicon.phonemes(self.t,"lead the way",rules),self.t.phonemize("lead the way"))
        self.assertIn("lˈɪv",lexicon.phonemes(self.t,"live forever",rules))

    def test_incompatible_rules_fail_closed(self):
        for bad in [
            {"id":"other-live","next_words":["forever after"]},
            {"id":"other-live","next_words":[]},
            {"id":"other-live","word":"pishon","next_words":["river"]},
            {"kokoro_phonemes":"text with spaces"},
        ]:
            d=copy.deepcopy(lexicon.LEXICON)
            r=dict(d["rules"][0],**bad)
            d["rules"].append(r)
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                lexicon.load_rules(d)

    def test_unknown_engine_token_is_not_silently_dropped(self):
        d=copy.deepcopy(lexicon.LEXICON)
        d["rules"][0]["kokoro_phonemes"]="■"
        with self.assertRaisesRegex(ValueError,"cannot synthesize"):
            lexicon.phonemes(self.t,"live forever",lexicon.load_rules(d))

    def test_spaces_capitals_and_legacy_spelling(self):
        for phrase in ("LIVE FOREVER", "live for ever", "Live without\nend"):
            self.assertIn(lexicon.LIVE_VERB,lexicon.phonemes(self.t,phrase))

if __name__ == "__main__":
    unittest.main()
