"""Read page, chapter, section, table and figure locations from a local textbook PDF.

Everything comes from what the publisher set on the page or in the bookmarks. A
PDF page label or a fixed offset is recorded and compared. It never decides a page.
"""
from bisect import bisect_right
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
import hashlib
import re
import unicodedata


@dataclass(frozen=True)
class Profile:
    """Typography of one edition. Bands are fractions of the page, sizes are points."""
    top: float = 0.041                 # running page number, above this line
    foot: float = 0.95                 # page number of a chapter opening, below this line
    edge: float = 0.053                # margin tab, outside this distance from either side
    tab: tuple = (0.051, 0.083)        # margin tab, between these heights
    opener: float = 30.0               # chapter number on an opening page, at least this size
    body: tuple = (("Cheltenham", 8.5), ("Cheltenham", 8.0), ("Frutiger", 8.0), ("Std-Bold", 8.5))
    small: tuple = (("Cheltenham", 6.0),)              # reference lists
    heading: tuple = (("BoldCn", 13.0), ("BoldCn", 10.0), ("BlackCn", 12.0), ("Bold", 9.5), ("BoldItalic", 9.0))
    label: tuple = ("BoldCn", 0.0)     # the bold run that opens a caption or table
    caption: tuple = (("Frutiger", 7.0),)
    table: tuple = (("Frutiger", 8.5), ("Frutiger", 8.0), ("Frutiger", 7.5), ("Frutiger", 7.0),
                    ("Mathematical", 0.0), ("Chemistry", 0.0), ("Symbol", 0.0))
    standing: int = 1                  # the heading above that stands alone, outside the outline
    symbols: tuple = ("Mathematical", "Chemistry", "Symbol", "Dingbat")


@dataclass
class Line:
    text: str
    box: tuple
    upright: bool
    font: str
    size: float
    lead_font: str
    lead_size: float
    shown: str = ""      # the words as printed, where the text layer names a sign by another character


@dataclass
class Page:
    position: int
    label: str
    width: float
    height: float
    drawn: bool
    text: str
    lines: list


# One printed form, and the slips a compositor makes in it: 33-e.1, 84e1, 65e-1.
_PRINTED = re.compile(r"([1-9]\d{0,3})(?:[-.]{0,2}e[-.]{0,2}([1-9]\d{0,2}))?")
_LABEL = re.compile(r"\s*(e?)(TABLE|Table|FIG\.?|FIGURE)\s*(\d+[A-Z]?\.\d+[A-Z]?)\b")
_CALL = re.compile(r"\b(e?)(Table|Fig)(?:ure)?s?\.?\s+((?:e?\d+[A-Z]?\.\d+[A-Z]?(?:\s*(?:,|and|to|through|-|–|or)\s*)*)+)")


def words(text):
    """Letters and digits only, with end-of-line hyphenation closed up."""
    return "".join(re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", text).casefold()))


def printed_form(text):
    match = _PRINTED.fullmatch(text.strip())
    return (int(match[1]), int(match[2] or 0)) if match else None


def show(page):
    return None if page is None else f"{page[0]}.e{page[1]}" if page[1] else str(page[0])


def _rank(line, profile):
    return next((i for i, rule in enumerate(profile.heading)
                 if _is(line.font, line.size, (rule,))), len(profile.heading))


def _is(font, size, rules):
    return any(name in font and (not at or abs(size - at) < 0.3) for name, at in rules)


# A symbol font draws a sign for an ordinary letter or digit, so the text layer of "\u2265 40" says "$ 40" and that of
# "= 40" says "5 40". Each pair was read from the printed shape. A font that names its signs properly has none here.
_PI = dict(zip("1234569#$,.0abgdDklmucvVhtrf@\ue024\ue023\ue06d\ue076",
               "+\u2212\u00d7\u00f7=\u00b1\u2032\u2264\u2265<>\u2033\u03b1\u03b2\u03b3\u03b4\u0394\u03ba\u03bb\u03bc\u03b8\u03c8\u03c9\u03a9\u03b7\u03c4\u03c1\u03c6\u226b"
               "\u2265\u2264\u03bc\u03c9"))
_SIGNS = (("MathematicalPi-Three", {"\ue03c": "\u2248", "\ue02c": "~", ",": "~"}), ("MathematicalPi", _PI), ("MathPi", _PI),
          ("YorkChemistry", {"h": "\u2191", "g": "\u2193", "n": "\u2192", "B": "\u2016"}), ("Symbol", {"m": "\u03bc", "t": "\u03c4"}))
_SIGNS = tuple((name, str.maketrans(signs)) for name, signs in _SIGNS)
_ANY = {**dict.fromkeys(map(ord, "\x07\x08\u200b"), ""), 3: " ", 0x19f: "\u03b8", 0xfb01: "fi", 0xfb02: "fl"}
_RAISED = str.maketrans("0123456789+\u2212-abcdefg", "\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079\u207a\u207b\u207b\u1d43\u1d47\u1d9c\u1d48\u1d49\u1da0\u1d4d")
_UNITS = {"min", "sec", "hour", "day"}
# Two letters that can carry an exponent or a charge. After any others, as in "after MI", the number is a reference.
_RAISES = {"cm", "mm", "nm", "km", "kg", "dL", "mL", "Ca", "Mg", "Na", "Fe", "Zn", "Cu", "Mn", "Ba", "Cl", "Sr", "Gd"}


def printed(spans, under=()):
    """The line as a reader sees it: its signs by font, its raised figures raised, its reference numbers left out.

    spans holds (text, font, raised). A raised number after a word or its punctuation points into a reference list.
    After a figure, a unit, an element or a space it can be an exponent, a charge or an isotope, and stays.
    under holds the places, counted over the whole line, of each < or > with a line drawn below it.
    """
    line, after, dropped = "", 0, False
    for place, (text, font, raised) in enumerate(spans):
        table = next((signs for name, signs in _SIGNS if name in font), {})
        text = "".join({"<": "\u2264", ">": "\u2265"}[c] if after + n in under else c.translate(table)
                       for n, c in enumerate(text))
        after += len(text)
        bare = text.strip()
        if raised and re.fullmatch(r"[\d,\s\u2013-]*\d[\d,\s\u2013-]*", bare):
            before = re.search(r"([A-Za-z]{3,}|[.,;:)\]%\"\u201d\u2019*])$", line)
            follows = "".join(s[0] for s in spans[place + 1:])[:1]
            short = re.search(r"(?:^|[^A-Za-z])([A-Za-z]{2})$", line)
            # A figure raises only ten here (10\u2076). An isotope's number stands before its element.
            number = re.search(r"(?:^|[^\d.,])(\d[\d.,]*)$", line)
            if (dropped or before and before[1] not in _UNITS or short and short[1] not in _RAISES
                    or number and number[1] != "10" and not follows.isalpha()):
                dropped = True
                continue
        dropped = dropped and raised and not re.search(r"\w", bare)
        if dropped and re.fullmatch(r"[,\s\u2013-]*", bare):
            continue
        if raised and (len(bare) == 1 or re.fullmatch(r"[\d+\u2212-]+", bare)):
            text = text.translate(_RAISED)
        line += text
    return line.translate(_ANY)


def _underlined(page, line):
    """Places of each < or > that a short line of its own width turns into \u2264 or \u2265."""
    found, n = set(), 0
    for span in line["spans"]:
        for char in span["chars"]:
            if char["c"] in "<>":
                x0, _, x1, y1 = char["bbox"]
                wide = x1 - x0
                if any(abs(r.x0 - x0) < wide / 3 and abs(r.x1 - x1) < wide / 3 and r.height < 1
                       and -span["size"] / 3 < r.y0 - span["origin"][1] < span["size"] / 3 for r in page):
                    found.add(n)
            n += 1
    return found


def _read(job):
    import pymupdf
    path, first, last = job
    pymupdf.TOOLS.mupdf_display_errors(False)
    pymupdf.TOOLS.mupdf_display_warnings(False)
    pages = []
    with pymupdf.open(path) as doc:
        for i in range(first, last):
            page, lines, rules = doc[i], [], None
            for block in page.get_text("rawdict", flags=pymupdf.TEXTFLAGS_TEXT)["blocks"]:
                for line in block.get("lines", ()):
                    for span in line["spans"]:
                        span["text"] = "".join(c["c"] for c in span["chars"])
                    under = set()
                    if any(c in s["text"] and "Pi" not in s["font"] for s in line["spans"] for c in "<>"):
                        if rules is None:
                            rules = [d["rect"] for d in page.get_drawings()]
                        under = _underlined(rules, line)
                    shown = printed([(s["text"], s["font"], bool(s["flags"] & pymupdf.TEXT_FONT_SUPERSCRIPT))
                                     for s in line["spans"]], under)
                    spans = [s for s in line["spans"] if s["text"].strip()] or line["spans"]
                    main = max(spans, key=lambda s: len(s["text"].strip()))
                    lines.append(Line("".join(s["text"] for s in line["spans"]), tuple(line["bbox"]),
                                      line["dir"][0] > 0.9, main["font"].split("+")[-1], main["size"],
                                      spans[0]["font"].split("+")[-1], spans[0]["size"], shown))
            pages.append(Page(i + 1, page.get_label() or "", page.rect.width, page.rect.height,
                              bool(page.get_images() or page.get_drawings()),
                              page.get_text("text"), lines))
    return pages


def digest(path):
    """The SHA-256 of a file, read a block at a time. It is here so that cutting pictures needs no search packages."""
    value = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1 << 20), b""):
            value.update(block)
    return value.hexdigest()


def read_pdf(path, *, workers=4, step=80):
    """Return every page's lines and the publisher's bookmarks. Nothing is written."""
    import pymupdf
    with pymupdf.open(path) as doc:
        if not doc.is_pdf or doc.needs_pass:
            raise ValueError("Expected an accessible PDF")
        count, toc = len(doc), doc.get_toc()
    jobs = [(str(path), i, min(count, i + step)) for i in range(0, count, step)]
    if workers < 2 or len(jobs) == 1:
        return [p for job in jobs for p in _read(job)], toc
    with ProcessPoolExecutor(workers) as pool:
        return [p for part in pool.map(_read, jobs) for p in part], toc


def _marks(page, profile):
    """Printed page numbers and margin tabs that are really visible on the page."""
    numbers, feet, tabs, openers = [], [], [], []
    for line in page.lines:
        text, (x0, y0, x1, y1) = line.text.strip(), line.box
        if not text:
            continue
        if line.lead_size >= profile.opener and text.split()[0].isdigit():
            openers.append(int(text.split()[0]))
        elif y1 <= profile.top * page.height + 8 and y0 < profile.top * page.height:
            if line.upright:
                numbers.append(printed_form(text))
        elif y0 > profile.foot * page.height:
            # The opening page sets a copyright note beside its number.
            tokens = text.split()
            feet += [printed_form(tokens[0]), printed_form(tokens[-1])][:len(tokens)]
        elif (profile.tab[0] * page.height < y0 < profile.tab[1] * page.height and
              (x0 < profile.edge * page.width or x1 > (1 - profile.edge) * page.width)):
            tabs.append(text)
    # Text can run into the foot band. It counts only where nothing is set at the top.
    return sorted({n for n in numbers if n} or {n for n in feet if n}), tabs, openers


def _follows(a, b, skipped=0):
    """Whether b is the page after a. A blank page between them uses up a number."""
    steps = {a}
    for _ in range(skipped + 1):
        steps = {n for x in steps for n in ((x[0] + 1, 0), (x[0], x[1] + 1))}
    return b in steps


def chapter_map(pages, toc, profile=Profile()):
    """Chapters from numbered bookmarks, checked against opening pages and the contents list."""
    chapters = []
    for level, title, position in toc:
        match = re.match(r"(\d{1,3})[\s.]+(\D.*)", title.strip())
        if match and int(match[1]) == len(chapters) + 1 and 1 <= position <= len(pages):
            chapters.append(dict(number=int(match[1]), title=" ".join(match[2].split()),
                                 first_position=position, method=["bookmark"], conflicts=[]))
    if not chapters:
        return []
    start = chapters[0]["first_position"]
    contents = words(" ".join(p.text for p in pages[:start - 1]))
    openers = {}
    for page in pages[start - 1:]:
        for number in _marks(page, profile)[2]:
            openers.setdefault(number, []).append(page.position)
    for i, chapter in enumerate(chapters):
        page = pages[chapter["first_position"] - 1]
        printed_title = " ".join(" ".join(l.text for l in page.lines if l.size > 14).split())
        cut = re.search(re.escape(chapter["title"]) + r"([^\W\d_].*)", printed_title)
        if cut:                                      # a bookmark that stops inside a word: the page has the rest
            chapter["title"] += cut[1]
        large = words(printed_title)
        chapter["last_position"] = (chapters[i + 1]["first_position"] - 1 if i + 1 < len(chapters)
                                    else len(pages))
        if openers.get(chapter["number"]) == [page.position]:
            chapter["method"].append("opening_number")
        elif chapter["number"] in openers:
            chapter["conflicts"].append("opening_number")
        if words(chapter["title"]) in large:
            chapter["method"].append("opening_title")
        if words(chapter["title"]) in contents:
            chapter["method"].append("contents_list")
    # A later bookmark at or above the chapters' level closes the last chapter.
    level = next(t[0] for t in toc if t[2] == chapters[-1]["first_position"] and t[1].strip()[:1].isdigit())
    after = [t[2] for t in toc if t[0] <= level and t[2] > chapters[-1]["first_position"]]
    if after:
        chapters[-1]["last_position"] = min(after) - 1
    for chapter in chapters:
        chapter["verification_status"] = ("conflicting" if chapter["conflicts"] else
                                          "machine_corroborated" if len(chapter["method"]) > 1 else
                                          "needs_review")
    return chapters


def page_map(pages, chapters, profile=Profile()):
    """One row per PDF page. A printed number must be visible and fit both neighbours."""
    found = [_marks(p, profile) for p in pages]
    starts = [c["first_position"] for c in chapters]
    rows = []
    for page, (numbers, tabs, _) in zip(pages, found):
        i = bisect_right(starts, page.position) - 1
        chapter = chapters[i] if i >= 0 and page.position <= chapters[i]["last_position"] else None
        rows.append(dict(pdf_position=page.position, pdf_label=page.label or None, printed_page=None,
                         chapter_number=chapter and chapter["number"],
                         chapter_title=chapter and chapter["title"],
                         verification_status="unavailable", verification_method=[], confidence=None,
                         conflicts=[], inferred_page=None))
        row = rows[-1]
        if chapter is None:
            continue
        if not page.text.strip() and not page.drawn:
            row["verification_method"].append("blank_page")
            continue
        if len(numbers) == 1:
            row["printed_page"] = show(numbers[0])
            row["verification_method"].append("visible_number")
        elif numbers:
            row["conflicts"].append("several_numbers")
        row["verification_status"] = "conflicting" if row["conflicts"] else "needs_review"
        arabic = [t for t in tabs if t.isdigit()]
        if arabic:
            if arabic == [str(chapter["number"])]:
                row["verification_method"].append("chapter_tab")
            else:
                row["conflicts"].append("chapter_tab")
    body = [(r, printed_form(r["printed_page"]) if r["printed_page"] else None) for r in rows
            if r["chapter_number"] and r["verification_method"] != ["blank_page"]]
    # The end pages after the last chapter are not part of the sequence.
    for k, (row, number) in enumerate(body):
        before = body[k - 1] if k else None
        after = body[k + 1] if k + 1 < len(body) else None
        if number is None:
            if before and before[1]:
                guess = [n for n in ((before[1][0] + 1, 0), (before[1][0], before[1][1] + 1))
                         if after and after[1] and _follows(n, after[1])]
                row["inferred_page"] = show(guess[0]) if len(guess) == 1 else None
            continue
        checks = [_follows(a[1], b[1], b[0]["pdf_position"] - a[0]["pdf_position"] - 1)
                  if a and b and a[1] and b[1] else None
                  for a, b in ((before, body[k]), (body[k], after))]
        if False in checks:
            row["conflicts"].append("sequence")
        elif True in checks:
            row["verification_method"].append("sequence_both" if checks == [True, True] else "sequence_one")
        chapter = chapters[row["chapter_number"] - 1]
        if row["conflicts"]:
            row["verification_status"] = "conflicting"
        elif True in checks and chapter["verification_status"] == "machine_corroborated":
            row["verification_status"] = "machine_corroborated"
            # Not a probability. The share of independent page and chapter signals that were present.
            row["confidence"] = round((1 + sum(c is True for c in checks) +
                                       ("chapter_tab" in row["verification_method"])) / 4, 2)
    return rows


def _toc_sections(pages, toc, chapters):
    """Bookmarks below each chapter as (position, title, full path)."""
    starts = [c["first_position"] for c in chapters]
    entries, stack, base = {}, [], None
    for level, title, position in toc:
        title = " ".join(title.split())
        i = bisect_right(starts, position) - 1
        if i < 0 or position > chapters[i]["last_position"]:
            stack, base = [], None
            continue
        if re.match(rf"{chapters[i]['number']}[\s.]+\D", title) and position == starts[i]:
            stack, base = [], level
            continue
        if base is None or level <= base or _LABEL.match(title):
            continue
        stack = [s for s in stack if s[0] < level] + [(level, title)]
        entries.setdefault(position, []).append((title, " > ".join(s[1] for s in stack)))
    return entries


def _kinds(page, profile):
    """Label each line heading, text, table, figure, reference, furniture or other."""
    kinds, ids = [], []
    mode = label = None
    size = None
    sideways = sum(not l.upright for l in page.lines) > 10
    for line in page.lines:
        text, (x0, y0, x1, y1) = line.text.strip(), line.box
        opening = _LABEL.match(line.text)
        kind, ident = "other", None
        if (not text or not line.upright or y0 < profile.top * page.height or
                y0 > profile.foot * page.height or
                (profile.tab[0] * page.height < y0 < profile.tab[1] * page.height and
                 (x0 < profile.edge * page.width or x1 > (1 - profile.edge) * page.width))):
            # Margin furniture does not end a table or caption that it interrupts.
            kinds.append("sideways" if text and sideways and not line.upright else "furniture")
            ids.append(None)
            continue
        if opening and _is(line.lead_font, line.lead_size, (profile.label,)):
            mode = "table" if opening[2].upper() == "TABLE" else "figure"
            label = opening[1] + ("Table " if mode == "table" else "Figure ") + opening[3]
            kind, ident, size = mode, label, None
        elif _is(line.font, line.size, profile.heading):
            mode, kind = None, "heading"
        elif mode == "table" and _is(line.font, line.size, profile.table):
            # Small print set at eight points ends a table whose cells are smaller.
            if size is None and "Bold" not in line.font and line.size < 8.3:
                size = line.size
            if size is not None and line.size > size + 0.3 and "Bold" not in line.font:
                mode, kind = None, "text"
            else:
                kind, ident = "table", label
        elif mode == "figure" and (_is(line.font, line.size, profile.caption) or
                                   any(s in line.font for s in profile.symbols)):
            kind, ident = "figure", label
        elif _is(line.font, line.size, profile.small):
            mode, kind = None, "reference"
        elif _is(line.font, line.size, profile.body):
            mode, kind = None, "text"
        else:
            mode = None
        kinds.append(kind)
        ids.append(ident)
    return kinds, ids


def _reading_order(page, chosen):
    """Left column, then right. A line crossing the gutter starts a new band."""
    middle, bands, band = page.width / 2, [], []
    for i in sorted(chosen, key=lambda i: (round(page.lines[i].box[1]), page.lines[i].box[0])):
        x0, _, x1, _ = page.lines[i].box
        if x0 < middle - 20 and x1 > middle + 20:
            bands += [band, [i]]
            band = []
        else:
            band.append(i)
    order = []
    for band in bands + [band]:
        order += sorted(band, key=lambda i: (page.lines[i].box[0] >= middle - 10, page.lines[i].box[1],
                                             page.lines[i].box[0]))
    return order


def _match_headings(page, kinds, entries):
    """Pair bookmarks with the visible heading lines that spell them."""
    spelled = [words(l.text) for l in page.lines]
    found, used = {}, set()
    for number, (title, path) in enumerate(entries):
        want, hits = words(title), []
        for i, kind in enumerate(kinds):
            if kind != "heading" or i in used or not spelled[i]:
                continue
            joined, k = spelled[i], i
            while joined != want and want.startswith(joined) and k + 1 < len(kinds) and kinds[k + 1] == "heading":
                k += 1
                joined += spelled[k]
            if joined == want:
                hits.append((i, k))
        if hits:
            found[number] = hits[0]
            used.update(range(hits[0][0], hits[0][1] + 1))
    return found, used


def label_lines(pages, toc, chapters, profile=Profile()):
    """Give every line a kind, a section and the reasons to doubt it.

    Returns one list per page of (kind, identifier, section, doubts).
    """
    entries = _toc_sections(pages, toc, chapters)
    starts = [c["first_position"] for c in chapters]
    report = Counter()
    result, calls = [], {}
    current, chapter, doubt, rank = None, None, None, 0
    for page in pages:
        kinds, ids = _kinds(page, profile)
        i = bisect_right(starts, page.position) - 1
        here = chapters[i]["number"] if i >= 0 and page.position <= chapters[i]["last_position"] else None
        if here != chapter:
            chapter, current, doubt, rank = here, None, None, 0
        labels = [[k, d, None, ()] for k, d in zip(kinds, ids)]
        if here is None:
            result.append([(k, d, None, ("outside_chapters",)) for k, d in zip(kinds, ids)])
            continue
        marks = entries.get(page.position, [])
        found, used = _match_headings(page, kinds, marks)
        report["bookmarks"] += len(marks)
        report["bookmarks_seen"] += len(found)
        path_at = {}
        for number, (first, last) in found.items():
            for k in range(first, last + 1):
                path_at[k] = marks[number][1]
        order = _reading_order(page, [k for k, kind in enumerate(kinds) if kind in ("text", "heading")])
        seen = [k for k in order if k in path_at]
        expected = [first for _, (first, _) in sorted(found.items())]
        in_order = [k for k in seen if k in expected] == expected
        report["pages_in_order"] += in_order
        report["pages_out_of_order"] += not in_order
        missing = len(found) != len(marks)
        for k in order:
            if k in path_at:
                current, doubt = path_at[k], None if in_order else "heading_order"
                rank = _rank(page.lines[k], profile)
            elif kinds[k] == "heading" and words(page.lines[k].text):
                # A deeper heading leaves the bookmarked section true, only less specific.
                deeper = current is not None and _rank(page.lines[k], profile) > rank
                report["deeper_headings" if deeper else "headings_without_bookmark"] += 1
                if _rank(page.lines[k], profile) == profile.standing:
                    # KEY POINTS and REFERENCES are printed headings that name their own section.
                    current, doubt, rank = page.lines[k].text.strip(), None, profile.standing
                elif not deeper:
                    doubt = "heading_without_bookmark"
            labels[k][2] = current or "Chapter opening"
            reasons = [doubt] if doubt else []
            if missing:
                reasons.append("bookmark_not_seen")
            labels[k][3] = tuple(reasons)
        prose = [k for k in order if kinds[k] == "text"]
        joined, offsets = "", []
        for k in prose:
            offsets.append(len(joined))
            joined += page.lines[k].text.replace("\xad", "").strip() + " "
        for match in _CALL.finditer(joined):
            k = prose[bisect_right(offsets, match.start()) - 1]
            for e, number in re.findall(r"(e?)(\d+[A-Z]?\.\d+)", match[3]):
                name = f"{e or match[1]}{'Table' if match[2] == 'Table' else 'Figure'} {number}"
                calls.setdefault((here, name), (labels[k][2], labels[k][3]))
        result.append(labels)
    # A float is set where it fits. Its section is the one whose text first calls it.
    for page, labels in zip(pages, result):
        i = bisect_right(starts, page.position) - 1
        for entry in labels:
            if entry[0] in ("table", "figure") and entry[1] and isinstance(entry, list):
                call = calls.get((chapters[i]["number"], entry[1]))
                entry[2], entry[3] = call if call else (None, ("not_called_in_text",))
    return [[tuple(e) for e in labels] for labels in result], dict(report)


def prose(lines):
    """Join set lines, closing soft hyphens. A real hyphen at a line end is kept."""
    text = ""
    for line in lines:
        piece = " ".join((line.shown or line.text).split())
        if text.endswith("\xad"):
            text = text[:-1] + piece
        else:
            text += ("" if not text or text.endswith("-") else " ") + piece
    return text.replace("\xad", "").strip()


def names_on_title(row):
    """Whether the first line of a table also has its column names, as "Table 7.1 | Morning | Noon" where no corner stands above the
    row names. "Table 7.1 | Doses" is a title in two parts."""
    return row.count("|") > 1 and bool(re.match(r"\W*table\s+\S*\d", row, re.I))


def _columns(cells, edges, at):
    """Which column each left edge belongs to. Centered and right-aligned values start at many places under one heading.

    Two edges are one column where their words stand over one another and never beside each other on a line."""
    edge = lambda l: bisect_right(edges, l.box[0] + 4) - 1
    held, beside = {}, {}
    for l in cells:
        held.setdefault(edge(l), []).append(l)
        beside.setdefault(at(l), set()).add(edge(l))
    apart = {(a, b) for found in beside.values() for a in found for b in found if a != b}
    def over(a, b):
        """How far the best pair of the two stands over one another, as a part of the narrower."""
        return max((min(k.box[2], l.box[2]) - max(k.box[0], l.box[0])) / max(min(k.box[2] - k.box[0], l.box[2] - l.box[0]), 1)
                   for k in held[a] for l in held[b])
    group = {e: {e} for e in held}
    pairs = sorted(((over(a, b), a, b) for a in held for b in held if a < b and (a, b) not in apart), key=lambda p: (-p[0], p[2] - p[1]))
    for share, a, b in pairs:
        if share >= 0.5 and group[a] is not group[b] and not any((x, y) in apart for x in group[a] for y in group[b]):
            group[a] |= group[b]
            for e in group[b]:
                group[e] = group[a]
    return {e: min(found) for e, found in group.items()}


def table_rows(lines):
    """Rebuild rows from positions. Columns come from left edges, rows from line spacing."""
    cells = [l for l in lines if l.text.strip()]
    if not cells:
        return []
    levels = []
    for y in sorted(l.box[1] for l in cells):
        if not levels or y - levels[-1] > 3:
            levels.append(y)
    at = lambda l: bisect_right(levels, l.box[1] + 0.01) - 1
    gaps = [b - a for a, b in zip(levels, levels[1:])]
    pitch = Counter(round(g, 1) for g in gaps if g > 5).most_common(1)
    pitch = min((g for g in gaps if g > 5), default=9) if not pitch else min(
        pitch[0][0], min(g for g in gaps if g > 5) * 1.15)
    edges = []
    for x, n in sorted(Counter(round(l.box[0] / 4) * 4 for l in cells).items()):
        if not edges or x - edges[-1] > 14:
            edges.append(x)
    spaced = any(g > pitch * 1.2 for g in gaps[2:])
    first = {at(l) for l in cells if l.box[0] < edges[0] + 14}
    rows, row = [], []
    for n in range(len(levels)):
        if n and (gaps[n - 1] > pitch * 1.2 if spaced else n in first):
            rows.append(row)
            row = []
        row += [l for l in cells if at(l) == n]
    rows.append(row)
    result, placed, column = [], [], _columns(cells, edges, at)
    for row in rows:
        columns = {}
        for line in row:
            columns.setdefault(column[bisect_right(edges, line.box[0] + 4) - 1], []).append(line)
        placed.append(columns)
    # The grid: the columns of the fullest row, which names them, and every column that a row of values uses.
    # The first row will not do. The corner above the row names is often empty, and every blank after it would close up.
    # A title, a note or one spanning label is left as it is: it must not become a row of invented values.
    titled = lambda columns: re.match(r"\W*table\s+\S*\d", columns[min(columns)][0].text, re.I)
    multi = [columns for columns in placed if len(columns) > 1 and not titled(columns)]
    grid = set(max(multi, key=len, default=()))
    grid.update(*(columns for columns in multi if any(re.search(r"\d", l.text) for found in columns.values() for l in found)))
    # Without a corner the column names can stand on the title's own line. They still say which columns there are.
    for columns in placed:
        if len(columns) > 1 and titled(columns) and len(grid) > 1 and grid < columns.keys():
            grid = set(columns)
    for columns in placed:
        # Blank fields are significant even at the end. Never shift an evening value into an empty morning column.
        positions = sorted(grid if columns in multi and columns.keys() <= grid else columns)
        text = " | ".join(prose(sorted(columns.get(c, ()), key=lambda l: (round(l.box[1]), l.box[0])))
                          for c in positions).rstrip()
        if text:
            result.append(text)
    return result
