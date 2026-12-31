"""The enriched index: resumable encoding, a separate archive, and who read each page. Invented passages only."""
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile

import numpy as np

from tools.apex_api import load_index
from tools.apex_chroma import IndexProblem
from tools import apex_index
from tools.apex_evaluate import answers, Best, gate, limits, ranking, relevant, Remembered, spread, summary
from tools.apex_rag import Chunk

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
                if name != "vectors.f32":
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

    def test_a_citation_counts_only_with_its_exact_page_range(self):
        def chunk(name, page, label=None, end=None):
            return Chunk(name, "Synthetic library", "1. Colors", "Amber", page, "text", f"Amber fact {name}.", page_label=label, page_end=end)

        class Held:
            chunks = [chunk("one", 5), chunk("two", 6, end="7"), chunk("electronic", 9, "9.e1", "9.e2")]

        def counted(place, **changed):
            cited = dict({"figure_id": None, "table_id": None, "page_end": None}, **Held.chunks[place].citation(), ref=1)
            cited.update(changed)
            question = dict(question="Amber?", kind="fact", topic="colors", gold=dict(chapters=[1], must=[f"fact {Held.chunks[place].id}"]))
            got = answers(Held, [question], lambda q: (200, dict(status="answered", citations=[cited])))
            return [got.get(k, 0) for k in ("citations_in_index", "citations_with_another_page_range", "keyed_citations_on_a_gold_location")]

        for place, *wrong in ((0, "6"), (1, "8", None), (2, "9.e3", "10", None)):
            with self.subTest(place):
                self.assertEqual(counted(place), [1, 0, 1])
            for end in wrong:
                with self.subTest(place, page_end=end):
                    self.assertEqual(counted(place, page_end=end), [0, 1, 0])
        self.assertEqual(counted(1, page=7, page_label="7"), [0, 0, 0])         # no passage begins there
        self.assertEqual(counted(2, page_label="9"), [0, 0, 0])
        self.assertEqual(counted(2, page=8), [0, 0, 0])                         # page and label of two places

    def test_measures(self):
        class Fixed:
            chunks = apex_index.to_chunks(FOUND, "Synthetic library", "abc")
        amber, violet, round_ = Fixed.chunks
        asked = [dict(question=q, topic="a", kind="k", gold=dict(chapters=[3], must=[must], anywhere=True))
                 for q, must in (("one", "Amber"), ("two", "violet"))]
        found = {"one": [round_, violet, amber], "two": [violet]}
        got = summary(ranking(Fixed, asked, lambda q, k: found[q]))
        self.assertEqual((got["recall_at_1"], got["recall_at_3"], got["ndcg_at_10"]), (0.5, 1, 0.75))
        self.assertEqual(got["first_hit_in_expected_chapter"], 0)                 # right, but not where it was expected
        self.assertEqual((got["first_hit_on_a_right_page"], got["right_page_in_first_5"]), (0.5, 1))
        self.assertEqual((got["questions_a_table_answers"], got["right_table_in_first_5"]), (1, 1))
        self.assertGreaterEqual(got["slowest_seconds"], got["p95_seconds"])
        self.assertEqual(relevant(Fixed.chunks, dict(chapters=[2], must=["Amber"])), set())

    def test_a_reranker_is_asked_once_for_the_same_passages(self):
        asked = []
        def rerank(question, chunks):
            asked.append(question)
            return [len(c.text) for c in chunks]
        chunks = apex_index.to_chunks(FOUND, "Synthetic library", "abc")
        kept = Remembered(rerank)
        self.assertEqual(kept("one", chunks), rerank("one", chunks))
        self.assertEqual(kept("one", list(chunks)), kept("one", chunks))
        self.assertEqual(len(kept("one", chunks[:2])), 2)                # other passages are another reading
        self.assertEqual(kept("one", chunks[::-1]), rerank("x", chunks[::-1]))
        kept("two", chunks)
        self.assertEqual(asked, ["one", "one", "one", "one", "x", "two"])

    def test_each_limit_counts_the_evidence_and_the_right_passage(self):
        class Fixed:
            chunks = apex_index.to_chunks(FOUND, "Synthetic library", "abc")
        amber, violet, round_ = Fixed.chunks
        key = lambda must: dict(chapters=[3], must=[must], anywhere=True)
        asked = [dict(question="amber", topic="a", kind="k", gold=key("Amber")), dict(question="violet", topic="a", kind="k", gold=key("violet")),
                 dict(question="made up", topic="a", kind="k", gold=None), dict(question="half", topic="a", kind="k", gold=key("Amber"), partly=True)]
        scores = dict(amber=[(violet, 9), (amber, 2)], violet=[(violet, 5)], half=[(amber, 1)])
        scores["made up"] = [(round_, 4)]
        search = lambda q, least: [c for c, s in scores[q] if s >= least]
        got = limits(Fixed, asked, search, [0, 3, 6])
        self.assertEqual([(r["min_score"], r["keyed"], r["keyed_with_evidence"], r["right_passage_read"], r["unanswerable"], r.get("unanswerable_with_evidence", 0))
                          for r in got], [(0, 2, 2, 2, 1, 1), (3, 2, 2, 1, 1, 1), (6, 2, 1, 0, 1, 0)])
        self.assertEqual([r["abstention"] for r in got], [dict(precision=None, recall=0), dict(precision=None, recall=0), dict(precision=.5, recall=1)])

    def test_limits_are_picked_where_answerable_questions_begin_to_fall_away(self):
        asked = [dict(question=str(n), gold=dict(must=[])) for n in range(20)] + [dict(question="none", gold=None)]
        best = {str(n): n + .129 for n in range(20)} | dict(none=-50)
        got = spread(best, asked, 0.0)
        self.assertEqual(got, [0.0, .12, 1.12, 2.12, 4.12, 8.12])
        # No limit drops more than it is meant to: 0, 1, 2, 4 and 8 questions.
        self.assertEqual([sum(best[str(n)] < least for n in range(20)) for least in got], [0, 0, 1, 2, 4, 8])
        self.assertEqual(spread({"0": -1.5}, asked[:1], 0.0), [-1.5, 0.0])

    def test_the_whole_command_reads_afresh_for_each_time_it_reports(self):
        import io
        import json
        import sys
        import types
        from contextlib import redirect_stdout
        from unittest import mock
        import tools
        from tools import apex_api, apex_evaluate
        from tools.apex_rag import HybridIndex
        chunks = apex_index.to_chunks(FOUND, "Synthetic library", "abc")
        asked = [dict(question="Which amber?", topic="a", kind="k", gold=dict(chapters=[3], must=["Amber"], anywhere=True)),
                 dict(question="Which violet?", topic="a", kind="k", gold=None)]
        read = []
        class Model:
            def __init__(self, *_): pass
            def draft(self, question, hits): return {"claims": []}
            def verify(self, *_): return {"supported": True}
        def reranker(name, keep=20):
            def score(question, held):
                read.append((name, question))
                return [1.0] * len(held)
            return score
        stand_in = types.SimpleNamespace(ARTICLE="x", query_encoder=lambda: lambda q: [1.0, 0.5], reranker=reranker)
        index = HybridIndex(chunks, vectors=[[1.0, i] for i in range(len(chunks))], encoder="x")
        def run(*more):
            read.clear()
            said = io.StringIO()
            with mock.patch.dict(sys.modules, {"tools.apex_medcpt": stand_in}), mock.patch.object(tools, "apex_medcpt", stand_in, create=True), \
                    mock.patch.object(apex_api, "load_index", lambda *a, **k: index), mock.patch.object(apex_api, "Ollama", Model), \
                    mock.patch.object(apex_evaluate, "load_questions", lambda path: asked), \
                    mock.patch.object(sys, "argv", ["x", "index.zip", "q.json", "--second", "two", "--reranker", "one", *more]), redirect_stdout(said):
                self.assertEqual(apex_evaluate.main(), 0, said.getvalue())
            return json.loads(said.getvalue()), {name: sum(q == asked[0]["question"] and n == name for n, q in read) for name in ("one", "two")}
        self.assertEqual(run("--modes", "E")[1], dict(one=1, two=1))
        report, times = run("--modes", "E", "--limits", "0", "2")
        self.assertEqual(times, dict(one=1, two=1))                          # a limit asks no reranker
        self.assertEqual([r["keyed_with_evidence"] for r in report["E_medical_reranked"]["limits"]], [1, 0])
        self.assertEqual(run("--modes", "DE")[1], dict(one=2, two=1))        # D and E are timed apart
        self.assertEqual(run("--modes", "E", "--limits", "--model", "invented")[1], dict(one=2, two=2))     # and so are the answers

    def test_the_score_gate_counts_each_kind(self):
        rerank = Best(lambda question, chunks: [len(question), 0])
        for question in ("abc", "abcdef", "ab"):
            self.assertEqual(rerank(question, [None, None]), [len(question), 0])
        asked = [dict(question="abc", gold={}), dict(question="abcdef", gold=dict(must=[])), dict(question="ab", gold=dict(must=[])),
                 dict(question="never searched", gold=None)]
        self.assertEqual(gate(rerank.best, asked, 3), dict(unanswerable=2, unanswerable_with_evidence=1, keyed=2, keyed_with_evidence=1))


if __name__ == "__main__":
    unittest.main()
