"""The portable CLI uses only explicitly named server modules and synthetic inputs."""
from contextlib import redirect_stdout
from hashlib import sha256
from io import StringIO
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch
from zipfile import ZipFile

from test_apex_rag import fixtures
from tools import apex_kit
from tools.apex_api import create_app
from tools import apex_kit
from tools.apex_kit import built_from, compare, pack, version, write_cli, check_demo
from tools.apex_rag import HybridIndex


class Kit(unittest.TestCase):
    def test_command_dispatch(self):
        with tempfile.TemporaryDirectory() as folder:
            cli = Path(folder) / "apex-api.pyz"
            write_cli(cli)
            with ZipFile(cli) as archive:
                assets = {name for name in archive.namelist() if not name.endswith(".py")}
                self.assertEqual(assets, {"tools/apex_sheet.html", "tools/apex_sheet.js", "tools/apex_local.js", "source.json"})
            for name, flag in [("convert", "--collection"), ("audit", "--ranges"), ("evaluate", "--modes"), ("verify-migration", "--page-map"), ("quality", "--list"), ("grounding", "--sample"), ("models", "reranker"), ("run", "https_port"), ("stop", "https_port"), ("book", "output"), ("words", "--topics"), ("sense", "--download"), ("figures", "--workers"), ("corroborate", "--candidates"), ("index", "--download"), ("review", "--source"), ("sheet", "--serve"), ("ranges", "--template"),
                               ("pages", "output_folder"), ("inspect", "--schema"),
                               ("check-pictures", "pictures"), ("self-test", "--model"), ("", "--app")]:
                cmd = [sys.executable, str(cli)] + ([name] if name else []) + ["--help"]
                result = subprocess.run(cmd, cwd=folder, capture_output=True)
                self.assertEqual(result.returncode, 0)
                self.assertIn(flag, result.stdout.decode())

    def test_a_kit_names_its_commit_and_notices_a_changed_file(self):
        def version(cli):
            result = subprocess.run([sys.executable, str(cli), "version"], cwd=folder, capture_output=True, text=True)
            return result.returncode, json.loads(result.stdout)
        with tempfile.TemporaryDirectory(prefix="a version kit ") as folder:
            cli, other = Path(folder) / "apex-api.pyz", Path(folder) / "other.pyz"
            write_cli(cli, "test build")
            code, said = version(cli)
            self.assertEqual((code, said["intact"], said["label"]), (0, True, "test build"))
            self.assertEqual(said["commit"], built_from()["commit"])
            self.assertRegex(said["commit"], r"^[0-9a-f]{40}$")
            with ZipFile(cli) as old, ZipFile(other, "w") as new:
                for name in old.namelist():
                    new.writestr(name, old.read(name) + (b"# older\n" if name.endswith("apex_claims.py") else b""))
            self.assertEqual((version(other)[0], version(other)[1]["intact"]), (1, False))

    def test_a_finished_kit_is_compared_with_the_reviewed_commit(self):
        here = Path.cwd()
        self.addCleanup(os.chdir, here)
        with tempfile.TemporaryDirectory(prefix="a release kit ") as folder:
            repo, out = Path(folder) / "repo", Path(folder)
            for path in [*here.glob("tools/apex_*"), *here.glob("tools/requirements-apex*"), *here.glob("docs/APEX-*.md"), here / "docs/BOOK.md"]:
                (repo / path.relative_to(here)).parent.mkdir(parents=True, exist_ok=True)
                shutil.copy(path, repo / path.relative_to(here))
            os.chdir(repo)
            self.addCleanup(os.chdir, here)

            def git(*words):
                subprocess.run(["git", "-c", "user.name=Test", "-c", "user.email=test@example.org", "-c", "commit.gpgsign=false", *words],
                               check=True, capture_output=True)
            git("init", "-q")
            git("add", "."), git("commit", "-qm", "reviewed")
            made = {"synthetic.zip": b"index", "systole-synthetic.html": b"app"}
            pack(out / "one.zip", made), pack(out / "two.zip", made)
            self.assertEqual((out / "one.zip").read_bytes(), (out / "two.zip").read_bytes())
            beside = json.loads((out / "one.zip.json").read_text())
            self.assertEqual(beside["sha256"], sha256((out / "one.zip").read_bytes()).hexdigest())
            self.assertEqual(compare(out / "one.zip", "HEAD"), [])
            # The unpacked kit notices a file that was changed beside the program.
            with ZipFile(out / "one.zip") as kit:
                kit.extractall(out / "unpacked")
            with redirect_stdout(StringIO()):
                self.assertEqual(version(out / "unpacked/apex-api.pyz"), 0)
                (out / "unpacked/systole-synthetic.html").unlink()
                self.assertEqual(version(out / "unpacked/apex-api.pyz"), 0)
                (out / "unpacked/requirements-apex.txt").write_text("chromadb\n")
                self.assertEqual(version(out / "unpacked/apex-api.pyz"), 1)
            # A file that Git does not know is in the demo's build stamp too.
            (repo / "stray.txt").write_text("x")
            with self.assertRaises(SystemExit):
                pack(out / "three.zip", made)
            (repo / "stray.txt").unlink()
            # A last fix after the kit was built is what the first v2 kit went without.
            with (repo / "tools/apex_claims.py").open("a") as source:
                source.write("# the last fix\n")
            with self.assertRaises(SystemExit):
                pack(out / "three.zip", made)
            self.assertFalse((out / "three.zip").exists())
            git("commit", "-qam", "last fix")
            late = ["release.json names another commit", "source.json names another commit"]
            self.assertEqual(compare(out / "one.zip", "HEAD"), late + ["tools/apex_claims.py"])
            self.assertEqual(compare(out / "one.zip", "HEAD~1"), [])
            with ZipFile(out / "one.zip") as old, ZipFile(out / "bare.zip", "w") as new:
                for name in old.namelist():
                    if name != "release.json":
                        new.writestr(name, old.read(name))
            self.assertIn("release.json names another commit", compare(out / "bare.zip", "HEAD~1"))
            with ZipFile(out / "one.zip") as old, ZipFile(out / "short.zip", "w") as new:
                for name in old.namelist():
                    if name != "synthetic.zip":
                        new.writestr(name, old.read(name))
            self.assertEqual(compare(out / "short.zip", "HEAD~1"), ["synthetic.zip"])
            # A program packed without one of its files: its own list, and the manifest's sum of it, are right all the same.
            real = apex_kit._PROGRAM
            with patch.object(apex_kit, "_PROGRAM", [name for name in real if name != "tools/apex_claims.py"]):
                pack(out / "lacking.zip", made)
            self.assertEqual(compare(out / "lacking.zip", "HEAD"), ["tools/apex_claims.py"])
            os.chdir(here)

    def test_what_a_build_writes_does_not_mark_the_next_one(self):
        said = subprocess.run(["git", "check-ignore", "kit.zip", "kit.zip.json"], capture_output=True, text=True)
        self.assertEqual(said.stdout.split(), ["kit.zip", "kit.zip.json"])

    def test_demo_checks_answer_citation_and_abstention(self):
        model = Mock()
        table = fixtures()[1]
        index = HybridIndex([table])
        app = create_app(index, model)
        good = {"text": "The count for amber is 3.", "ref": 1, "evidence": "amber | 3"}
        model.verify.return_value = {"supported": True}
        model.draft.side_effect = [{"claims": [good]}, {"claims": []}]
        self.assertEqual(check_demo(app), {"answer": True, "citation": True, "abstention": True})
        model.draft.side_effect = [{"claims": [dict(good, text="The result is uncertain.")]},
                                   {"claims": [good]}]
        self.assertFalse(check_demo(app)["answer"])
        model.draft.side_effect = None
        model.draft.return_value = {"claims": []}
        self.assertFalse(check_demo(app)["citation"])
