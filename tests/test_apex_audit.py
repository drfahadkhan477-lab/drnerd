"""Synthetic checks for worksheet-to-index audit, with no source data in reports."""
import csv
import json
from pathlib import Path
import tempfile
import unittest
from dataclasses import replace

from test_apex_rag import fixtures
from tools.apex_audit import audit, coverage
from tools.apex_chroma import IndexProblem
from tools.apex_pages import save_review
from tools.apex_api import load_index
from tools.apex_recover import _COLUMNS, _KEYS, write_template


class Audit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.chunks = fixtures()
        cls.md = "\n".join(c.text for c in cls.chunks)

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.folder = self.root / "review"
        self.markdown = self.root / "book.md"
        self.markdown.write_text(self.md)
        self.raw = self.root / "ranges.csv"
        self.verified = self.folder / "verified.csv"
        self.groups = [(1, 1, 12, 4, 1), (2, 4, 13, 5, 2), (5, 5, 14, None, 1)]
        save_review(self.folder, self.groups, self.md)
        write_template(self.raw, dict(enumerate([(1, 1), (1, 2), (2, 3), (3, 4), (5, 5)])), self.md)

    def confirm(self, index, page=None):
        with (self.folder / "review.csv").open() as f:
            reader = csv.DictReader(f)
            rows = list(reader)
        meta = self.chunks[index].citation()
        rows[index].update({k: v for k, v in meta.items() if k in reader.fieldnames})
        if page:
            rows[index]["page"] = page
        with self.verified.open("w", newline="") as f:
            writer = csv.DictWriter(f, reader.fieldnames)
            writer.writeheader()
            writer.writerows(rows)

    def test_counts_do_not_confirm(self):
        report = audit(self.folder, ranges=self.raw)
        self.assertEqual(report["status"], "pending_review")
        self.assertEqual(report["groups"], 3)
        self.assertEqual(report["confirmed_groups"], 0)
        self.assertEqual(report["candidate_ranges"], 4)
        self.assertEqual(report["outside_groups"], 1)
        self.assertEqual(report["partially_overlapping"], 1)
        self.assertFalse(self.verified.exists())
        self.assertNotIn("amber", json.dumps(report))

    def machine_rows(self, *spans):
        path = self.root / "machine.csv"
        digest = next(csv.DictReader(self.raw.open()))["markdown_sha256"]
        with path.open("w", newline="") as f:
            writer = csv.writer(f)
            writer.writerow([_KEYS["machine_corroborated"], *_COLUMNS])
            for first, last, page in spans:
                writer.writerow([digest, first, last, "Synthetic library", "Colors", "Amber", page, "text", "", ""])
        return path

    def test_machine_rows_are_counted_and_never_confirm(self):
        report = audit(self.folder, corroborated=self.machine_rows((1, 1, 9), (3, 3, 5)))
        self.assertEqual(report["machine_corroborated"],
                         {"whole": 1, "hint_differs": 1, "needs_split": 1, "no_corroborated_line": 1})
        self.assertEqual((report["status"], report["confirmed_groups"]), ("pending_review", 0))
        report = audit(self.folder, corroborated=self.machine_rows((1, 3, 4)))
        self.assertEqual(report["machine_corroborated"],
                         {"whole": 1, "hint_differs": 0, "needs_split": 1, "no_corroborated_line": 1})

    def test_machine_rows_load_only_when_allowed(self):
        path = self.machine_rows((1, 1, 9))
        with self.assertRaisesRegex(IndexProblem, "read by machine"):
            load_index(None, markdown=self.markdown, reviewed=path)
        chunk, = load_index(None, markdown=self.markdown, reviewed=path, allow_machine=True).chunks
        self.assertEqual((chunk.verification, chunk.page), ("machine_corroborated", 9))

    def test_verified_subset_loads_but_hints_are_not_proof(self):
        self.confirm(1, page=99)
        report = audit(self.folder, ranges=self.raw, markdown=self.markdown)
        self.assertEqual(report["status"], "index_loaded")
        self.assertEqual(report["confirmed_groups"], 1)
        self.assertEqual(report["confirmed_ranges"], 2)
        self.assertEqual(report["chunks"], 1)
        self.assertEqual(report["label_disagreements"], 1)
        self.assertEqual(report["types"], {"table": 1})
        self.assertEqual(report["dimensions"], 0)
        self.assertNotIn("Synthetic library", json.dumps(report))
        self.assertNotIn("Point 1", json.dumps(report))
        self.assertNotIn("amber", json.dumps(report))
        self.assertNotIn("T1", json.dumps(report))
        self.assertEqual(audit(self.folder)["status"], "metadata_only")

    def test_reject_inconsistent_coverage(self):
        for spans in [[(1, 3)], [(1, 1), (3, 3)], [(1, 2), (2, 2)]]:
            with self.subTest(spans=spans), self.assertRaises(IndexProblem):
                coverage([(1, 3, 1, 7, 2)], spans)
        self.assertEqual(coverage([(1, 3, 1, 7, 2)], [(1, 2), (2, 3), (3, 4), (5, 6)]),
                         {"outside_groups": 2, "partially_overlapping": 1})

    def test_digest_and_group_must_match(self):
        self.confirm(1)
        self.markdown.write_text(self.md + "x")
        with self.assertRaises(IndexProblem):
            audit(self.folder, markdown=self.markdown)
        self.verified.write_text(self.verified.read_text().replace(",2,4,", ",2,3,"))
        with self.assertRaises(IndexProblem):
            audit(self.folder)
        with self.assertRaises(IndexProblem):
            audit(self.folder, archive=self.root / "unused.zip")

    def test_crosscheck_pdf_position(self):
        self.confirm(0)
        from unittest.mock import patch
        with patch("tools.apex_audit._pages", return_value=[("", "")]*11 + [("4", self.chunks[0].text)]):
            report = audit(self.folder, markdown=self.markdown, pdf=self.root / "book.pdf")
        self.assertEqual(report["pdf_text_matches"], 1)
        with patch("tools.apex_audit._pages", return_value=[("4", self.chunks[0].text)]):
            with self.assertRaises(IndexProblem):
                audit(self.folder, markdown=self.markdown, pdf=self.root / "book.pdf")

    def test_archive_counts_must_match_each_reviewed_group(self):
        from test_apex_recover import Collection
        from tools.apex_recover import recover
        self.confirm(1)
        from tools.apex_recover import read_ranges
        reviewed = read_ranges(self.verified, self.md)
        collection = Collection(self.chunks)
        with self.assertRaisesRegex(IndexProblem, "Archive coverage"):
            recover(collection, self.md, reviewed, expected_counts=[2])
        self.assertNotIn(["documents", "embeddings"], collection.includes)
        index, _ = recover(collection, self.md, reviewed, expected_counts=[1])
        self.assertEqual(index.search("amber"), [replace(self.chunks[1], verification="owner_confirmed")])

    def test_inconsistent_printed_page_at_one_position(self):
        self.confirm(0)
        saved = self.verified.read_text().splitlines()
        self.confirm(2)
        with self.verified.open() as stream:
            rows = stream.read().splitlines()
        saved[-1] = rows[-1]
        self.verified.write_text("\n".join(saved) + "\n")
        path = self.folder / "candidates.csv"
        path.write_text(path.read_text().replace("5,5,14,", "5,5,12,"))
        with self.assertRaisesRegex(IndexProblem, "Conflicting printed pages"):
            audit(self.folder, markdown=self.markdown)

    def test_no_second_read_after_validating_review(self):
        from unittest.mock import patch
        self.confirm(1)
        original = Path.open
        reads = []
        def watch(path, *args, **kwargs):
            if path == self.verified or path == self.markdown:
                reads.append(path)
            return original(path, *args, **kwargs)
        with patch.object(Path, "open", watch):
            audit(self.folder, markdown=self.markdown)
        self.assertEqual(reads, [self.markdown, self.verified])
