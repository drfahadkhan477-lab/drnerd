"""Recover citations for a local textbook from what its publisher printed on each page.

Reads the owner's PDF and the Markdown made from it. Writes private CSV and JSON files
that hold locations and headings, never passages. Nothing here is an owner's confirmation.
"""
import argparse
from bisect import bisect_right
from collections import Counter
import csv
import hashlib
import io
import json
import os
from pathlib import Path
import re
from tempfile import NamedTemporaryFile

from . import apex_claims
from .apex_chroma import IndexProblem, open_snapshot
from .apex_rag import page_fields
from .apex_recover import _COLUMNS, _KEYS, _rows, read_annotations
from .apex_structure import (chapter_map, label_lines, names_on_title, page_map, prose, read_pdf, table_rows, words)

EVIDENCE = ("text", "table", "figure")


def _digest(path):
    value = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1 << 20), b""):
            value.update(block)
    return value.hexdigest()


def write_atomic(path, content):
    """A reader sees the old file or the whole new one."""
    with NamedTemporaryFile("w", dir=path.parent, encoding="utf-8", newline="", delete=False) as tmp:
        tmp.write(content)
        tmp.flush()
        os.fsync(tmp.fileno())
    os.replace(tmp.name, path)


def locate_pages(pages, markdown):
    """First Markdown line of each PDF page. Every page must hold the same words."""
    lines, first, starts, unequal = markdown.split("\n"), 1, [], []
    for page in pages:
        count = page.text.count("\n")
        starts.append(first)
        if words(" ".join(lines[first - 1:first - 1 + count])) != words(page.text):
            unequal.append(page.position)
        elif len(page.lines) != count or any(
                words(a.text) != words(b) for a, b in zip(page.lines, lines[first - 1:])):
            unequal.append(page.position)
        first += count + 2                       # page texts were joined by an empty line
    if first - 2 != len(lines):
        raise IndexProblem("Markdown was not made from this PDF by this PyMuPDF version")
    if len(unequal) > len(pages) / 100:
        raise IndexProblem("Markdown pages do not match this PDF")
    return starts, unequal


def annotate(pages, rows, chapters, labels, unequal):
    """Per line, either a citation or the reason there is none."""
    result = []
    for page, row, kinds in zip(pages, rows, labels):
        for number, (kind, ident, section, doubts) in enumerate(kinds):
            if not page.lines[number].text.strip():
                result.append((page.position, number, "blank", None, ()))
                continue
            if kind not in EVIDENCE:
                result.append((page.position, number, kind, None, ()))
                continue
            reasons = list(doubts)
            if page.position in unequal:
                reasons.append("text_layer_differs")
            if row["verification_status"] != "machine_corroborated" and "outside_chapters" not in doubts:
                reasons.append("page_" + row["verification_status"])
            if not section and not reasons:
                reasons.append("no_section")
            meta = None
            if not reasons:
                number_, label = page_fields(row["printed_page"])
                meta = (f"{row['chapter_number']}. {row['chapter_title']}", section, number_, label, kind,
                        ident if kind == "table" else None, ident if kind == "figure" else None)
            result.append((page.position, number, kind, meta, tuple(sorted(set(reasons)))))
    return result


def runs(annotated, starts):
    """Neighbouring lines with one kind and one citation. Never across a page."""
    result = []
    for position, number, kind, meta, reasons in annotated:
        if kind == "blank":
            continue
        line = starts[position - 1] + number
        last = result[-1] if result else None
        if last and last[2:] == [position, kind, meta, reasons]:
            last[1] = line
        else:
            result.append([line, line, position, kind, meta, reasons])
    return result


def corroborated_csv(ranges, digest, source):
    stream = io.StringIO()
    writer = csv.writer(stream)
    writer.writerow((_KEYS["machine_corroborated"], *_COLUMNS))
    for first, last, _, kind, meta, _ in ranges:
        if meta:
            chapter, section, page, label, kind, table, figure = meta
            writer.writerow([digest, first, last, source, chapter, section, label or page, kind,
                             table or "", figure or ""])
    return stream.getvalue()


def exceptions_csv(ranges, rows, size):
    """Only what a person could settle. Locations and reasons, no text."""
    stream = io.StringIO()
    writer = csv.writer(stream)
    writer.writerow(("first_line", "last_line", "pdf_position", "printed_page", "chapter",
                     "content_type", "characters", "reasons"))
    counts, merged = Counter(), []
    for first, last, position, kind, meta, reasons in ranges:
        if meta or kind not in EVIDENCE or "outside_chapters" in reasons:
            continue
        if merged and merged[-1][2:] == [position, kind, reasons] and kind != "text":
            merged[-1][1] = last
        else:
            merged.append([first, last, position, kind, reasons])
    for first, last, position, kind, reasons in merged:
        row = rows[position - 1]
        counts.update(reasons)
        writer.writerow((first, last, position, row["printed_page"] or "", row["chapter_number"] or "",
                         kind, size(first, last), " ".join(reasons)))
    return stream.getvalue(), dict(rows=len(merged), positions=len({m[2] for m in merged}), reasons=counts)


def locate_rows(documents, markdown):
    """Place an archive's rows by their order as well as their words.

    A passage printed twice has two matches. Rows were cut from the Markdown in
    sequence, so the match after the previous row's start is the row's own.
    """
    offsets = [0]
    for line in markdown.split("\n"):
        offsets.append(offsets[-1] + len(line) + 1)
    spans, position = {}, 0
    for key, text in documents:
        at = markdown.find(text, position)
        if at < 0:
            return None
        spans[key] = (bisect_right(offsets, at), bisect_right(offsets, at + len(text) - 1))
        position = at + 1
    return spans


def _order(key):
    numbers = re.findall(r"\d+", key)
    return int(numbers[-1]) if numbers else -1


def place_archive(archive, collection, markdown, annotated, starts, candidates=None, ranges=None):
    """Report where every original row lies. Rows of mixed content must be split."""
    with open_snapshot(archive, collection) as snapshot:
        documents = [(k, d) for k, d in _rows(snapshot, ["documents"])]
    documents.sort(key=lambda row: _order(row[0]))
    spans = locate_rows(documents, markdown)
    if spans is None:
        raise IndexProblem("Archive rows are not consecutive passages of this Markdown")
    lines = {}
    for position, number, kind, meta, reasons in annotated:
        lines[starts[position - 1] + number] = (position, kind, meta, reasons)
    placed, report = {}, Counter(rows=len(documents))
    for key, (first, last) in spans.items():
        inside = [lines[n] for n in range(first, last + 1) if n in lines and lines[n][1] != "blank"]
        metas = {(p, k, m) for p, k, m, _ in inside}
        if len({p for p, *_ in inside}) > 1:
            report["crossing_pages"] += 1
        if len(metas) == 1 and next(iter(metas))[2]:
            placed[key] = (first, last, next(iter(metas))[2])
            report["whole_row_corroborated"] += 1
        elif any(m for _, _, m, _ in inside):
            report["split_needed"] += 1
        else:
            report["no_citable_line"] += 1
    return spans, placed, dict(report)


def audit_hints(candidates, rows):
    """Compare the old PDF label hints with the pages really printed there."""
    counts = Counter()
    with candidates.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            target = rows[int(row["pdf_position"]) - 1]
            printed = target["printed_page"]
            counts["groups"] += 1
            if not row["pdf_label_hint"]:
                counts["without_hint"] += 1
                counts["without_hint_now_paged"] += printed is not None
            elif printed is None:
                counts["hint_on_unpaged_position"] += 1
            else:
                counts["hint_right" if printed == row["pdf_label_hint"] else "hint_wrong"] += 1
    return dict(counts)


def _pack(sentences, target, most):
    chunk = ""
    for sentence in sentences:
        if chunk and (len(chunk) >= target or len(chunk) + len(sentence) > most):
            yield chunk
            chunk = ""
        chunk += (" " if chunk else "") + sentence
    if chunk:
        yield chunk


def passages(pages, annotated, *, art=None, target=700, most=1200):
    """Cut citable passages. One page, one section and one kind each.

    Yields (id, meta, position, text). Tables become one line per row under their title. art holds the words drawn
    inside a figure, by (position, figure), which follow its caption (apex_fill).
    """
    groups, art = {}, dict(art or {})
    for position, number, kind, meta, run in annotated:
        if meta:
            groups.setdefault((position, meta, run), []).append(pages[position - 1].lines[number])
    counters = Counter()
    for (position, meta, _), lines in groups.items():
        kind = meta[4]
        if kind == "table":
            rows = table_rows(lines)
            # A spanning unit label can precede the column names. Keep both
            # on every split, without copying a numeric data row as a header.
            start = 1 if len(rows) > 1 and names_on_title(rows[0]) and re.search(r"\d", rows[1]) else 2
            # Only a label that names a unit: a lone column name above rows of words would repeat a data row.
            if (len(rows) >= 4 and "|" not in rows[1] and "|" in rows[2]
                    and apex_claims._HEADING.search(rows[1]) and not re.search(r"\d", rows[1] + rows[2])):
                start = 3
            head, body = rows[:start], rows[start:]
            title = "\n".join(head)
            parts, part = [], []
            for row in body or [""]:
                if part and len(title) + sum(map(len, part)) + len(row) > most * 2:
                    parts.append(part)
                    part = []
                part.append(row)
            texts = ["\n".join([title, *p]).strip() for p in parts + [part]]
        else:
            middle = pages[position - 1].width / 2
            if kind == "text":
                lines = sorted(lines, key=lambda l: (l.box[0] >= middle - 10, l.box[1], l.box[0]))
            text = prose(lines)
            sentences = re.split(r"(?<=[.!?])\s+(?=[A-Z(])", text)
            texts = list(_pack(sentences, target, most))
            if len(texts) > 1 and len(texts[-1]) < 200:
                texts[-2:] = [" ".join(texts[-2:])]
            drawn = art.pop((position, meta[6]), None)
            if drawn and texts:
                texts[-1] += f"\nIn the figure: {drawn}"
        for text in texts:
            if len(words(text)) < 40 and (kind != "table" or "\n" not in text):
                counters["fragments"] += 1
                continue
            counters[position] += 1
            yield f"p{position}-{counters[position]}", meta, position, text


def build(pdf, markdown, output, *, source, edition, archive=None, collection=None, candidates=None,
          workers=4):
    """Run every stage, or reuse a finished run that is bound to the same files."""
    output.mkdir(mode=0o700, parents=True, exist_ok=True)
    text = markdown.read_text(encoding="utf-8-sig")
    binding = dict(source=source, edition=edition, pdf_sha256=_digest(pdf),
                   markdown_sha256=hashlib.sha256(text.encode()).hexdigest())
    previous = output / "page-map.json"
    if previous.exists():
        old = json.loads(previous.read_text())["binding"]
        if old != binding:
            raise IndexProblem("Output folder belongs to another edition. Choose a new folder")
    pages, toc = read_pdf(pdf, workers=workers)
    starts, unequal = locate_pages(pages, text)
    chapters = chapter_map(pages, toc)
    if not chapters:
        raise IndexProblem("No numbered chapter bookmarks")
    rows = page_map(pages, chapters)
    labels, seen = label_lines(pages, toc, chapters)
    annotated = annotate(pages, rows, chapters, labels, set(unequal))
    ranges = runs(annotated, starts)
    lengths = text.split("\n")
    table = corroborated_csv(ranges, binding["markdown_sha256"], f"{source}, {edition}")
    exceptions, unresolved = exceptions_csv(
        ranges, rows, lambda a, b: sum(map(len, lengths[a - 1:b])))
    characters = Counter()
    for position, number, kind, meta, reasons in annotated:
        name = kind if kind not in EVIDENCE else (
            kind + ("_corroborated" if meta else "_outside_chapters" if "outside_chapters" in reasons
                    else "_unresolved"))
        characters[name] += len(pages[position - 1].lines[number].text)
    numbered = [r for r in rows if r["printed_page"]]
    audit = dict(
        binding=binding, pdf_positions=len(rows), bookmarks=seen, characters=characters,
        page_status=Counter(r["verification_status"] for r in rows),
        chapter_status=Counter(c["verification_status"] for c in chapters),
        printed_pages=dict(read=len(numbered), electronic=sum(".e" in r["printed_page"] for r in numbered),
                           label_agrees=sum(r["printed_page"] == r["pdf_label"] for r in numbered)),
        corroborated_ranges=sum(bool(r[4]) for r in ranges), exceptions=unresolved,
        text_layer_differs=unequal, owner_confirmed_ranges=0)
    if candidates:
        audit["old_label_hints"] = audit_hints(candidates, rows)
    if archive:
        _, _, audit["archive"] = place_archive(archive, collection, text, annotated, starts)
    write_atomic(output / "page-map.json", json.dumps(dict(binding=binding, pages=rows)))
    write_atomic(output / "chapter-map.json", json.dumps(dict(binding=binding, chapters=chapters)))
    write_atomic(output / "machine-corroborated.csv", table)
    write_atomic(output / "exceptions.csv", exceptions)
    checked = read_annotations(output / "machine-corroborated.csv", binding["markdown_sha256"],
                               "machine_corroborated")
    if len(checked) != audit["corroborated_ranges"]:
        raise IndexProblem("An exported row failed the citation reader")
    write_atomic(output / "citation-audit.json", json.dumps(audit, indent=1))
    return audit, pages, annotated, starts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    parser.add_argument("markdown", type=Path)
    parser.add_argument("output", type=Path, help="Private folder outside the repository")
    parser.add_argument("--source", required=True, help="Book title used in citations")
    parser.add_argument("--edition", required=True)
    parser.add_argument("--archive", type=Path, help="Converted Apex ZIP, to place its rows")
    parser.add_argument("--collection")
    parser.add_argument("--candidates", type=Path, help="Old candidates.csv, to check its label hints")
    parser.add_argument("--workers", type=int, default=4)
    args = vars(parser.parse_args())
    try:
        audit, *_ = build(args.pop("pdf"), args.pop("markdown"), args.pop("output"), **args)
        del audit["binding"]
        print(json.dumps(audit))
        return 0
    except IndexProblem as exc:
        message = str(exc)
    except ImportError:
        message = "Install PyMuPDF locally"
    except Exception:
        message = "Check local files, PDF readability and output permissions"
    print(json.dumps({"error": message}))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
