"""Check a private book and its picture library locally. Print aggregate counts only."""
import argparse
import io
import json
from pathlib import Path
import sys

from .apex_figures import Pictures


def verify(book, path):
    from PIL import Image
    archive = Pictures(path)
    if (book.get("format") != "systole-book" or book.get("version") != 1
            or not archive.title or archive.title != book["title"] or not archive.places):
        raise ValueError("Expected pictures from this book")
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
    return dict(decoded=total, direct_matches=direct, other_pages=total - direct,
                cited_names=len(expected), matched_names=len(matched),
                missing_names=len(expected - matched), unknown_names=len(set(archive.places) - expected))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("book", type=Path)
    parser.add_argument("pictures", type=Path)
    args = parser.parse_args()
    try:
        report = verify(json.loads(args.book.read_bytes()), args.pictures)
    except ImportError:
        sys.exit("Install Pillow to check every image")
    except Exception:
        sys.exit("Picture verification failed. Check the book, file integrity and image dimensions.")
    print(json.dumps(report))
    return int(bool(report["missing_names"] or report["unknown_names"]))


if __name__ == "__main__":
    sys.exit(main())
