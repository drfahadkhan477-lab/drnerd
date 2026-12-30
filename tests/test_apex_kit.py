"""The portable CLI uses only explicitly named server modules and synthetic inputs."""
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import Mock
from zipfile import ZipFile

from test_apex_rag import fixtures
from tools.apex_api import create_app
from tools.apex_kit import write_cli, check_demo
from tools.apex_rag import HybridIndex


class Kit(unittest.TestCase):
    def test_command_dispatch(self):
        with tempfile.TemporaryDirectory() as folder:
            cli = Path(folder) / "apex-api.pyz"
            write_cli(cli)
            with ZipFile(cli) as archive:
                assets = {name for name in archive.namelist() if not name.endswith(".py")}
                self.assertEqual(assets, {"tools/apex_sheet.html", "tools/apex_sheet.js", "tools/apex_local.js"})
            for name, flag in [("convert", "--collection"), ("audit", "--ranges"), ("evaluate", "--modes"), ("verify-migration", "--page-map"), ("quality", "--list"), ("grounding", "--sample"), ("models", "reranker"), ("run", "https_port"), ("stop", "https_port"), ("book", "output"), ("words", "--topics"), ("sense", "--download"), ("figures", "--workers"), ("corroborate", "--candidates"), ("index", "--download"), ("review", "--source"), ("sheet", "--serve"), ("ranges", "--template"),
                               ("pages", "output_folder"), ("inspect", "--schema"),
                               ("check-pictures", "pictures"), ("self-test", "--model"), ("", "--app")]:
                cmd = [sys.executable, str(cli)] + ([name] if name else []) + ["--help"]
                result = subprocess.run(cmd, cwd=folder, capture_output=True)
                self.assertEqual(result.returncode, 0)
                self.assertIn(flag, result.stdout.decode())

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
