"""Synthetic collection tests. The archive round trip needs chromadb."""
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import zipfile

from test_apex_rag import fixtures
from tools.apex_chroma import IndexProblem, inspect_schema, load_archive, load_collection


class SyntheticCollection:
    def __init__(self, chunks):
        self.requests = []
        self.rows = []
        for chunk, vector in zip(chunks, [[1, 0], [0, 1], [-1, 0]]):
            metadata = {k: v for k, v in chunk.citation().items() if v is not None and k != "id"}
            self.rows.append((chunk.id, chunk.text, metadata, vector))

    def count(self):
        return len(self.rows)

    def get(self, *, limit, offset, include):
        self.requests.append(tuple(include))
        keys = ["ids", "documents", "metadatas", "embeddings"]
        if include == ["metadatas"]:
            return {"metadatas": [r[2] for r in self.rows[offset:offset + limit]]}
        if set(include) != set(keys[1:]):
            raise AssertionError("Missing request fields")
        return {k: [r[i] for r in self.rows[offset:offset + limit]] for i, k in enumerate(keys)}


class ImportTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.chunks = fixtures()

    def setUp(self):
        self.collection = SyntheticCollection(self.chunks)

    def test_batches_preserve_alignment(self):
        self.collection.rows[0][2].update(chapter=3, page="4")
        index = load_collection(self.collection, batch_size=2)
        self.assertEqual(index.chunks[0].chapter, "3")
        self.assertEqual(index.chunks[0].page, 4)
        self.assertEqual(index.search("alias", vector=[-1, 0]), [self.chunks[2]])
        self.assertEqual(index.search("alias", vector=[0, 1]), [self.chunks[1]])
        self.assertEqual(index.search("comparison"), [self.chunks[2]])

    def test_incomplete_metadata_fails_closed(self):
        del self.collection.rows[0][2]["page"]
        self.collection.rows[1][2]["chapter"] = ""
        self.collection.rows[2][2]["page"] = 0
        with self.assertRaises(IndexProblem) as error:
            load_collection(self.collection)
        self.assertEqual(error.exception.fields, {"page": 2, "chapter": 1})

    def test_schema_reports_only_aggregate_counts(self):
        first, second, third = [r[2] for r in self.collection.rows]
        first.clear()
        first.update(source="private", pageNumber=7, **{"Header 1": "private", "secret": "value"})
        second.update(page=0, chapter="  ", section=None, content_type="private")
        third.update(page="7", chapter=3, section="private")
        original = json.dumps(self.collection.rows)
        report = inspect_schema(self.collection, batch_size=2)
        self.assertEqual(self.collection.requests, [("metadatas",), ("metadatas",)])
        self.assertEqual(report, {
            "rows": 3, "rows_with_required_fields": 1,
            "fields": {
                "source": {"valid": 3},
                "chapter": {"missing": 1, "blank": 1, "valid": 1},
                "section": {"missing": 1, "null": 1, "valid": 1},
                "page": {"missing": 1, "nonpositive": 1, "valid": 1},
                "content_type": {"missing": 1, "unsupported": 1, "valid": 1},
            },
            "other_known_fields": {"page_number": 1, "header_1": 1, "figure_id": 1, "table_id": 1,
                                   "page_label": 2},
            "rows_with_unrecognized_fields": 1,
        })
        self.assertEqual(original, json.dumps(self.collection.rows))
        with self.assertRaises(IndexProblem):
            load_collection(self.collection)

    def test_schema_source_only(self):
        for row in self.collection.rows:
            row[2].clear()
            row[2]["source"] = "private"
        report = inspect_schema(self.collection)
        self.assertEqual(report["rows_with_required_fields"], 0)
        for key in ("chapter", "page", "section", "content_type"):
            self.assertEqual(report["fields"][key], {"missing": 3})
        self.collection.count = lambda: 4
        with self.assertRaises(IndexProblem):
            inspect_schema(self.collection)

    def test_schema_alternate_page_fields_never_supply_printed_pages(self):
        for row, value in zip(self.collection.rows, ("p. 8", 8.0, True)):
            row[2].update(page=value, Page=8, page_index=7)
        report = inspect_schema(self.collection)
        self.assertEqual(report["fields"]["page"], {"invalid_format": 1, "wrong_type": 2})
        self.assertEqual(report["other_known_fields"]["page_variant"], 3)
        self.assertEqual(report["other_known_fields"]["page_index"], 3)
        with self.assertRaises(IndexProblem) as error:
            load_collection(self.collection)
        self.assertEqual(error.exception.fields, {"page": 3})

    def test_bad_batches(self):
        for problem in ("empty", "short", "dimension", "duplicate"):
            with self.subTest(problem=problem), self.assertRaises(IndexProblem):
                collection = SyntheticCollection(self.chunks)
                if problem == "empty":
                    collection.rows.clear()
                elif problem == "short":
                    collection.count = lambda: 4
                elif problem == "dimension":
                    collection.rows[-1][-1].append(0)
                else:
                    collection.rows[-1] = collection.rows[0]
                load_collection(collection)

    def test_reject_unsafe_or_ambiguous_zip(self):
        with tempfile.TemporaryDirectory() as tmp:
            archive = Path(tmp) / "test.zip"
            for names in (["../escape", "chroma.sqlite3"], ["only.md"],
                          ["a/chroma.sqlite3", "b/chroma.sqlite3"]):
                with zipfile.ZipFile(archive, "w") as z:
                    for name in names:
                        z.writestr(name, "synthetic")
                with self.assertRaisesRegex(IndexProblem, "archive"):
                    load_archive(archive)

    @unittest.skipUnless(importlib.util.find_spec("chromadb"), "install chromadb for round trip")
    def test_archive_round_trip(self):
        import chromadb
        from chromadb.config import Settings

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "db"
            db = chromadb.PersistentClient(path=str(root), settings=Settings(anonymized_telemetry=False))
            collection = db.create_collection("synthetic", embedding_function=None)
            collection.add(ids=[c.id for c in self.chunks], documents=[c.text for c in self.chunks],
                           metadatas=[{k: v for k, v in c.citation().items() if v is not None}
                                      for c in self.chunks], embeddings=[[1, 0], [0, 1], [-1, 0]])
            db.close()
            archive = Path(tmp) / "test.zip"
            with zipfile.ZipFile(archive, "w") as z:
                for path in root.rglob("*"):
                    if path.is_file():
                        z.write(path, path.relative_to(tmp))
            original = archive.read_bytes()
            index = load_archive(archive)
            self.assertEqual(index.search("alias", vector=[-1, 0]), [self.chunks[2]])
            self.assertEqual(index.search("amber"), [self.chunks[1]])
            self.assertEqual(archive.read_bytes(), original)
            command = [sys.executable, "-m", "tools.apex_chroma", str(archive)]
            result = subprocess.run(command, capture_output=True, check=True)
            self.assertEqual(json.loads(result.stdout), {"chunks": 3, "dimensions": 2,
                             "types": {"text": 1, "table": 1, "figure": 1}})
            schema = subprocess.run(command + ["--schema"], capture_output=True, check=True)
            self.assertEqual(json.loads(schema.stdout)["rows_with_required_fields"], 3)
            self.assertEqual(archive.read_bytes(), original)
            result = subprocess.run(command + ["--collection", "missing"], capture_output=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(json.loads(result.stdout), {"error": "Cannot open collection"})
