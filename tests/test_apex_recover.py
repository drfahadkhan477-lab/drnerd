"""Synthetic, owner-local citation recovery tests."""
import csv
import hashlib
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path

from test_apex_rag import fixtures
from tools.apex_chroma import IndexProblem
from tools.apex_recover import align, recover, write_template, read_ranges


class Collection:
    def __init__(self, chunks):
        self.rows = [(c.id, c.text, {"source": c.source}, [i + 1, 1]) for i, c in enumerate(chunks)]
        self.includes = []

    def count(self):
        return len(self.rows)

    def get(self, *, limit, offset, include):
        self.includes.append(include)
        fields = ["ids", "documents", "metadatas", "embeddings"]
        return {k: [row[i] for row in self.rows[offset:offset + limit]]
                for i, k in enumerate(fields) if k == "ids" or k in include}


class Recovery(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.chunks = fixtures()

    def setUp(self):
        self.db = Collection(self.chunks)
        a, b, c = self.chunks
        self.md = "# Chapter 1\n<!-- page: 4 -->\n" + a.text.replace(" ", "  ") + "\n\n" + b.text + "\n" + c.text

    def test_unique_spans_no_metadata_inference(self):
        spans, report = align(self.db, self.md)
        self.assertEqual(spans, {"a": (3, 3), "b": (5, 7), "c": (8, 8)})
        self.assertEqual(report, {"rows": 3, "unique": 3, "ambiguous": 0, "unmatched": 0,
                                  "page_markers": 1, "chapter_headings": 1})
        self.assertEqual(self.db.includes, [["documents", "metadatas"]])
        self.assertEqual(align(self.db, self.md + "\n" + self.chunks[0].text)[1]["ambiguous"], 1)
        self.assertEqual(align(self.db, self.md.upper())[1]["unmatched"], 3)

    def test_safe_template_and_verified_index(self):
        spans, _ = align(self.db, self.md)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "ranges.csv"
            write_template(path, spans, self.md)
            with self.assertRaises(FileExistsError):
                write_template(path, spans, self.md)
            with path.open() as f:
                reader = csv.DictReader(f)
                rows = list(reader)
                fields = reader.fieldnames
            self.assertEqual([row["first_line"] for row in rows], ["3", "5", "8"])
            self.assertTrue(all(not v for row in rows for k, v in row.items()
                                if k not in ("first_line", "last_line", "markdown_sha256")))
            self.assertEqual(read_ranges(path, self.md), [])
            with self.assertRaisesRegex(IndexProblem, "different Markdown"):
                read_ranges(path, self.md + "changed")
            for row, chunk in zip(rows, self.chunks):
                row.update({k: v for k, v in chunk.citation().items() if k in fields})
            with path.open("w") as f:
                writer = csv.DictWriter(f, fields)
                writer.writeheader()
                writer.writerows(rows)
            index, report = recover(self.db, self.md, read_ranges(path, self.md))
            self.assertEqual(report["mapped"], 3)
            self.assertEqual(index.search("amber"), [replace(self.chunks[1], verification="owner_confirmed")])
            self.assertEqual(index.search("alias", vector=[3, 1], limit=1),
                             [replace(self.chunks[2], verification="owner_confirmed")])

    def test_crossing_or_ambiguous_matches_are_excluded(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "ranges.csv"
            digest = hashlib.sha256(self.md.encode()).hexdigest()
            header = "markdown_sha256,first_line,last_line,source,chapter,section,page,content_type,table_id,figure_id\n"
            def row(start, end):
                return f"{digest},{start},{end},Synthetic library,1,Test,7,text,,\n"
            path.write_text(header + row(3, 5) + row(6, 8))
            md = self.md + "\n" + self.chunks[2].text
            path.write_text(path.read_text().replace(digest, hashlib.sha256(md.encode()).hexdigest()))
            index, report = recover(self.db, md, read_ranges(path, md))
            self.assertEqual(report["mapped"], 1)
            self.assertEqual([c.id for c in index.chunks], ["a"])
            path.write_text(header + row(3, 5) + row(5, 7))
            with self.assertRaises(IndexProblem):
                read_ranges(path, self.md)
            path.write_text(header + row(3, 9))
            with self.assertRaises(IndexProblem):
                recover(self.db, self.md, read_ranges(path, self.md))

    def test_no_mapping_for_unreviewed_rows(self):
        index, report = recover(self.db, self.md, [])
        self.assertIsNone(index)
        self.assertEqual(report["mapped"], 0)
        self.assertEqual(self.db.includes, [["documents", "metadatas"]])

    def test_mixed_sources_rejected(self):
        self.db.rows[1][2]["source"] = "another edition"
        with self.assertRaises(IndexProblem):
            align(self.db, self.md)
