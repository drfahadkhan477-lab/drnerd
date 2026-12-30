"""The portable CLI uses only explicitly named server modules and synthetic inputs."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import Mock
from zipfile import ZipFile

from test_apex_rag import fixtures
from tools.apex_api import create_app
from tools.apex_kit import built_from, write_cli, check_demo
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
