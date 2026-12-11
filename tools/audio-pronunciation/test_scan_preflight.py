import json
from pathlib import Path
import tempfile
import unittest

from scan_preflight import ambiguity, clean, lexicon_cues, local_words, PLACEHOLDER, read_dict, scan, sense, TOKEN

class PronunciationScanTests(unittest.TestCase):
    def test_clean_and_placeholders(self):
        self.assertEqual(clean('See Micaiah{ABC} &amp; <b>Gihon</b>{3}.'),'See Micaiah & Gihon.')
        self.assertTrue(PLACEHOLDER.fullmatch('[Not yet translated.]'))
        self.assertFalse(PLACEHOLDER.fullmatch('He has not yet translated the letter.'))

    def test_cmu_ambiguity(self):
        self.assertEqual(ambiguity([('R','EH1','D'),('R','IY1','D')]),'different_phone_sequences')
        self.assertEqual(ambiguity([('R','EH1','D'),('R','EH2','D')]),'stress_only')
        self.assertEqual(ambiguity([]),'none')

    def test_no_context_across_sentences(self):
        text='They will live. Fish will fill it.'
        m=list(TOKEN.finditer(text))
        ix=next(i for i,k in enumerate(m) if k.group()=='live')
        a,b=local_words(m,ix,text)
        self.assertEqual((a,b),(['they','will'],[]))
        self.assertEqual(sense('live',a,b),'verb (rhymes with give)')

    def test_contextual_homographs(self):
        cases=[
            ('lead',['like'],['they','sank'],'metal'),('lead',[],['them','out'],'guide'),
            ('read',['you','will'],['it'],'present'),('read',['he','has'],['the','scroll'],'past'),
            ('bow',['they','will'],['before','you'],'bend'),('bow',['his'],['and','arrow'],'weapon'),
            ('wind',['a','strong'],['blew'],'moving air'),('wind',['to'],['around','the','pole'],'twist'),
            ('tear',['a','single'],['fell'],'drop'),('tear',['you'],['down','the','wall'],'rip'),
            ('live',['they','will'],['there'],'verb'),('live',['and'],['without','end'],'verb'),('live',['a'],['coal'],'living'),
        ]
        for term, a, b, signal in cases:
            with self.subTest(term=term,signal=signal):
                self.assertTrue(sense(term,a,b).startswith(signal))

    def test_exact_locations_and_published_filter(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            (root/'data/books').mkdir(parents=True)
            catalog=[{'id':'genesis','name':'Genesis','translated':[1,3],'file':'data/books/genesis.json'},
                     {'id':'tobit','name':'Tobit','translated':[],'file':'data/books/tobit.json'}]
            (root/'data/books.json').write_text(json.dumps({'books':catalog}))
            chapters=[{'n':1,'title':'At Gihon','notes':[{'text':'Methuselah'}],'verses':[
                {'v':1,'text':'They will read the book by the river Gihon{a}.'},
                {'v':3,'text':'They sank like lead. Let them live without end.'},{'v':4,'text':'[Not yet translated.]'},
                {'v':5,'text':'The mountain of Yahweh was visible.'}]},
                {'n':2,'verses':[{'v':1,'text':'Mahanaim'}]}]
            (root/'data/books/genesis.json').write_text(json.dumps({'chapters':chapters}))
            dictionary=root/'cmu.txt'
            dictionary.write_text('read R EH1 D\nread(2) R IY1 D # alt\nlead L EH1 D\nlead(2) L IY1 D\nlive L AY1 V\nlive(2) L IH1 V\n')
            lexicon=root/'context.json'
            lexicon.write_text(json.dumps({'schema':1,'language':'en-US','rules':[{'id':'live-verb-enduring-life','word':'live','next_words':['without end']}]}))
            coverage,issues,groups=scan(root,read_dict(dictionary),cues=lexicon_cues(lexicon))
            self.assertEqual(coverage['scanned_chapters'],1)
            self.assertEqual(coverage['scanned_verses'],3)
            self.assertEqual(coverage['unpublished_books'],1)
            self.assertEqual(coverage['skipped_unlisted_chapters'],1)
            self.assertEqual(issues,['genesis 3: catalog chapter missing from source'])
            lookup={(g['word'],g['category']):g for g in groups}
            self.assertEqual(set(lookup),{('gihon','place_candidate'),('read','homograph'),('lead','homograph'),('live','homograph'),('yahweh','name_candidate')})
            self.assertEqual([r['reference'] for r in lookup['gihon','place_candidate']['occurrences']],['Genesis 1:1','Genesis 1 (title)'])
            self.assertEqual(lookup['lead','homograph']['occurrences'][0]['verse'],3)
            self.assertEqual(lookup['live','homograph']['occurrences'][0]['lexicon_rule'],'live-verb-enduring-life')

if __name__=='__main__':
    unittest.main()
