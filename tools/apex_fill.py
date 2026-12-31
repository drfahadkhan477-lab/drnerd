"""Put back what a page holds beyond its numbered sections, tables and captions.

Some print has a sure page and chapter but no sure section, and some no caption: the unnumbered tables that carry a
guideline's classes of recommendation, tables set sideways, and the words drawn inside a flowchart. It was left out.
Here it is cited by its page and chapter, and by a section only where the page has just one.
"""
from dataclasses import replace
import re

from .apex_rag import page_fields
from .apex_structure import _LABEL, _is, _kinds, Profile, prose, words

# Doubts about the heading above a line. Its page and chapter are not in doubt.
_SECTION_ONLY = {"bookmark_not_seen", "heading_order", "heading_without_bookmark", "not_called_in_text", "no_section"}
_EVIDENCE = ("text", "table", "figure")
_HEAD = (("Frutiger", 8.0),)                               # with BoldCn: the column heads of an unnumbered table
_CELL = (("Frutiger", 7.5),)
_ART = 1600                                                # characters of a figure's own words that are kept


def _turned(page):
    """A page whose table is set sideways, read with its top at the left."""
    lines = []
    for line in page.lines:
        x0, y0, x1, y1 = line.box
        if line.upright:                                     # a short cell is as wide as it is tall, so its shape says nothing
            lines.append(replace(line, text="", shown=""))
        else:
            lines.append(replace(line, box=(page.height - y1, x0, page.height - y0, x1), upright=True))
    return replace(page, width=page.height, height=page.width, lines=lines)


def _over(a, b):
    return min(a[2], b[2]) > max(a[0], b[0])


def _loose(page, kinds, profile):
    """Lines of tables that have no number, as (line, run). A run goes on to the next heading, prose or caption."""
    found, run, on = [], 0, False
    for k, (line, kind) in enumerate(zip(page.lines, kinds)):
        if kind in ("furniture", "blank", "sideways") or not line.text.strip():
            continue
        cell = kind == "other" and _is(line.font, line.size, _CELL)
        head = kind == "text" and "BoldCn" in line.font and _is(line.font, line.size, _HEAD)
        more = on and kind in ("other", "text") and _is(line.font, line.size, profile.table)
        if cell or head or more:
            run += not on
            on = True
            found.append((k, run))
        else:
            on = False
    return found


def _art(page, kinds, captions):
    """The words drawn inside each figure, for the caption they stand over."""
    held = {}
    for line, kind in zip(page.lines, kinds):
        text = " ".join((line.shown or line.text).split())
        if (kind != "other" or not line.upright or not re.search(r"[A-Za-z]{3}", text)
                or any(f in line.font for f in ("Cheltenham", "Frutiger")) or _LABEL.match(text)):
            continue
        near = [(box[1] - line.box[3], name) for name, box in captions.items()
                if len(captions) == 1 or (box[1] >= line.box[3] - 4 and _over(box, line.box))]
        if near:
            held.setdefault(min(near)[1], []).append((round(line.box[1] / 6), line.box[0], text))
    kept = {}
    for name, found in held.items():
        said = "; ".join(dict.fromkeys(t for _, _, t in sorted(found)))
        if len(said.split()) >= 4:
            kept[name] = said if len(said) <= _ART else said[:_ART].rsplit(";", 1)[0]
    return kept


def _grades(lines):
    """A small box of classes and levels as one sentence, such as [ACC 2021: COR 1, LOE A; ESC 2021: COR I, LOE B]."""
    text = lambda l: " ".join((l.shown or l.text).split())
    mid = lambda l: (l.box[0] + l.box[2]) / 2
    heads = [l for l in lines if text(l) in ("COR", "LOE")]
    if len(heads) not in (2, 4) or len(lines) > 16:
        return None
    y = heads[0].box[1]
    if any(abs(h.box[1] - y) > 4 for h in heads):
        return None
    heads.sort(key=mid)
    above = sorted((l for l in lines if l.box[1] < y - 4), key=mid)
    below = [l for l in lines if l.box[1] > y + 4]
    values = [[text(l) for l in below if min(heads, key=lambda h: abs(mid(h) - mid(l))) is head] for head in heads]
    if not all(len(v) == 1 for v in values) or len(above) not in (0, len(heads) // 2):
        return None
    parts = [", ".join(f"{text(h)} {v[0]}" for h, v in zip(heads[i:i + 2], values[i:i + 2])) for i in range(0, len(heads), 2)]
    return "[" + "; ".join(f"{text(a)}: {p}" for a, p in zip(above, parts)) + "]" if above else "[" + "; ".join(parts) + "]"


def fill(pages, rows, annotated, profile=Profile()):
    """Return (pages, annotated, art) for apex_corroborate.passages, with those lines placed.

    pages holds sideways tables turned upright. art maps (position, figure) to the words inside that figure.
    """
    pages, by_page, art = list(pages), {}, {}
    for entry in annotated:
        by_page.setdefault(entry[0], []).append(entry)
    result = []
    for position, entries in by_page.items():
        row, page = rows[position - 1], pages[position - 1]
        if row["verification_status"] != "machine_corroborated" or any("text_layer_differs" in e[4] for e in entries):
            result += entries
            continue
        chapter = f"{row['chapter_number']}. {row['chapter_title']}"
        number, label = page_fields(row["printed_page"])
        sections = {e[3][1] for e in entries if e[3] and e[3][4] == "text"}
        section = sections.pop() if len(sections) == 1 else chapter
        if section == "REFERENCES":
            section = chapter

        def cite(kind, name=None, section=section):
            return (chapter, section, number, label, kind, name if kind == "table" else None,
                    name if kind == "figure" else None)

        out = list(entries)
        for k, (_, n, kind, meta, reasons) in enumerate(entries):
            if meta and meta[1] == "REFERENCES":               # print set after the reference list belongs to the chapter
                out[k] = (position, n, kind, cite(kind, meta[5] or meta[6], chapter), ())
            elif kind in _EVIDENCE and not meta and set(reasons) <= _SECTION_ONLY:
                name = _name(page.lines, entries, k) if kind != "text" else None
                out[k] = (position, n, kind, cite(kind, name, chapter if kind == "text" else section), ())
        kinds = [e[2] for e in out]
        labels = [(page.lines[e[1]], e[3]) for e in out if e[2] == "table" and e[3] and _LABEL.match(page.lines[e[1]].text)]
        loose = {}
        for n, run in _loose(page, kinds, profile):
            loose.setdefault(run, []).append(n)
        shown = {}
        for run, held in list(loose.items()):
            grades = _grades([page.lines[n] for n in held])
            if grades:                                          # it grades the advice beside it, so it stays in that text
                home = next((out[n][3] for n in held if out[n][3]), cite("text", None, chapter))
                shown.update(dict.fromkeys(held, ""))
                shown[min(held, key=lambda n: page.lines[n].box[1])] = grades
                for n in held:
                    out[n] = (position, n, "text", home, ())
                del loose[run]
        if shown:
            page = replace(page, lines=[replace(l, shown=shown[n], text=shown[n]) if n in shown else l
                                        for n, l in enumerate(page.lines)])
            pages[position - 1] = page
        for n, run in ((n, run) for run, held in loose.items() for n in held):
            box = page.lines[n].box
            above = [(box[1] - l.box[1], m) for l, m in labels if l.box[1] <= box[1] and abs(l.box[0] - box[0]) < page.width]
            # A run under a numbered table's title on the same page is that table's own body.
            meta = min(above, key=lambda a: a[0])[1] if above and not _between(page, kinds, above, box) else None
            out[n] = (position, n, "table", meta or cite("table"), () if meta else ("unnumbered", run))
        if sum(k == "sideways" for k in kinds) > 10:
            turned = _turned(page)
            found, names = _kinds(turned, profile)
            lines = list(page.lines)
            for n, (kind, name) in enumerate(zip(found, names)):
                if kinds[n] == "sideways" and (kind in ("table", "figure") or _is(turned.lines[n].font, turned.lines[n].size,
                                                                                    profile.table)):
                    lines[n] = turned.lines[n]
                    kind = kind if kind == "figure" else "table"
                    out[n] = (position, n, kind, cite(kind, name), () if name else ("unnumbered", 0))
            pages[position - 1] = replace(page, lines=lines)
        captions = {}
        for e in out:
            if e[2] == "figure" and e[3] and e[3][6] and page.lines[e[1]].upright:
                captions.setdefault(e[3][6], page.lines[e[1]].box)
        for name, text in _art(page, kinds, captions).items() if captions else ():
            art[position, name] = text
        result += out
    return pages, result, art


def _name(lines, entries, k):
    """The number of the table or figure a line belongs to: the last caption of its kind before it."""
    for _, n, kind, meta, _ in reversed(entries[:k + 1]):
        match = _LABEL.match(lines[n].text)
        if match and kind == entries[k][2]:
            return match[1] + ("Table " if kind == "table" else "Figure ") + match[3]
        if meta and kind == entries[k][2]:
            return meta[5] or meta[6]
    return None


def _between(page, kinds, above, box):
    """Whether prose or a heading stands between a numbered table's title and this line."""
    top = box[1] - min(a[0] for a in above)
    return any(kind in ("text", "heading") and top < line.box[1] < box[1] and _over(line.box, box)
               and len(words(line.text)) > 30 for line, kind in zip(page.lines, kinds))
