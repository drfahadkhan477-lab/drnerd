"""Confirm page-local citation groups against the owner's original edition."""
import argparse
from collections import defaultdict
import csv
import hashlib
import json
from pathlib import Path
import re
from tempfile import NamedTemporaryFile

from .apex_chroma import IndexProblem
from .apex_pages import read_template
from .apex_rag import page_fields
from .apex_recover import _COLUMNS, read_ranges


def read_candidates(path, spans):
    """Require a one-to-one join to disjoint, checksum-checked Markdown spans."""
    groups = []
    fields = ["first_line", "last_line", "pdf_position", "pdf_label_hint", "ranges"]
    try:
        with path.open(encoding="utf-8-sig", newline="") as stream:
            rows = csv.reader(stream, strict=True)
            if next(rows, None) != fields:
                raise ValueError
            for a, b, pos, hint, count in rows:
                values = [int(v) for v in (a, b, pos, hint or "1", count)]
                if min(values) < 1 or values[0] > values[1]:
                    raise ValueError
                groups.append((*values[:3], values[3] if hint else None, values[4]))
        groups.sort()
        if (not groups or [g[:2] for g in groups] != spans or
                any(a[1] >= b[0] for a, b in zip(groups, groups[1:]))):
            raise ValueError
    except (ValueError, csv.Error):
        raise IndexProblem("Invalid candidates or mismatched review groups") from None
    return groups


def pending(groups, ranges):
    done = {(a, b) for a, b, _ in ranges}
    if not done.issubset({g[:2] for g in groups}):
        raise IndexProblem("Progress does not match the original groups")
    pages = defaultdict(list)
    for group in groups:
        if group[:2] not in done:
            pages[group[2]].append(group)
    return sorted(pages.values(), key=lambda page: (-sum(g[4] for g in page), page[0][2]))


def _save(path, markdown, ranges, previous):
    """Revalidate a private temporary copy before replacing this session's progress."""
    digest = hashlib.sha256(markdown.encode()).hexdigest()
    tmp = NamedTemporaryFile("w", dir=path.parent, encoding="utf-8", newline="", delete=False)
    candidate = Path(tmp.name)
    try:
        with tmp:
            writer = csv.writer(tmp)
            writer.writerow(("markdown_sha256", *_COLUMNS))
            for first, last, meta in sorted(ranges, key=lambda row: row[0]):
                row = dict(meta, page=meta.get("page_label") or meta["page"])
                writer.writerow([digest, first, last, *(row[k] for k in _COLUMNS[2:])])
        result = read_ranges(candidate, markdown)
        if (path.read_bytes() if path.exists() else None) != previous:
            raise IndexProblem("Progress changed in another session. Restart review")
        content = candidate.read_bytes()
        candidate.replace(path)
        return result, content
    finally:
        candidate.unlink(missing_ok=True)


def _field(value):
    value = value.strip()
    if not value or value.startswith(("=", "+", "-", "@")) or not value.isprintable():
        raise ValueError
    return value


def review(folder, markdown, source, *, ask=input, emit=print):
    source = _field(source)
    spans = read_template(folder / "review.csv", markdown)
    groups = read_candidates(folder / "candidates.csv", spans)
    path = folder / "verified.csv"
    previous = path.read_bytes() if path.exists() else None
    ranges = read_ranges(path, markdown) if previous is not None else []
    if previous is not None and (not ranges or any(m["source"] != source for _, _, m in ranges)):
        raise IndexProblem("Use the original source name and review folder")
    pages = pending(groups, ranges)
    emit(f"Confirmed {len(ranges)} of {len(groups)} groups. Check every selected line in the original.")
    for page in pages:
        while page:
            emit(f"PDF position {page[0][2]} (navigation only)")
            for i, (a, b, _, hint, count) in enumerate(page, 1):
                emit(f"{i}. Markdown lines {a}-{b}, ranges {count}, unverified label {hint or '?'}")
            selection = ask("Group numbers with identical citations, e.g. 1,3 or skip or quit > ").strip()
            if selection == "quit":
                return len(ranges)
            if selection == "skip":
                break
            try:
                ids = {int(v) for v in selection.split(",")}
                if min(ids) < 1 or max(ids) > len(page):
                    raise ValueError
                chapter = _field(ask("Verified chapter > "))
                section = _field(ask("Verified section > "))
                number = ask("Verified printed page, e.g. 530 or 530.e3 > ").strip()
                number, page_label = page_fields(number)
                kind = ask("Content type (text, table, figure) > ").strip()
                if kind not in ("text", "table", "figure"):
                    raise ValueError
                label = ask("Identifier if available > ").strip() if kind != "text" else ""
                if label:
                    label = _field(label)
            except ValueError:
                emit("Invalid selection or citation. Nothing saved for this entry.")
                continue
            if ask("Checked every selected range on that printed page? Type confirm > ") != "confirm":
                continue
            meta = dict(source=source, chapter=chapter, section=section, page=number, page_label=page_label,
                        content_type=kind, table_id=label if kind == "table" else None,
                        figure_id=label if kind == "figure" else None)
            additions = [(a, b, meta) for i, (a, b, *_) in enumerate(page, 1) if i in ids]
            ranges, previous = _save(path, markdown, ranges + additions, previous)
            page = [g for i, g in enumerate(page, 1) if i not in ids]
            emit(f"Saved {len(ranges)} confirmed groups.")
    return len(ranges)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("markdown", type=Path)
    parser.add_argument("folder", type=Path, help="Folder with candidates.csv and original blank review.csv")
    parser.add_argument("--source", required=True, help="Short public citation name, never a file path")
    args = parser.parse_args()
    try:
        total = review(args.folder, args.markdown.read_text(encoding="utf-8-sig"), args.source)
        print(json.dumps({"confirmed_groups": total}))
        return 0
    except (KeyboardInterrupt, EOFError):
        print("Review stopped. Earlier confirmations remain saved.")
        return 0
    except IndexProblem as exc:
        message = str(exc)
    except (OSError, ValueError, csv.Error):
        message = "Check the review inputs and folder permissions"
    print(json.dumps({"error": message}))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
