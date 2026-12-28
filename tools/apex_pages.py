"""Suggest PDF positions for private review. Never infer a printed page."""
import argparse
from collections import Counter
import csv
import hashlib
import json
from pathlib import Path
import re
import unicodedata

from .apex_chroma import IndexProblem
from .apex_recover import _COLUMNS, _locations, write_template


def read_template(path, markdown):
    """Accept only the original, unannotated ranges for this Markdown."""
    digest = hashlib.sha256(markdown.encode()).hexdigest()
    size = markdown.count("\n") + 1
    return blank_ranges(path, digest=digest, size=size)[1]


def blank_ranges(path, *, digest=None, size=999999999):
    """Read an unannotated sheet. Without Markdown, only check digest consistency."""
    spans = []
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream, strict=True)
        if tuple(reader.fieldnames or ()) != ("markdown_sha256", *_COLUMNS):
            raise IndexProblem("Unexpected range columns")
        for row in reader:
            if digest is None:
                digest = row["markdown_sha256"]
            if not re.fullmatch("[0-9a-f]{64}", digest or "") or row["markdown_sha256"] != digest:
                raise IndexProblem("Markdown and range file do not match")
            if None in row or None in row.values() or any(row[k] for k in _COLUMNS[2:]):
                raise IndexProblem("Use the original blank review template")
            try:
                first, last = int(row["first_line"]), int(row["last_line"])
            except ValueError:
                raise IndexProblem("Invalid Markdown range") from None
            if not 1 <= first <= last <= size:
                raise IndexProblem("Invalid Markdown range")
            spans.append((first, last))
    if not spans or len(set(spans)) != len(spans):
        raise IndexProblem("Empty or duplicate Markdown ranges")
    return digest, sorted(spans)


def _tokens(text):
    # Mark the ends of each token so a number never matches part of another.
    words = re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", text).casefold())
    return " ".join(f"|{word}|" for word in words)


def _groups(candidates, counts):
    # A chain of overlapping spans can be reviewed together only when all
    # spans point to the same PDF page. Never merge across a gap.
    groups = []
    i = 0
    while i < len(candidates):
        first, last, position, label = candidates[i]
        j = i + 1
        conflict = False
        while j < len(candidates) and candidates[j][0] <= last:
            _, end, other, _ = candidates[j]
            last = max(last, end)
            conflict |= other != position
            j += 1
        if conflict:
            counts["conflicting"] += j - i
        else:
            groups.append((first, last, position, label, j - i))
            counts["candidates"] += j - i
        i = j
    return groups


def propose(markdown, spans, pages):
    """Require the full word sequence of each line range to occur once."""
    lines = markdown.split("\n")
    needles = [_tokens(" ".join(lines[a - 1:b])) for a, b in spans]
    labels, texts = [], []
    for label, text in pages:
        labels.append(int(label) if re.fullmatch(r"[1-9][0-9]{0,8}", label or "") else None)
        texts.append(_tokens(text))
    if not texts:
        raise IndexProblem("Empty PDF")
    label_counts = Counter(labels)
    # _locations preserves line numbering even for pages without text.
    eligible = {term for term in needles if term.count(" ") >= 7}
    found = _locations("\n".join(texts), eligible)
    counts = dict.fromkeys(("candidates", "cross_page", "ambiguous", "unmatched",
                            "too_short", "conflicting"), 0)
    candidates = []
    for (a, b), term in zip(spans, needles):
        if term not in eligible:
            counts["too_short"] += 1
        elif term not in found:
            counts["unmatched"] += 1
        elif found[term] is None:
            counts["ambiguous"] += 1
        else:
            start, end = found[term]
            if start != end:
                counts["cross_page"] += 1
                continue
            label = labels[start - 1]
            if label_counts[label] != 1:
                label = None
            candidates.append((a, b, start, label))
    groups = _groups(sorted(candidates), counts)
    counts.update(ranges=len(spans), pdf_pages=len(texts), review_groups=len(groups),
                  pages_with_text=sum(bool(t) for t in texts),
                  groups_with_label_hint=sum(g[3] is not None for g in groups))
    return groups, counts


def save_review(folder, groups, markdown):
    folder.mkdir(mode=0o700)
    with (folder / "candidates.csv").open("x", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(("first_line", "last_line", "pdf_position", "pdf_label_hint", "ranges"))
        writer.writerows(groups)
    write_template(folder / "review.csv", {i: row[:2] for i, row in enumerate(groups)}, markdown)


def _pages(path):
    import pymupdf
    pymupdf.TOOLS.mupdf_display_errors(False)
    pymupdf.TOOLS.mupdf_display_warnings(False)
    with pymupdf.open(path) as doc:
        if not doc.is_pdf or doc.needs_pass:
            raise IndexProblem("Expected an accessible PDF")
        for page in doc:
            yield page.get_label(), page.get_text("text")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("pdf", "markdown", "ranges", "output_folder"):
        parser.add_argument(arg, type=Path)
    args = parser.parse_args()
    try:
        md = args.markdown.read_text(encoding="utf-8-sig")
        spans = read_template(args.ranges, md)
        groups, report = propose(md, spans, _pages(args.pdf))
        save_review(args.output_folder, groups, md)
        print(json.dumps(report))
        return 0
    except IndexProblem as exc:
        message = str(exc)
    except FileExistsError:
        message = "Choose a new output folder"
    except ImportError:
        message = "Install PyMuPDF locally"
    except Exception:
        # PDF and CSV exceptions can contain source data or private paths.
        message = "Check local files, PDF readability and output permissions"
    print(json.dumps({"error": message}))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
