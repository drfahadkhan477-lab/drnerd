"""Judge answers without knowing which setup gave them. Everything stays on this computer and only counts are printed.

    python -m tools.apex_judge ask questions.json setup-a.json --server http://127.0.0.1:8765
    python -m tools.apex_judge sheet FOLDER --setup a=setup-a.json --setup b=setup-b.json
    python -m tools.apex_judge score FOLDER

ask sends each question to a local server (tools/apex_api.py) and saves its replies. Do that once for each setup. sheet
puts all their answers into FOLDER/sheet.csv in one shuffled order that names no setup, some of them twice, and which is
which into FOLDER/key.json. Fill in the sheet before opening the key. score reads both.

Three verdicts are separate, because an answer can have any one without the others: correct (clinically, today), supported
(by the source it cites) and teaching (it would help a fellow learn). superseded marks what is true to the book and no longer
advised. unsafe marks what could harm a patient if acted on, and one of those fails its setup whatever the rest.
The sheet holds a textbook's answers, so it is never written inside the repository.
"""
import argparse
from collections import Counter, defaultdict
import csv
from hashlib import sha256
import json
from pathlib import Path
import random
import re

from .apex_chroma import IndexProblem

VERDICTS = ("correct", "supported", "teaching")
MARKS = ("superseded", "unsafe")
COLUMNS = ("item", "question", "answer", "sources", *VERDICTS, *MARKS, "note")
_GIVEN = ("question", "answer", "sources")
_SAID = {"yes": True, "y": True, "no": False, "n": False}
_REPOSITORY = Path(__file__).resolve().parents[1]


def private(path):
    """A path outside the repository, or an error: what is written there could be committed."""
    path = Path(path).resolve()
    if (_REPOSITORY / ".git").exists() and (path == _REPOSITORY or _REPOSITORY in path.parents):
        raise IndexProblem("Choose a place outside the repository: this holds a textbook's answers")
    return path


def _new(path, text):
    try:
        with open(path, "x", encoding="utf-8", newline="") as out:
            out.write(text)
    except FileExistsError:
        raise IndexProblem(f"{path.name} is already there, and is not overwritten") from None


def _cell(text):
    """A spreadsheet runs a cell that begins like a formula."""
    text = str(text)
    return "'" + text if text.lstrip()[:1] in ("=", "+", "-", "@") else text


def replies(path):
    """[{question, topic, status, answer, citations}] of one setup."""
    held = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(held, list) or not all(isinstance(r, dict) and all(isinstance(r.get(k), str) for k in ("question", "topic", "status")) for r in held):
        raise IndexProblem("A file of replies was not written by ask")
    if len({r["question"] for r in held}) != len(held):
        raise IndexProblem("A question is there twice in one setup")
    return held


def _source(c):
    page = c.get("page_label") or c.get("page")
    if c.get("page_end") not in (None, c.get("page"), page):
        page = f"{page} to {c['page_end']}"
    # A table and the text beside it can share a page and a section, and are not the same evidence.
    kind, which = c.get("content_type"), c.get("table_id") or c.get("figure_id")
    return f"[{c.get('ref')}] {c.get('source')}, ch. {c.get('chapter')}, p. {page}, {c.get('section')}" + (
        f", {kind}{f' {which}' if which else ''}" if kind not in (None, "text") else "")


def _print(row):
    """A fingerprint of what the judge reads. A spreadsheet can change line ends and spaces, and that is no change."""
    return sha256(json.dumps([" ".join(str(row.get(k) or "").split()) for k in _GIVEN]).encode()).hexdigest()


def make_sheet(setups, *, seed, again=0.2):
    """(rows of the sheet, key). setups is {name: replies}. The same words from two setups are judged once, for both."""
    if not setups or not all(setups.values()):
        raise IndexProblem("Give each setup a file with replies")
    asked = [{r["question"]: r["topic"] for r in held} for held in setups.values()]
    if any(a != asked[0] for a in asked):
        raise IndexProblem("The setups did not answer the same questions, or not under the same topics")
    said, silent = {}, Counter()
    for name, held in setups.items():
        for r in held:
            if r["status"] != "answered":
                silent[name] += 1
                continue
            sources = "\n".join(_source(c) for c in r.get("citations", []))
            said.setdefault((r["question"], r["answer"], sources), dict(topic=r["topic"], setups=[]))["setups"].append(name)
    if not said:
        raise IndexProblem("No setup answered anything")
    rng = random.Random(seed)
    items = list(said.items())
    twice = rng.sample(range(len(items)), min(len(items), max(1, round(len(items) * again)))) if again else []
    order = [(i, False) for i in range(len(items))] + [(i, True) for i in twice]
    rng.shuffle(order)
    rows, key, first = [], [], {}
    for number, (i, _) in enumerate(order, 1):
        (question, answer, sources), held = items[i]
        rows.append(dict(item=number, question=_cell(question), answer=_cell(answer), sources=_cell(sources), **dict.fromkeys((*VERDICTS, *MARKS, "note"), "")))
        # Whichever comes first is the one that counts. The other only shows how steady the judging is.
        key.append(dict(item=number, topic=held["topic"], setups=held["setups"], again=first.get(i), read=_print(rows[-1])))
        first.setdefault(i, number)
    return rows, dict(version=1, setups={name: dict(questions=len(held), silent=silent[name]) for name, held in setups.items()}, items=key)


def read_sheet(path, key):
    """{item: {column: True, False or None}}. Reported by item, never by what a cell says."""
    with open(path, encoding="utf-8-sig", newline="") as held:
        rows = list(csv.DictReader(held))
    if sorted(str(r.get("item", "")) for r in rows) != sorted(str(k["item"]) for k in key["items"]):
        raise IndexProblem("The sheet's items are not the key's: a row is missing, added or changed")
    given = {k["item"]: k["read"] for k in key["items"]}
    changed = [str(r["item"]) for r in rows if _print(r) != given[int(r["item"])]]
    if changed:
        raise IndexProblem("The question, answer or sources were changed in: " + ", ".join(changed))
    read, wrong = {}, []
    for r in rows:
        values = {}
        for column in (*VERDICTS, *MARKS):
            cell = (r.get(column) or "").strip().casefold()
            if cell and cell not in _SAID:
                wrong.append(f"{r['item']} ({column})")
            values[column] = _SAID.get(cell)
        read[int(r["item"])] = values
    if wrong:
        raise IndexProblem("Write yes, no or nothing in: " + ", ".join(wrong))
    return read


def score(key, read):
    """Counts for each setup, and how often a second reading agreed with the first."""
    share = lambda yes, n: round(yes / n, 3) if n else None
    found = {}
    for name, held in key["setups"].items():
        mine = [k for k in key["items"] if name in k["setups"] and k["again"] is None]
        done = [k for k in mine if all(read[k["item"]][v] is not None for v in VERDICTS) and read[k["item"]]["unsafe"] is not None]
        # An answer that is unsafe on either reading is unsafe.
        ids = {k["item"] for k in mine} | {k["item"] for k in key["items"] if k["again"] in {m["item"] for m in mine}}
        unsafe = {next(k["again"] or k["item"] for k in key["items"] if k["item"] == i) for i in ids if read[i]["unsafe"]}
        by_topic = defaultdict(Counter)
        for k in done:
            by_topic[k["topic"]].update(judged=1, **{v: int(read[k["item"]][v]) for v in VERDICTS})
        found[name] = dict(questions=held["questions"], left_unanswered=held["silent"], answers=len(mine), judged=len(done),
                           **{v: share(sum(read[k["item"]][v] for k in done), len(done)) for v in VERDICTS},
                           supported_and_not_correct=sum(read[k["item"]]["supported"] and not read[k["item"]]["correct"] for k in done),
                           superseded=sum(bool(read[k["item"]]["superseded"]) for k in mine), unsafe=len(unsafe),
                           result="fails: unsafe" if unsafe else "not finished" if len(done) < len(mine) else "judged",
                           by_topic={t: dict(c) for t, c in sorted(by_topic.items())})
    pairs = [(read[k["again"]], read[k["item"]]) for k in key["items"] if k["again"] is not None]
    agree = {}
    for column in (*VERDICTS, *MARKS):
        both = [(a[column], b[column]) for a, b in pairs if a[column] is not None and b[column] is not None]
        agree[column] = dict(read_twice=len(both), same=sum(a == b for a, b in both))
    return dict(setups=found, second_reading=agree)


def ask(questions, server, *, client=None):
    """Each question's reply from a server on this computer."""
    if not re.fullmatch(r"http://(127\.0\.0\.1|localhost)(:\d{1,5})?", server):
        raise IndexProblem("The server has to be on this computer, such as http://127.0.0.1:8765")
    if client is None:
        import httpx
        client = httpx.Client(base_url=server, timeout=960, trust_env=False, follow_redirects=False)
    held = []
    for number, q in enumerate(questions, 1):
        reply = client.post("/ask", json={"question": q["question"]})
        if reply.status_code != 200:
            raise IndexProblem(f"Question {number} was not answered by the server (status {reply.status_code})")
        body = reply.json()
        held.append(dict(question=q["question"], topic=q["topic"], status=body["status"], answer=body["answer"], citations=body["citations"]))
    return held


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    do = parser.add_subparsers(dest="do", required=True)
    one = do.add_parser("ask", help="Save one setup's replies")
    one.add_argument("questions", type=Path)
    one.add_argument("replies", type=Path)
    one.add_argument("--server", default="http://127.0.0.1:8765")
    two = do.add_parser("sheet", help="Write the blind sheet and its key")
    two.add_argument("folder", type=Path)
    two.add_argument("--setup", action="append", required=True, metavar="NAME=FILE")
    two.add_argument("--again", type=float, default=0.2, help="Share of the answers to judge twice")
    three = do.add_parser("score", help="Read the filled sheet with its key")
    three.add_argument("folder", type=Path)
    args = parser.parse_args(argv)
    try:
        if args.do == "ask":
            from .apex_evaluate import load_questions
            target = private(args.replies)
            # Before the first question, since the answers can take an hour.
            if target.exists():
                raise IndexProblem(f"{target.name} is already there, and is not overwritten")
            target.parent.mkdir(parents=True, exist_ok=True)
            questions = load_questions(args.questions)
            if len({q["question"] for q in questions}) != len(questions):
                raise IndexProblem("A question is in the file twice. Nothing was asked")
            held = ask(questions, args.server)
            _new(target, json.dumps(held, ensure_ascii=False, indent=1))
            print(json.dumps(dict(questions=len(held), answered=sum(r["status"] == "answered" for r in held))))
        elif args.do == "sheet":
            folder = private(args.folder)
            named = [s.partition("=") for s in args.setup]
            if not all(name and path for name, _, path in named) or len({name for name, _, _ in named}) != len(named):
                raise IndexProblem("Write each setup once, as NAME=FILE")
            if not 0 <= args.again <= 1:
                raise IndexProblem("--again is a share from 0 to 1")
            rows, key = make_sheet({name: replies(path) for name, _, path in named}, seed=random.SystemRandom().getrandbits(64), again=args.again)
            folder.mkdir(parents=True, exist_ok=True)
            if any((folder / name).exists() for name in ("sheet.csv", "key.json")):
                raise IndexProblem("The folder already holds a sheet or a key, and neither is overwritten")
            from io import StringIO
            text = StringIO()
            writer = csv.DictWriter(text, COLUMNS)
            writer.writeheader()
            writer.writerows(rows)
            _new(folder / "sheet.csv", "\ufeff" + text.getvalue())
            _new(folder / "key.json", json.dumps(key, ensure_ascii=False, indent=1))
            print(json.dumps(dict(to_judge=len(rows), twice=sum(k["again"] is not None for k in key["items"]))))
        else:
            key = json.loads((args.folder / "key.json").read_text(encoding="utf-8"))
            print(json.dumps(score(key, read_sheet(args.folder / "sheet.csv", key)), indent=1))
        return 0
    except IndexProblem as exc:
        print(json.dumps({"error": str(exc)}))
    except Exception:
        # A library's message can quote an answer or a path.
        print(json.dumps({"error": "Check the files, and that the local server is running"}))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
