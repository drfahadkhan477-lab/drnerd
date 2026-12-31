"""Run from the repository root with python3 -m unittest discover -s tests -p test_apex_rag.py."""
import json
import subprocess
import unittest
from dataclasses import replace
from pathlib import Path

from tools.apex_rag import Chunk, HybridIndex


def fixtures():
    # Only the first synthetic section. Keep its caption out of the prose.
    script = r"""
    const {syntheticRefs, CHAPTERS} = require('./scripts/synthetic-export');
    const section = syntheticRefs(1).files[0][1].split('## ')[1];
    const [heading, prose, caption] = section.split(/\n+/);
    console.log(JSON.stringify([CHAPTERS[0], heading, prose, caption.match(/!\[(.*?)\]/)[1]]));
    """
    (chapter, prefix), heading, prose, caption = json.loads(subprocess.check_output(
        ["node", "-e", script], cwd=Path(__file__).resolve().parents[1]))
    text = Chunk("a", "Synthetic library", chapter, heading, 4, "text", prose)
    table = replace(text, id="b", page=5, content_type="table", table_id="T1",
                    text="| token | count |\n| --- | --- |\n| amber | 3 |")
    figure = replace(text, id="c", page=6, content_type="figure",
                     figure_id=prefix + "-1", text=caption)
    return text, table, figure


class Retrieval(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.chunks = fixtures()

    def test_citations_follow_each_hit(self):
        index = HybridIndex(self.chunks)
        for word, chunk in zip(("agent", "amber", "comparison"), self.chunks):
            with self.subTest(word=word):
                hits = index.search(word.upper())
                self.assertEqual([hit.id for hit in hits], [chunk.id])
                self.assertEqual(hits[0].citation(), {
                    "id": chunk.id, "source": "Synthetic library", "chapter": chunk.chapter,
                    "section": "Point 1", "page": chunk.page, "content_type": chunk.content_type,
                    "table_id": chunk.table_id, "figure_id": chunk.figure_id,
                    "page_label": str(chunk.page), "verification": None,
                })

    def test_bm25_length_and_term_frequency(self):
        base = self.chunks[0]
        docs = [replace(base, id=str(i), text=s) for i, s in enumerate(
            ["amber " + "other " * 25, "amber other", "amber amber"])]
        self.assertEqual([c.id for c in HybridIndex(docs).search("amber")], ["2", "1", "0"])

    def test_a_greek_letter_is_its_name_and_a_raised_figure_is_no_part_of_a_word(self):
        base = self.chunks[0]
        docs = [replace(base, id=str(i), text=t) for i, t in enumerate(["\u03b2-blocker", "amber\u00b9\u00b2 store", "Ca\u00b2\u207a"])]
        found = lambda q: [c.id for c in HybridIndex(docs).search(q)]
        self.assertEqual([found("beta blocker"), found("amber"), found("ca")], [["0"], ["1"], ["2"]])

    def test_cosine_and_rank_fusion(self):
        # Lexical favours a and dense favours c. Only b appears on both lists.
        a, b, c = self.chunks
        index = HybridIndex([replace(a, text="amber amber"), b, c],
                            vectors=[[0, 1], [30, 40], [1, 0]])
        self.assertEqual([h.id for h in index.search("alias", vector=[2, 0])], ["c", "b"])
        self.assertEqual([h.id for h in index.search("amber", vector=[2, 0])], ["b", "a", "c"])
        self.assertEqual(index.search("alias", vector=[2, 0], min_similarity=.7), [c])

    def test_rerank_before_limit(self):
        def score(query, candidates):
            self.assertEqual(query, "invented")
            return [int(c.id == "a") for c in candidates]

        a, b, c = self.chunks
        index = HybridIndex([a, b, replace(c, text="invented invented")])
        self.assertEqual(index.search("invented", limit=1)[0].id, "c")
        self.assertEqual(index.search("invented", limit=1, rerank=score), [self.chunks[0]])
        for scores in ([], [1, float("nan")]):
            with self.assertRaises(ValueError):
                index.search("invented", rerank=lambda *_: scores)

    def test_two_passages_that_differ_in_meaning_are_both_found(self):
        # Long enough that one word is a small share of them, as in a book.
        text = ("In the invented amber trial the violet dose should {}be started at {} units when the index is {} 35, and the {} arm did better "
                "than the {} arm over many invented seasons, unless the level is raised above its usual range at the second visit")
        base = replace(self.chunks[0], text=text.format("", "5", "<", "round", "square"))
        others = {
            "not": dict(text=text.format("not ", "5", "<", "round", "square")),
            "dose": dict(text=text.format("", "50", "<", "round", "square")),
            "decimal point": dict(text=text.format("", "5", "<", "round", "square").replace("35", "3.5")),
            "sign": dict(text=text.format("", "5", "\u2265", "round", "square")),
            "which arm": dict(text=text.format("", "5", "<", "square", "round")),
            "exponent": dict(text=base.text + " \u00d7 10\u2076"),
            "heading": dict(section="Another subject"),
            "chapter": dict(chapter="9 Another subject"),
        }
        for name, change in others.items():
            with self.subTest(differs=name):
                found = HybridIndex([base, replace(base, id="other", page=9, **change)]).search("amber violet dose")
                self.assertEqual({c.id for c in found}, {base.id, "other"})

    def test_qualifiers_survive_either_ranking(self):
        text = "The invented amber trial recommends violet for adults only if stable at 5.5 mg orally daily for two weeks when acute and below 35"
        base = replace(self.chunks[0], text=text)
        for old, new in (("recommends", "does not recommend"), ("5.5", "55"), ("mg", "mcg"),
                         ("orally", "intravenously"), ("daily", "weekly"), ("two", "three"),
                         ("acute", "chronic"), ("adults", "children"), ("only if", "unless"),
                         ("below", "above"), ("below", "<"), ("below", ">"), ("below", "≤"), ("below", "≥")):
            with self.subTest(change=new):
                other = replace(base, id="other", text=text.replace(old, new))
                index = HybridIndex([base, other])
                for order in ([0, 1], [1, 0]):
                    self.assertEqual(index._distinct(order), order)

    def test_table_layout_can_change_which_unit_applies(self):
        # apex_claims.contradiction reads the first two lines as table headings.
        header = replace(self.chunks[1], text="Amber\nDose mg\nViolet 5")
        row = replace(header, id="row", text="Amber\nDose\nmg Violet 5")
        copy = replace(header, id="copy", page=8)
        prose = replace(header, id="prose", content_type="text", table_id=None)
        index = HybridIndex([header, row, copy, prose])
        for order, expected in (([0, 1, 2, 3], [0, 1, 3]), ([1, 2, 0, 3], [1, 2, 3])):
            with self.subTest(order=order):
                self.assertEqual(index._distinct(order), expected)

    def test_a_passage_printed_twice_takes_one_place(self):
        base = replace(self.chunks[0], text="The invented amber dose is started slowly and counted twice")
        again = replace(base, id="again", page=9, text="The invented amber dose is star\u00ad\nted  slowly\nand counted twice")
        other = replace(base, id="other", page=10, text="Amber is also counted elsewhere")
        rank = {base.id: 1, "again": 2, "other": 0}
        index = HybridIndex([again, base, other], vectors=[[0, 1], [1, 0], [1, 1]])
        ids = [c.id for c in index.search("amber", limit=2, rerank=lambda q, found: [rank[c.id] for c in found])]
        self.assertEqual(len(ids), 2)
        self.assertIn("other", ids)                      # the place the copy would have taken
        # The better placed of the two is the one that stays.
        self.assertEqual([c.id for c in index.search("absent", vector=[0, 1], limit=1)], ["again"])
        self.assertEqual([c.id for c in index.search("absent", vector=[1, .1], limit=1)], [base.id])

    def test_abstain(self):
        self.assertEqual(HybridIndex([]).search("amber"), [])
        index = HybridIndex(self.chunks, vectors=[[1, 0]] * 3)
        for query in ("", "  ", "???", "absent"):
            self.assertEqual(index.search(query, vector=[0, 1]), [])
        self.assertEqual(index.search("  ", vector=[1, 0]), [])

    def test_bad_metadata(self):
        a, b, c = self.chunks
        for changes in ({"page": 0}, {"page": True}, {"chapter": " "}, {"source": ""},
                        {"section": ""}, {"id": ""}, {"content_type": "other"},
                        {"text": " "}, {"figure_id": "F1"}):
            with self.assertRaises(ValueError):
                replace(a, **changes)
        with self.assertRaises(ValueError):
            HybridIndex([a, a])
        with self.assertRaises(ValueError):
            replace(c, table_id=b.table_id)

    def test_bad_vectors(self):
        a, b, _ = self.chunks
        for vectors in ([[1]], [[1], [1, 2]], [[0], [1]], [[1], [float("nan")]]):
            with self.assertRaises(ValueError):
                HybridIndex([a, b], vectors=vectors)
        for vectors in (None, [[1, 0]]):
            with self.assertRaises(ValueError):
                HybridIndex([a], vectors=vectors).search("amber", vector=[1])

    def test_a_second_reranker_shares_the_order_and_leaves_the_threshold_to_the_first(self):
        chunks = [replace(self.chunks[0], id=k, text=f"amber {k} {'xyzw'[n] * 3}") for n, k in enumerate("pqrs")]
        index = HybridIndex(chunks)
        first = lambda q, found: [{"p": 4, "q": 3, "r": 2, "s": -1}[c.id] for c in found]
        other = lambda q, found: [{"p": 1, "q": 9, "r": 0, "s": 8}[c.id] for c in found]
        order = lambda **options: [c.id for c in index.search("amber", rerank=first, **options)]
        self.assertEqual(order(), ["p", "q", "r", "s"])
        self.assertEqual(order(second=other), ["q", "p", "s", "r"])
        self.assertEqual(order(second=other, min_score=0), ["q", "p", "r"])
        with self.assertRaises(ValueError):
            index.search("amber", second=other)
        with self.assertRaises(ValueError):
            order(second=lambda q, found: [1])
