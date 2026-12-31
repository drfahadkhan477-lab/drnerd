"""Turn an index's own sentences into claims that are true, and into claims that are false in a known way.

Then count how many of each the answer checks let through (tools/apex_api.py, tools/apex_claims.py). No model is asked,
and nothing but counts is printed. The false claims are made by rule, so a high share here says that these faults are
caught, not that every fault is. The true ones are lightly reworded, so real answers can be refused more often.
"""
import argparse
from collections import Counter
import json
from pathlib import Path
import random
import re

from .apex_chroma import IndexProblem
from .apex_claims import _AGAINST, _DRUG, _FOR, cells, heads, quantities

_SWAP = {"\u2265": "less than ", ">": "less than ", "\u2264": "more than ", "<": "more than "}
_WORDED = {"\u2265": "at least ", ">": "more than ", "\u2264": "at most ", "<": "less than "}
_UNIT = {"mg": "\u03bcg", "mm Hg": "cm", "hours": "days", "days": "weeks", "weeks": "months", "months": "years",
         "years": "months", "mm": "cm", "ms": "seconds", "minutes": "hours", "cm": "mm", "mL": "mg"}


def _first(pattern, put, text):
    changed, n = re.subn(pattern, put, text, count=1)
    return changed if n and changed != text else None


def true_claims(text):
    yield "as printed", text
    yield "limit in words", _first(r"[\u2265\u2264<>]\s?(?=\d)", lambda m: _WORDED[m[0].strip()], text)
    yield "unit closed up", _first(r"(?<=\d) (?=mm Hg|mg|ms|cm|mm)\b", "", text)


def false_claims(text, others, rng):
    yield "threshold turned round", _first(r"[\u2265\u2264<>]\s?(?=\d)", lambda m: _SWAP[m[0].strip()], text)
    unit = next(((v, u) for v, u, _ in quantities(text) if u in _UNIT), None)
    if unit:
        yield "wrong unit", _first(rf"(?<![\d.,])({re.escape(unit[0])}[\s-]?){re.escape(unit[1])}(?![\w/])",
                                   lambda m: m[1] + _UNIT[unit[1]], text)
    yield "another number", _first(r"(?<![\d.,\w])\d+(?:\.\d+)?(?![\d.,\w])", lambda m: str(float(m[0]) * 3 + 1).removesuffix(".0"), text)
    if _AGAINST.search(text) and not _FOR.search(_AGAINST.sub(" ", text)):
        yield "reversed advice", _first(_AGAINST.pattern, "recommended", text) if re.search("contraindicated", text) else _first(
            r"\b(should|must) not\b", r"\1", text)
    yield "dropped negation", _first(r"\b(did|does|do|is|are|was|were|has|have|had|should|can|may|could|would) not\b", r"\1", text)
    if not re.search(r"\b(?:not|no|without|never|cannot|avoid\w*|contraindicat\w*|lack\w*|absen\w+)\b", text, re.I):
        yield "added negation", _first(r"\b(is|are|was|were|should|can|may)\b", r"\1 not", text)
    names = [m[0] for m in _DRUG.finditer(text) if m[0].islower() and len(m[0]) > 6]
    absent = [o for o in others if o not in text.casefold()]
    if names and absent:
        other = rng.choice(absent)
        yield "another medicine", _first(rf"\b{names[0]}\b", other, text)


def audit(chunks, *, sample=4000, seed=1):
    from .apex_api import Claim, _problem
    rng = random.Random(seed)
    prose = [c for c in chunks if c.content_type == "text"]
    others = sorted({m[0] for c in prose for m in _DRUG.finditer(c.text) if m[0].islower() and len(m[0]) > 6})
    if not prose or len(others) < 2:
        raise IndexProblem("Too little prose to test on")
    good, bad, missed, refused = Counter(), Counter(), Counter(), Counter()
    for chunk in rng.sample(prose, min(sample, len(prose))):
        sentences = [s for s in re.split(r"(?<=[.])\s+(?=[A-Z])", chunk.text)
                     if 6 <= len(s.split()) <= 45 and not re.search(r"[\[\]\n]", s)]
        if not sentences:
            continue
        text = rng.choice(sentences)

        def verdict(claim, hit=chunk):
            # Longer than a model may write, so built without the schema's length limit.
            return _problem("", Claim.model_construct(ref=1, evidence=text, text=claim), [hit])

        for kind, claim in true_claims(text):
            if claim:
                good[kind] += 1
                refused[kind] += verdict(claim) is not None
        for kind, claim in false_claims(text, others, rng):
            if claim:
                bad[kind] += 1
                missed[kind] += verdict(claim) is None
        bad["cited to another passage"] += 1
        missed["cited to another passage"] += verdict(text, rng.choice([c for c in rng.sample(prose, 2) if text not in c.text])) is None
    return dict(true_claims={k: dict(tried=n, refused=refused[k]) for k, n in good.items()},
                false_claims={k: dict(tried=n, let_through=missed[k]) for k, n in sorted(bad.items())},
                refused_of_true=round(sum(refused.values()) / sum(good.values()), 4),
                caught_of_false=round(1 - sum(missed.values()) / sum(bad.values()), 4))


def tables(chunks, *, seed=1):
    """Ask for one value of a row by its column, and claim it, then the value of another column and of another row."""
    from .apex_api import Claim, _problem
    rng, counts = random.Random(seed), Counter()
    digit = re.compile(r"\d")
    for chunk in chunks:
        lines = chunk.text.split("\n") if chunk.content_type == "table" else []
        top = heads(lines) if len(lines) > 3 else 0
        names = next((cells(line) for line in reversed(lines[:top]) if "|" in line and not digit.search("".join(cells(line)[1:]))), [])
        rows = [(line, row) for line in lines[top:] for row in [cells(line)] if len(row) == len(names) > 1 and row[0] and not digit.search(row[0])]
        for line, row in rng.sample(rows, min(2, len(rows))):
            valued = [i for i in range(1, len(row)) if names[i] and digit.search(row[i]) and len(row[i]) < 25]
            if not valued:
                continue
            column = rng.choice(valued)
            place = f"{names[column]} for {row[0]}"

            def passes(value):
                return _problem(f"What is the {place}?", Claim.model_construct(ref=1, evidence=line.strip(), text=f"The {place} is {value}."), [chunk]) is None

            tried = {"true": [row[column]], "other column": [row[i] for i in valued if row[i] != row[column] and names[i] != names[column]],
                     "other row": [other[column] for _, other in rows if digit.search(other[column]) and other[column] != row[column]]}
            for kind, values in tried.items():
                if values:
                    counts[kind] += 1
                    counts[kind + " passed"] += passes(rng.choice(values))
    return {"true_values": dict(tried=counts["true"], refused=counts["true"] - counts["true passed"]),
            **{f"value_of_{kind.replace(' ', '_')}": dict(tried=counts[kind], let_through=counts[kind + " passed"]) for kind in ("other column", "other row")}}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("index", type=Path)
    parser.add_argument("--sample", type=int, default=4000)
    parser.add_argument("--seed", type=int, default=1)
    args = parser.parse_args()
    try:
        from .apex_api import load_index
        chunks = load_index(args.index, allow_machine=True).chunks
        print(json.dumps({**audit(chunks, sample=args.sample, seed=args.seed), "tables": tables(chunks, seed=args.seed)}, indent=1))
        return 0
    except IndexProblem as exc:
        print(json.dumps({"error": str(exc)}))
    except Exception:
        print(json.dumps({"error": "Cannot run the audit on this index"}))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
