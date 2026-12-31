"""Invented passages, each with one fault of extraction, and the same without it."""
from dataclasses import replace
import unittest

from test_apex_rag import fixtures
from tools.apex_quality import suspects, survey


class Quality(unittest.TestCase):
    def test_counts_tables_once_without_text(self):
        from tools.apex_quality import table_report
        text, table, _ = fixtures()
        bad = replace(table, text="Table 1.1\nGroup | Early | Late\nAmber | | 5\nBlue | 10")
        good = replace(table, table_id="Table 1.2", text="Table 1.2\nGroup | Late\nGreen | 10")
        self.assertEqual(table_report([bad, bad, good, text]), {
            "tables": 2, "suspect_tables": 1,
            "reasons": {"table_empty_cell": 1, "table_rows_differ_in_columns": 1}})

    def test_the_first_row_under_names_on_the_title_line_is_looked_at(self):
        table = fixtures()[1]
        rows = lambda *lines: suspects(replace(table, text="\n".join(lines)))
        top = "Table 1.5 | Morning | Noon | Evening"
        self.assertEqual(rows(top, "Amber | 5 |  |", "Blue | 2 | 3 | 4"), ["table_empty_cell"])
        self.assertEqual(rows(top, "Amber | 5 | 6 | 7", "Blue | 2 | 3 | 4"), [])
        self.assertEqual(rows(top, "Amber | 5 | 6 | 7"), [])
        # A title of two parts names no column, and the heading under it can have an empty corner.
        self.assertEqual(rows("Table 1.5 | Doses", " | Morning | Noon", "Amber | 5 | 6"), [])

    def test_outer_pipes_hold_no_cell(self):
        table = fixtures()[1]
        rows = lambda *lines: suspects(replace(table, text="\n".join(lines)))
        top = ("Table 1.5", "| Agent | Early | Late |")
        self.assertEqual(rows(*top, "| Amber | 5 | 6 |", "| Blue | 2 | 3 |"), [])
        self.assertEqual(rows(*top, "| Amber | 5 | 6 |", "Blue | 2 | 3"), [])
        self.assertEqual(rows(*top, "| Amber | 5 |  |", "| Blue | 2 | 3 |"), ["table_empty_cell"])
        self.assertEqual(rows("Table 1.5", "| Agent |", "| Amber | 5 |"), ["table_without_column_names"])

    def test_each_fault_is_named_and_its_clean_twin_is_not(self):
        text, table, figure = fixtures()
        for reason, bad, good in [
                ("unknown_character", "Amber \ue024 four.", "Amber \u2265 four."),
                ("dollar_before_value", "Amber at $40% here.", "Amber cost $40 million."),
                ("reference_on_value", "In 40\u00b9\u00b2 amber cases.", "Amber 10\u2076 cells, 5 \u00b9\u2078F and 3 cm\u00b2."),
                ("flat_exponent", "Amber of 3 cm2 here.", "Amber of 3 cm\u00b2 here."),
                ("divided_decimal", "Amber 0 .5 mg.", "Amber 0.5 mg."),
                ("letter_in_number", "Amber 1O mg.", "Amber 10 mg."),
                ("open_range", "Amber 5\u2013 mg.", "Amber 5\u201310 mg, a 5-mg dose and \u00d7 100."),
                ("begins_inside_a_sentence", "amber follows.", "Amber follows."),
                ("ends_inside_a_sentence", "Amber follows the", "Amber follows it (red)."),
                ("caption_as_prose", "FIGURE 1.2 Amber drawn.", "Figure it out: amber.")]:
            with self.subTest(reason):
                self.assertEqual(suspects(replace(text, text=bad)), [reason])
                self.assertEqual(suspects(replace(text, text=good)), [])
        rows = lambda *lines: suspects(replace(table, text="\n".join(lines)))
        self.assertEqual(rows("T", "a | b", "1 | 2", "3 | 4"), [])
        self.assertEqual(rows("T", "a", "1 | 2"), ["table_without_column_names"])
        self.assertEqual(rows("T", "a | b", "1 | 2", "3"), ["table_rows_differ_in_columns"])
        self.assertEqual(rows("T", "a | b"), ["table_without_rows"])
        self.assertEqual(suspects(replace(table, table_id=None, text="T\na | b\n1 | 2")), ["table_without_number"])
        self.assertEqual(suspects(replace(figure, figure_id=None)), ["figure_without_number"])
        self.assertEqual(survey([text, replace(text, id="z", text="amber.")])[1],
                         {"passages": 2, "clear": 1, "reasons": {"begins_inside_a_sentence": 1}})


if __name__ == "__main__":
    unittest.main()
