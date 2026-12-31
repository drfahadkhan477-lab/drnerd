"""The audit that turns sentences round. Invented sentences, and a check that a disarmed rule shows in the counts."""
from dataclasses import replace
import unittest
from unittest.mock import patch

from test_apex_rag import fixtures
from tools import apex_api, apex_claims
from tools.apex_chroma import IndexProblem
from tools.apex_grounding import audit, tables


class Audit(unittest.TestCase):
    def setUp(self):
        base = fixtures()[0]
        texts = ["The amber agent verapamil is given when the pressure is \u226590 mm Hg in this group.",
                 "The violet agent digoxin did not change the count over 12 months in this group.",
                 "The green agent flecainide is contraindicated after an amber event at any age.",
                 "A dose of 40 mg of furosemide was given to the amber group each day."]
        self.chunks = [replace(base, id=str(i), text=t) for i, t in enumerate(texts)]

    def test_true_claims_pass_and_false_ones_are_caught(self):
        report = audit(self.chunks)
        self.assertEqual((report["refused_of_true"], report["caught_of_false"]), (0, 1))
        self.assertEqual(set(report["false_claims"]), {
            "added negation", "another medicine", "another number", "cited to another passage", "dropped negation",
            "reversed advice", "threshold turned round", "wrong unit"})

    def test_a_disarmed_check_shows(self):
        with patch.object(apex_claims, "contradiction", lambda *a, **k: None):
            found = audit(self.chunks)["false_claims"]
        self.assertEqual({k for k, v in found.items() if v["let_through"]},
                         {"added negation", "another medicine", "dropped negation", "reversed advice", "threshold turned round",
                          "wrong unit"})

    def test_a_table_value_is_tried_in_every_place(self):
        text = "TABLE 7 | Harbor counts\nCOLOR | MORNING | EVENING\nAmber | 3 | 5\nViolet | 7 | 9\nGreen | 2 | 8"
        table = replace(fixtures()[1], text=text)
        clean = {"true_values": dict(tried=2, refused=0), "value_of_other_column": dict(tried=2, let_through=0), "value_of_other_row": dict(tried=2, let_through=0)}
        self.assertEqual(tables([table, self.chunks[0]]), clean)
        with patch.object(apex_api, "_in_its_column", lambda *a: True):
            self.assertEqual(tables([table])["value_of_other_column"], dict(tried=2, let_through=2))

    def test_a_sentence_that_names_every_medicine_is_no_obstacle(self):
        both = replace(self.chunks[0], id="both", text="Both verapamil and flecainide are named in this one sentence.")
        self.assertNotIn("another medicine", audit([both, replace(both, id="again", text="Here flecainide stands before verapamil in quite another sentence.")])["false_claims"])

    def test_too_little_to_test_is_said(self):
        with self.assertRaises(IndexProblem):
            audit(self.chunks[:1])


if __name__ == "__main__":
    unittest.main()
