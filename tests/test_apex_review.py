"""Synthetic owner review. Neither the source text nor its annotations go to stdout."""
import csv
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock

from test_apex_rag import fixtures
from tools.apex_chroma import IndexProblem
from tools.apex_pages import save_review
from tools.apex_recover import read_ranges
from tools.apex_review import pending, read_candidates, review


class Review(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.md = "\n".join(chunk.text for chunk in fixtures())

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.folder = Path(directory.name) / "review"
        self.groups = [(1, 1, 7, None, 1), (2, 4, 8, 5, 4), (5, 5, 8, 5, 1)]
        save_review(self.folder, self.groups, self.md)
        self.output = self.folder / "verified.csv"
        self.events = []

    def run_review(self, *steps, markdown=None):
        return review(self.folder, markdown or self.md, "Synthetic library",
                      ask=Mock(side_effect=list(steps)), emit=self.events.append)

    def test_priority_is_by_page_and_excludes_reviewed(self):
        spans = [(a, b) for a, b, *_ in self.groups]
        groups = read_candidates(self.folder / "candidates.csv", spans)
        self.assertEqual(groups, self.groups)
        self.assertEqual(pending(groups, []), [[groups[1], groups[2]], [groups[0]]])
        self.assertEqual(pending(groups, [(2, 4, {})]), [[groups[0]], [groups[2]]])

    def test_reject_wrong_pairs_and_bad_hints(self):
        file = self.folder / "candidates.csv"
        with file.open() as stream:
            original = list(csv.reader(stream))
        for i, value in [(0, "2"), (2, "0"), (3, "fake"), (4, "-1")]:
            rows = [row.copy() for row in original]
            rows[1][i] = value
            with file.open("w", newline="") as stream:
                csv.writer(stream).writerows(rows)
            with self.assertRaises(IndexProblem):
                self.run_review("quit")
        with self.assertRaises(IndexProblem):
            self.run_review("quit", markdown=self.md + " extra")

    def test_explicit_confirmation_only_and_resume(self):
        self.run_review("1", "7", "Section A", "66", "table", "T1", "no", "quit")
        self.assertFalse(self.output.exists())
        self.run_review("1", "7", "Section A", "66", "table", "T1", "confirm", "quit")
        first, = read_ranges(self.output, self.md)
        self.assertEqual(first[:2], (2, 4))
        self.assertEqual(first[2]["page"], 66)
        self.assertEqual(first[2]["table_id"], "T1")
        self.assertEqual(first[2]["chapter"], "7")
        self.run_review("1", "7", "Section B", "65", "text", "confirm", "quit")
        result = read_ranges(self.output, self.md)
        self.assertEqual([r[:2] for r in result], [(1, 1), (2, 4)])
        self.assertEqual(result[1], first)
        self.assertNotIn("amber", str(self.events))
        self.assertNotIn("Section A", str(self.events))
        self.assertEqual(read_ranges(self.folder / "review.csv", self.md), [])

    def test_selected_groups_only_and_no_implicit_label(self):
        self.run_review("1,2", "7", "Section", "", "text", "confirm", "quit")
        self.assertFalse(self.output.exists())
        self.run_review("1,2", "7", "Section", "99", "text", "confirm", "skip")
        self.assertEqual([r[:2] for r in read_ranges(self.output, self.md)], [(2, 4), (5, 5)])

    def test_no_overwrite_of_unrelated_progress(self):
        self.output.write_text("unrelated")
        with self.assertRaises(IndexProblem):
            self.run_review("quit")
        self.assertEqual(self.output.read_text(), "unrelated")
