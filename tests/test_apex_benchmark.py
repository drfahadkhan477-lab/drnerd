"""The invented retrieval benchmark: it is frozen, repeats itself, loses nothing it had, and each fault lowers its own score."""
from dataclasses import replace
import json
import unittest

from tools.apex_benchmark import FOLDER, load, report
from tools.apex_chroma import IndexProblem
from tools.apex_evaluate import abstention, answers, checked, faults, gate, identity, opposite, ranking, relevant, summary
from tools.apex_rag import Chunk, HybridIndex


class Benchmark(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.chunks, cls.questions = load()
        cls.found = report(cls.chunks, cls.questions)
        cls.kept = json.loads((FOLDER / "baseline.json").read_text(encoding="utf-8"))

    def test_the_questions_are_the_ones_the_baseline_was_measured_on(self):
        measured = identity(HybridIndex(self.chunks), self.questions)
        self.assertEqual({k: self.kept[k] for k in ("passages", "index", "questions")},
                         {k: measured[k] for k in ("passages", "index", "questions")})
        self.assertEqual(len({q["id"] for q in self.questions}), len(self.questions))

    def test_it_says_the_same_twice(self):
        self.assertEqual(report(*load()), self.found)

    def test_nothing_found_before_is_lost(self):
        for name, now in self.found.items():
            before = self.kept[name]["first_right"]
            self.assertEqual(set(now["first_right"]), set(before))
            for question, rank in before.items():
                with self.subTest(search=name, question=question):
                    held = now["first_right"][question]
                    if rank == 1:
                        self.assertEqual(held, 1)
                    elif rank:
                        self.assertLessEqual(held or 99, 5 if rank <= 5 else 10)

    def test_it_can_still_show_a_gain(self):
        for name, now in self.found.items():
            self.assertLess(now["hit_rate_at_5"], 1, name)

    def test_topics_and_kinds_add_up_to_the_whole(self):
        for now in self.found.values():
            for split in ("by_topic", "by_kind"):
                self.assertEqual(sum(part["questions"] for part in now[split].values()), now["questions"])
                self.assertAlmostEqual(sum(part["questions"] * part["hit_rate_at_1"] for part in now[split].values()) / now["questions"],
                                       now["hit_rate_at_1"], places=2)
                # Every measure of the whole is in some part of it, so none can fall in one topic unseen.
                held = {k for part in now[split].values() for k in part}
                self.assertEqual({k for k, v in now.items() if v is not None and not isinstance(v, dict)} - held, set())

    def scored(self, change=lambda hits: hits, chunks=None):
        """A search that finds every right passage and its opposite first, with one fault put in."""
        index = HybridIndex(chunks or self.chunks)
        order = {}
        for q in self.questions:
            if q.get("gold"):
                right = relevant(index.chunks, q["gold"])
                wrong = opposite(index.chunks, q["gold"], right)
                order[q["question"]] = [index.chunks[i] for i in [*sorted(right), *sorted(wrong)]]
        return summary(ranking(index, self.questions, lambda q, k: change(order[q])[:k]))

    def test_each_fault_lowers_the_score_meant_to_show_it(self):
        whole = self.scored()
        self.assertEqual([whole[k] for k in ("hit_rate_at_1", "recall_at_10", "ndcg_at_10", "both_sides_in_first_5", "found_on_its_known_page")], [1] * 5)
        self.assertEqual(whole["opposite_before_the_right_one"], 0)

        turned = self.scored(lambda hits: hits[::-1])
        self.assertLess(turned["mrr"], 1)
        self.assertEqual(turned["opposite_before_the_right_one"], 1)

        without = self.scored(lambda hits: [c for c in hits if "should not" not in c.text])
        self.assertLess(without["both_sides_in_first_5"], 1)
        self.assertGreater(without["opposite_before_the_right_one"], 0)
        self.assertLess(without["hit_rate_at_10"], 1)
        # A question whose passage was not found is a miss on its page too, not a question left out.
        self.assertEqual(without["questions_with_a_known_page"], whole["questions_with_a_known_page"])
        self.assertLess(without["found_on_its_known_page"], 1)

        # The index names the page after the right one, everywhere. Only the page the key knows can tell.
        moved = self.scored(chunks=[replace(c, page=c.page + 200) for c in self.chunks])
        self.assertEqual((moved["found_on_its_known_page"], moved["first_hit_on_a_right_page"]), (0, 1))


def passage(name, text, **changes):
    return Chunk(**{**dict(id=name, source="Synthetic library", chapter="1. Colors", section="Amber", page=5, content_type="text", text=text), **changes})


def asked(must, **more):
    return dict(question="amber?", topic="a", kind="k", gold=dict(chapters=[1], must=must, **more))


class Measures(unittest.TestCase):
    def rows(self, chunks, question, found):
        class Fixed:
            pass
        Fixed.chunks = tuple(chunks)
        return summary(ranking(Fixed, [question], lambda q, k: [chunks[i] for i in found]))

    def test_recall_counts_every_right_passage_and_the_hit_rate_any(self):
        chunks = [passage("a", "amber one"), passage("b", "amber two"), passage("c", "amber three"), passage("d", "violet")]
        got = self.rows(chunks, asked(["amber"]), [0, 3, 1])
        self.assertEqual([got[f"hit_rate_at_{k}"] for k in (1, 3)], [1, 1])
        self.assertEqual([got[f"recall_at_{k}"] for k in (1, 3, 10)], [.333, .667, .667])

    def test_a_copy_left_out_costs_nothing_and_a_copy_shown_earns_nothing(self):
        chunks = [passage("a", "amber is one"), passage("again", "amber  is\none", page=9), passage("b", "amber is not one"), passage("d", "violet")]
        one = self.rows(chunks, asked(["amber"]), [1, 2])
        self.assertEqual((one["recall_at_3"], one["ndcg_at_10"]), (1, 1))
        both = self.rows(chunks, asked(["amber"]), [0, 1])
        self.assertEqual(both["recall_at_3"], .5)
        self.assertLess(both["ndcg_at_10"], 1)
        self.assertEqual((one["precision_at_5"], both["precision_at_5"]), (.4, .2))
        # The same text under another heading is another passage.
        other = [chunks[0], replace(chunks[1], section="Violet")]
        self.assertEqual(self.rows(other, asked(["amber"]), [0])["recall_at_10"], .5)

    def test_a_table_broken_into_other_rows_is_another_table(self):
        chunks = [passage("a", "Amber\nDose mg\nViolet 5", content_type="table"), passage("b", "Amber\nDose\nmg Violet 5", content_type="table"),
                  passage("again", "Amber\nDose mg\nViolet 5", content_type="table", page=9)]
        self.assertEqual(self.rows(chunks, asked(["Amber"]), [0])["recall_at_10"], .5)
        self.assertEqual(self.rows(chunks, asked(["Amber"]), [2, 1])["recall_at_10"], 1)

    def test_a_key_must_tell_a_passage_from_its_opposite(self):
        chunks = [passage("yes", "amber should be used"), passage("no", "amber should not be used")]
        against = dict(against=dict(must=["should not"]))
        got = self.rows(chunks, asked(["should be"], **against), [1, 0])
        self.assertEqual((got["questions_with_an_opposite"], got["opposite_before_the_right_one"], got["both_sides_in_first_5"]), (1, 1, 1))
        got = self.rows(chunks, asked(["should be"], **against), [0])
        self.assertEqual((got["opposite_before_the_right_one"], got["both_sides_in_first_5"]), (0, 0))
        for must, wrong in ((["amber should"], ["should not"]), (["should be"], ["must not"])):
            with self.assertRaises(IndexProblem):
                self.rows(chunks, asked(must, against=dict(must=wrong)), [0])

    def test_tables_and_figures_are_counted_apart(self):
        chunks = [passage("t", "| amber | 3 |", content_type="table"), passage("f", "amber drawn", content_type="figure"), passage("x", "violet")]
        got = self.rows(chunks, asked(["amber"], type="figure"), [0, 1])
        self.assertEqual((got["questions_a_figure_answers"], got["right_figure_in_first_5"], got["questions_a_table_answers"]), (1, 1, 0))
        self.assertEqual(self.rows(chunks, asked(["amber"], type="figure"), [0])["right_figure_in_first_5"], 0)
        # Either would do, and the table alone was found.
        got = self.rows(chunks, asked(["amber"]), [0])
        self.assertEqual((got["right_table_in_first_5"], got["right_figure_in_first_5"]), (1, 0))

    def test_a_question_answered_in_part_is_in_neither_count_of_abstention(self):
        class Held:
            chunks = (passage("a", "amber"),)
        named = {"right": asked(["amber"]), "silent": asked(["amber"]), "partly": dict(asked(["amber"]), partly=True),
                 "outside": dict(asked([]), gold=None), "made up": dict(asked([]), gold=None), "outside too": dict(asked([]), gold=None)}
        questions = [dict(q, question=name) for name, q in named.items()]
        silent = {"silent", "partly", "outside", "outside too"}
        got = answers(Held, questions, lambda q: (200, dict(status="insufficient_evidence" if q in silent else "answered", citations=[])))
        self.assertEqual((got["keyed"], got["partly"], got["partly_insufficient_evidence"], got["unanswerable"]), (2, 1, 1, 3))
        self.assertEqual(got["abstention"], dict(precision=.667, recall=.667))
        passed = gate({"right": 1, "partly": 1, "made up": 1}, questions, 0)
        self.assertEqual({k: passed[k] for k in ("keyed_with_evidence", "partly_with_evidence", "unanswerable_with_evidence")},
                         dict(keyed_with_evidence=1, partly_with_evidence=1, unanswerable_with_evidence=1))
        self.assertEqual(abstention({}, lambda name: 0), dict(precision=None, recall=None))

    def test_a_question_file_is_checked_by_number_and_never_quoted(self):
        chunks = (passage("yes", "amber should be used"), passage("no", "amber should not be used"))
        index = HybridIndex(chunks)
        good = [asked(["should be"], against=dict(must=["should not"]), pages=["5"]), dict(asked(["amber"]), partly=True), dict(asked([]), gold=None)]
        self.assertEqual(faults(chunks, good), [])
        self.assertEqual(faults(*load()), [])
        got = checked(index, good)
        self.assertEqual([got[k] for k in ("questions", "keyed", "partly", "unanswerable", "with_known_pages", "with_an_opposite", "to_mend")],
                         [3, 1, 1, 1, 1, 1, []])
        self.assertEqual(checked(index, good, many=1)["keys_that_match_many"], [2])
        key = good[0]["gold"]
        wrong = lambda **changes: dict(good[0], gold={**key, **changes})
        bad = [("needs question", dict(good[0], topic=" ")), ("in part", dict(good[2], partly=True)), ("partly that is not", dict(good[0], partly="false")),
               *[("not an answer key", dict(good[0], gold=gold)) for gold in ({}, [], False, 0, "", "SECRET", ["SECRET"])],
               ("not known", wrong(againts=dict(must=["SECRET"]))), ("not known", wrong(SECRET=1)), ("anywhere that is not", wrong(anywhere="yes")),
               *[("needs chapters", wrong(chapters=c)) for c in (None, [], ["1"], [True], 1)],
               *[("needs must", wrong(must=m)) for m in (None, [], "SECRET", [5])], *[("every passage", wrong(must=[m])) for m in ("", "SECRET|", ".*", "x?")],
               ("text, table or figure", wrong(type="SECRET")), *[("page labels", wrong(pages=p)) for p in ("15", [], [5], [""], ["SECRET"], ["0"])],
               ("not an answer key", wrong(against={})), ("needs must", wrong(against=dict(type="text"))), ("every passage", wrong(against=dict(must=[""]))),
               ("not known", wrong(against=dict(must=["should not"], pages=["5"]))), ("matches no passage", wrong(must=["SECRET"])),
               ("opposite in the answer key matches", wrong(against=dict(must=["SECRET"]))), ("its opposite for right", wrong(must=["amber"])),
               ("cannot be read", wrong(must=["SECRET("]))]
        for place, (why, question) in enumerate(bad, 2):
            with self.subTest(why, place=place):
                file = [*[good[0]] * (place - 1), question]
                (number, said), = faults(chunks, file)
                self.assertEqual(number, place)
                self.assertIn(why, said)
                got = checked(index, file)
                self.assertNotIn("SECRET", json.dumps(got))
                # What cannot be measured is in no class: an empty gold is not a question the book leaves unanswered.
                self.assertEqual([got.get(k, 0) for k in ("keyed", "partly", "unanswerable")], [place - 1, 0, 0])
        for fine in (wrong(chapters=[], anywhere=True), wrong(pages=["530.e3"]), {k: v for k, v in good[2].items() if k != "gold"}):
            self.assertEqual(faults(chunks, [fine]), [])
        self.assertEqual(checked(index, [{k: v for k, v in good[2].items() if k != "gold"}, good[2]])["without_a_gold_field"], 1)

    def test_a_report_says_what_it_measured(self):
        index = HybridIndex([passage("a", "amber")], encoder="synthetic")
        got = identity(index, [asked(["amber"])])
        self.assertEqual((got["passages"], got["encoder"]), (1, "synthetic"))
        self.assertRegex(got["commit"], r"^[0-9a-f]{12}(-dirty)?$")
        self.assertEqual(got["index"], identity(HybridIndex([passage("a", "amber")]), [])["index"])
        for other in (passage("a", "amber."), passage("a", "amber", page=6), passage("a", "amber", section="Violet")):
            self.assertNotEqual(got["index"], identity(HybridIndex([other]), [])["index"])
        self.assertNotEqual(got["questions"], identity(index, [asked(["violet"])])["questions"])
        self.assertIsNone(got["vectors"])
        encoded = lambda *vectors: identity(HybridIndex([passage("a", "amber"), passage("b", "violet")], vectors=vectors), [])
        one, same, other = encoded([1, 0], [0, 1]), encoded([1, 0], [0, 1]), encoded([0, 1], [1, 0])
        self.assertEqual(one, same)
        self.assertEqual(one["index"], other["index"])
        self.assertNotEqual(one["vectors"], other["vectors"])
        self.assertNotIn("amber", json.dumps(got))


if __name__ == "__main__":
    unittest.main()
