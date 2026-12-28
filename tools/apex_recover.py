"""Align a trusted single-source Chroma ZIP to owner-local Markdown."""
import argparse
from bisect import bisect_right
import csv
import hashlib
import json
from pathlib import Path
import re

from .apex_chroma import IndexProblem, _batches, open_snapshot
from .apex_rag import MAX_CONTEXT_CHARS, Chunk, HybridIndex, page_fields


_COLUMNS = ("first_line", "last_line", "source", "chapter", "section",
            "page", "content_type", "table_id", "figure_id")
# A different first heading keeps a machine's rows out of --reviewed and the worksheet's import.
_KEYS = {"owner_confirmed": "markdown_sha256",
         "machine_corroborated": "machine_corroborated_markdown_sha256"}


def _rows(collection, fields):
    for batch, size in _batches(collection, 256, fields):
        if batch.get("ids") is None or len(batch["ids"]) != size:
            raise IndexProblem("Incomplete collection batch")
        yield from zip(batch["ids"], *(batch[field] for field in fields))


def _normalize(text):
    return " ".join(text.split())


def _locations(markdown, documents):
    # Preserve line numbers even across blank lines and wrapped paragraphs.
    lines, starts, numbers = [], [], []
    offset = 0
    for number, raw in enumerate(markdown.split("\n"), 1):
        line = _normalize(raw)
        if line:
            lines.append(line)
            starts.append(offset)
            numbers.append(number)
            offset += len(line) + 1
    text = " ".join(lines)
    # Scan the book once per prefix size. Verify every candidate against the
    # entire passage and retain at most two positions to detect ambiguity.
    found = {}
    for width in (24, 1):
        prefixes = {}
        for doc in set(documents):
            if doc and (len(doc) >= 24) == (width == 24):
                prefixes.setdefault(doc[:width], set()).add(doc)
        if not prefixes:
            continue
        for pos in range(len(text) - width + 1):
            key = text[pos:pos + width]
            if key not in prefixes:
                continue
            completed = []
            for doc in prefixes[key]:
                if text.startswith(doc, pos):
                    if doc in found:
                        found[doc] = None
                        completed.append(doc)
                    else:
                        found[doc] = (numbers[bisect_right(starts, pos) - 1],
                                      numbers[bisect_right(starts, pos + len(doc) - 1) - 1])
            prefixes[key].difference_update(completed)
            if not prefixes[key]:
                del prefixes[key]
                if not prefixes:
                    break
    return found


def align(collection, markdown):
    """Return unique matches and aggregate coverage. No citation inference."""
    documents, sources = {}, set()
    for key, doc, meta in _rows(collection, ["documents", "metadatas"]):
        source = (meta or {}).get("source")
        if not isinstance(source, str) or not source.strip():
            raise IndexProblem("Missing source")
        sources.add(source)
        if len(sources) != 1:
            raise IndexProblem("Expected a single source")
        if key in documents or not isinstance(key, str) or not key.strip():
            raise IndexProblem("Invalid or duplicate IDs")
        documents[key] = _normalize(doc) if isinstance(doc, str) else ""
    found = _locations(markdown, documents.values())
    spans = {key: found[doc] for key, doc in documents.items() if found.get(doc)}
    unmatched = sum(doc not in found for doc in documents.values())
    pages = re.findall(r"(?im)^[ \t]*(?:<!--\s*|#{1,6} +|\[)?page[ :]+[0-9]+[ \t]*(?:-->|\])?[ \t]*$", markdown)
    chapters = re.findall(r"(?im)^#{1,6}[ \t]+chapter[ \t]+[0-9]+\b", markdown)
    return spans, {"rows": len(documents), "unique": len(spans), "unmatched": unmatched,
                   "ambiguous": len(documents) - unmatched - len(spans),
                   "page_markers": len(pages), "chapter_headings": len(chapters)}


def write_template(path, spans, markdown):
    """No text, IDs or source values. Never overwrite a previous review."""
    with path.open("x", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream)
        digest = hashlib.sha256(markdown.encode()).hexdigest()
        writer.writerow(("markdown_sha256", *_COLUMNS))
        for bounds in sorted(set(spans.values())):
            writer.writerow([digest, *bounds, *([""] * (len(_COLUMNS) - 2))])


def read_ranges(path, markdown, verification="owner_confirmed"):
    """Blank template rows are unreviewed. Reject incomplete or conflicting annotations."""
    return read_annotations(path, hashlib.sha256(markdown.encode()).hexdigest(), verification)


def read_annotations(path, digest, verification="owner_confirmed"):
    """Bind an export to its template even in a metadata-only audit."""
    ranges = []
    try:
        with path.open(encoding="utf-8-sig", newline="") as stream:
            reader = csv.DictReader(stream, strict=True)
            key = _KEYS[verification]
            if tuple(reader.fieldnames or ()) != (key, *_COLUMNS):
                raise ValueError
            for row in reader:
                if None in row or None in row.values():
                    raise ValueError
                if row.pop(key) != digest:
                    raise IndexProblem("Review belongs to different Markdown")
                if not any(row[k].strip() for k in _COLUMNS[2:]):
                    continue
                first, last = int(row.pop("first_line")), int(row.pop("last_line"))
                if first < 1 or last < first:
                    raise ValueError
                row["page"], row["page_label"] = page_fields(row["page"])
                for label in ("table_id", "figure_id"):
                    row[label] = row[label] or None
                row["verification"] = verification
                Chunk(id="review", text="review", **row)
                ranges.append((first, last, row))
        ranges.sort(key=lambda entry: entry[0])
        if any(a[1] >= b[0] for a, b in zip(ranges, ranges[1:])):
            raise ValueError
    except IndexProblem:
        raise
    except (ValueError, csv.Error):
        raise IndexProblem("Invalid or overlapping review ranges") from None
    return ranges


def markdown_index(text, ranges):
    """Index the already validated snapshot without reopening either input."""
    lines = text.split("\n")
    chunks = []
    for first, last, meta in ranges:
        passage = "\n".join(lines[first - 1:last]).strip()
        if last > len(lines) or not passage or len(passage) > MAX_CONTEXT_CHARS:
            raise IndexProblem("Invalid or oversized Markdown range. Check and split reviewed lines")
        chunks.append(Chunk(id=f"lines-{first}-{last}", text=passage, **meta))
    return HybridIndex(chunks)


def recover(collection, markdown, ranges, *, expected_counts=None):
    """Recover an in-memory subset with original IDs, documents and vectors."""
    if ranges and ranges[-1][1] > len(markdown.split("\n")):
        raise IndexProblem("Review extends beyond Markdown")
    spans, report = align(collection, markdown)
    starts = [r[0] for r in ranges]
    matched = {}
    counts = [0] * len(ranges)
    for key, (first, last) in spans.items():
        i = bisect_right(starts, first) - 1
        if i >= 0 and last <= ranges[i][1]:
            matched[key] = ranges[i][2]
            counts[i] += 1
    if expected_counts is not None and counts != expected_counts:
        raise IndexProblem("Archive coverage differs from confirmed groups")
    report["mapped"] = len(matched)
    if not matched:
        return None, report
    chunks, vectors = [], []
    for key, doc, vector in _rows(collection, ["documents", "embeddings"]):
        if key in matched:
            chunks.append(Chunk(id=key, text=doc, **matched[key]))
            vectors.append(vector)
    if len(chunks) != len(matched):
        raise IndexProblem("Collection changed during recovery")
    return HybridIndex(chunks, vectors=vectors), report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("markdown", type=Path)
    parser.add_argument("--collection")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--template", type=Path)
    mode.add_argument("--reviewed", type=Path)
    args = parser.parse_args()
    try:
        markdown = args.markdown.read_text(encoding="utf-8-sig")
        ranges = read_ranges(args.reviewed, markdown) if args.reviewed else None
        with open_snapshot(args.archive, args.collection) as db:
            if ranges is None:
                spans, report = align(db, markdown)
            else:
                _, report = recover(db, markdown, ranges)
        if args.template:
            write_template(args.template, spans, markdown)
        print(json.dumps(report))
        return 0
    except IndexProblem as exc:
        message = str(exc)
    except FileExistsError:
        message = "Review file already exists"
    except (OSError, UnicodeError):
        message = "Check local file paths, permissions and UTF-8 encoding"
    print(json.dumps({"error": message}))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
