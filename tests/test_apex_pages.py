"""Synthetic page alignment. No private input."""
import csv
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from test_apex_rag import fixtures
from tools.apex_chroma import IndexProblem
from tools.apex_recover import read_ranges, write_template
from tools.apex_pages import propose, read_template, save_review


class Pages(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.prose = fixtures()[0].text
        words = cls.prose.split()
        cls.lines = [" ".join(words[i:i + 13]) for i in range(0, len(words), 13)]
        cls.md = "\n".join(cls.lines)

    def test_group_and_split(self):
        pages = [("77", " ".join(self.lines[:3])), ("", " ".join(self.lines[3:]))]
        groups, report = propose(self.md, [(1, 2), (2, 3), (3, 4), (4, 4)], pages)
        self.assertEqual(groups, [(1, 3, 1, 77, 2), (4, 4, 2, None, 1)])
        self.assertEqual(report["cross_page"], 1)
        self.assertEqual(report["candidates"], 3)
        self.assertEqual(report["review_groups"], 2)

    def test_no_guesses(self):
        pages = [("9", self.lines[0]), ("9", self.lines[0] + " " + self.lines[1])]
        groups, report = propose(self.md, [(1, 1), (2, 2), (3, 3)], pages)
        self.assertEqual(groups, [(2, 2, 2, None, 1)])
        self.assertEqual(report["ambiguous"], 1)
        self.assertEqual(report["unmatched"], 1)
        self.assertEqual(propose("short", [(1, 1)], [("7", "short")])[0], [])

    def test_conflicting_page_groups_withheld(self):
        pages = [("1", " ".join(self.lines[:2])), ("2", " ".join(self.lines[1:]))]
        groups, report = propose(self.md, [(1, 2), (2, 3)], pages)
        self.assertEqual(groups, [])
        self.assertEqual(report["conflicting"], 2)

    def test_review_safety(self):
        with tempfile.TemporaryDirectory() as d:
            folder = Path(d)
            path = folder / "ranges.csv"
            write_template(path, {"a": (1, 2), "b": (2, 3)}, self.md)
            spans = read_template(path, self.md)
            self.assertEqual(spans, [(1, 2), (2, 3)])
            with self.assertRaises(IndexProblem):
                read_template(path, self.md + " changed")
            groups, _ = propose(self.md, spans, [("77", self.prose)])
            out = folder / "results"
            save_review(out, groups, self.md)
            self.assertEqual(read_ranges(out / "review.csv", self.md), [])
            with (out / "review.csv").open() as f:
                rows = list(csv.DictReader(f))
            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0]["page"], "")
            with self.assertRaises(FileExistsError):
                save_review(out, [], self.md)

    @unittest.skipUnless(importlib.util.find_spec("pymupdf"), "install PyMuPDF for PDF round trip")
    def test_local_pdf(self):
        import pymupdf
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            with pymupdf.open() as doc:
                page = doc.new_page()
                page.insert_textbox((40, 40, 500, 650), self.prose, fontsize=11)
                doc.set_page_labels([{"startpage": 0, "style": "D", "firstpagenum": 77}])
                doc.save(root / "book.pdf")
            (root / "book.md").write_text(self.md)
            write_template(root / "ranges.csv", {"a": (1, 3)}, self.md)
            cmd = [sys.executable, "-m", "tools.apex_pages", root / "book.pdf", root / "book.md",
                   root / "ranges.csv", root / "out"]
            result = subprocess.run(cmd, capture_output=True, check=True)
            self.assertEqual(json.loads(result.stdout)["candidates"], 1)
            self.assertEqual(result.stderr, b"")
            with (root / "out" / "candidates.csv").open() as f:
                row, = csv.DictReader(f)
            self.assertEqual(row["pdf_position"], "1")
            self.assertEqual(row["pdf_label_hint"], "77")
            self.assertNotIn(self.lines[0], str(row))
