"""The enriched index: resumable encoding, a separate archive, and who read each page. Invented passages only."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile

import numpy as np

from tools.apex_api import load_index
from tools.apex_chroma import IndexProblem
from tools import apex_index
from tools.apex_evaluate import relevant, ranking, summary

FOUND = [("p1", ("1. Colors", "Amber", 5, None, "text", None, None), 0, "Amber follows red."),
         ("p2", ("1. Colors", "Violet", 5, "5.e2", "table", "TABLE 1.1", None), 1, "| violet | 9 |"),
         ("p3", ("2. Shapes", "Round", 8, None, "figure", None, "FIGURE 2.1"), 2, "A drawn circle.")]


class Encoder:
    name = "synthetic-encoder"

    def __init__(self, fail_after=None):
        self.calls, self.fail_after = 0, fail_after

    def __call__(self, pairs):
        self.calls += 1
        if self.fail_after is not None and self.calls > self.fail_after:
            raise KeyboardInterrupt
        return np.array([[len(title), len(text), 1] for title, text in pairs], dtype="float32")


class Index(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.chunks = apex_index.to_chunks(FOUND, "Synthetic library", "abc")
        shard = apex_index.SHARD
        self.addCleanup(setattr, apex_index, "SHARD", shard)
        apex_index.SHARD = 1

    def encode(self, encoder):
        return apex_index.encode(self.chunks, self.folder / "batches", encoder)

    def test_an_interrupted_run_resumes_and_keeps_the_order(self):
        with self.assertRaises(KeyboardInterrupt):
            self.encode(Encoder(fail_after=2))
        resumed = Encoder()
        self.encode(resumed)
        self.assertEqual(resumed.calls, 1)
        for shard in (1, 2, 3):
            apex_index.SHARD = shard
            self.assertEqual(self.encode(Encoder())[:, 1].tolist(), [len(row[3]) for row in FOUND])

    def test_a_damaged_batch_stops_the_run(self):
        self.encode(Encoder())
        batch = next((self.folder / "batches").glob("*.npy"))
        for damage in (batch.read_bytes()[:-3], b"", b"not an array"):
            batch.write_bytes(damage)
            with self.subTest(size=len(damage)), self.assertRaises(IndexProblem):
                self.encode(Encoder())

    def test_batches_belong_to_their_encoder(self):
        self.encode(Encoder())
        other = Encoder()
        other.name = "another-encoder"
        self.encode(other)
        self.assertEqual(other.calls, 3)

    @unittest.skipUnless(importlib.util.find_spec("chromadb"), "chromadb is not installed")
    def test_the_archive_keeps_every_citation_and_replaces_nothing(self):
        path = self.folder / "index.zip"
        vectors = self.encode(Encoder())
        apex_index.write_archive(path, self.chunks, vectors, {"encoder": "synthetic-encoder"})
        before = path.read_bytes()
        with self.assertRaises(FileExistsError):
            apex_index.write_archive(path, self.chunks, vectors, {"encoder": "synthetic-encoder"})
        self.assertEqual(path.read_bytes(), before)
        self.assertEqual([p.name for p in self.folder.glob("*.partial")], [])

        # Pages that only a program read stay out until the owner allows them.
        with self.assertRaisesRegex(IndexProblem, "read by machine"):
            load_index(path)
        index = load_index(path, allow_machine=True)
        self.assertEqual(index.encoder, "synthetic-encoder")
        self.assertEqual({c.id: c for c in index.chunks}, {c.id: c for c in self.chunks})
        self.assertEqual({c.verification for c in index.chunks}, {"machine_corroborated"})

        cut = self.folder / "cut.zip"
        cut.write_bytes(before[:len(before) // 2])
        with self.assertRaises(IndexProblem):
            load_index(cut, allow_machine=True)
        partial = self.folder / "partial.zip"
        with ZipFile(path) as whole, ZipFile(partial, "w") as some:
            for name in whole.namelist():
                if name != "chroma.sqlite3":
                    some.writestr(name, whole.read(name))
        with self.assertRaises(IndexProblem):
            load_index(partial, allow_machine=True)


class Evaluation(unittest.TestCase):
    def test_the_key_is_applied_to_the_whole_index_not_the_results(self):
        class Fixed:
            chunks = apex_index.to_chunks(FOUND, "Synthetic library", "abc")
        gold = dict(chapters=[1], must=["(?i)violet", "9"])
        self.assertEqual(relevant(Fixed.chunks, gold), {1})
        self.assertEqual(relevant(Fixed.chunks, dict(gold, chapters=[2])), set())
        self.assertEqual(relevant(Fixed.chunks, dict(gold, type="text")), set())
        questions = [dict(question="violet?", topic="a", kind="lookup", gold=gold),
                     dict(question="outside?", topic="b", kind="outside", gold=None)]
        second = summary(ranking(Fixed, questions, lambda q, k: [Fixed.chunks[0], Fixed.chunks[1]]))
        self.assertEqual((second["questions"], second["recall_at_1"], second["recall_at_5"], second["mrr"]),
                         (1, 0, 1, 0.5))
        missed = summary(ranking(Fixed, questions, lambda q, k: [Fixed.chunks[2]]))
        self.assertEqual((missed["recall_at_10"], missed["mrr"]), (0, 0))
        with self.assertRaises(IndexProblem):
            ranking(Fixed, [dict(questions[0], gold=dict(gold, must=["green"]))], lambda q, k: [])


if __name__ == "__main__":
    unittest.main()
