"""Page, chapter and section recovery over an invented PDF. No private input."""
import csv
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

from tools.apex_chroma import IndexProblem
from tools.apex_recover import read_annotations, read_ranges
from tools.apex_structure import (printed, Line, Profile, _LABEL, chapter_map, page_map, printed_form, prose,
                                  read_pdf, show, table_rows)

HAS_PDF = importlib.util.find_spec("pymupdf") is not None
WORDS = "invented signal rises while the copper lantern counts seven quiet harbors under amber light".split()


def make_book(path, *, wrong_number=None, wrong_tab=None, no_number=None, swap_heading=False):
    """Two chapters on eight pages. Fonts carry the names and sizes the profile below asks for."""
    import pymupdf
    doc = pymupdf.open()
    # position: printed number. Page 4 is electronic, so labels run ahead of print from there.
    printed = {3: "1", 4: "1.e1", 5: "2", 6: "3", 7: "4-e.1", 8: "5"}
    printed[7] = "3-e.1"
    printed[8] = "4"
    printed.update(wrong_number or {})
    toc = [[1, "Front", 1], [1, "1 Harbor Signals", 3], [2, "FIRST LIGHT", 3], [2, "SECOND LIGHT", 5],
           [1, "2 Copper Lanterns", 6], [2, "THIRD LIGHT", 6]]
    for n in range(1, 9):
        page = doc.new_page(width=600, height=780)
        def put(x, y, text, size, font="helv"):
            page.insert_text((x, y), text, fontsize=size, fontname=font)
        def body(x, y, count, tag):
            for i in range(count):
                put(x, y + 12 * i, f"{tag}{i} " + " ".join(WORDS[(i + k) % len(WORDS)] for k in range(5)), 8.5)
        if n == 1:
            put(60, 100, "Contents", 12)
        if n == 2:
            put(60, 100, "1 Harbor Signals", 9)
            put(60, 120, "2 Copper Lanterns", 9)
        if n < 3:
            continue
        chapter = 1 if n < 6 else 2
        opening = n in (3, 6)
        if n != no_number:
            put(560 if n % 2 else 30, 770 if opening else 25, printed[n], 10)
        if not opening:
            tab = str((wrong_tab or {}).get(n, chapter)) if n % 2 else "IV"
            put(580 if n % 2 else 10, 58, tab, 12)
        if opening:
            put(60, 90, str(chapter), 42)
            put(110, 90, ("Harbor Signals", "Copper Lanterns")[chapter - 1], 20)
        if n == 3:
            put(40, 150, "FIRST LIGHT", 13, "hebo")
            body(40, 170, 4, "aa")
            put(40, 230, "as Table 1.1 records", 8.5)
        if n == 4:
            body(40, 100, 3, "bb")
            put(310, 100, "TABLE 1.1", 10, "hebo")
            put(370, 100, "Counts", 8, "heit")
            put(310, 120, "amber", 7.5, "heit")
            put(420, 120, "3", 7.5, "heit")
            put(310, 135, "violet", 7.5, "heit")
            put(420, 135, "9", 7.5, "heit")
        if n == 5:
            # The right column is drawn first, as real pages sometimes are.
            body(310, 100, 3, "dd")
            body(40, 100, 3, "cc")
            put(40, 160, "SECOND LIGHT", 13, "hebo")
            body(40, 180, 3, "ee")
        if n == 6:
            put(40, 150, "THIRD LIGHT" if not swap_heading else "THIRD LAMP", 13, "hebo")
            body(40, 170, 4, "ff")
        if n > 6:
            body(40, 100, 4, "gh"[n - 7] * 2)
    doc.set_toc(toc)
    doc.set_page_labels([{"startpage": 0, "prefix": "", "style": "r", "firstpagenum": 1},
                         {"startpage": 2, "prefix": "", "style": "D", "firstpagenum": 1}])
    doc.save(path)
    doc.close()


PROFILE = Profile(body=(("Helvetica", 8.5),), small=(), heading=(("Helvetica-Bold", 13.0), ("None", 1.0)),
                  label=("Helvetica-Bold", 10.0), caption=(), table=(("Oblique", 0.0),))


def line(text, x, y):
    return Line(text, (x, y, x + 40, y + 8), True, "F", 8, "F", 8)


class Parts(unittest.TestCase):
    def test_printed_forms(self):
        for text, want in {"530": "530", "530.e3": "530.e3", "33-e.1": "33.e1", "84e1": "84.e1",
                           "65e-1": "65.e1", "0": None, "12.5": None, "DI-2": None, "3 4": None}.items():
            with self.subTest(text=text):
                self.assertEqual(show(printed_form(text)), want)

    def test_labels(self):
        self.assertEqual(_LABEL.match("eTABLE 3.2 title").groups(), ("e", "TABLE", "3.2"))
        self.assertIsNone(_LABEL.match("see TABLE 3.2"))

    def test_only_soft_hyphens_close(self):
        self.assertEqual(prose([line("treat\xad", 0, 0), line("ment of high-", 0, 9), line("risk", 0, 18)]),
                         "treatment of high-risk")

    def test_value_coordinates_survive_passage_splits(self):
        from types import SimpleNamespace
        from tools.apex_corroborate import passages
        # One heading spans all three times. Blank fields include a trailing one.
        data = [(0, ["Table 1.1"]), (14, ["Dose (mg)"]), (28, ["Group", "Morning", "Noon", "Evening"]),
                (42, ["Amber", "", "5", "50"]), (50, ["", "", "daily"]),
                (64, ["Blue", "2", "3", ""]), (78, ["Green", "1", "", "4"])]
        cells = [line(word, x*100, y) for y, row in data for x, word in enumerate(row) if word]
        head = "Table 1.1\nDose (mg)\nGroup | Morning | Noon | Evening\n"
        expected = [head + row for row in ("Amber |  | 5 daily | 50", "Blue | 2 | 3 |", "Green | 1 |  | 4")]
        for order in (cells, cells[::-1]):
            meta = ("1", "Invented", "Shelf", "5", "table", "Table 1.1", None)
            tags = [(1, i, "table", meta, 0) for i in range(len(order))]
            actual = [r[3] for r in passages([SimpleNamespace(lines=order)], tags, most=25)]
            self.assertEqual(actual, expected)

    def test_an_empty_corner_above_the_row_names_shifts_no_value(self):
        # A wrapped cell sets the rows apart, so the column names are a row of their own.
        at = [("Table 1.3", 0, 0), ("Morning", 100, 24), ("Noon", 200, 24), ("Evening", 300, 24),
              ("Amber", 0, 48), ("5", 200, 48), ("50", 300, 48), ("daily", 200, 58),
              ("Blue", 0, 82), ("2", 100, 82), ("3", 200, 82), ("4", 300, 82)]
        self.assertEqual(table_rows([line(word, x, y) for word, x, y in at]),
                         ["Table 1.3", " | Morning | Noon | Evening", "Amber |  | 5 daily | 50", "Blue | 2 | 3 | 4"])

    def test_a_column_that_is_empty_in_every_row_is_kept(self):
        # Without a corner the column names stand on the title's line, and only they say that there is a last column.
        at = [("Table 1.5", 0, 0), ("Morning", 100, 24), ("Noon", 200, 24), ("Evening", 300, 24),
              ("Amber", 0, 48), ("5", 100, 48), ("Blue", 0, 72), ("2", 100, 72), ("3", 200, 72)]
        self.assertEqual(table_rows([line(word, x, y) for word, x, y in at]),
                         ["Table 1.5 | Morning | Noon | Evening", "Amber | 5 |  |", "Blue | 2 | 3 |"])
        # The same with the names in a row of their own.
        at = [("Table 1.6", 0, 0), ("Agent", 0, 24), ("Morning", 100, 24), ("Evening", 200, 24), ("Amber", 0, 48), ("5", 100, 48), ("Blue", 0, 72), ("2", 100, 72)]
        self.assertEqual(table_rows([line(word, x, y) for word, x, y in at]), ["Table 1.6", "Agent | Morning | Evening", "Amber | 5 |", "Blue | 2 |"])

    def test_centered_and_right_aligned_values_stay_under_their_heading(self):
        from tools.apex_structure import Line
        def at(word, left, width, y):
            return Line(word, (left, y, left + width, y + 8), True, "F", 8, "F", 8)
        # The review's own case: 5 and 50 start 20 points to the right of their headings in one row only.
        rows = [line(w, x, y) for w, x, y in (("Table 1.8", 0, 0), ("Group", 0, 24), ("Early", 100, 24), ("Late", 200, 24),
                                              ("Amber", 0, 48), ("5", 120, 48), ("50", 220, 48), ("Blue", 0, 72), ("6", 100, 72), ("60", 200, 72))]
        self.assertEqual(table_rows(rows), ["Table 1.8", "Group | Early | Late", "Amber | 5 | 50", "Blue | 6 | 60"])
        # Right-aligned, with a wide range that starts left of its heading, a blank, and a centered title.
        rows = [at("Table 1.9 Doses", 70, 120, 0), at("Group", 0, 25, 24), at("Early", 130, 25, 24), at("Late", 210, 20, 24),
                at("Amber", 0, 25, 48), at("5", 150, 5, 48), at("1000\u20132000", 180, 50, 48), at("Blue", 0, 20, 72), at("7", 225, 5, 72)]
        self.assertEqual(table_rows(rows), ["Table 1.9 Doses", "Group | Early | Late", "Amber | 5 | 1000\u20132000", "Blue |  | 7"])
        # Two columns that stand close are still two: their names are beside each other on one line.
        rows = [at("Table 1.10", 0, 45, 0), at("Group", 0, 25, 24), at("Early", 100, 30, 24), at("Late", 118, 30, 34),
                at("Dose", 100, 15, 48), at("Rate", 118, 15, 48), at("Amber", 0, 25, 72), at("5", 100, 5, 72), at("6", 118, 5, 72)]
        self.assertIn("Amber | 5 | 6", table_rows(rows))

    def test_a_row_of_values_under_names_on_the_title_line_is_not_repeated(self):
        from types import SimpleNamespace
        from tools.apex_corroborate import passages
        data = [["Table 1.7", "Morning", "Noon"], ["Amber", "5", "6"], ["Blue", "2", "3"], ["Green", "4", "9"], ["Violet", "7", "8"]]
        cells = [line(word, x*100, y*14) for y, row in enumerate(data) for x, word in enumerate(row)]
        meta = ("1", "Invented", "Shelf", "5", "table", "Table 1.7", None)
        tags = [(1, i, "table", meta, 0) for i in range(len(cells))]
        parts = [r[3] for r in passages([SimpleNamespace(lines=cells)], tags, most=25)]
        self.assertGreater(len(parts), 1)
        self.assertEqual(sum("Amber | 5 | 6" in part for part in parts), 1, parts)
        self.assertTrue(all(part.startswith("Table 1.7 | Morning | Noon\n") for part in parts), parts)

    def test_a_row_of_words_is_not_repeated_as_a_heading(self):
        from types import SimpleNamespace
        from tools.apex_corroborate import passages
        data = [["Table 1.4"], ["Treatment"], ["Amber", "daily"], ["Blue", "weekly"], ["Green", "monthly"]]
        cells = [line(word, x*100, y*14) for y, row in enumerate(data) for x, word in enumerate(row)]
        meta = ("1", "Invented", "Shelf", "5", "table", "Table 1.4", None)
        tags = [(1, i, "table", meta, 0) for i in range(len(cells))]
        parts = [r[3] for r in passages([SimpleNamespace(lines=cells)], tags, most=25)]
        self.assertEqual(sum("Amber | daily" in part for part in parts), 1, parts)

    def test_row_units_stay_with_their_values(self):
        data = [["Table 1.2"], ["Group", "Early", "Late", "Unit"],
                ["Amber", "", "50", "mcg"], ["Blue", "50", "", "mg"]]
        cells = [line(word, x*100, y*14) for y, row in enumerate(data) for x, word in enumerate(row) if word]
        self.assertEqual(table_rows(cells)[2:], ["Amber |  | 50 | mcg", "Blue | 50 |  | mg"])

    def test_wrapped_cells_stay_in_their_row(self):
        rows = table_rows([line("Table 1.1", 0, 0), line("Drug", 0, 14), line("Dose", 100, 14),
                           line("amber", 0, 28), line("three", 100, 28), line("daily", 100, 36),
                           line("violet", 0, 50), line("nine", 100, 50), line("weekly", 100, 58)])
        self.assertEqual(rows[-2:], ["amber | three daily", "violet | nine weekly"])


@unittest.skipUnless(HAS_PDF, "Install PyMuPDF to read the invented book")
class Book(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def book(self, name="book", **changes):
        import pymupdf
        path = self.root / f"{name}.pdf"
        make_book(path, **changes)
        with pymupdf.open(path) as doc:
            (self.root / f"{name}.md").write_text("\n\n".join(p.get_text() for p in doc), encoding="utf-8")
        return path, self.root / f"{name}.md"

    def maps(self, **changes):
        pages, toc = read_pdf(self.book(**changes)[0], workers=1)
        chapters = chapter_map(pages, toc, PROFILE)
        return chapters, page_map(pages, chapters, PROFILE)

    def run_build(self, pdf, md, out, **options):
        from tools import apex_corroborate, apex_structure
        real = (apex_corroborate.chapter_map, apex_corroborate.page_map, apex_corroborate.label_lines)
        apex_corroborate.chapter_map = lambda p, t: real[0](p, t, PROFILE)
        apex_corroborate.page_map = lambda p, c: real[1](p, c, PROFILE)
        apex_corroborate.label_lines = lambda p, t, c: real[2](p, t, c, PROFILE)
        try:
            return apex_corroborate.build(pdf, md, out, workers=1,
                                          **{"source": "Synthetic library", "edition": "1st", **options})
        finally:
            (apex_corroborate.chapter_map, apex_corroborate.page_map, apex_corroborate.label_lines) = real

    def test_printed_pages_come_from_the_page_not_the_label(self):
        chapters, rows = self.maps()
        self.assertEqual([c["verification_status"] for c in chapters], ["machine_corroborated"] * 2)
        self.assertEqual(chapters[0]["method"], ["bookmark", "opening_number", "opening_title", "contents_list"])
        self.assertEqual([r["printed_page"] for r in rows[2:]], ["1", "1.e1", "2", "3", "3.e1", "4"])
        self.assertEqual({r["verification_status"] for r in rows[2:]}, {"machine_corroborated"})
        self.assertEqual([r["pdf_label"] for r in rows[4:]], ["3", "4", "5", "6"])
        self.assertEqual({r["verification_status"] for r in rows[:2]}, {"unavailable"})

    def test_a_bookmark_cut_inside_a_word_takes_the_rest_from_the_page(self):
        import pymupdf
        path, _ = self.book()
        with pymupdf.open(path) as doc:
            doc.set_toc([[l, "1 Harbor Sig" if t == "1 Harbor Signals" else t, p] for l, t, p in doc.get_toc()])
            doc.save(self.root / "cut.pdf")
        pages, toc = read_pdf(self.root / "cut.pdf", workers=1)
        self.assertEqual([c["title"] for c in chapter_map(pages, toc, PROFILE)], ["Harbor Signals", "Copper Lanterns"])

    def test_conflicts_and_gaps_are_not_filled(self):
        _, rows = self.maps(wrong_number={5: "9"})
        self.assertEqual([r["verification_status"] for r in rows[3:6]], ["conflicting"] * 3)
        _, rows = self.maps(wrong_tab={5: 2})
        self.assertEqual((rows[4]["verification_status"], rows[4]["conflicts"]), ("conflicting", ["chapter_tab"]))
        _, rows = self.maps(no_number=5)
        self.assertEqual((rows[4]["printed_page"], rows[4]["verification_status"]), (None, "needs_review"))
        self.assertEqual(rows[4]["inferred_page"], "2")

    def test_exports_reader_and_exceptions(self):
        pdf, md = self.book()
        out = self.root / "out"
        audit, pages, annotated, starts = self.run_build(pdf, md, out)
        self.assertEqual({p.name for p in out.iterdir()}, {"page-map.json", "chapter-map.json",
                         "machine-corroborated.csv", "exceptions.csv", "citation-audit.json"})
        digest = audit["binding"]["markdown_sha256"]
        lines = md.read_text().split("\n")
        rows = read_annotations(out / "machine-corroborated.csv", digest, "machine_corroborated")
        at = {}
        for first, last, meta in rows:
            for n in range(first, last + 1):
                at[lines[n - 1].split(" ")[0]] = meta
        # Right column text belongs to the heading low in the left column, though it is drawn first.
        self.assertEqual(at["cc0"]["section"], "FIRST LIGHT")
        self.assertEqual(at["dd0"]["section"], "SECOND LIGHT")
        self.assertEqual((at["bb0"]["page"], at["bb0"]["page_label"]), (1, "1.e1"))
        self.assertEqual((at["amber"]["content_type"], at["amber"]["table_id"], at["amber"]["section"]),
                         ("table", "Table 1.1", "FIRST LIGHT"))
        self.assertEqual(at["ff0"]["chapter"], "2. Copper Lanterns")
        self.assertEqual({m["verification"] for m in at.values()}, {"machine_corroborated"})
        self.assertNotIn("invented", (out / "machine-corroborated.csv").read_text() + (out / "exceptions.csv").read_text()
                         + json.dumps(audit))
        from tools.apex_corroborate import passages
        found = list(passages(pages, annotated))
        table, = [text for _, meta, _, text in found if meta[4] == "table"] or [""]
        self.assertIn("amber | 3\nviolet | 9", table)

    def test_machine_rows_cannot_pass_as_confirmed(self):
        pdf, md = self.book()
        self.run_build(pdf, md, self.root / "out")
        with self.assertRaises(IndexProblem):
            read_ranges(self.root / "out/machine-corroborated.csv", md.read_text())

    def test_unmatched_heading_goes_to_the_exceptions(self):
        pdf, md = self.book(swap_heading=True)
        audit, *_ = self.run_build(pdf, md, self.root / "out")
        with (self.root / "out/exceptions.csv").open() as stream:
            rows = list(csv.DictReader(stream))
        self.assertTrue(rows and all("bookmark_not_seen" in r["reasons"] for r in rows if r["pdf_position"] == "6"))
        self.assertIn("6", {r["pdf_position"] for r in rows})

    def test_other_files_are_refused(self):
        pdf, md = self.book()
        out = self.root / "out"
        self.run_build(pdf, md, out)
        with self.assertRaises(IndexProblem):
            self.run_build(pdf, md, out, edition="2nd")
        changed = self.root / "changed.md"
        changed.write_text(md.read_text() + "\nmore")
        with self.assertRaises(IndexProblem):
            self.run_build(pdf, changed, self.root / "other")

    def test_repeated_rows_are_placed_by_their_order(self):
        from tools.apex_corroborate import locate_rows
        text = "one two\nsame\nthree\nsame\nfour"
        rows = [("c0", "one two\nsame"), ("c1", "same\nthree"), ("c2", "same"), ("c3", "four")]
        self.assertEqual(locate_rows(rows, text), {"c0": (1, 2), "c1": (2, 3), "c2": (4, 4), "c3": (5, 5)})
        self.assertIsNone(locate_rows([("c0", "four"), ("c1", "one two")], text))



class Printed(unittest.TestCase):
    """A symbol font names its signs by ordinary letters. The reader must get the sign."""
    PI, TEXT = "ABCDEF+MathematicalPi-One", "Frutiger"

    def line(self, *spans, under=()):
        return printed([(t, f, bool(r)) for t, f, r in [(*s, 0)[:3] for s in spans]], under)

    def test_signs_by_font(self):
        self.assertEqual(self.line(("at ", self.TEXT), ("$", self.PI), ("40% or ", self.TEXT), ("#", self.PI), ("5; ", self.TEXT),
                                   ("5", self.PI), ("3, ", self.TEXT), (",", self.PI), ("4, ", self.TEXT), (".", self.PI), ("6", self.TEXT)),
                         "at \u226540% or \u22645; =3, <4, >6")
        self.assertEqual(self.line(("$5 #1", self.TEXT)), "$5 #1")
        self.assertEqual(self.line(("h", "YorkChemistryPi2"), ("g", "YorkChemistryPi2"), ("b", self.PI), (",", "MathematicalPi-Three")),
                         "\u2191\u2193\u03b2~")
        self.assertEqual(self.line((">", "Symbol"), ("<", "Symbol")), "><")

    def test_references_go_and_exponents_stay(self):
        up = lambda t: (t, self.TEXT, 1)
        for before, raised, after, shown in [
                ("fell.", "12", " Then", "fell. Then"), ("amber", "3,4", " and", "amber and"), ("(low)", "7\u20139", ".", "(low)."),
                ("kg/m", "2", " or", "kg/m\u00b2 or"), ("10", "9", " cells", "10\u2079 cells"), ("with ", "18", "F", "with \u00b9\u2078F"),
                ("beats/min", "2", "", "beats/min\u00b2"), ("40", "a", "", "40\u1d43"),
                ("after MI", "12", " and", "after MI and"), ("in 1987", "4", ",", "in 1987,"), ("cm", "3", "", "cm\u00b3"),
                ("V", "2", "", "V\u00b2"), ("at 5", "18", "F", "at 5\u00b9\u2078F"), ("10", "6", "", "10\u2076")]:
            with self.subTest(before + raised):
                self.assertEqual(self.line((before, self.TEXT), up(raised), (after, self.TEXT)), shown)
        self.assertEqual(self.line(("Ca", self.TEXT), up("2"), ("1", self.PI, 1)), "Ca\u00b2\u207a")
        self.assertEqual(self.line(("fell.", self.TEXT), up("12"), up(","), up("14"), (" Then", self.TEXT)), "fell. Then")

    def test_a_ruled_comparator(self):
        self.assertEqual(self.line(("a >", self.TEXT), ("5, <", self.TEXT), under={2}), "a \u22655, <")

    def test_the_whole_way_from_a_pdf(self):
        import pymupdf
        from tools.apex_structure import _read
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "a.pdf"
            with pymupdf.open() as doc:
                page = doc.new_page()
                page.insert_text((50, 100), "amber > 5", fontsize=12)
                page.insert_text((50, 200), "amber > 6", fontsize=12)
                box = page.search_for(">")[0]
                page.draw_line((box.x0, 101.5), (box.x1, 101.5), width=.5)
                doc.save(path)
            line = [l for l in _read((str(path), 0, 1))[0].lines]
        self.assertEqual([(l.text, l.shown) for l in line], [("amber > 5", "amber \u2265 5"), ("amber > 6", "amber > 6")])
        self.assertEqual(prose(line), "amber \u2265 5 amber > 6")


if __name__ == "__main__":
    unittest.main()