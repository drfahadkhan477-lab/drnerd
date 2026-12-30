"""Measure the textbook search on invented passages and questions. No book, model or network.

    python -m tools.apex_benchmark             the report
    python -m tools.apex_benchmark --record    also write it to the baseline that tests/test_apex_benchmark.py holds

It runs the keyword half of the search alone: as it is, and with the medical wording the server uses. Vectors and the
rerankers need downloaded models and a real index, which tools/apex_evaluate.py measures on the owner's computer. Without
a reranker nothing is held back, so abstention is not measured here. The passages are invented and teach nothing.
"""
import argparse
import json
from pathlib import Path

from .apex_evaluate import identity, parts, ranking, summary
from .apex_rag import Chunk, HybridIndex
from .apex_terms import generics, words

FOLDER = Path(__file__).resolve().parents[1] / "tests" / "fixtures" / "apex-benchmark"
TIMES = ("median_seconds", "p95_seconds", "slowest_seconds")


def load(path=FOLDER / "benchmark.json"):
    held = json.loads(path.read_text(encoding="utf-8"))
    return [Chunk(source=held["source"], **p) for p in held["passages"]], held["questions"]


def searches(chunks):
    plain = HybridIndex(chunks)
    medical = plain.reworded(words, heading_weight=2)
    return dict(keywords=(plain, lambda q, k: plain.search(q, limit=k)),
                medical_keywords=(medical, lambda q, k: medical.search(q, limit=k, also=generics(q))))


def report(chunks, questions, made=searches):
    """The scores of each search, and where each question's first right passage stood. No times: they differ each run."""
    found = {}
    for name, (index, search) in made(chunks).items():
        rows = ranking(index, questions, search)
        keyed = [q["id"] for q in questions if q.get("gold")]
        found[name] = dict({k: v for k, v in summary(rows).items() if k not in TIMES}, **parts(rows),
                           first_right={q: r["first"] for q, r in zip(keyed, rows)})
    return found


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--record", action="store_true", help="Write the baseline. A question lost since the last one shows in the diff")
    args = parser.parse_args()
    chunks, questions = load()
    measured = identity(HybridIndex(chunks), questions)
    found = report(chunks, questions)
    if args.record:
        kept = dict({k: measured[k] for k in ("passages", "index", "questions")}, **found)
        (FOLDER / "baseline.json").write_text(json.dumps(kept, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(dict(measured=measured, **found), indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
