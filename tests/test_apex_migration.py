"""An old export of invented passages, its converted copy, and every way that the copy could be wrong."""
import importlib.util
import json
from pathlib import Path
import pickle
import sqlite3
import struct
import subprocess
import sys
import sys
import tempfile
import types
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import numpy as np

from test_apex_rag import fixtures
from tools.apex_chroma import IndexProblem, write_snapshot
from tools.apex_migration import check

TABLES = """
create table collections (id, name, dimension);
create table collection_metadata (collection_id, key, str_value, int_value, float_value, bool_value);
create table segments (id, scope, collection);
create table embeddings (id integer primary key, segment_id, embedding_id);
create table embedding_metadata (id, key, string_value, int_value, float_value, bool_value);
create table embeddings_queue (seq_id integer primary key, topic, id, vector);
"""
VECTORS = [[1.0, 0.0], [0.6, 0.8], [0.0, 1.0]]


def old_export(path, chunks, *, filed=2, labels=None):
    """The layout that Chroma leaves: the first rows folded into its vector file, the rest still in the queue."""
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        db = sqlite3.connect(root / "chroma.sqlite3")
        db.executescript(TABLES)
        db.execute("insert into collections values ('c', 'synthetic', 2)")
        db.execute("insert into collection_metadata (collection_id, key, str_value) values ('c', 'encoder', 'invented')")
        db.executemany("insert into segments values (?, ?, 'c')", [("v", "VECTOR"), ("m", "METADATA")])
        for n, (chunk, vector) in enumerate(zip(chunks, VECTORS), 1):
            db.execute("insert into embeddings values (?, 'm', ?)", (n, chunk.id))
            fields = {k: v for k, v in chunk.citation().items() if v is not None and k != "id"}
            for key, value in {"chroma:document": chunk.text, **fields}.items():
                db.execute(f"insert into embedding_metadata (id, key, {'int_value' if type(value) is int else 'string_value'}) "
                           "values (?, ?, ?)", (n, key, value))
            if n > filed:
                db.execute("insert into embeddings_queue values (?, 'persistent://default/default/c', ?, ?)",
                           (n, chunk.id, np.array(vector, "<f4").tobytes()))
        db.commit()
        db.close()
        if filed:
            (root / "v").mkdir()
            size = 4 + 8 + 8
            (root / "v" / "header.bin").write_bytes(struct.pack("<i6Q", 1, 0, 3, filed, size, 12, 4))
            (root / "v" / "data_level0.bin").write_bytes(b"".join(
                bytes(4) + np.array(VECTORS[n], "<f4").tobytes() + struct.pack("<Q", n + 1) for n in range(filed)))
            (root / "v" / "index_metadata.pickle").write_bytes(pickle.dumps(
                labels or {"id_to_label": {chunks[n].id: n + 1 for n in range(filed)}}))
        with ZipFile(path, "w") as archive:
            for file in root.rglob("*"):
                if file.is_file():
                    archive.write(file, file.relative_to(root))


class Migration(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder, self.chunks = Path(temp.name), fixtures()
        self.old, self.new = self.folder / "old.zip", self.folder / "new.zip"
        self.rows = [[c.id, c.text, {k: v for k, v in c.citation().items() if v is not None and k != "id"}, v]
                     for c, v in zip(self.chunks, VECTORS)]

    def convert(self, metadata=None):
        write_snapshot(self.new, "synthetic", metadata or {"encoder": "invented"}, len(self.rows), self.rows)

    def test_a_faithful_copy_passes_and_damaged_ones_are_refused(self):
        for filed in (0, 2, 3):
            with self.subTest(filed=filed):
                old_export(self.old, self.chunks, filed=filed)
                self.new.unlink(missing_ok=True)
                self.convert()
                pages = {"pages": [dict(printed_page=str(c.page), verification_status="machine_corroborated",
                                        chapter_number=1, chapter_title="Other" if c.page == 6 else "") for c in self.chunks]}
                report = check(self.old, self.new, page_map=pages)
                self.assertTrue(report["passed"])
                self.assertEqual(report["comparison"]["vectors_identical"], 3)
                self.assertEqual(set(report["damaged_copies"].values()), {"refused"})
                self.assertEqual(len(report["damaged_copies"]), 7)
                self.assertEqual(report["pages"], {"rows_checked": 3, "page_unknown": 0, "chapter_differs": 3})
                self.assertNotIn("amber", json.dumps(report))

    def test_the_old_librarys_own_envelope_is_read_without_it(self):
        name = "chromadb.segment.impl.vector.local_persistent_hnsw"
        module = types.ModuleType(name)
        exec("class PersistentData: pass\nclass Other: pass", module.__dict__)
        self.convert()
        for kind, fine in (("PersistentData", True), ("Other", False)):
            held = getattr(module, kind)()
            held.id_to_label = {c.id: n for n, c in enumerate(self.chunks[:2], 1)}
            parents = {name.rsplit(".", n)[0]: types.ModuleType("p") for n in range(1, 5)}
            with patch.dict(sys.modules, {**parents, name: module}):
                old_export(self.old, self.chunks, labels=held)
            self.assertNotIn(name, sys.modules)
            with self.subTest(kind):
                if fine:
                    self.assertEqual(check(self.old, self.new)["comparison"]["vectors_identical"], 3)
                else:
                    with self.assertRaises(IndexProblem):
                        check(self.old, self.new)

    def test_each_difference_is_seen(self):
        old_export(self.old, self.chunks)
        changes = {
            "documents_changed": lambda r: r[0].__setitem__(1, "Another text"),
            "metadata_changed": lambda r: r[1][2].update(page=9),
            "missing": lambda r: r.pop(),
            "added": lambda r: r.append(["d", "More", r[0][2], [1.0, 0.0]]),
            "vector": lambda r: r[2].__setitem__(3, [0.0, 0.999]),
        }
        for name, change in changes.items():
            with self.subTest(name):
                self.setUp()
                old_export(self.old, self.chunks)
                change(self.rows)
                self.convert()
                report = check(self.old, self.new)
                self.assertFalse(report["identical"])
                self.assertFalse(report["passed"])
                if name == "vector":
                    self.assertEqual(report["comparison"]["vectors_identical"], 2)
                    self.assertGreater(report["comparison"]["largest_vector_difference"], 0)
                else:
                    self.assertEqual(report["comparison"][name], 1)
        self.setUp()
        old_export(self.old, self.chunks)
        self.convert({"encoder": "another"})
        self.assertFalse(check(self.old, self.new)["passed"])

    def test_a_vector_map_that_names_code_is_refused(self):
        old_export(self.old, self.chunks, labels={"id_to_label": Path("x")})
        self.convert()
        with self.assertRaisesRegex(IndexProblem, "plain data"):
            check(self.old, self.new)

    @unittest.skipUnless(importlib.util.find_spec("chromadb"), "legacy environment only")
    def test_against_a_real_old_library(self):
        import chromadb
        from chromadb.config import Settings
        from tools.apex_convert import convert
        root = self.folder / "db"
        client = chromadb.PersistentClient(path=str(root), settings=Settings(anonymized_telemetry=False))
        made = client.create_collection("synthetic", metadata={"encoder": "invented"}, embedding_function=None)
        count = 1200                                        # past the size at which rows are folded into the vector file
        made.add(ids=[str(n) for n in range(count)], documents=[f"Amber {n}" for n in range(count)],
                 metadatas=[self.rows[0][2]] * count, embeddings=[[1.0, n / 7] for n in range(count)])
        client.close()
        with ZipFile(self.old, "w") as archive:
            for file in root.rglob("*"):
                if file.is_file():
                    archive.write(file, file.relative_to(root))
        self.assertEqual(convert(self.old, self.new), count)
        self.assertTrue(check(self.old, self.new)["passed"])

    def test_the_command_prints_counts_only(self):
        old_export(self.old, self.chunks)
        self.convert()
        run = subprocess.run([sys.executable, "-m", "tools.apex_migration", self.old, self.new], capture_output=True,
                             text=True, cwd=Path(__file__).resolve().parents[1])
        self.assertEqual(run.returncode, 0)
        self.assertNotIn(self.chunks[1].text, run.stdout)
        run = subprocess.run([sys.executable, "-m", "tools.apex_migration", self.new, self.new], capture_output=True,
                             text=True, cwd=Path(__file__).resolve().parents[1])
        self.assertEqual((run.returncode, json.loads(run.stdout)), (1, {"error": "Expected one database in archive"}))


if __name__ == "__main__":
    unittest.main()
