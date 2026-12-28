"""Give a book file its abbreviations written out, and everyday phrases with the book's own words for them.

The abbreviations come from the book, where it says "atrial fibrillation (AF)" (Schwartz and Hearst, PSB 2003). The
phrases come from two public lists the owner downloads: the Consumer Health Vocabulary's concepts and terms file, and
MedlinePlus health topics in XML. A phrase is kept where the book prefers another name for the same thing.
"""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import re
import sys
from xml.etree import ElementTree

from .apex_book import FORMAT
from .apex_chroma import IndexProblem

LONGEST, SEEN, MORE = 5, 3, 3        # words in a phrase; passages that hold the book's name; times it outnumbers the other
_SHORT = re.compile(r"\(([A-Za-z][A-Za-z0-9/-]{1,9}?)(s?)(?:[;,][^)]*)?\)")


def written_out(short, before):
    """The words before "(short)" that it stands for: its letters, found backwards, the first at a word's start."""
    at = len(before) - 1
    for n in range(len(short) - 1, -1, -1):
        letter = short[n].lower()
        if not letter.isalnum():
            continue
        while at >= 0 and (before[at].lower() != letter or (n == 0 and at > 0 and before[at - 1].isalnum())):
            at -= 1
        if at < 0:
            return None
        at -= 1
    return before[before.rfind(" ", 0, at + 1) + 1:]


def abbreviations(passages):
    found = defaultdict(Counter)
    for text in passages:
        for match in _SHORT.finditer(text):
            short = match[1]
            if sum(c.isupper() for c in short) < 2:
                continue
            before = re.split(r"[.;:(]", text[max(0, match.start() - 120):match.start()])[-1].split()
            long = written_out(short, " ".join(before[-min(len(short) + 5, len(short) * 2):]))
            if long and len(short) + 2 < len(long) and len(long.split()) <= len(short) + 3 and not re.search(r"\d{3}", long):
                found[short][re.sub(r"(?<=[^s])s$", "", long.lower()) if match[2] else long.lower()] += 1
    # Once could be a chance match of letters. A second sense that is nearly as common would mislead, so both are given.
    result = {}
    for short, longs in found.items():
        if sum(longs.values()) > 1:
            (first, n), *rest = longs.most_common(2)
            other = rest and rest[0][1] * 3 > n and _apart(first, rest[0][0])
            result[short] = f"{first} or {rest[0][0]}" if other else first
    return dict(sorted(result.items()))


def _apart(a, b):
    stems = [{w[:5] for w in re.findall(r"[a-z]+", x)} for x in (a, b)]
    return not stems[0] & stems[1]


def _plain(text):
    return " ".join(re.findall(r"[a-z0-9]+", text.lower()))


def names(vocabulary=None, topics=None):
    """Sets of names for one thing each."""
    groups = defaultdict(set)
    if vocabulary:
        for line in vocabulary.read_text(encoding="utf-8", errors="replace").split("\n"):
            cells = line.split("\t")
            if len(cells) > 7 and cells[7] != "yes":                      # not one marked as misspelled
                groups[cells[0]].update(c for c in cells[1:4] if c and c != "\\N" and "," not in c)
    if topics:
        for n, topic in enumerate(ElementTree.parse(topics).getroot().iter("health-topic")):
            if topic.get("language") == "English" and not re.search("[&,]", topic.get("title")):
                groups["topic", n].update([topic.get("title")], (a.text for a in topic.iter("also-called") if a.text))
    return [{_plain(name) for name in group if 2 < len(name) <= 60} - {""} for group in groups.values()]


def everyday(passages, groups):
    wanted = {name for group in groups for name in group if name.count(" ") < LONGEST}
    held = Counter()
    for text in passages:
        said = _plain(text).split()
        held.update({" ".join(said[i:i + n]) for n in range(1, LONGEST + 1) for i in range(len(said) - n + 1)} & wanted)
    best = {}
    for group in groups:
        own = max(sorted(group), key=held.__getitem__, default="")
        if held[own] < SEEN:
            continue
        for name in group & wanted:
            new = {w.rstrip("s") for w in own.split()} - {w.rstrip("s") for w in name.split()}
            if new and held[name] * MORE <= held[own] > best.get(name, ("", 0))[1]:
                best[name] = (own, held[own])
    return {name: own for name, (own, _) in sorted(best.items())}


def main():
    parser = argparse.ArgumentParser(prog="apex_words", description=__doc__.splitlines()[0])
    parser.add_argument("book", type=Path, help="the file apex_book wrote")
    parser.add_argument("output", type=Path, help="a new .json file, outside Git")
    parser.add_argument("--vocabulary", type=Path, help="CHV_concepts_terms_flatfile_….tsv")
    parser.add_argument("--topics", type=Path, help="mplus_topics_….xml")
    args = parser.parse_args()
    try:
        data = json.loads(args.book.read_text(encoding="utf-8"))
        if data.get("format") != FORMAT:
            raise IndexProblem("This is not a book file")
        texts = [data["sections"][p[1]] + ". " + p[6] for p in data["passages"]]
        data["short"] = abbreviations(p[6] for p in data["passages"])
        data["says"] = everyday(texts, names(args.vocabulary, args.topics))
        with open(args.output, "x", encoding="utf-8") as out:
            json.dump(data, out, ensure_ascii=False, separators=(",", ":"))
    except IndexProblem as error:
        sys.exit(str(error))
    except FileExistsError:
        sys.exit("The output file already exists")
    except Exception as error:  # a message could quote a private path or passage
        sys.exit(f"Could not add the words ({type(error).__name__})")
    print(json.dumps(dict(abbreviations=len(data["short"]), phrases=len(data["says"]), bytes=args.output.stat().st_size)))


if __name__ == "__main__":
    main()
