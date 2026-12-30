"""Build the synthetic standalone Apex kit from the repository root."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile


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


def built_from(label=""):
    """The commit of this source, or None where Git cannot say. changed is True when files differ from that commit."""
    def git(*words):
        return subprocess.run(["git", *words], check=True, capture_output=True, text=True).stdout.strip()
    try:
        return {"commit": git("rev-parse", "HEAD"), "changed": bool(git("status", "--porcelain", "--untracked-files=no")), "label": label}
    except (OSError, subprocess.CalledProcessError):
        return {"commit": None, "changed": None, "label": label}


def version(cli):
    """Print what this kit was built from, and whether its files are still the ones that were packed."""
    with ZipFile(cli) as archive:
        source = json.loads(archive.read("source.json"))
        packed = {name: sha256(archive.read(name)).hexdigest() for name in archive.namelist() if name != "source.json"}
    intact = packed == source.pop("files")
    print(json.dumps({**source, "files": len(packed), "intact": intact}))
    return 0 if intact else 1


def write_cli(path, label=""):
    with ZipFile(path, "x", compression=ZIP_DEFLATED) as archive:
        archive.writestr("__main__.py", _ENTRY)
        archive.writestr("tools/__init__.py", "")
        archive.write("tools/apex_convert.py")
        for module in ("api", "claims", "terms", "migration", "quality", "grounding", "audit", "chroma", "recover", "pages", "review", "sheet", "rag", "kit", "structure",
                       "corroborate", "medcpt", "index", "evaluate", "run", "book", "fill", "words", "sense", "figures", "picture_check"):
            archive.write(f"tools/apex_{module}.py")
        archive.write("tools/apex_local.js")
        archive.write("tools/apex_sheet.js")
        archive.write("tools/apex_sheet.html")
        files = {name: sha256(archive.read(name)).hexdigest() for name in archive.namelist()}
        archive.writestr("source.json", json.dumps({**built_from(label), "files": files}, indent=1))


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


def build(output, label=""):
    from tools.apex_index import write_archive
    sys.path.insert(0, "tests")
    from test_apex_rag import fixtures
    table = fixtures()[1]
    with TemporaryDirectory() as temp:
        root = Path(temp)
        exported, app = root / "export.html", root / "systole-synthetic.html"
        subprocess.run(["node", "scripts/synthetic-export.js", exported], check=True)
        subprocess.run(["node", "scripts/assemble-app.js", exported, "--refs", root / "refs",
                        "--ref-images", root / "refs-images", "--out", app], check=True)
        write_cli(root / "apex-api.pyz", label)
        write_archive(root / "synthetic.zip", [table], [[1, 0]], {})
        with ZipFile(output, "x", compression=ZIP_DEFLATED) as kit:
            for name in ("apex-api.pyz", "synthetic.zip", app.name):
                kit.write(root / name, name)
            kit.write("tools/requirements-apex.txt", "requirements-apex.txt")
            kit.write("docs/APEX-KIT.md", "README.md")
            kit.write("docs/BOOK.md", "BOOK.md")
            kit.write("docs/APEX-ASK.md", "APEX-ASK.md")
            kit.write("docs/APEX-RECOVERY.md", "APEX-RECOVERY.md")
            kit.write("tools/requirements-apex-dense.txt", "requirements-apex-dense.txt")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--label", default="", help='what to call this build, such as "PR 896"')
    options = parser.parse_args()
    build(options.output, options.label)
