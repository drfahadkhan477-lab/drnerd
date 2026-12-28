"""Write a finished index as one book file that Systole can search on an iPad, with no computer.

The file holds the passages and where they are printed. It holds no vectors, no database
identifiers and no paths. It is licensed text: keep it out of Git and off any website.
"""
import argparse
import json
from pathlib import Path
import re
import sys

from .apex_chroma import IndexProblem


FORMAT, VERSION = "systole-book", 1
KINDS = ("text", "table", "figure")


def _reading_text(chunk):
    """Join words and lines that were only divided to fit the column. A table keeps its rows."""
    text = re.sub("\xad\\s*", "", chunk.text)
    if chunk.content_type == "table":
        return re.sub(r"\n\s*\n+", "\n", re.sub(r"[ \t]+", " ", text)).strip()
    return re.sub(r"\s+", " ", re.sub(r"(?<=\w)-\n(?=\w)", "-", text)).strip()


def book(chunks):
    """Return the book as plain data, in the order the index holds it."""
    chunks = list(chunks)
    titles = {c.source for c in chunks}
    if len(titles) != 1:
        raise IndexProblem("Expected the passages of one book")
    chapters, sections, passages = {}, {}, []
    for c in chunks:
        passages.append([
            chapters.setdefault(c.chapter, len(chapters)), sections.setdefault(c.section, len(sections)),
            c.page_label or str(c.page), KINDS.index(c.content_type), c.table_id or c.figure_id or "",
            int(c.verification == "owner_confirmed"), _reading_text(c)])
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
        data = book(load_index(args.index, allow_machine=args.allow_machine_corroborated).chunks)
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
