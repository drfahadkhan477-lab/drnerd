"""What tools/apex_fill.py puts back, on invented pages."""
import unittest

from tools.apex_corroborate import annotate, passages
from tools.apex_fill import fill
from tools.apex_structure import Line, Page, _LABEL

TEXT, CELL, HEAD, ART = ("CheltenhamStd-Light", 8.5), ("FrutigerLTStd-Light", 7.5), ("FrutigerLTStd-BoldCn", 8.0), ("Helvetica", 8.0)
LONG = "The invented lantern keeps an amber light in the quiet harbor all night"


def line(text, x, y, font=TEXT, wide=None, upright=True):
    box = (x, y, x + (wide or 6 * len(text)), y + 9)
    if not upright:                                      # set sideways, read from the foot of the page to its head
        box = (y, 780 - x - (wide or 6 * len(text)), y + 9, 780 - x)
    return Line(text, box, upright, *font, *font, text)


def run(lines, labels, *, status="machine_corroborated"):
    """labels: (kind, name, section, doubts) for each line."""
    page = Page(1, "1", 600, 780, True, "x", lines)
    rows = [dict(verification_status=status, printed_page="7", chapter_number=1, chapter_title="Harbor Signals")]
    noted = annotate([page], rows, [], [labels], set())
    pages, noted, art = fill([page], rows, noted)
    return [(m[1], m[4], m[5] or m[6], text) for _, m, _, text in passages(pages, noted, art=art)]


prose = lambda section="FIRST LIGHT", *doubts: ("text", None, section, doubts)
OTHER = ("other", None, None, ())


class Fill(unittest.TestCase):
    def test_text_with_an_unsure_heading_is_cited_by_its_chapter(self):
        found = run([line(LONG, 40, 100)], [prose("SECOND LIGHT", "bookmark_not_seen")])
        self.assertEqual(found, [("1. Harbor Signals", "text", None, LONG)])
        self.assertEqual(run([line(LONG, 40, 100)], [prose("REFERENCES")])[0][0], "1. Harbor Signals")

    def test_an_unsure_page_or_chapter_stays_out(self):
        self.assertEqual(run([line(LONG, 40, 100)], [prose()], status="conflicting"), [])
        cells = [line("amber lanterns are kept lit all the night long", 40, 150, CELL), line("violet lanterns are not", 40, 170, CELL)]
        self.assertEqual(len(run(cells, [OTHER] * 2)), 1)
        self.assertEqual(run(cells, [OTHER] * 2, status="conflicting"), [])
        self.assertEqual(run([line(LONG, 40, 100)], [prose("FIRST LIGHT", "outside_chapters")]), [])

    def test_a_table_without_a_number_keeps_its_rows(self):
        lines = [line(LONG, 40, 100), line("SIGN", 40, 130, HEAD), line("ADVICE", 200, 130, HEAD)]
        for i, name in enumerate(("amber", "violet", "copper")):
            lines += [line(name, 40, 150 + 20 * i, CELL), line(f"keep the {name} lantern lit", 200, 150 + 20 * i, CELL)]
        lines.append(line(LONG, 40, 240))
        found = run(lines, [prose()] * 3 + [OTHER] * 6 + [prose()])
        table, = [f for f in found if f[1] == "table"]
        self.assertEqual(table[0::2], ("FIRST LIGHT", None))
        self.assertIn("SIGN | ADVICE", table[3])
        self.assertIn("violet | keep the violet lantern lit", table[3])
        self.assertEqual([f[3] for f in found if f[1] == "text"], [LONG + " " + LONG])

    def test_its_section_is_named_only_where_the_page_has_one(self):
        lines = [line(LONG, 40, 100), line(LONG, 40, 120), line("amber lanterns are kept lit all the night long", 40, 150, CELL),
                 line("violet lanterns are not", 40, 170, CELL)]
        found = run(lines, [prose(), prose("SECOND LIGHT"), OTHER, OTHER])
        self.assertEqual([f[0] for f in found if f[1] == "table"], ["1. Harbor Signals"])
        found = run(lines, [prose("REFERENCES")] * 2 + [OTHER] * 2)
        self.assertEqual({f[0] for f in found}, {"1. Harbor Signals"})

    def test_a_small_box_of_grades_stays_with_its_advice(self):
        lines = [line(LONG, 40, 100), line("ACC 2021", 60, 120, HEAD, 40), line("ESC 2022", 160, 120, HEAD, 40)]
        lines += [line(t, x, 130, HEAD, 14) for t, x in (("COR", 50), ("LOE", 100), ("COR", 150), ("LOE", 200))]
        lines += [line(t, x, 142, CELL, 6) for t, x in (("IIa", 53), ("B", 103), ("I", 154), ("A", 204))]
        found = run(lines, [prose()] * 7 + [OTHER] * 4)
        self.assertEqual(found, [("FIRST LIGHT", "text", None,
                                  LONG + " [ACC 2021: COR IIa, LOE B; ESC 2022: COR I, LOE A]")])

    def test_the_words_in_a_flowchart_follow_its_caption(self):
        lines = [line("Is the lantern lit?", 60, 100, ART), line("Trim the wick", 60, 140, ART), line("40", 60, 160, ART),
                 line("FIG. 1.1 " + LONG, 40, 200), line("Another harbor", 330, 100, ART),
                 line("FIG. 1.2 " + LONG, 320, 200)]
        for l in lines[3], lines[5]:
            l.box = (l.box[0], 200, l.box[0] + 200, 209)
        figure = lambda n: ("figure", f"Figure 1.{n}", "FIRST LIGHT", ())
        found = run(lines, [OTHER] * 3 + [figure(1), OTHER, figure(2)])
        self.assertEqual(found[0][3], f"FIG. 1.1 {LONG}\nIn the figure: Is the lantern lit?; Trim the wick")
        self.assertEqual(found[1][3], f"FIG. 1.2 {LONG}")         # two words say too little

    def test_a_table_set_sideways_is_read(self):
        lines = [line("TABLE 1.2", 40, 60, ("FrutigerLTStd-BoldCn", 10.0), upright=False),
                 line("Lantern care", 120, 60, ("FrutigerLTStd-Bold", 8.5), upright=False)]
        for i in range(6):
            lines += [line(f"amber {'abcdef'[i]}", 40, 90 + 20 * i, CELL, upright=False),
                      line(f"trim the wick {'abcdef'[i]}", 200, 90 + 20 * i, CELL, upright=False)]
        (section, kind, name, text), = run(lines, [("sideways", None, None, ())] * len(lines))
        self.assertEqual((section, kind, name), ("1. Harbor Signals", "table", "Table 1.2"))
        self.assertIn("amber c | trim the wick c\namber d | trim the wick d", text)

    def test_a_sideways_table_keeps_its_shortest_cells(self):
        lines = [line("TABLE 1.2", 40, 60, ("FrutigerLTStd-BoldCn", 10.0), upright=False),
                 line("Lantern care", 120, 60, ("FrutigerLTStd-Bold", 8.5), upright=False)]
        for i in range(6):                                   # one, two and three figures: wider than tall, square, and tall
            lines += [line(f"amber {'abcdef'[i]}", 40, 90 + 20 * i, CELL, upright=False),
                      line(str(i + 1), 200, 90 + 20 * i, CELL, upright=False),
                      line(f"{i + 1}0", 300, 90 + 20 * i, CELL, upright=False),
                      line(f"{i + 1}00", 400, 90 + 20 * i, CELL, upright=False)]
        (_, kind, name, text), = run(lines, [("sideways", None, None, ())] * len(lines))
        self.assertEqual((kind, name), ("table", "Table 1.2"))
        for i in range(6):
            self.assertIn(f"amber {'abcdef'[i]} | {i + 1} | {i + 1}0 | {i + 1}00", text.split("\n"))

    def test_caption_forms(self):
        self.assertEqual([bool(_LABEL.match(t)) for t in ("FIG 3.2 x", "eTable 3A.2 x", "FIG. 3.2", "Tablet 3.2")],
                         [True, True, True, False])


if __name__ == "__main__":
    unittest.main()
