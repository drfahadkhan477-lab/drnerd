"""Write a finished index as one book file that Systole can search on an iPad, with no computer.

The file holds the passages and where they are printed. It holds no vectors, no database
identifiers and no paths. It is licensed text: keep it out of Git and off any website.
"""
import argparse
from dataclasses import replace
import json
from pathlib import Path
import re
import sys

from .apex_chroma import IndexProblem


FORMAT, VERSION = "systole-book", 1
KINDS = ("text", "table", "figure")


def _reading_text(chunk):
    """Join words and lines that were only divided to fit the column. A table keeps its rows, a list its points."""
    text = re.sub("\xad\\s*", "", chunk.text)
    if chunk.content_type == "table":
        return re.sub(r"\n\s*\n+", "\n", re.sub(r"[ \t]+", " ", text)).strip()
    text = re.sub(r"\s+", " ", re.sub(r"(?<=\w)-\n(?=\w)", "-", text)).strip()
    return re.sub(r"\s*(\u2022 )", r"\n\1", text).strip()


def _ends(chunk):
    """The page that a passage ends on."""
    return chunk.page_end or chunk.page_label or str(chunk.page)


def _pages(first, last):
    """One page, or the first and the last of a run. The app refuses a book file with any other label."""
    return first if first == last else f"{first}\u2013{last}"


_ENDED = re.compile(r"[.!?:][\"\u201d\u2019)\]\u00b2\u00b3\u00b9\u2070-\u207b]*$")


def _continues(before, after):
    """Whether after goes on with the sentence that before was left in at the foot of a page.

    A passage that already runs over a page end was joined when the index was made. What follows it there is another
    passage, even where its own last words have no full stop.
    """
    return (before.page_end is None and before.content_type == after.content_type == "text" and before.chapter == after.chapter
            and before.section == after.section and before.verification == after.verification
            and 0 < after.page - before.page + ((after.page_label or "") != (before.page_label or "")) <= 3
            and not _ENDED.search(before.text.strip()))


def _rest(text):
    """How much of a page's first passage finishes the sentence that began on the page before."""
    cut = re.search(r"[.!?][\"\u201d\u2019)\]]*(?=\s+[A-Z(\u201c\u2022]|$)", text)
    end = cut.end() if cut else len(text)
    return len(text) if len(text) - end < 80 else end        # too little would be left to stand alone


def whole_sentences(chunks):
    """The index's passages with each sentence that a page end cuts kept whole, in the passage where it began."""
    kept, last = [], None                                    # the text passage before, and where its words now stand
    for c in chunks:
        if last and _continues(last[0], c):
            at, text = last[1], c.text.strip()
            end, home = _rest(text), kept[at]
            # A passage that is taken in whole brings the page that it ends on. One that is not ends its sentence at once.
            kept[at] = replace(home, page_end=c.page_label or str(c.page) if text[end:].strip() else _ends(c),
                               text=home.text + ("" if home.text.endswith(("-", "\u2013")) else " ") + text[:end])
            if not text[end:].strip():
                last = (c, at)
                continue
            c = replace(c, text=text[end:].strip())
        kept.append(c)
        if c.content_type == "text":
            last = (c, len(kept) - 1)
    return kept


def book(chunks):
    """Return the book as plain data, in the order the index holds it.

    The index cuts at every page, so that each passage has one page. A reader meets half a sentence there. Here the
    rest of it is moved back to where it began, and that passage gives both pages.
    """
    chunks = list(chunks)
    titles = {c.source for c in chunks}
    if len(titles) != 1:
        raise IndexProblem("Expected the passages of one book")
    chapters, sections, passages = {}, {}, []
    last = None                                              # the text passage before, and its row
    for c in chunks:
        text, first = _reading_text(c), c.page_label or str(c.page)
        if last and _continues(last[0], c):
            end = _rest(text)
            row = last[1]
            row[6] += ("" if row[6].endswith(("-", "\u2013")) else " ") + text[:end]
            text = text[end:].strip()
            row[2] = _pages(row[2].split("\u2013")[0], first if text else _ends(c))
            if not text:
                last = (c, row)
                continue
        row = [chapters.setdefault(c.chapter, len(chapters)), sections.setdefault(c.section, len(sections)),
               _pages(first, _ends(c)), KINDS.index(c.content_type), c.table_id or c.figure_id or "",
               int(c.verification == "owner_confirmed"), text]
        passages.append(row)
        if c.content_type == "text":
            last = (c, row)
    return dict(format=FORMAT, version=VERSION, title=titles.pop(), chapters=list(chapters),
                sections=list(sections), passages=passages)


def main():
    parser = argparse.ArgumentParser(prog="apex_book", description=__doc__.splitlines()[0])
    parser.add_argument("index", type=Path, help="the finished index ZIP")
    parser.add_argument("output", type=Path, help="a new .json file, outside Git")
    parser.add_argument("--allow-machine-corroborated", action="store_true",
                        help="include passages whose printed page was read by machine")
    args = parser.parse_args()
    from .apex_api import load_index
    try:
        index = load_index(args.index, allow_machine=args.allow_machine_corroborated)
        data = book(index.chunks)
        digest = getattr(index, "pdf_sha256", None)
        if digest is not None:
            if not isinstance(digest, str) or not re.fullmatch("[a-f0-9]{64}", digest):
                raise IndexProblem("Invalid PDF fingerprint")
            data["pdf_sha256"] = digest
        with open(args.output, "x", encoding="utf-8") as out:
            json.dump(data, out, ensure_ascii=False, separators=(",", ":"))
    except IndexProblem as error:
        sys.exit(str(error))
    except FileExistsError:
        sys.exit("The output file already exists")
    except Exception as error:  # a message could quote a private path or passage
        sys.exit(f"Could not write the book ({type(error).__name__})")
    print(json.dumps(dict(passages=len(data["passages"]), chapters=len(data["chapters"]),
                          owner_confirmed=sum(p[5] for p in data["passages"]),
                          bytes=args.output.stat().st_size)))


if __name__ == "__main__":
    main()
