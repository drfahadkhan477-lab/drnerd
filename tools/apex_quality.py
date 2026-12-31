"""Look through a finished index for text that extraction may have damaged. Prints counts only.

With --list it writes each suspect's printed page, kind and reason, without its words, for the owner to compare with
the book. It corrects nothing: a value is settled by reading the page, never by what would be likely.
"""
import argparse
from collections import Counter
import csv
import json
from pathlib import Path
import re

from .apex_chroma import IndexProblem
from .apex_claims import cells
from .apex_structure import names_on_title

_RAISED = "\u2070\u00b9\u00b2\u00b3\u2074-\u2079"
_ENDED = re.compile(rf"[.!?:;][)\]\"\u201d\u2019{_RAISED}\u1d2c-\u1dbf*\u2020\u2021]*\s*$")
_CONTROL = "".join(chr(n) for n in range(32) if chr(n) not in "\t\n\r")
_ANY = {
    "unknown_character": re.compile(f"[{_CONTROL}\ue000-\uf8ff\ufffd]"),
    # A price is "$40 million" or "$40,000". What is left can be a sign that was stored as a dollar.
    "dollar_before_value": re.compile(r"[$#]\s?\d[\d.,]*\s?(?:%|mm|cm|mg|kg|mL|ms|years?\b|days?\b|hours?\b|bpm)"),
    "reference_on_value": re.compile(rf"(?<![\d.,])(?!10[{_RAISED}])\d[\d.,]*[{_RAISED}]+(?![A-Za-z{_RAISED}\u207a\u207b])"),
    "flat_exponent": re.compile(r"\b[cm]?m[23]\b|\u00d7\s?10 \d{1,2}\b"),
    "divided_decimal": re.compile(r"\d \.\d|\d\. \d+\s?(?:mg|mm|cm|%|mL|kg)"),
    "letter_in_number": re.compile(r"\b\d+[lO]\d*\b|\b[lO]\d+[.,]\d+\b"),
    "open_range": re.compile(r"\d\s?\u2013\s?(?:%|mg|mm|cm|mL)"),
    "other_microgram": re.compile(r"\d\s?ug\b"),
}


def suspects(chunk):
    """The reasons to compare this passage with the page."""
    text = chunk.text
    found = [name for name, pattern in _ANY.items() if pattern.search(text)]
    if chunk.content_type == "text":
        if text.lstrip()[:1].islower():
            found.append("begins_inside_a_sentence")
        if not _ENDED.search(text):
            found.append("ends_inside_a_sentence")
        if re.match(r"\s*e?(?:FIG(?:URE)?\.?|TABLE)\s+\d+\.\d+", text):
            found.append("caption_as_prose")
    elif chunk.content_type == "table":
        lines = [line for line in text.split("\n") if line.strip()]
        rows = [cells(line) for line in lines]        # as the answer checks read them: outer pipes hold no cell
        top = 1 if lines and names_on_title(lines[0]) else 2
        body = [len(row) for row in rows[top:]]
        if any(len(row) > 1 and "" in row for row in rows[top:]):
            found.append("table_empty_cell")
        if chunk.table_id is None:
            found.append("table_without_number")
        if not body:
            found.append("table_without_rows")
        else:
            usual = Counter(body).most_common(1)[0][0]
            if sum(n != usual for n in body) > 0.3 * len(body):
                found.append("table_rows_differ_in_columns")
            if usual > 1 and len(rows[top - 1]) < 2:
                found.append("table_without_column_names")
    elif chunk.figure_id is None:
        found.append("figure_without_number")
    return found


def survey(chunks):
    rows = [(c, suspects(c)) for c in chunks]
    counts = Counter(reason for _, reasons in rows for reason in reasons)
    return rows, dict(passages=len(rows), clear=sum(not reasons for _, reasons in rows), reasons=dict(counts.most_common()))


def table_report(chunks):
    """A table can span passages. Count each named table once within its source and chapter."""
    tables = {}
    for chunk in chunks:
        if chunk.content_type == "table":
            key = (chunk.source, chunk.chapter, chunk.table_id or chunk.id)
            tables.setdefault(key, set()).update(suspects(chunk))
    reasons = Counter(reason for group in tables.values() for reason in sorted(group))
    return dict(tables=len(tables), suspect_tables=sum(map(bool, tables.values())), reasons=dict(reasons))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("index", type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--tables", action="store_true", help="Count suspect tables only, without identifiers or words")
    mode.add_argument("--list", type=Path, help="A new private CSV of pages and reasons")
    args = parser.parse_args()
    try:
        from .apex_api import load_index
        chunks = load_index(args.index, allow_machine=True).chunks
        if args.tables:
            print(json.dumps(table_report(chunks), sort_keys=True))
            return 0
        rows, report = survey(chunks)
        if args.list:
            with args.list.open("x", encoding="utf-8", newline="") as out:
                sheet = csv.writer(out)
                sheet.writerow(["page", "kind", "table_or_figure", "reasons", "id"])
                sheet.writerows([c.page_label or c.page, c.content_type, c.table_id or c.figure_id or "",
                                 " ".join(reasons), c.id] for c, reasons in rows if reasons)
        print(json.dumps(report, indent=1))
        return 0
    except IndexProblem as exc:
        message = "Cannot read the index" if args.tables else str(exc)
    except FileExistsError:
        message = "That list exists. Choose another name"
    except Exception:
        message = "Cannot read the index or write the list"
    print(json.dumps({"error": message}))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
