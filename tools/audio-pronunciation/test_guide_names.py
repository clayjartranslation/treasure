"""Test exact names and context rules; don't mistake alternative English conventions for audio proof."""
import unittest
from kokoro_onnx.tokenizer import Tokenizer
import pronunciation as p
class GuideNameTests(unittest.TestCase):
    def test_checked_names(self):
        tok = Tokenizer()
        for name in ('Abimelech','Nephilim','Mephibosheth','Rephidim'):
            with self.subTest(name=name):
                self.assertEqual(p.phonemes(tok, name), p.IPA[name])
                self.assertNotEqual(tok.phonemize(name), p.IPA[name])
        self.assertEqual(p.changes(['Abimelech’s']), {'Abimelech':p.IPA['Abimelech']})
        self.assertEqual(p.changes(['notAbimelech','abimelech']), {})
    def test_duplicate_or_non_name_is_rejected(self):
        for bad in ('Abimelech', 'live', 'A?'):
            with self.assertRaises(ValueError):
                p.load_proper_names({'proper_names':[{'name':bad,'ipa':'a','actor_cue':'a','source':'https://example.test'}]},
                                    {'Abimelech':'a'})
if __name__=='__main__': unittest.main()
