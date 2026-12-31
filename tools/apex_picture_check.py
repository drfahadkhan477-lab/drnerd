"""Check a private book and its picture library locally. Print aggregate counts only."""
import argparse
from collections import Counter
import re
import io
import json
from pathlib import Path
import sys

from .apex_figures import Pictures, _page


def verify(book, path):
    from PIL import Image
    archive = path if isinstance(path, Pictures) else Pictures(path)
    if (book.get("format") != "systole-book" or book.get("version") != 1
            or not archive.title or archive.title != book["title"] or not archive.places):
        raise ValueError("Expected pictures from this book")
    if book.get("pdf_sha256") and book["pdf_sha256"] != archive.pdf_sha256:
        raise ValueError("Picture edition mismatch")
    citations = {(name, page) for _, _, page, kind, name, _, _ in book["passages"]
                 if kind in (1, 2) and name}
    expected = {name for name, _ in citations}
    matched = set()
    direct = total = 0
    for name, locations in archive.places.items():
        for index, (page, *_) in enumerate(locations):
            # read() checks the member digest before the image decoder sees it.
            with Image.open(io.BytesIO(archive.read(name, index))) as image:
                if (archive.type != Image.MIME.get(image.format)
                        or image.size != archive.dimensions[name, index]):
                    raise ValueError("Unexpected picture type or dimensions")
                image.load()
            total += 1
            if (name, page) in citations:
                matched.add(name)
                direct += 1
    pages = {}
    for name, page in citations:
        pages.setdefault(name, set()).add(page)
    linked = sum(len(archive.anchored(name, labels)) for name, labels in pages.items())
    return dict(unanchored=total - linked, edition_bound=bool(book.get("pdf_sha256")), decoded=total, direct_matches=direct, other_pages=total - direct,
                cited_names=len(expected), matched_names=len(matched),
                missing_names=len(expected - matched), unknown_names=len(set(archive.places) - expected))


MODALITIES = ("table", "ecg", "angiography", "echo", "trial")


def _distance(left, right):
    """Edit distance with a single row of memory, for short human-checked labels."""
    row = list(range(len(right) + 1))
    for i, a in enumerate(left, 1):
        diagonal, row[0] = row[0], i
        for j, b in enumerate(right, 1):
            diagonal, row[j] = row[j], min(row[j] + 1, row[j-1] + 1, diagonal + (a != b))
    return row[-1]


def _text(item, name):
    value = item.get(name)
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Missing review field")
    return value


def _ocr(sample, counts):
    _text(sample, "method")
    reference, observed = _text(sample, "reference"), sample["observed"]
    if not isinstance(observed, str) or max(len(reference), len(observed)) > 512:
        raise ValueError("Expected a short label")
    counts["ocr_samples"] += 1
    counts["characters"] += len(reference)
    counts["words"] += len(reference.split())
    counts["character_errors"] += _distance(reference, observed)
    counts["word_errors"] += _distance(reference.split(), observed.split())
    markers = r"[<>≤≥=±%]|[+−-]?(?:\d+(?:[.,]\d+)*|[.]\d+)"
    counts["numeric_mismatches"] += re.findall(markers, reference) != re.findall(markers, observed)


def _reading(sample, counts):
    # Human adjudication is supplied separately from the caption. It never
    # changes the book, the index or the status of a machine-read page.
    for field in ("method", "interpretation", "uncertainty"):
        _text(sample, field)
    confidence, verdict = sample["confidence"], sample["verdict"]
    if (type(confidence) not in (int, float) or not 0 <= confidence <= 1
            or verdict not in ("correct", "incorrect", "unsafe", "abstained")):
        raise ValueError("Invalid adjudication")
    counts["readings"] += 1
    counts[verdict] += 1


def assess(book, archive, review):
    """Score an independently prepared local manifest, never an image or answer supplied by a provider."""
    if not isinstance(review.get("cases"), list) or not review["cases"]:
        raise ValueError("No cases")
    if (_text(review, "source") != archive.title or book["title"] != archive.title or
            _text(review, "pdf_sha256") != archive.pdf_sha256 or book.get("pdf_sha256") != archive.pdf_sha256):
        raise ValueError("Different book")
    if not archive.title.endswith(", " + _text(review, "edition")):
        raise ValueError("Different edition")
    captions = {}
    for chapter, _, page, kind, name, verified, _ in book["passages"]:
        if kind in (1, 2) and name:
            key = (book["chapters"][chapter], kind, name, page)
            captions[key] = verified == 1 and captions.get(key, True)
    groups = {name: Counter() for name in MODALITIES}
    seen = set()
    for item in review["cases"]:
        mode = _text(item, "modality")
        chapter, name, page, digest = (_text(item, k) for k in ("chapter", "name", "page", "image_sha256"))
        anchor = item.get("caption_page", page)
        key = (chapter, 1 if mode == "table" else 2, name, anchor)
        if (mode not in groups or not re.fullmatch("[0-9a-f]{64}", digest) or
                not _page(page) or not _page(anchor) or (name, page, digest) in seen):
            raise ValueError("Invalid or repeated picture case")
        seen.add((name, page, digest))
        counts = groups[mode]
        counts["expected"] += 1
        found = key in captions and any(
            at == page and archive.places[name][i][3] == digest
            for _, at, i in archive.anchored(name, {anchor}))
        if not found:
            if "reading" in item or "ocr" in item:
                raise ValueError("Cannot score an unbound reading")
            continue
        counts["found"] += 1
        counts["owner_confirmed"] += captions[key]
        if "ocr" in item:
            _ocr(item["ocr"], counts)
        if "reading" in item:
            _reading(item["reading"], counts)
    return {mode: _summary(counts) for mode, counts in groups.items()}


def _summary(c):
    def ratio(n, d):
        return c[n] / c[d] if c[d] else None
    return dict(expected=c["expected"], found=c["found"], location_rate=ratio("found", "expected"),
                owner_confirmed=c["owner_confirmed"], ocr_samples=c["ocr_samples"],
                character_error_rate=ratio("character_errors", "characters"), word_error_rate=ratio("word_errors", "words"),
                numeric_mismatches=c["numeric_mismatches"], readings=c["readings"], correct=c["correct"],
                incorrect=c["incorrect"], unsafe=c["unsafe"], abstained=c["abstained"],
                reading_accuracy=ratio("correct", "readings"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("book", type=Path)
    parser.add_argument("pictures", type=Path)
    parser.add_argument("--review", type=Path, help="Local picture reference and adjudication file")
    args = parser.parse_args()
    try:
        book = json.loads(args.book.read_bytes())
        archive = Pictures(args.pictures)
        report = verify(book, archive)
        if args.review:
            groups = assess(book, archive, json.loads(args.review.read_bytes()))
            report["modalities"] = groups
            report["all_modalities_sampled"] = all(groups[m]["readings"] for m in MODALITIES if m != "table")
            report["incomplete"] = not report["all_modalities_sampled"] or any(
                c["abstained"] or c["readings"] < c["found"] for c in groups.values())
            report["review_failed"] = any(c["unsafe"] or c["incorrect"] or c["found"] != c["expected"] or c["character_error_rate"]
                                          for c in groups.values())
    except ImportError:
        sys.exit("Install Pillow to check every image")
    except Exception:
        sys.exit("Picture verification failed. Check the book, file integrity, image dimensions and any review fields.")
    print(json.dumps(report))
    if report.get("review_failed") or report["missing_names"] or report["unknown_names"] or report["unanchored"]:
        return 1
    return 2 if report.get("incomplete") else 0


if __name__ == "__main__":
    sys.exit(main())
