"""Cut every numbered figure and table out of a local textbook PDF into one picture file for Systole.

A figure is what is drawn beside, above or below its caption with no prose between the two, and its picture holds that
printed caption, so what it shows can be checked by looking. Nothing is taken from a file name, a page label or a page
offset. The file is licensed: keep it out of Git and off any website (docs/BOOK.md).
"""
import argparse
from concurrent.futures import ProcessPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import re
import struct
import sys

from .apex_structure import _CALL, _is, _kinds, chapter_map, page_map, Profile, read_pdf

MAGIC, FORMAT, VERSION = b"SYSFIGS1", "systole-figures", 1

_PROSE = ("text", "heading", "reference", "table")
_SET = ("Cheltenham", "Frutiger")                       # the book's own type. A drawing is lettered in another
_CELL = (("Frutiger", 7.5),)                             # a table without a number
PAD, DPI, QUALITY = 3, 180, 72


def _hull(a, b):
    return min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])


def _shared(a, b):
    return max(0, min(a[2], b[2]) - max(a[0], b[0])), max(0, min(a[3], b[3]) - max(a[1], b[1]))


def _inside(line, box, slack=1.5):
    """Whether more than an edge of a line lies in the box."""
    wide, high = _shared(line, box)
    return wide > slack and high > slack


def _gap(a, b):
    return max(a[0] - b[2], b[0] - a[2], 0), max(a[1] - b[3], b[1] - a[3], 0)


def _captions(page, kinds, ids):
    """The parts of each caption: runs of lines that stand together."""
    found = {}
    for line, kind, name in zip(page.lines, kinds, ids):
        if kind == "figure" and name and line.text.strip():
            parts = found.setdefault(name, [])
            near = next((i for i, p in enumerate(parts) if max(_gap(line.box, p)) < 12), None)
            if near is None:
                parts.append(tuple(line.box))
            else:
                parts[near] = _hull(parts[near], line.box)
    for line, kind in zip(page.lines, kinds):              # the rest of a line that changes its type half way
        if kind == "other" and "Frutiger" in line.font and line.size < 7.4 and line.text.strip():
            for parts in found.values():
                for i, part in enumerate(parts):
                    if max(_gap(line.box, part)) < 6:
                        parts[i] = _hull(part, line.box)
    return found


def _between(a, b):
    """The strip that parts two boxes standing over or beside each other."""
    if a[1] >= b[3] or b[1] >= a[3]:
        return max(a[0], b[0]), min(a[3], b[3]), min(a[2], b[2]), max(a[1], b[1])
    return min(a[2], b[2]), max(a[1], b[1]), max(a[0], b[0]), min(a[3], b[3])


def _within(a, b, slack=1):
    return a[0] >= b[0] - slack and a[1] >= b[1] - slack and a[2] <= b[2] + slack and a[3] <= b[3] + slack


def cut(page, drawn, profile=Profile()):
    """Return ({figure: (drawing or None, [its caption's parts])}, [what was given to none]) for one page.

    drawn holds the boxes of the page's images and vector drawings.
    """
    kinds, ids = _kinds(page, profile)
    captions = _captions(page, kinds, ids)
    if not captions:
        return {}, []
    top, foot = profile.top * page.height, profile.foot * page.height
    left, right = profile.edge * page.width / 2, (1 - profile.edge / 2) * page.width
    prose, pieces = [], []
    for line, kind in zip(page.lines, kinds):
        x0, y0, x1, y1 = line.box
        if not line.text.strip() or not (top < (y0 + y1) / 2 < foot and left < (x0 + x1) / 2 < right):
            continue
        if any(f in line.font for f in _SET):
            if kind in _PROSE or kind == "other" and _is(line.font, line.size, _CELL):
                prose.append(line.box)
        elif kind != "figure":
            pieces.append(line.box)
    for x0, y0, x1, y1 in drawn:
        if x1 - x0 > 60 and y1 - y0 > 60:                 # a picture may run off the page
            x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, page.width), min(y1, page.height)
        wide, high = x1 - x0, y1 - y0
        if (x0 < -3 or y0 < 0 or x1 > page.width + 3 or y1 > page.height + 3 or y1 < top or y0 > foot
                or wide > 0.8 * page.width and high < 3 or wide > 0.99 * page.width and high < 0.2 * page.height or x1 < left or x0 > right
                or wide < 0.1 * page.width and (x1 < 1.6 * left or x0 > page.width - 1.6 * left or
                                                x0 < 1 or x1 > page.width - 1)):
            continue                                       # the page's own rules and tabs
        box = x0, y0, x1, y1
        if not any(_inside(p, box, 4) for p in prose):       # a tint laid under print is not a drawing
            pieces.append(box)
    unique = []
    for piece in sorted(set(pieces), key=lambda b: (b[0] - b[2]) * (b[3] - b[1])):
        if not any(_within(piece, b) for b in unique):
            unique.append(piece)
    # A picture that also lies under a caption comes last, when every other drawing has found its own.
    under = [b for b in unique if any(_inside(c, b, 4) for cs in captions.values() for c in cs)]
    art, loose, waiting = {}, [], [b for b in unique if b not in under]
    while waiting or under:
        waiting, under = waiting or under, under if waiting else []
        # The nearest first, so that a drawing grows from its caption outwards and stops at the prose around it.
        best = None
        for piece in waiting:
            for name, parts in captions.items():
                late = [40 if piece[1] >= p[3] - 2 else 0 for p in parts]      # a caption is seldom over its figure
                # and what is drawn past the caption is not the figure's; past a caption at its side, it may be
                past = 40 if all(late) and any(p[0] < piece[2] and piece[0] < p[2] for p in parts) else 0
                for box, first in list(zip(parts, late)) + ([(art[name], past)] if name in art else []):
                    x, y = _gap(piece, box)
                    if x and y or best and x + y + first >= best[0]:
                        continue
                    grown, strip = _hull(piece, art.get(name, piece)), _between(piece, box)
                    others = [c for other, cs in captions.items() if other != name for c in cs]
                    if any(_inside(p, grown) or _inside(p, strip) for p in prose + others):
                        continue
                    if any(_inside(b, grown, 6) for other, b in art.items() if other != name):
                        continue
                    best = x + y + first, name, grown
        if best is None:
            loose += waiting
            waiting = []
            continue
        art[best[1]] = best[2]
        waiting = [p for p in waiting if not _within(p, best[2])]
    loose = [b for b in loose if not any(_within(b, box) for box in art.values())]
    for name, parts in captions.items():                   # print below a table can pass for more of the caption
        if name in art:
            parts[1:] = [p for p in parts[1:] if not any(_inside(q, _between(p, art[name])) for q in prose)]
    return {name: (art.get(name), parts) for name, parts in captions.items()}, loose


def tables(page, profile=Profile()):
    """Return {table: [its parts]}. It is one part, unless other print stands in the space it spans."""
    kinds, ids = _kinds(page, profile)
    lines = {}
    for line, kind, name in zip(page.lines, kinds, ids):
        if kind == "table" and name and line.text.strip():
            lines.setdefault(name, []).append(tuple(line.box))
    found = {}
    for name, own in lines.items():
        whole = own[0]
        for box in own:
            whole = _hull(whole, box)
        others = [l.box for l, k, i in zip(page.lines, kinds, ids) if k in (*_PROSE, "figure") and i != name and l.text.strip()]
        if any(_inside(o, whole, 3) for o in others):
            parts = []
            for box in own:
                near = [p for p in parts if not any(_inside(o, _hull(p, box), 3) for o in others)]
                for p in near[:1]:
                    parts[parts.index(p)] = _hull(p, box)
                if not near:
                    parts.append(box)
            found[name] = parts
        else:
            found[name] = [whole]
    return found


def _picture(page, parts, *, sideways=False, jpeg=False):
    """The parts of the page where they stand, and white where anything else was. Its bytes, width and height."""
    import io
    import pymupdf
    from PIL import Image, ImageChops
    scale = pymupdf.Matrix(DPI / 72, DPI / 72)
    boxes = [(pymupdf.Rect(p) + (-PAD, -PAD, PAD, PAD)) & page.rect for p in parts]
    whole = boxes[0]
    for box in boxes[1:]:
        whole = whole | box
    canvas = pymupdf.Pixmap(pymupdf.csRGB, (whole * scale).irect, 0)
    canvas.clear_with(255)
    for box in boxes:
        shot = page.get_pixmap(matrix=scale, clip=box, alpha=False)
        canvas.copy(shot, shot.irect)
    image = Image.frombytes("RGB", (canvas.width, canvas.height), canvas.samples)
    ink = ImageChops.difference(image, Image.new("RGB", image.size, "white")).convert("L").point(lambda v: 255 * (v > 12)).getbbox()
    if not ink:
        raise ValueError("Nothing is printed there")
    image = image.crop((max(0, ink[0] - 8), max(0, ink[1] - 8), min(image.width, ink[2] + 8), min(image.height, ink[3] + 8)))
    if sideways:
        image = image.transpose(Image.Transpose.ROTATE_270)
    out = io.BytesIO()
    if jpeg:
        image.save(out, "JPEG", quality=92, subsampling=0)
    else:
        image.save(out, "WEBP", quality=QUALITY, method=4)
    return out.getvalue(), image.width, image.height


def _cut_pages(job):
    import pymupdf
    path, pages, jpeg = job
    pymupdf.TOOLS.mupdf_display_errors(False)
    pymupdf.TOOLS.mupdf_display_warnings(False)
    done = []
    with pymupdf.open(path) as doc:
        for page in pages:
            sheet = doc[page.position - 1]
            kinds, ids = _kinds(page, Profile())
            found = {}
            if any(k == "figure" and i for k, i in zip(kinds, ids)):
                drawn = [tuple(i["bbox"]) for i in sheet.get_image_info()] + [tuple(d["rect"]) for d in sheet.get_drawings()]
                for name, (art, caption) in cut(page, drawn)[0].items():
                    found[name] = [art, *caption] if art else caption
            found.update(tables(page))
            done += [(name, page.position, *_picture(sheet, parts, jpeg=jpeg)) for name, parts in found.items()]
            if kinds.count("sideways") > 10:
                # Use the text index's reading frame, then map the boxes back to
                # PDF coordinates. Rotate the finished pixels once, before encoding.
                from .apex_fill import _turned
                for name, parts in tables(_turned(page)).items():
                    if name in found:
                        continue
                    boxes = [(y0, page.height - x1, y1, page.height - x0) for x0, y0, x1, y1 in parts]
                    done.append((name, page.position, *_picture(sheet, boxes, sideways=True, jpeg=jpeg)))
    return done


def cut_all(path, pages, rows, book, workers=4, *, jpeg=False):
    """Pictures of what the book file cites, as (name, printed page, bytes, width, height) in the order of its pages.

    A picture is kept only where the book file has a passage of that name on the same printed page, or on the next one.
    """
    cited = {}
    for _, _, page, kind, name, _, _ in book["passages"]:
        if kind and name:
            cited.setdefault(name, set()).add(page)
    wanted = [p for p in pages if rows[p.position - 1]["printed_page"]]
    jobs = [(str(path), wanted[i:i + 24], jpeg) for i in range(0, len(wanted), 24)]
    with ProcessPoolExecutor(workers) as pool:
        pictures = [p for part in pool.map(_cut_pages, jobs) for p in part]
    at = {(name, position) for name, position, *_ in pictures if rows[position - 1]["printed_page"] in cited.get(name, ())}
    kept, left = [], 0
    for name, position, data, width, height in pictures:
        page = rows[position - 1]["printed_page"]
        if {(name, position + n) for n in (-1, 0, 1)} & at:   # its own page, or the page it goes on to
            kept.append((name, page, data, width, height))
        else:
            left += 1
    return kept, left, sorted(set(cited) - {k[0] for k in kept})


def _page(label):
    match = re.fullmatch(r"([1-9][0-9]{0,8})(?:[.]e([1-9][0-9]{0,2}))?", label)
    return (int(match[1]), int(match[2] or 0)) if match else None


def _after(a, b, last):
    return (a[0] == b[0] and b[1] == a[1] + 1 or
            b[0] == a[0] + 1 and b[1] == 0 and a[1] == last.get(a[0], 0))


def pack(title, pictures, *, mime="image/webp", pdf_sha256=None):
    """MAGIC, the length of the header, the header as JSON, then the pictures one after another."""
    head = json.dumps(dict(format=FORMAT, version=VERSION, title=title, type=mime, pdf_sha256=pdf_sha256,
                           pictures=[[name, page, width, height, len(data), hashlib.sha256(data).hexdigest()]
                                     for name, page, data, width, height in pictures]), separators=(",", ":")).encode()
    return b"".join([MAGIC, struct.pack("<I", len(head)), head, *(p[2] for p in pictures)])


class Pictures:
    """A picture file opened on this computer. Reads one picture at a time, by the name and number in its own list."""

    def __init__(self, path):
        self.path = Path(path)
        size = self.path.stat().st_size
        with open(self.path, "rb") as file:
            if file.read(8) != MAGIC:
                raise ValueError("Not a picture file")
            length, = struct.unpack("<I", file.read(4))
            if length > size:
                raise ValueError("Damaged picture file")
            head = json.loads(file.read(length))
        if head.get("format") != FORMAT or head.get("version") != VERSION:
            raise ValueError("Not a picture file of this version")
        self.title, self.type, self.places, at = head["title"], head["type"], {}, 12 + length
        self.pdf_sha256 = head.get("pdf_sha256")
        if self.pdf_sha256 is not None and (not isinstance(self.pdf_sha256, str)
                                            or not re.fullmatch("[a-f0-9]{64}", self.pdf_sha256)):
            raise ValueError("Damaged picture identity")
        self.last = {}
        self.dimensions = {}
        if (not isinstance(self.title, str) or not self.title.strip()
                or self.type not in ("image/webp", "image/jpeg", "image/png") or not head["pictures"]):
            raise ValueError("Damaged picture file")
        for name, page, width, height, bytes_, digest in head["pictures"]:
            if (not all(isinstance(x, str) and x.strip() for x in (name, page))
                    or not all(type(x) is int and x > 0 for x in (width, height, bytes_))
                    or not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest)):
                raise ValueError("Damaged picture entry")
            point = _page(page)
            if point:
                self.last[point[0]] = max(self.last.get(point[0], 0), point[1])
            self.dimensions[name, len(self.places.get(name, ()))] = (width, height)
            self.places.setdefault(name, []).append((page, at, bytes_, digest))
            at += bytes_
        if at != size:
            raise ValueError("Damaged picture file")

    def anchored(self, name, labels):
        """Exact matches first, then one adjoining leaf. Keep original member numbers."""
        entries = self.places.get(name, ())
        direct = [(name, page, i) for i, (page, *_) in enumerate(entries) if page in labels and _page(page)]
        anchors = {_page(page) for _, page, _ in direct}
        if not anchors:
            return []
        for i, (page, *_) in enumerate(entries):
            p = _page(page)
            if p and p not in anchors and any(_after(a, p, self.last) or _after(p, a, self.last) for a in anchors):
                direct.append((name, page, i))
        return direct

    def called(self, chunk, most=4):
        """The pictures a passage of the same book is the words of, then those its words call: [(name, page, number)]."""
        if chunk.source != self.title:
            return []
        own = chunk.figure_id or chunk.table_id
        found = self.anchored(own, {chunk.page_label or str(chunk.page)}) if own else []
        names = []
        for before, kind, numbers in _CALL.findall(re.sub(r"\bFigs\b", "Fig", chunk.text)):
            names += [f"{e or before}{'Table' if kind == 'Table' else 'Figure'} {n}" for e, n in re.findall(r"(e?)(\d+[A-Z]?\.\d+)", numbers)]
        for name in dict.fromkeys(names):
            # A repeated label in a caption must not bypass the own-page check.
            if name != own:
                found.extend((name, p[0], i) for i, p in enumerate(self.places.get(name, ())))
        return found[:most]

    def read(self, name, number):
        _, at, size, digest = self.places[name][number]
        with open(self.path, "rb") as file:
            file.seek(at)
            data = file.read(size)
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError("The picture has changed")
        return data


def main():
    parser = argparse.ArgumentParser(prog="apex_figures", description=__doc__.splitlines()[0])
    parser.add_argument("pdf", type=Path)
    parser.add_argument("book", type=Path, help="the book file its pictures go with")
    parser.add_argument("output", type=Path, help="a new file, outside Git")
    parser.add_argument("--jpeg", action="store_true", help="Use JPEG for iPadOS 13.4 instead of WebP")
    parser.add_argument("--workers", type=int, default=max(1, min(8, os.cpu_count() or 1)))
    args = parser.parse_args()
    try:
        if args.output.exists():
            raise FileExistsError
        book = json.loads(args.book.read_text(encoding="utf-8"))
        if book.get("format") != "systole-book" or book.get("version") != 1:
            raise ValueError
        from .apex_corroborate import _digest
        digest = _digest(args.pdf)
        if book.get("pdf_sha256") is not None and book["pdf_sha256"] != digest:
            raise ValueError("Different PDF edition")
        pages, toc = read_pdf(args.pdf, workers=args.workers)
        rows = page_map(pages, chapter_map(pages, toc))
        pictures, left, missing = cut_all(args.pdf, pages, rows, book, args.workers, jpeg=args.jpeg)
        with open(args.output, "xb") as out:
            out.write(pack(book["title"], pictures, pdf_sha256=digest, mime="image/jpeg" if args.jpeg else "image/webp"))
    except FileExistsError:
        sys.exit("The output file already exists")
    except ImportError:
        sys.exit("Install PyMuPDF and Pillow")
    except Exception as error:  # a message could quote a private path or passage
        sys.exit(f"Could not cut the pictures ({type(error).__name__})")
    print(json.dumps(dict(pictures=len(pictures), names=len({p[0] for p in pictures}), on_another_page=left,
                          named_in_the_book_but_not_cut=missing, bytes=args.output.stat().st_size)))


if __name__ == "__main__":
    main()
