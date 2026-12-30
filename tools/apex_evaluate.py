"""Measure retrieval and answers against a private question file. Prints numbers only.

Each question is {"question", "topic", "kind", "gold"}. gold lists what a right passage must
satisfy: {"chapters": [58], "must": ["regular expression", ...], "type": "table"}. It is
checked against every passage in the index, not only the retrieved ones, so the search
cannot mark its own work. With "anywhere": true a passage of any chapter can be right, and
chapters only says where the answer is expected. A question without gold is one the book
should not answer.

Choose settings on one file and report another that no setting was chosen on.
"""
import argparse
from collections import Counter, defaultdict
import json
from math import ceil, log2
from pathlib import Path
import re
import time

from .apex_chroma import IndexProblem


def chapter_number(chunk):
    match = re.match(r"\d+", chunk.chapter)
    return int(match[0]) if match else None


def relevant(chunks, gold):
    """Positions of every passage that satisfies the answer key."""
    chapters = set(gold["chapters"])
    left = [i for i, c in enumerate(chunks) if (gold.get("anywhere") or chapter_number(c) in chapters)
            and c.content_type == gold.get("type", c.content_type)]
    # The pattern with the fewest choices first: it is the quickest and leaves the fewest passages to the others.
    for pattern in sorted((re.compile(p) for p in gold["must"]), key=lambda p: p.pattern.count("|")):
        left = [i for i in left if pattern.search(f"{chunks[i].section} {chunks[i].text}")]
    return set(left)


def ranking(index, questions, search, *, depth=10):
    """Search every keyed question. search(question, limit) returns chunks."""
    place = {c.id: i for i, c in enumerate(index.chunks)}
    page = lambda c: (c.source, c.page_label or str(c.page))
    rows = []
    for item, gold in keys(index, questions):
        pages = {page(index.chunks[i]) for i in gold}
        table = any(index.chunks[i].content_type == "table" for i in gold)
        started = time.perf_counter()
        hits = search(item["question"], depth)
        seconds = time.perf_counter() - started
        ranks = [r for r, c in enumerate(hits, 1) if place[c.id] in gold]
        ideal = sum(1 / log2(r + 1) for r in range(1, min(len(gold), depth) + 1))
        rows.append(dict(topic=item["topic"], kind=item["kind"], first=ranks[0] if ranks else None,
                         precision=sum(r <= 5 for r in ranks) / 5, seconds=seconds,
                         ndcg=sum(1 / log2(r + 1) for r in ranks) / ideal, page=bool(hits) and page(hits[0]) in pages,
                         pages=any(page(c) in pages for c in hits[:5]),
                         table=any(c.content_type == "table" and place[c.id] in gold for c in hits[:5]) if table else None,
                         chapter=bool(hits) and chapter_number(hits[0]) in item["gold"]["chapters"]
                         if item["gold"]["chapters"] else None))
    return rows


_last = None, None, None


def keys(index, questions):
    """[(question, positions of its right passages)], worked out once for the same passages and questions."""
    global _last
    if _last[0] is not index.chunks or _last[1] is not questions:
        found = [(item, relevant(index.chunks, item["gold"])) for item in questions if item.get("gold")]
        if not all(gold for _, gold in found):
            raise IndexProblem("An answer key matches no passage")
        _last = index.chunks, questions, found
    return _last[2]


def summary(rows):
    count = len(rows)
    if not count:
        return dict(questions=0)
    seconds = sorted(r["seconds"] for r in rows)
    within = lambda k: round(sum(r["first"] is not None and r["first"] <= k for r in rows) / count, 3)

    def share(name):
        held = [r[name] for r in rows if r[name] is not None]
        return round(sum(held) / len(held), 3) if held else None

    return dict(questions=count, recall_at_1=within(1), recall_at_3=within(3), recall_at_5=within(5),
                recall_at_10=within(10), ndcg_at_10=share("ndcg"),
                mrr=round(sum(1 / r["first"] for r in rows if r["first"]) / count, 3),
                precision_at_5=round(sum(r["precision"] for r in rows) / count, 3),
                first_hit_in_expected_chapter=share("chapter"), first_hit_on_a_right_page=share("page"),
                right_page_in_first_5=share("pages"),
                questions_a_table_answers=sum(r["table"] is not None for r in rows), right_table_in_first_5=share("table"),
                median_seconds=round(seconds[count // 2], 3),
                p95_seconds=round(seconds[max(0, ceil(count * 0.95) - 1)], 3), slowest_seconds=round(seconds[-1], 3))


def answers(index, questions, ask):
    """Send questions through /ask and check each citation against the index and the key.

    citations_in_index: a passage with exactly this location exists. keyed_citations_on_a_gold_location: it is one
    that holds the answer. Neither says that the claim follows from it. Only reading the claim beside it does.
    """
    known = defaultdict(lambda: defaultdict(list))
    for i, c in enumerate(index.chunks):
        known[(c.source, c.chapter, c.section, c.page, c.page_label or str(c.page), c.content_type,
               c.table_id, c.figure_id)][c.page_end].append(i)
    counts, seconds = Counter(), []
    for item in questions:
        started = time.perf_counter()
        status, body = ask(item["question"])
        seconds.append(time.perf_counter() - started)
        group = "keyed" if item.get("gold") else "unanswerable"
        counts[group] += 1
        if status != 200:
            counts[f"{group}_error"] += 1
            continue
        counts[f"{group}_{body['status']}"] += 1
        gold = relevant(index.chunks, item["gold"]) if item.get("gold") else set()
        for c in body["citations"]:
            # A right first page with a wrong last page points the reader to print that the passage does not have.
            begun = known.get((c["source"], c["chapter"], c["section"], c["page"], c["page_label"], c["content_type"],
                               c["table_id"], c["figure_id"]), {})
            places = begun.get(c.get("page_end"), [])
            counts["citations"] += 1
            counts["citations_in_index"] += bool(places)
            counts["citations_with_another_page_range"] += bool(begun) and not places
            if gold:
                counts["keyed_citations"] += 1
                counts["keyed_citations_on_a_gold_location"] += any(i in gold for i in places)
                counts["keyed_citations_in_expected_chapter"] += (
                    int(re.match(r"\d+", c["chapter"])[0]) in item["gold"]["chapters"])
    seconds.sort()
    return dict(counts, median_seconds=round(seconds[len(seconds) // 2], 1), slowest_seconds=round(seconds[-1], 1))


class Best:
    """A reranker that remembers its best score for each question."""

    def __init__(self, rerank):
        self.rerank, self.best = rerank, {}

    def __call__(self, question, chunks):
        scores = list(self.rerank(question, chunks))
        self.best[question] = max(scores)
        return scores


def first(rerank, count):
    """Have only the first candidates read. The rest stay below them in their old order."""
    def score(question, chunks):
        scores = rerank(question, chunks[:count])
        return scores + [min(scores) - 1 - i for i in range(len(chunks) - len(scores))]
    return score


def gate(best, questions, least):
    """Questions that still have evidence when passages scored below least are dropped."""
    counts = Counter()
    for item in questions:
        group = "keyed" if item.get("gold") else "unanswerable"
        counts[group] += 1
        counts[f"{group}_with_evidence"] += best.get(item["question"], float("-inf")) >= least
    return dict(counts)


def memory():
    """The most memory this process has held, in MB. None where the system does not say (Windows)."""
    try:
        import resource
        import sys
    except ImportError:
        return None
    return round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (1 << 20 if sys.platform == "darwin" else 1 << 10))


def load_questions(path):
    questions = json.loads(path.read_text(encoding="utf-8"))
    for item in questions:
        if not item.get("question", "").strip() or not item.get("kind") or not item.get("topic"):
            raise IndexProblem("Each question needs question, topic and kind")
    return questions


def main():
    from .apex_api import create_app, load_index, Ollama
    from .apex_terms import generics, words
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("archive", type=Path, help="Index from tools.apex_index")
    parser.add_argument("questions", type=Path)
    parser.add_argument("--model", help="Installed Ollama tag. Omit to measure retrieval alone")
    parser.add_argument("--modes", help="Letters of the searches to measure, such as DE. All five unless given")
    parser.add_argument("--reranker", default="ncbi/MedCPT-Cross-Encoder", help="Any downloaded cross-encoder")
    parser.add_argument("--second", nargs="?", const="cross-encoder/ms-marco-MiniLM-L12-v2",
                        help="In E, fuse the order with a second cross-encoder")
    parser.add_argument("--keep", type=int, default=20, help="Candidates the rerankers read in E. D always reads 20")
    parser.add_argument("--min-score", type=float, default=0.0)
    parser.add_argument("--passages", type=int, default=5, help="Passages the model reads")
    parser.add_argument("--limit", type=int, help="Ask the model only the first N questions of each kind")
    args = parser.parse_args()
    try:
        from . import apex_medcpt
        started = time.perf_counter()
        index = load_index(args.archive, allow_machine=True)
        cold = dict(index_seconds=round(time.perf_counter() - started, 1), index_memory_mb=memory())
        if index.encoder != apex_medcpt.ARTICLE:
            raise IndexProblem("This archive does not say it was made with the MedCPT article encoder")
        questions = load_questions(args.questions)
        medical = index.reworded(words, heading_weight=2)
        started = time.perf_counter()
        encode = apex_medcpt.query_encoder()
        encode("warm up")
        cold["encoder_seconds"] = round(time.perf_counter() - started, 1)
        started = time.perf_counter()
        deeper = Best(apex_medcpt.reranker(args.reranker, keep=max(20, args.keep)))
        deeper("warm up", index.chunks[:1])
        rerank = first(deeper, 20)
        second = apex_medcpt.reranker(args.second, keep=args.keep) if args.second else None
        if second:
            second("warm up", index.chunks[:1])
        cold.update(reranker_seconds=round(time.perf_counter() - started, 1), all_memory_mb=memory())
        modes = {
            "A_bm25": (index, lambda q, k: index.search(q, limit=k)),
            "B_dense": (index, lambda q, k: index.search(q, vector=encode(q), limit=k, lexical=False)),
            "C_hybrid": (index, lambda q, k: index.search(q, vector=encode(q), limit=k)),
            "D_hybrid_reranked": (index, lambda q, k: index.search(q, vector=encode(q), limit=k, rerank=rerank)),
            "E_medical_reranked": (medical, lambda q, k: medical.search(q, vector=encode(q), limit=k, rerank=first(deeper, args.keep),
                                                                        also=generics(q), second=second)),
        }
        if args.modes:
            modes = {name: mode for name, mode in modes.items() if name[0] in args.modes}
        report = dict(cold_start=cold, reranker=args.reranker, second=args.second, reranked=args.keep, min_score=args.min_score)
        for name, (searched, search) in modes.items():
            deeper.best = {}
            report[name] = summary(ranking(searched, questions, search))
            # What the score alone does, on questions the book answers and on those it should not.
            if name[0] in "DE":
                for item in questions:
                    if not item.get("gold"):
                        search(item["question"], 5)
                report[name]["score_gate"] = gate(deeper.best, questions, args.min_score)
        report["peak_memory_mb"] = memory()
        if args.model:
            from fastapi.testclient import TestClient
            taken, chosen = Counter(), []
            for item in questions:
                taken[item["kind"]] += 1
                if args.limit is None or taken[item["kind"]] <= args.limit:
                    chosen.append(item)
            app = create_app(medical, Ollama(args.model), widen=generics, passages=args.passages, encode=encode, rerank=first(deeper, args.keep), second=second, min_score=args.min_score)
            with TestClient(app, base_url="http://localhost") as client:
                def ask(question):
                    reply = client.post("/ask", json={"question": question})
                    return reply.status_code, reply.json()
                report["answers"] = answers(index, chosen, ask)
        print(json.dumps(report, indent=1))
        return 0
    except IndexProblem as exc:
        print(json.dumps({"error": str(exc)}))
    except Exception:
        # A library's message can quote a passage or a path.
        print(json.dumps({"error": "Check the index, question file, downloaded models and Ollama"}))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
