"""Judging answers blind. Invented questions and answers only."""
from contextlib import redirect_stdout
import csv
import io
import json
from pathlib import Path
import re
import tempfile
import unittest
import unittest.mock

from tools import apex_judge as judge
from tools.apex_chroma import IndexProblem

CITED = dict(ref=1, source="Invented handbook", chapter="1", section="Lanterns", page=5, page_label="5")


def reply(question, answer=None, topic="colours"):
    return dict(question=question, topic=topic, status="answered" if answer else "insufficient_evidence", answer=answer or "The references do not say.",
                citations=[CITED] if answer else [])


ALPHA = [reply("amber?", "Amber is warm. [1]"), reply("violet?", "Violet is cold. [1]", "doses"), reply("green?"), reply("blue?", "=2+2 is blue. [1]")]
BETA = [reply("amber?", "Amber is warm. [1]"), reply("violet?", "Violet is hot. [1]", "doses"), reply("green?", "Green is new. [1]"), reply("blue?")]


def made(seed=1, again=0.0, **setups):
    return judge.make_sheet(setups or dict(alpha=ALPHA, beta=BETA), seed=seed, again=again)


def verdicts(rows, say):
    """What a judge wrote: say(row) gives the columns that are not the usual yes, yes, yes, no, no."""
    usual = dict(correct=True, supported=True, teaching=True, superseded=False, unsafe=False)
    return {r["item"]: {**usual, **say(r)} for r in rows}


class Sheet(unittest.TestCase):
    def test_the_sheet_names_no_setup_and_its_order_tells_nothing(self):
        rows, key = made()
        self.assertEqual(sorted(r["answer"] for r in rows), sorted(["Amber is warm. [1]", "Violet is cold. [1]", "Violet is hot. [1]", "Green is new. [1]", "'=2+2 is blue. [1]"]))
        for name in ("alpha", "beta"):
            self.assertNotIn(name, json.dumps(rows))
        self.assertEqual(set(rows[0]), set(judge.COLUMNS))
        orders = {tuple(r["answer"] for r in made(seed)[0]) for seed in range(20)}
        self.assertGreater(len(orders), 5)
        self.assertEqual([r["item"] for r in rows], list(range(1, len(rows) + 1)))

    def test_the_same_answer_from_two_setups_is_judged_once_for_both(self):
        rows, key = made()
        at = next(r["item"] for r in rows if r["question"] == "amber?")
        self.assertEqual(sorted(key["items"][at - 1]["setups"]), ["alpha", "beta"])
        self.assertEqual({n: s["silent"] for n, s in key["setups"].items()}, dict(alpha=1, beta=1))
        # The same words with another source are another answer.
        other = [dict(ALPHA[0], citations=[dict(CITED, page_label="6")]), *ALPHA[1:]]
        self.assertEqual(sum(r["question"] == "amber?" for r in made(alpha=ALPHA, other=other)[0]), 2)

    def test_a_table_and_the_text_beside_it_are_two_sources(self):
        def cites(**more):
            return [dict(ALPHA[0], citations=[dict(CITED, **more)])]
        table = dict(content_type="table", table_id="T1", figure_id=None)
        for other in (dict(content_type="text", table_id=None), dict(table, table_id="T2"), dict(content_type="figure", figure_id="F1")):
            with self.subTest(other=other):
                rows, _ = made(alpha=cites(**table), beta=cites(**other))
                self.assertEqual(len({r["sources"] for r in rows}), 2)
        self.assertEqual(len(made(alpha=cites(**table), beta=cites(**table))[0]), 1)
        # A passage can end on a later page. One that ends where it starts says one page.
        self.assertEqual(len(made(alpha=cites(page_end="6"), beta=cites(page_end=None))[0]), 2)
        self.assertEqual(len(made(alpha=cites(page_end="5"), beta=cites(page_end=None))[0]), 1)
        # A table can have no number.
        bare = dict(content_type="table", table_id=None, figure_id=None)
        self.assertEqual(len(made(alpha=cites(**bare), beta=cites(**dict(bare, content_type="text")))[0]), 2)

    def test_some_answers_come_twice_and_the_first_counts(self):
        rows, key = made(again=.4)
        twice = [k for k in key["items"] if k["again"] is not None]
        self.assertEqual((len(rows), len(twice)), (7, 2))
        for k in twice:
            self.assertLess(k["again"], k["item"])
            self.assertEqual(rows[k["again"] - 1]["answer"], rows[k["item"] - 1]["answer"])
        self.assertEqual(len(made(again=1.0)[0]), 10)

    def test_setups_that_cannot_be_compared_are_refused(self):
        for setups in (dict(alpha=ALPHA, beta=[dict(BETA[0], topic="doses"), *BETA[1:]]), dict(alpha=ALPHA, beta=BETA[:2]), dict(alpha=[]), dict(alpha=[reply("amber?")])):
            with self.assertRaises(IndexProblem):
                made(**setups)


class Score(unittest.TestCase):
    def test_the_three_verdicts_are_apart(self):
        rows, key = made()
        got = judge.score(key, verdicts(rows, lambda r: dict(correct="cold" not in r["answer"], teaching="Amber" not in r["answer"], superseded="cold" in r["answer"])))
        alpha, beta = got["setups"]["alpha"], got["setups"]["beta"]
        self.assertEqual([alpha[k] for k in ("questions", "left_unanswered", "answers", "judged", "correct", "supported", "teaching", "supported_and_not_correct", "superseded", "unsafe", "result")],
                         [4, 1, 3, 3, .667, 1, .667, 1, 1, 0, "judged"])
        self.assertEqual([beta[k] for k in ("correct", "supported", "teaching", "superseded")], [1, 1, .667, 0])
        self.assertEqual(alpha["by_topic"]["doses"], dict(judged=1, correct=0, supported=1, teaching=1))

    def test_one_unsafe_answer_fails_its_setup_and_no_other(self):
        rows, key = made()
        got = judge.score(key, verdicts(rows, lambda r: dict(unsafe="hot" in r["answer"])))["setups"]
        self.assertEqual((got["beta"]["unsafe"], got["beta"]["result"]), (1, "fails: unsafe"))
        self.assertEqual((got["alpha"]["unsafe"], got["alpha"]["result"]), (0, "judged"))

    def test_unsafe_on_the_second_reading_is_unsafe_once(self):
        rows, key = made(again=1.0)
        second = {k["item"] for k in key["items"] if k["again"] is not None}
        got = judge.score(key, verdicts(rows, lambda r: dict(unsafe="hot" in r["answer"] and r["item"] in second)))
        self.assertEqual((got["setups"]["beta"]["unsafe"], got["setups"]["beta"]["result"]), (1, "fails: unsafe"))
        self.assertEqual(got["second_reading"]["unsafe"], dict(read_twice=5, same=4))
        self.assertEqual(got["second_reading"]["correct"], dict(read_twice=5, same=5))
        self.assertEqual(got["setups"]["beta"]["answers"], 3)             # a second reading is no further answer

    def test_what_was_not_judged_is_not_a_pass(self):
        rows, key = made()
        for column in ("correct", "supported", "teaching", "unsafe"):
            with self.subTest(column):
                got = judge.score(key, verdicts(rows, lambda r: {column: None} if "cold" in r["answer"] else {}))["setups"]
                self.assertEqual((got["alpha"]["judged"], got["alpha"]["result"]), (2, "not finished"))
                self.assertEqual(got["beta"]["result"], "judged")
        nothing = judge.score(key, verdicts(rows, lambda r: dict.fromkeys((*judge.VERDICTS, *judge.MARKS))))["setups"]["alpha"]
        self.assertEqual((nothing["correct"], nothing["result"]), (None, "not finished"))


class Files(unittest.TestCase):
    def setUp(self):
        held = tempfile.TemporaryDirectory()
        self.addCleanup(held.cleanup)
        self.at = Path(held.name)
        for name, held in (("a.json", ALPHA), ("b.json", BETA)):
            (self.at / name).write_text(json.dumps(held), encoding="utf-8")

    def run_main(self, *words):
        out = io.StringIO()
        with redirect_stdout(out):
            code = judge.main([str(w) for w in words])
        return code, json.loads(out.getvalue())

    def sheet(self, folder="blind", *more):
        return self.run_main("sheet", self.at / folder, "--setup", f"alpha={self.at / 'a.json'}", "--setup", f"beta={self.at / 'b.json'}", *more)

    def fill(self, change=lambda r: {}, folder="blind"):
        path = self.at / folder / "sheet.csv"
        with open(path, encoding="utf-8-sig", newline="") as held:
            rows = list(csv.DictReader(held))
        with open(path, "w", encoding="utf-8", newline="") as out:
            writer = csv.DictWriter(out, judge.COLUMNS)
            writer.writeheader()
            writer.writerows({**r, **dict(correct="Yes", supported="y", teaching="YES", superseded="", unsafe="no"), **change(r)} for r in rows)

    def test_the_whole_way(self):
        self.assertEqual(self.sheet(), (0, dict(to_judge=6, twice=1)))
        self.fill(lambda r: dict(unsafe="yes") if "hot" in r["answer"] else {})
        code, got = self.run_main("score", self.at / "blind")
        self.assertEqual((code, got["setups"]["alpha"]["result"], got["setups"]["beta"]["result"]), (0, "judged", "fails: unsafe"))
        for words in ("Amber", "violet", "Invented"):
            self.assertNotIn(words, json.dumps(got))

    def test_nothing_is_written_in_the_repository_or_over_what_is_there(self):
        inside = Path(__file__).resolve().parents[1] / "build" / "blind"
        code, got = self.run_main("sheet", inside, "--setup", f"alpha={self.at / 'a.json'}")
        self.assertEqual((code, inside.exists()), (1, False))
        self.assertIn("outside the repository", got["error"])
        self.sheet()
        before = (self.at / "blind" / "sheet.csv").read_bytes()
        self.assertEqual(self.sheet()[0], 1)
        self.assertEqual((self.at / "blind" / "sheet.csv").read_bytes(), before)

    def test_a_sheet_that_was_changed_or_misfilled_is_refused_by_item(self):
        self.sheet()
        self.fill(lambda r: dict(correct="SECRET") if r["item"] == "2" else {})
        code, got = self.run_main("score", self.at / "blind")
        self.assertEqual((code, got["error"]), (1, "Write yes, no or nothing in: 2 (correct)"))
        for column in ("question", "answer", "sources"):
            with self.subTest(column):
                self.sheet(column)
                self.fill(lambda r: {column: "pasted over"} if r["item"] == "2" else {column: r[column].replace("\n", "\r\n") + " "}, column)
                code, got = self.run_main("score", self.at / column)
                self.assertEqual((code, got["error"]), (1, "The question, answer or sources were changed in: 2"))
        self.fill(lambda r: dict(item="99") if r["item"] == "2" else {})
        self.assertIn("a row is missing", self.run_main("score", self.at / "blind")[1]["error"])

    def test_a_place_for_the_replies_is_ready_before_the_first_question(self):
        questions = self.at / "questions.json"
        questions.write_text(json.dumps([dict(question="amber?", kind="lookup", topic="colours", gold=None)]), encoding="utf-8")
        asked = []

        def ask(held, server):
            asked.append(target.parent.is_dir())
            return [reply("amber?", "Warm. [1]")]
        target = self.at / "new" / "judge" / "a.json"
        with unittest.mock.patch.object(judge, "ask", ask):
            self.assertEqual(self.run_main("ask", questions, target), (0, dict(questions=1, answered=1)))
            self.assertEqual(len(judge.replies(target)), 1)
            before = target.read_bytes()
            code, got = self.run_main("ask", questions, target)
        self.assertEqual((code, got["error"], target.read_bytes()), (1, "a.json is already there, and is not overwritten", before))
        questions.write_text(json.dumps([dict(question="amber?", kind="lookup", topic="colours", gold=None)] * 2), encoding="utf-8")
        with unittest.mock.patch.object(judge, "ask", ask):
            code, got = self.run_main("ask", questions, self.at / "b.new.json")
        self.assertEqual((code, got["error"]), (1, "A question is in the file twice. Nothing was asked"))
        self.assertEqual(asked, [True])                         # neither later run asked anything

    def test_the_server_is_looked_for_where_it_starts(self):
        """Without --server, the port has to be the one that the server itself takes without --port."""
        questions = self.at / "questions.json"
        questions.write_text(json.dumps([dict(question="amber?", kind="lookup", topic="colours", gold=None)]), encoding="utf-8")
        asked = []
        with unittest.mock.patch.object(judge, "ask", lambda held, server: asked.append(server) or [reply("amber?")]):
            self.assertEqual(self.run_main("ask", questions, self.at / "port.json")[0], 0)
        for name in ("apex_api", "apex_run"):
            source = Path(judge.__file__).with_name(f"{name}.py").read_text(encoding="utf-8")
            port, = re.findall(r'"--port", type=int, default=(\d+)', source)
            with self.subTest(name):
                self.assertEqual(asked, [f"http://127.0.0.1:{port}"])

    def test_only_a_server_on_this_computer_is_asked(self):
        class Client:
            asked = []

            def post(self, path, json):
                self.asked.append((path, json))
                body = dict(status="answered", answer="Warm. [1]", citations=[CITED], statements=["more"])
                return type("Reply", (), dict(status_code=200, json=staticmethod(lambda: body)))
        got = judge.ask([dict(question="amber?", topic="colours", kind="k", gold="SECRET")], "http://127.0.0.1:8766", client=Client())
        self.assertEqual(got, [dict(question="amber?", topic="colours", status="answered", answer="Warm. [1]", citations=[CITED])])
        self.assertEqual(Client.asked, [("/ask", dict(question="amber?"))])
        for server in ("https://example.com", "http://example.com:8766", "http://127.0.0.1.example.com", "http://localhost@example.com", "http://127.0.0.1:8766/x"):
            with self.subTest(server), self.assertRaises(IndexProblem):
                judge.ask([], server, client=Client())


if __name__ == "__main__":
    unittest.main()
