"""Build the synthetic standalone Apex kit from the repository root."""
import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


_ENTRY = """import runpy, sys
commands = {"convert": "convert", "verify-migration": "migration", "audit": "audit", "inspect": "chroma", "ranges": "recover", "pages": "pages",
            "corroborate": "corroborate", "index": "index", "sheet": "sheet", "review": "review", "evaluate": "evaluate",
            "models": "medcpt", "book": "book", "words": "words", "figures": "figures", "check-pictures": "picture_check", "sense": "sense",
            "quality": "quality", "grounding": "grounding",
            "run": "run", "stop": "run", "self-test": "kit", "version": "kit"}
command = "api"
if len(sys.argv) > 1 and sys.argv[1] in commands:
    name = sys.argv.pop(1)
    command = commands[name]
    if command == "run":
        sys.argv.insert(1, name)
    else:
        sys.argv[0] += " " + name
if command == "kit":
    from tools.apex_kit import self_test, version
    raise SystemExit(version(sys.argv[0].removesuffix(" version")) if name == "version" else self_test())
runpy.run_module("tools.apex_" + command, run_name="__main__")
"""


# Which file of the repository each file of the kit is. The rest are made here: the program, the index and the demo app.
_COPIED = {"requirements-apex.txt": "tools/requirements-apex.txt", "requirements-apex-dense.txt": "tools/requirements-apex-dense.txt",
           "README.md": "docs/APEX-KIT.md", "BOOK.md": "docs/BOOK.md", "APEX-ASK.md": "docs/APEX-ASK.md", "APEX-RECOVERY.md": "docs/APEX-RECOVERY.md"}
_DEMO = {"systole-synthetic.html"}                 # a kit for one's own app can go without it
# The files of tools/ that the program is made of.
_PROGRAM = [f"tools/apex_{name}" for name in (
    "convert.py", "api.py", "claims.py", "terms.py", "migration.py", "quality.py", "grounding.py", "audit.py", "chroma.py", "recover.py",
    "pages.py", "review.py", "sheet.py", "rag.py", "kit.py", "structure.py", "corroborate.py", "medcpt.py", "index.py", "evaluate.py",
    "run.py", "book.py", "fill.py", "words.py", "sense.py", "figures.py", "picture_check.py", "local.js", "sheet.js", "sheet.html")]
_MADE = {"__main__.py", "tools/__init__.py", "source.json"}
# What this kit reads and how it is meant to be started. A test report names the configuration it used and is not implied here.
_READS = {"python": "3.12", "index": {"format": "apex-index-v1", "encoder": "ncbi/MedCPT-Article-Encoder", "dimensions": 768, "pooling": "first"}}


def _put(archive, name, data):
    """Add a file with a fixed date, so that one commit gives one kit, byte for byte."""
    info = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
    info.compress_type, info.external_attr = ZIP_DEFLATED, 0o644 << 16
    archive.writestr(info, data)


def built_from(label=""):
    """The commit of this source, or None where Git cannot say. changed is True when files differ from that commit or Git does not know them."""
    def git(*words):
        return subprocess.run(["git", *words], check=True, capture_output=True, text=True).stdout.strip()
    try:
        return {"commit": git("rev-parse", "HEAD"), "changed": bool(git("status", "--porcelain")), "label": label}
    except (OSError, subprocess.CalledProcessError):
        return {"commit": None, "changed": None, "label": label}


def version(cli):
    """Print what this kit was built from, and whether its files are still the ones that were packed."""
    with ZipFile(cli) as archive:
        source = json.loads(archive.read("source.json"))
        packed = {name: sha256(archive.read(name)).hexdigest() for name in archive.namelist() if name != "source.json"}
    intact = packed == source.pop("files")
    beside = Path(cli).resolve().parent / "release.json"        # not there where only the program was copied
    if beside.is_file():
        listed = json.loads(beside.read_text(encoding="utf-8"))["files"]
        packed.update({name: sha256((beside.parent / name).read_bytes()).hexdigest() for name in listed if (beside.parent / name).is_file()})
        intact = intact and all(packed.get(name) == value for name, value in listed.items() if name in packed or name not in _DEMO)
    print(json.dumps({**source, "files": len(packed), "intact": intact}))
    return 0 if intact else 1


def write_cli(path, label=""):
    with ZipFile(path, "x", compression=ZIP_DEFLATED) as archive:
        _put(archive, "__main__.py", _ENTRY)
        _put(archive, "tools/__init__.py", "")
        for name in _PROGRAM:
            _put(archive, name, Path(name).read_bytes())
        files = {name: sha256(archive.read(name)).hexdigest() for name in archive.namelist()}
        _put(archive, "source.json", json.dumps({**built_from(label), "files": files}, indent=1))


def compare(kit, commit):
    """Names of the kit's files that are not the ones of this commit. A kit that is only intact can still be an old one."""
    def committed(name):
        found = subprocess.run(["git", "show", f"{commit}:{name}"], capture_output=True)
        return found.stdout if found.returncode == 0 else None
    head = subprocess.run(["git", "rev-parse", f"{commit}^{{commit}}"], check=True, capture_output=True, text=True).stdout.strip()
    with ZipFile(kit) as outer:
        if outer.testzip():
            raise ValueError("damaged archive")
        held = {name: outer.read(name) for name in outer.namelist()}
    with ZipFile(BytesIO(held["apex-api.pyz"])) as archive:
        program = {name: archive.read(name) for name in archive.namelist()}
    other = [name for name, source in _COPIED.items() if name not in held or held[name] != committed(source)]
    other += [name for name in program if name not in _MADE and program[name] != committed(name)]
    # One left out has no line of its own to differ, and the program's own list does not miss it.
    other += [name for name in _MADE if name not in program] + [name for name in _PROGRAM if name not in program and committed(name) is not None]
    # A kit from before there was a manifest says no commit at all.
    said = {"source.json": json.loads(program.get("source.json", "{}")), "release.json": json.loads(held.get("release.json", "{}"))}
    other += [f"{name} names another commit" for name, source in said.items() if source.get("commit") != head or source.get("changed") is not False]
    listed = said["release.json"].get("files", {})
    other += [name for name in {*held, *listed} - {"release.json"}
              if listed and (name not in held or listed.get(name) != sha256(held[name]).hexdigest())]
    return sorted(set(other))


def check_demo(app):
    """Exercise both outcomes in process. Never print questions, replies or model logs."""
    from fastapi.testclient import TestClient
    with TestClient(app, base_url="http://localhost") as client:
        def ask(color):
            question = f"What count does the table list for {color}?"
            return client.post("/ask", json={"question": question}).raise_for_status().json()
        yes, no = ask("amber"), ask("violet")
    text = yes["answer"].casefold()
    return {
        "answer": yes["status"] == "answered" and "amber" in text and
                  bool(re.search(r"\b(3|three)\b", text)) and text.endswith("[1]"),
        "citation": yes["citations"] == [
            dict(ref=1, source="Synthetic library", chapter="Arrhythmias", section="Point 1",
                 page=5, content_type="table", table_id="T1", figure_id=None, page_label="5",
                 verification=None, page_end=None)],
        "abstention": no["status"] == "insufficient_evidence" and not no["citations"],
    }


def self_test():
    from .apex_api import create_app, load_index, Ollama
    parser = argparse.ArgumentParser(description="Check the bundled synthetic table using local Ollama")
    parser.add_argument("--model", required=True)
    args = parser.parse_args()
    try:
        index = load_index(Path("synthetic.zip"))
        table, = index.chunks
        if table.text != "| token | count |\n| --- | --- |\n| amber | 3 |":
            raise ValueError
        result = check_demo(create_app(index, Ollama(args.model)))
    except Exception:
        print(json.dumps({"error": "Check the bundled synthetic.zip and local Ollama model"}))
        return 1
    print(json.dumps(result))
    return 0 if all(result.values()) else 1


def pack(output, made, label="", draft=False):
    """Write the kit from the files made for it, and beside it OUTPUT.json with the archive's own checksum."""
    source = built_from(label)
    if not draft and source["changed"] is not False:
        raise SystemExit("Commit or remove every changed or new file first, so that the kit is of one commit, or add --draft for a trial build")
    held = {**made, **{name: Path(path).read_bytes() for name, path in _COPIED.items()}}
    with TemporaryDirectory() as temp:
        write_cli(Path(temp) / "apex-api.pyz", label)
        held["apex-api.pyz"] = (Path(temp) / "apex-api.pyz").read_bytes()
    manifest = {**source, "reads": _READS, "files": {name: sha256(data).hexdigest() for name, data in sorted(held.items())}}
    with ZipFile(output, "x", compression=ZIP_DEFLATED) as kit:
        for name, data in sorted(held.items()):
            _put(kit, name, data)
        _put(kit, "release.json", json.dumps(manifest, indent=1))
    archive = Path(output).read_bytes()
    Path(f"{output}.json").write_text(json.dumps({"archive": Path(output).name, "bytes": len(archive), "sha256": sha256(archive).hexdigest(),
                                                  **manifest}, indent=1), encoding="utf-8")


def build(output, label="", draft=False, demo=True):
    from tools.apex_index import write_archive
    sys.path.insert(0, "tests")
    from test_apex_rag import fixtures
    table, made = fixtures()[1], {}
    with TemporaryDirectory() as temp:
        root = Path(temp)
        if demo:
            exported, app = root / "export.html", root / "systole-synthetic.html"
            subprocess.run(["node", "scripts/synthetic-export.js", exported], check=True)
            subprocess.run(["node", "scripts/assemble-app.js", exported, "--refs", root / "refs",
                            "--ref-images", root / "refs-images", "--out", app], check=True)
            made[app.name] = app.read_bytes()
        write_archive(root / "dated.zip", [table], [[1, 0]], {})
        with ZipFile(root / "dated.zip") as dated, ZipFile(root / "synthetic.zip", "x", compression=ZIP_DEFLATED) as index:
            for name in dated.namelist():
                _put(index, name, dated.read(name))
        made["synthetic.zip"] = (root / "synthetic.zip").read_bytes()
    pack(output, made, label, draft)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="The kit to build, or with --check the kit to compare")
    parser.add_argument("--label", default="", help='what to call this build, such as "PR 896"')
    parser.add_argument("--draft", action="store_true", help="build from files that are not committed")
    parser.add_argument("--no-demo", action="store_true", help="leave out the synthetic app, which is nearly all of the size")
    parser.add_argument("--check", metavar="COMMIT", help="compare every file of a finished kit with this commit, such as origin/master")
    options = parser.parse_args()
    if options.check:
        different = compare(options.output, options.check)
        print(json.dumps({"same_as_commit": not different, "different": different}))
        raise SystemExit(bool(different))
    build(options.output, options.label, options.draft, not options.no_demo)
