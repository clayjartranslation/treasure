"""Context matching smoke tests. No synthesis or listening is claimed."""
import unittest
import pronunciation as p

class SoloContextTests(unittest.TestCase):
    def test_context(self):
        cases = [
            ("Job answered:", "job answered"),
            ("Job answered Yahweh:", "job answered"),
            ("Bow down in worship from a distance.", "bow down in worship"),
            ("I got a job interview.", None),
            ("He used a bow and arrows.", None),
            ("Do not bow down before them.", None),
            ("live without end", "live without end"),
            ("a live broadcast", None),
        ]
        for text, expected in cases:
            with self.subTest(text=text):
                self.assertEqual([h[2] for h in p.context_hits(text)], [expected] if expected else [])

if __name__ == "__main__":
    unittest.main()
