"""Medical wording in the search. Invented passages; the drug names and spellings are real words."""
from dataclasses import replace
import unittest

from test_apex_rag import fixtures
from tools.apex_rag import HybridIndex
from tools.apex_terms import BRANDS, generics, stem, words


class Wording(unittest.TestCase):
    def setUp(self):
        self.base = fixtures()[0]
        texts = ["Amber fibrillation (AF) is red. Amber fibrillation is common.", "In AF the violet is blue. Amber fibrillation (AF) again.",
                 "Apixaban is given.", "The oedematous limb.", "Valves and stenotic lesions."]
        self.chunks = [replace(self.base, id=str(i), text=t) for i, t in enumerate(texts)]
        self.index = HybridIndex(self.chunks, words=words, heading_weight=2)

    def found(self, question, **options):
        return [c.id for c in self.index.search(question, **options)]

    def test_variants_meet_and_different_words_do_not(self):
        for a, b in [("ischemia", "ischaemic"), ("valves", "valve"), ("stenotic", "stenosis"), ("amyloidosis", "amyloid"),
                     ("oedema", "edema"), ("haemorrhage", "hemorrhage"), ("biopsies", "biopsy")]:
            with self.subTest(a):
                self.assertEqual(stem(a), stem(b))
        for a, b in [("hypertension", "hypotension"), ("hyperkalemia", "hypokalemia"), ("mitral", "mitosis"), ("diastolic", "systolic"),
                     ("sinus", "sin"), ("pus", "pu")]:
            with self.subTest(a):
                self.assertNotEqual(stem(a), stem(b))
        self.assertEqual(words("What is AS?"), ["as"])                          # aortic stenosis is not "as"
        self.assertEqual(words("AS as severe as MS"), ["severe", "ms", "as"])
        self.assertEqual(words("TREATMENT OF PATIENTS AS NEEDED"), words("treatment of patients as needed"))
        self.assertEqual(words("What is the dose, and not before?"), ["dose", "not", "before"])

    def test_a_brand_finds_the_drug(self):
        self.assertEqual(self.found("Eliquis"), [])
        self.assertEqual(self.found("Eliquis", also=generics("Eliquis")), ["2"])
        self.assertEqual(generics("Is apixaban better than Coumadin, or coumadin?"), [("warfarin", 1.0)])
        self.assertTrue(all(b == b.lower() and " " not in b and b not in name.split() for b, name in BRANDS.items()))

    def test_search_options(self):
        self.assertEqual(self.found("edematous"), ["3"])
        self.assertEqual(self.found("valve"), ["4"])
        self.assertEqual(HybridIndex(self.chunks).search("valve"), [])           # plain words unless asked for
        index = HybridIndex(self.chunks[:2], vectors=[[1, 0], [0, 1]])
        self.assertEqual([c.id for c in index.search("red", vector=[0, 1], lexical=False)], ["1"])


if __name__ == "__main__":
    unittest.main()
