"""Measure retrieval and answers against a private question file. Prints numbers only.

Each question is {"question", "topic", "kind", "gold"}. gold lists what a right passage must
satisfy: {"chapters": [58], "must": ["regular expression", ...], "type": "table"}. It is
checked against every passage in the index, not only the retrieved ones, so the search
cannot mark its own work. With "anywhere": true a passage of any chapter can be right, and
chapters only says where the answer is expected. A question without gold is one the book
should not answer. With "partly": true the book answers only some of it: its passages are searched for like any
other's, and it stays out of the counts of what should and should not have been answered.

Where a passage says the opposite of the right one, gold names it too: "against": {"must": [...]}. A key that takes both
for right is refused, because it would give full marks to the wrong one. "pages": ["530"] says where the book prints
the answer. Without it a page is right when the index says so, and an index with its pages wrong scores as well as any.

Choose settings on one file and report another that no setting was chosen on.
"""
import argparse
from collections import Counter, defaultdict
from dataclasses import asdict
from hashlib import sha256
import json
from math import ceil, floor, log2
from pathlib import Path
import re
import subprocess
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


def copies(chunks):
    """For each passage, the first that prints the same text under the same heading. A search may give any one of them.

    A table's lines are part of what it says: the same words broken elsewhere can put a unit in another row.
    """
    first = {}
    printed = lambda c: c.text if c.content_type == "table" else " ".join(re.sub("\xad\\s*", "", c.text).split())
    return [first.setdefault((c.content_type, c.chapter, c.section, c.table_id, c.figure_id, printed(c)), i) for i, c in enumerate(chunks)]


def ranking(index, questions, search, *, depth=10):
    """Search every keyed question. search(question, limit) returns chunks."""
    place = {c.id: i for i, c in enumerate(index.chunks)}
    page = lambda c: (c.source, c.page_label or str(c.page))
    same = copies(index.chunks)
    rows = []
    for item, gold in keys(index, questions):
        pages = {page(index.chunks[i]) for i in gold}
        kinds = {index.chunks[i].content_type for i in gold}
        against = opposite(index.chunks, item["gold"], gold)
        started = time.perf_counter()
        hits = search(item["question"], depth)
        seconds = time.perf_counter() - started
        ranks = [r for r, c in enumerate(hits, 1) if place[c.id] in gold]
        # A copy of a passage already found is no further find, and its absence no loss.
        wanted, found = {same[i] for i in gold}, {}
        for r in ranks:
            found.setdefault(same[place[hits[r - 1].id]], r)
        ideal = sum(1 / log2(r + 1) for r in range(1, min(len(wanted), depth) + 1))
        wrong = [r for r, c in enumerate(hits, 1) if place[c.id] in against]
        of_kind = lambda kind: (any(c.content_type == kind and place[c.id] in gold for c in hits[:5]) if kind in kinds else None)
        rows.append(dict(topic=item["topic"], kind=item["kind"], first=ranks[0] if ranks else None,
                         recall={k: sum(r <= k for r in found.values()) / len(wanted) for k in (1, 3, 5, 10)},
                         precision=sum(r <= 5 for r in found.values()) / 5, seconds=seconds,
                         ndcg=sum(1 / log2(r + 1) for r in found.values()) / ideal, page=bool(hits) and page(hits[0]) in pages,
                         pages=any(page(c) in pages for c in hits[:5]), table=of_kind("table"), figure=of_kind("figure"),
                         wrong_first=(bool(wrong) and (not ranks or wrong[0] < ranks[0])) if against else None,
                         both=(any(r <= 5 for r in wrong) and any(r <= 5 for r in ranks)) if against else None,
                         known=(bool(ranks) and (hits[ranks[0] - 1].page_label or str(hits[ranks[0] - 1].page)) in item["gold"]["pages"]
                                if item["gold"].get("pages") else None),
                         chapter=bool(hits) and chapter_number(hits[0]) in item["gold"]["chapters"]
                         if item["gold"]["chapters"] else None))
    return rows


def opposite(chunks, gold, right):
    """Positions of the passages that say the opposite, or none where the key names none."""
    if "against" not in gold:
        return set()
    wrong = relevant(chunks, {**{k: v for k, v in gold.items() if k != "against"}, **gold["against"]})
    if not wrong:
        raise IndexProblem("An opposite in the answer key matches no passage")
    if wrong & right:
        raise IndexProblem("An answer key takes a passage and its opposite for right")
    return wrong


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


def misread(gold, *, inner=False):
    """What is wrong with the shape of an answer key, or None. A key that is quietly misread measures something else."""
    listed = lambda name, right: isinstance(gold.get(name), list) and all(map(right, gold[name]))
    if not isinstance(gold, dict) or not gold:
        return "has a gold that is not an answer key; leave it out, or null, where the book has no answer"
    if set(gold) - {"chapters", "must", "type", "anywhere", *(() if inner else ("pages", "against"))}:
        return "has a field in gold that is not known"
    if "anywhere" in gold and type(gold["anywhere"]) is not bool:
        return "has an anywhere that is not true or false"
    if ("chapters" in gold or not inner) and not (listed("chapters", lambda c: type(c) is int) and (gold["chapters"] or gold.get("anywhere"))):
        return "needs chapters, as numbers"
    if not listed("must", lambda p: isinstance(p, str)) or not gold["must"]:
        return "needs must, as patterns"
    if any(re.search(p, "") for p in gold["must"]):
        return "has a pattern that matches nothing at all, and so every passage"
    if gold.get("type", "text") not in ("text", "table", "figure"):
        return "has a type that is not text, table or figure"
    if "pages" in gold and not (gold["pages"] and listed("pages", lambda p: isinstance(p, str) and re.fullmatch(r"[1-9]\d*(\.e[1-9]\d*)?", p))):
        return 'needs pages as a list of page labels, such as ["530"]'
    return misread(gold["against"], inner=True) if "against" in gold else None


def faults(chunks, questions):
    """[(number, what is wrong)] of the questions that cannot be measured. Counted from 1, and never quoted: they are private."""
    def wrong(item):
        gold = item.get("gold")
        if not all(isinstance(item.get(k), str) and item[k].strip() for k in ("question", "topic", "kind")):
            return "needs question, topic and kind"
        if type(item.get("partly", False)) is not bool:
            return "has a partly that is not true or false"
        if gold is None:
            return "is answered in part and has no gold" if item.get("partly") else None
        why = misread(gold)
        if why:
            return why
        right = relevant(chunks, gold)
        if not right:
            return "matches no passage"
        opposite(chunks, gold, right)

    found = []
    for number, item in enumerate(questions, 1):
        try:
            why = wrong(item)
        except IndexProblem as exc:
            why = str(exc)
        except re.error:
            why = "has a pattern that cannot be read"
        if why:
            found.append((number, why))
    return found


def checked(index, questions, *, many=10):
    """What a question file holds and what to mend in it, without a search or a model."""
    wrong = faults(index.chunks, questions)
    bad = {number for number, _ in wrong}
    sizes = {n: len(relevant(index.chunks, q["gold"])) for n, q in enumerate(questions, 1) if q.get("gold") and n not in bad}
    good = [q for n, q in enumerate(questions, 1) if n not in bad]
    return dict(measured=identity(index, questions), questions=len(questions), **Counter(map(group, good)),
                # Left out rather than null: right where it was meant, and a misspelled "gold" where it was not.
                without_a_gold_field=sum("gold" not in q for q in good),
                with_known_pages=sum("pages" in (q.get("gold") or {}) for q in good),
                with_an_opposite=sum("against" in (q.get("gold") or {}) for q in good),
                to_mend=[dict(question=n, problem=why) for n, why in wrong],
                # A key that takes this many for right is easy to satisfy, and may let a wrong passage count.
                keys_that_match_many=[n for n, size in sizes.items() if size > many])


def summary(rows):
    count = len(rows)
    if not count:
        return dict(questions=0)
    seconds = sorted(r["seconds"] for r in rows)
    within = lambda k: round(sum(r["first"] is not None and r["first"] <= k for r in rows) / count, 3)
    recall = lambda k: round(sum(r["recall"][k] for r in rows) / count, 3)

    def share(name):
        held = [r[name] for r in rows if r[name] is not None]
        return round(sum(held) / len(held), 3) if held else None

    asked = lambda name: sum(r[name] is not None for r in rows)
    # hit_rate: questions with any right passage by then. recall: how many of a question's right passages were found by then.
    return dict(questions=count, **{f"hit_rate_at_{k}": within(k) for k in (1, 3, 5, 10)}, **{f"recall_at_{k}": recall(k) for k in (1, 3, 5, 10)},
                ndcg_at_10=share("ndcg"),
                mrr=round(sum(1 / r["first"] for r in rows if r["first"]) / count, 3),
                precision_at_5=round(sum(r["precision"] for r in rows) / count, 3),
                first_hit_in_expected_chapter=share("chapter"), first_hit_on_a_right_page=share("page"),
                right_page_in_first_5=share("pages"), questions_with_a_known_page=asked("known"), found_on_its_known_page=share("known"),
                questions_a_table_answers=asked("table"), right_table_in_first_5=share("table"),
                questions_a_figure_answers=asked("figure"), right_figure_in_first_5=share("figure"),
                questions_with_an_opposite=asked("wrong_first"), opposite_before_the_right_one=share("wrong_first"),
                both_sides_in_first_5=share("both"),
                median_seconds=round(seconds[count // 2], 3),
                p95_seconds=round(seconds[max(0, ceil(count * 0.95) - 1)], 3), slowest_seconds=round(seconds[-1], 3))


TIMES = ("median_seconds", "p95_seconds", "slowest_seconds")


def parts(rows):
    """The same measures by topic and by kind, without the times. A total can hide the one topic that got worse."""
    split = lambda name: {value: {k: v for k, v in summary([r for r in rows if r[name] == value]).items() if v is not None and k not in TIMES}
                          for value in sorted({r[name] for r in rows})}
    return dict(by_topic=split("topic"), by_kind=split("kind"))


def group(item):
    return "unanswerable" if not item.get("gold") else "partly" if item.get("partly") else "keyed"


def abstention(counts, held):
    """How well silence fits. held(group) is how many of a group's questions were left without an answer.

    precision: of the questions left unanswered, those the book does not answer. recall: of the questions the book does not
    answer, those left unanswered.
    """
    right, wrong = held("unanswerable"), held("keyed")
    share = lambda part, whole: round(part / whole, 3) if whole else None
    return dict(precision=share(right, right + wrong), recall=share(right, counts.get("unanswerable", 0)))


def identity(index, questions):
    """What was measured, so that two reports can be compared. A fingerprint says that two inputs are the same, not what they are."""
    mark = lambda value: sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]
    try:
        git = lambda *words: subprocess.run(["git", "-C", str(Path(__file__).resolve().parent), *words], check=True,
                                            capture_output=True, text=True, timeout=10).stdout.strip()
        commit = git("rev-parse", "--short=12", "HEAD") + ("-dirty" if git("status", "--porcelain", "--untracked-files=no") else "")
    except (OSError, subprocess.SubprocessError):
        commit = None                                    # the packed kit is no checkout
    held = index._vectors
    return dict(commit=commit, passages=len(index.chunks), index=mark([asdict(c) for c in index.chunks]), questions=mark(questions),
                encoder=index.encoder, vectors=None if held is None else sha256(str(held.shape).encode() + held.tobytes()).hexdigest()[:16])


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
        name = group(item)
        counts[name] += 1
        if status != 200:
            counts[f"{name}_error"] += 1
            continue
        counts[f"{name}_{body['status']}"] += 1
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
    return dict(counts, abstention=abstention(counts, lambda name: counts[f"{name}_insufficient_evidence"]),
                median_seconds=round(seconds[len(seconds) // 2], 1), slowest_seconds=round(seconds[-1], 1))


class Best:
    """A reranker that remembers its best score for each question."""

    def __init__(self, rerank):
        self.rerank, self.best = rerank, {}

    def __call__(self, question, chunks):
        scores = list(self.rerank(question, chunks))
        self.best[question] = max(scores)
        return scores


class Remembered:
    """A reranker that reads the same passages for the same question once."""

    def __init__(self, rerank):
        self.rerank, self.read = rerank, {}

    def __call__(self, question, chunks):
        key = question, tuple(c.id for c in chunks)
        if key not in self.read:
            self.read[key] = list(self.rerank(question, chunks))
        return list(self.read[key])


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
        name = group(item)
        counts[name] += 1
        counts[f"{name}_with_evidence"] += best.get(item["question"], float("-inf")) >= least
    return dict(counts)


def spread(best, questions, served):
    """Limits to try: the one served, and those under which none, 1, 2, 4 and 8 of the answerable questions lose all their evidence."""
    scores = sorted(best[q["question"]] for q in questions if group(q) == "keyed" and q["question"] in best)
    return sorted({served, *(floor(scores[n] * 100) / 100 for n in (0, 1, 2, 4, 8) if n < len(scores))})


def limits(index, questions, search, values):
    """What each lowest score does. search(question, least) returns the passages that the model would read.

    A question can keep evidence and lose the right passage, so both are counted. Choose on one file, and confirm on another."""
    right = {q["question"]: {index.chunks[i].id for i in relevant(index.chunks, q["gold"])} for q in questions if q.get("gold")}
    found = []
    for least in values:
        counts = Counter()
        for item in questions:
            name, hits = group(item), search(item["question"], least)
            counts[name] += 1
            counts[f"{name}_with_evidence"] += bool(hits)
            if name == "keyed":
                counts["right_passage_read"] += any(c.id in right[item["question"]] for c in hits)
        found.append(dict(min_score=least, **counts, abstention=abstention(
            counts, lambda name: counts[name] - counts[f"{name}_with_evidence"])))
    return found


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
    if not isinstance(questions, list) or not all(isinstance(q, dict) for q in questions):
        raise IndexProblem("The question file is not a list of questions")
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
    parser.add_argument("--limits", type=float, nargs="*", metavar="SCORE",
                        help="In E, also report these lowest scores. Without a number, ones that this file suggests")
    parser.add_argument("--passages", type=int, default=5, help="Passages the model reads")
    parser.add_argument("--limit", type=int, help="Ask the model only the first N questions of each kind")
    parser.add_argument("--check", action="store_true", help="Only read the question file against the index. No model, no search")
    args = parser.parse_args()
    try:
        if args.limits is not None and args.modes and "E" not in args.modes:
            raise IndexProblem("--limits is measured in search E, which --modes leaves out")
        questions = load_questions(args.questions)
        started = time.perf_counter()
        index = load_index(args.archive, allow_machine=True)
        cold = dict(index_seconds=round(time.perf_counter() - started, 1), index_memory_mb=memory())
        if args.check:
            found = checked(index, questions)
            print(json.dumps(found, indent=1))
            return 1 if found["to_mend"] else 0
        wrong = faults(index.chunks, questions)
        if wrong:
            raise IndexProblem("Questions to mend: " + ", ".join(str(n) for n, _ in wrong) + ". --check says why")
        from . import apex_medcpt
        if index.encoder != apex_medcpt.ARTICLE:
            raise IndexProblem("This archive does not say it was made with the MedCPT article encoder")
        medical = index.reworded(words, heading_weight=2)
        started = time.perf_counter()
        encode = apex_medcpt.query_encoder()
        encode("warm up")
        cold["encoder_seconds"] = round(time.perf_counter() - started, 1)
        started = time.perf_counter()
        deeper = Best(Remembered(apex_medcpt.reranker(args.reranker, keep=max(20, args.keep))))
        deeper("warm up", index.chunks[:1])
        rerank = first(deeper, 20)
        second = Remembered(apex_medcpt.reranker(args.second, keep=args.keep)) if args.second else None
        if second:
            second("warm up", index.chunks[:1])
        cold.update(reranker_seconds=round(time.perf_counter() - started, 1), all_memory_mb=memory())
        modes = {
            "A_bm25": (index, lambda q, k: index.search(q, limit=k)),
            "B_dense": (index, lambda q, k: index.search(q, vector=encode(q), limit=k, lexical=False)),
            "C_hybrid": (index, lambda q, k: index.search(q, vector=encode(q), limit=k)),
            "D_hybrid_reranked": (index, lambda q, k: index.search(q, vector=encode(q), limit=k, rerank=rerank)),
            "E_medical_reranked": (medical, lambda q, k, least=None: medical.search(
                q, vector=encode(q), limit=k, rerank=first(deeper, args.keep), also=generics(q), second=second, min_score=least)),
        }
        if args.modes:
            modes = {name: mode for name, mode in modes.items() if name[0] in args.modes}
        report = dict(measured=identity(index, questions), cold_start=cold, reranker=args.reranker, second=args.second, reranked=args.keep,
                      min_score=args.min_score, passages_the_model_reads=args.passages)
        def afresh():
            """What an earlier part had read would make the next one look quicker."""
            for kept in (deeper.rerank, second):
                if kept:
                    kept.read.clear()
        for name, (searched, search) in modes.items():
            deeper.best = {}
            afresh()
            rows = ranking(searched, questions, search)
            report[name] = dict(summary(rows), **parts(rows))
            # What the score alone does, on questions the book answers and on those it should not.
            if name[0] in "DE":
                for item in questions:
                    if not item.get("gold"):
                        search(item["question"], 5)
                passed = report[name]["score_gate"] = gate(deeper.best, questions, args.min_score)
                report[name]["abstention"] = abstention(passed, lambda kind: passed.get(kind, 0) - passed.get(f"{kind}_with_evidence", 0))
                if name[0] == "E" and args.limits is not None:
                    # The searches above were read already, so each limit costs seconds.
                    tried = sorted(set(args.limits)) or spread(deeper.best, questions, args.min_score)
                    report[name]["limits"] = limits(searched, questions, lambda q, least: search(q, args.passages, least), tried)
        report["peak_memory_mb"] = memory()
        if args.model:
            from fastapi.testclient import TestClient
            afresh()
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
