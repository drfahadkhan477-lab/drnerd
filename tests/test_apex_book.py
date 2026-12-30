"""The book file for the iPad: what tools/apex_book.py writes is what src/core/bookshelf.js reads."""
from dataclasses import replace
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from test_apex_rag import fixtures
from tools import apex_book
from tools.apex_chroma import IndexProblem

ROOT = Path(__file__).resolve().parents[1]


class Book(unittest.TestCase):
    def setUp(self):
        text, table, figure = fixtures()
        self.chunks = [replace(text, text="Beta-\nblocker ther\xad\napy is\nkept.", page_label="4.e2"),
                       replace(table, verification="owner_confirmed"), figure]

    def test_the_app_reads_what_is_written(self):
        script = """
        global.window = global;
        for (const f of ['terms', 'bookshelf']) require('./src/core/' + f + '.js');
        const b = global.Bookshelf;
        const book = b.read(require('fs').readFileSync(0, 'utf8'));
        const ix = b.step(b.job(book), 99);
        console.log(JSON.stringify([book, b.search(ix, 'amber', 5).map(h => h.i)]));
        """
        data = apex_book.book(self.chunks)
        out = subprocess.check_output(["node", "-e", script], cwd=ROOT, input=json.dumps(data).encode())
        book, found = json.loads(out)
        self.assertEqual(found, [1])
        self.assertEqual([p[2:6] for p in book["passages"]],
                         [["4.e2", 0, "", 0], ["5", 1, "T1", 1], ["6", 2, self.chunks[2].figure_id, 0]])
        self.assertEqual(book["passages"][0][6], "Beta-blocker therapy is kept.")
        self.assertEqual(book["passages"][1][6].count("\n"), 2)     # a table keeps its rows

    def test_a_sentence_cut_at_a_page_end_is_whole_again(self):
        base = self.chunks[0]
        at = lambda i, page, text, label=None, **k: replace(base, id=str(i), page=page, page_label=label, text=text, **k)
        rest = "Another sentence stands here, long enough to be a passage of its own on the second page."
        cut = [at(1, 7, "The agent is"), replace(self.chunks[1], page=8), at(2, 8, "given twice (daily). " + rest)]
        whole = apex_book.book(cut)["passages"]
        self.assertEqual([(p[2], p[6]) for p in whole if p[3] == 0],
                         [("7\u20138", "The agent is given twice (daily)."), ("8", rest)])
        self.assertEqual([p[2] for p in apex_book.book([at(1, 7, "It is", "7.e1"), at(2, 7, "over.", "7.e2")])["passages"]],
                         ["7.e1\u20137.e2"])
        indexed = apex_book.whole_sentences(cut)               # the index holds the same passages, and says both pages
        self.assertEqual([(c.page, c.page_end, c.text) for c in indexed if c.content_type == "text"],
                         [(7, "8", "The agent is given twice (daily)."), (8, None, rest)])
        self.assertEqual(apex_book.book(indexed), apex_book.book(cut))
        self.assertEqual(indexed[0].citation()["page_end"], "8")
        self.assertNotIn("page_end", indexed[2].citation())
        with self.assertRaises(ValueError):
            replace(base, page=9, page_end="8")
        apart = {"finished": [at(1, 7, "It is done."), at(2, 8, "given twice.")],
                 "another section": [at(1, 7, "It is"), at(2, 8, "given twice.", section="Other")],
                 "far away": [at(1, 7, "It is"), at(2, 12, "given twice.")],
                 "same page": [at(1, 7, "It is"), at(2, 7, "given twice.")],
                 "owner confirmed one": [at(1, 7, "It is", verification="owner_confirmed"), at(2, 8, "given twice.")]}
        for why, chunks in apart.items():
            with self.subTest(why):
                self.assertEqual(len(apex_book.book(chunks)["passages"]), 2)

    def test_a_passage_is_joined_once(self):
        """The short passage on page 8 is taken in whole and has no full stop. What follows it there is another passage."""
        base = self.chunks[0]
        cut = [replace(base, id=str(i), page=page, page_label=None, text=text) for i, (page, text) in enumerate(
            [(7, "The agent is"), (8, "given twice"), (8, "A list of colors"), (9, "amber and violet")])]
        want = [("7\u20138", "The agent is given twice"), ("8\u20139", "A list of colors amber and violet")]
        indexed = apex_book.whole_sentences(cut)
        self.assertEqual([(p[2], p[6]) for p in apex_book.book(cut)["passages"]], want)
        self.assertEqual([(p[2], p[6]) for p in apex_book.book(indexed)["passages"]], want)
        self.assertEqual(apex_book.whole_sentences(indexed), indexed)
        # A passage can bring its own last page, and then the run still has two ends. The app reads no other label.
        ended = [cut[0], replace(cut[1], page_end="9")]
        self.assertEqual([p[2] for p in apex_book.book(ended)["passages"]], ["7\u20139"])
        self.assertEqual([c.page_end for c in apex_book.whole_sentences(ended)], ["9"])
        self.assertEqual(apex_book.book([replace(cut[0], page_end="7")])["passages"][0][2], "7")

    def test_a_list_shows_its_points(self):
        text = replace(self.chunks[0], text="Causes: \u2022 amber \u2022 violet")
        self.assertEqual(apex_book.book([text])["passages"][0][6], "Causes:\n\u2022 amber\n\u2022 violet")

    def test_the_file_holds_no_identifier(self):
        ids = [replace(c, id=f"private-{i}") for i, c in enumerate(self.chunks)]
        self.assertNotIn("private-", json.dumps(apex_book.book(ids)))

    def test_two_books_are_refused(self):
        with self.assertRaises(IndexProblem):
            apex_book.book([self.chunks[0], replace(self.chunks[1], source="Another")])

    def run_main(self, folder, *extra, load=None):
        from tools import apex_api
        index = type("Index", (), {"chunks": self.chunks})
        with patch.object(apex_api, "load_index", load or (lambda path, allow_machine: index)), \
             patch.object(sys, "argv", ["apex_book", "i.zip", str(Path(folder) / "b.json"), *extra]), \
             patch("builtins.print") as said:
            apex_book.main()
        return json.loads(said.call_args.args[0])

    def test_the_command_reports_counts_and_never_overwrites(self):
        with tempfile.TemporaryDirectory() as folder:
            report = self.run_main(folder)
            self.assertEqual((report["passages"], report["owner_confirmed"]), (3, 1))
            before = (Path(folder) / "b.json").read_bytes()
            with self.assertRaisesRegex(SystemExit, "already exists"):
                self.run_main(folder)
            self.assertEqual((Path(folder) / "b.json").read_bytes(), before)

    def test_machine_pages_are_asked_for_and_errors_quote_nothing(self):
        asked = []

        def load(path, allow_machine):
            asked.append(allow_machine)
            raise RuntimeError("/private/path and a passage")
        with tempfile.TemporaryDirectory() as folder:
            for extra in ((), ("--allow-machine-corroborated",)):
                with self.assertRaises(SystemExit) as stop:
                    self.run_main(folder, *extra, load=load)
                self.assertEqual(stop.exception.code, "Could not write the book (RuntimeError)")
        self.assertEqual(asked, [False, True])


if __name__ == "__main__":
    unittest.main()
