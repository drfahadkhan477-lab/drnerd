"""Measure retrieval and answers against a private question file. Prints numbers only.

Each question is {"question", "topic", "kind", "gold"}. gold lists what a right passage must
satisfy: {"chapters": [58], "must": ["regular expression", ...], "type": "table"}. It is
checked against every passage in the index, not only the retrieved ones, so the search
cannot mark its own work. A question without gold is one the book should not answer.
"""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import re
import time

from .apex_chroma import IndexProblem


def chapter_number(chunk):
    match = re.match(r"\d+", chunk.chapter)
    return int(match[0]) if match else None


def relevant(chunks, gold):
    """Positions of every passage that satisfies the answer key."""
    patterns = [re.compile(p) for p in gold["must"]]
    chapters = set(gold["chapters"])
    return {i for i, c in enumerate(chunks)
            if chapter_number(c) in chapters and c.content_type == gold.get("type", c.content_type)
            and all(p.search(f"{c.section} {c.text}") for p in patterns)}


def ranking(index, questions, search, *, depth=10):
    """Search every keyed question. search(question, limit) returns chunks."""
    place = {c.id: i for i, c in enumerate(index.chunks)}
    rows = []
    for item in questions:
        if not item.get("gold"):
            continue
        gold = relevant(index.chunks, item["gold"])
        if not gold:
            raise IndexProblem("An answer key matches no passage")
        started = time.perf_counter()
        hits = search(item["question"], depth)
        seconds = time.perf_counter() - started
        ranks = [r for r, c in enumerate(hits, 1) if place[c.id] in gold]
        rows.append(dict(topic=item["topic"], kind=item["kind"], first=ranks[0] if ranks else None,
                         precision=sum(r <= 5 for r in ranks) / 5, seconds=seconds,
                         chapter=bool(hits) and chapter_number(hits[0]) in item["gold"]["chapters"]))
    return rows


def summary(rows):
    count = len(rows)
    if not count:
        return dict(questions=0)
    seconds = sorted(r["seconds"] for r in rows)
    within = lambda k: round(sum(r["first"] is not None and r["first"] <= k for r in rows) / count, 3)
    return dict(questions=count, recall_at_1=within(1), recall_at_5=within(5), recall_at_10=within(10),
                mrr=round(sum(1 / r["first"] for r in rows if r["first"]) / count, 3),
                precision_at_5=round(sum(r["precision"] for r in rows) / count, 3),
                first_hit_in_expected_chapter=round(sum(r["chapter"] for r in rows) / count, 3),
                median_seconds=round(seconds[count // 2], 3), slowest_seconds=round(seconds[-1], 3))


def answers(index, questions, ask):
    """Send questions through /ask and check each citation against the index and the key."""
    known = defaultdict(list)
    for i, c in enumerate(index.chunks):
        known[(c.source, c.chapter, c.section, c.page_label or str(c.page), c.content_type,
               c.table_id, c.figure_id)].append(i)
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
            places = known.get((c["source"], c["chapter"], c["section"], c["page_label"], c["content_type"],
                                c["table_id"], c["figure_id"]), [])
            counts["citations"] += 1
            counts["citations_in_index"] += bool(places)
            if gold:
                counts["keyed_citations"] += 1
                counts["keyed_citations_on_a_gold_location"] += any(i in gold for i in places)
                counts["keyed_citations_in_expected_chapter"] += (
                    int(re.match(r"\d+", c["chapter"])[0]) in item["gold"]["chapters"])
    seconds.sort()
    return dict(counts, median_seconds=round(seconds[len(seconds) // 2], 1), slowest_seconds=round(seconds[-1], 1))


def load_questions(path):
    questions = json.loads(path.read_text(encoding="utf-8"))
    for item in questions:
        if not item.get("question", "").strip() or not item.get("kind") or not item.get("topic"):
            raise IndexProblem("Each question needs question, topic and kind")
    return questions


def main():
    from .apex_api import create_app, load_index, Ollama
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("archive", type=Path, help="Index from tools.apex_index")
    parser.add_argument("questions", type=Path)
    parser.add_argument("--model", help="Installed Ollama tag. Omit to measure retrieval alone")
    parser.add_argument("--min-score", type=float, default=0.0)
    parser.add_argument("--limit", type=int, help="Ask the model only the first N questions of each kind")
    args = parser.parse_args()
    try:
        from . import apex_medcpt
        index = load_index(args.archive, allow_machine=True)
        if index.encoder != apex_medcpt.ARTICLE:
            raise IndexProblem("This archive does not say it was made with the MedCPT article encoder")
        questions = load_questions(args.questions)
        encode, rerank = apex_medcpt.query_encoder(), apex_medcpt.reranker()
        modes = {
            "bm25": lambda q, k: index.search(q, limit=k),
            "hybrid": lambda q, k: index.search(q, vector=encode(q), limit=k),
            "hybrid_reranked": lambda q, k: index.search(q, vector=encode(q), limit=k, rerank=rerank),
        }
        # What the score alone does, on questions the book answers and on those it should not.
        kept = Counter()
        for item in questions:
            found = index.search(item["question"], vector=encode(item["question"]), rerank=rerank,
                                 min_score=args.min_score)
            group = "keyed" if item.get("gold") else "unanswerable"
            kept[group] += 1
            kept[f"{group}_with_evidence"] += bool(found)
        report = {name: summary(ranking(index, questions, search)) for name, search in modes.items()}
        report["score_gate"] = dict(kept, min_score=args.min_score)
        if args.model:
            from fastapi.testclient import TestClient
            taken, chosen = Counter(), []
            for item in questions:
                taken[item["kind"]] += 1
                if args.limit is None or taken[item["kind"]] <= args.limit:
                    chosen.append(item)
            app = create_app(index, Ollama(args.model), encode=encode, rerank=rerank, min_score=args.min_score)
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
