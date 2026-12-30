"""Starting and stopping the tutor, with stand-ins for Ollama, the server and Tailscale."""
import contextlib
import io
import json
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

from tools import apex_run
from tools.apex_chroma import IndexProblem

SLEEP = [sys.executable, "-c", "import time; time.sleep(60)"]


class Run(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "apex.json"

    def write(self, **data):
        self.path.write_text(json.dumps(data))

    def tutor(self, up=(), route=True, model=True, command=None):
        """Run in a thread. up: what answers before anything is started."""
        self.log, self.alive = io.StringIO(), []
        up, tutor = set(up), apex_run.Tutor(self.path, patience=20)
        real = apex_run.subprocess.Popen

        def popen(args, **options):
            text = " ".join(map(str, args))
            name = "ollama" if "11434" in str(options.get("env", {}).get("OLLAMA_HOST")) else (
                "tailscale" if "--https=" in text else "apex")
            if name == "ollama":
                self.assertEqual(options["env"]["OLLAMA_NO_CLOUD"], "1")
                self.assertEqual(options["env"]["LLAMA_ARG_CACHE_RAM"], "256")
            child = real(command if command and name == "apex" else SLEEP)
            self.alive.append((name, child, text))
            up.add(name)
            return child

        def answers(url):
            if "11434" in url:
                return 200 if "ollama" in up else None
            return (403 if tutor.https else 200) if "apex" in up else None

        self.patches = [patch.object(apex_run.subprocess, "Popen", popen), patch.object(apex_run, "answers", answers),
                        patch.object(apex_run, "route_is_free", lambda *a: route),
                        patch.object(apex_run.shutil, "which", lambda name: name),
                        patch("tools.apex_api.Ollama.ready", lambda self: model)]
        return tutor

    def go(self, tutor):
        with contextlib.ExitStack() as stack:
            for p in self.patches:
                stack.enter_context(p)
            stack.enter_context(contextlib.redirect_stdout(self.log))
            tutor.run()

    def test_run_starts_in_order_and_stop_closes_the_route_first(self):
        self.write(arguments=["index.zip", "--model", "m", "--tailscale-origin", "https://a.b.ts.net:8443"], https_port=8443)
        tutor = self.tutor()

        def stop():
            until = time.monotonic() + 15
            while '"ready"' not in self.log.getvalue() and time.monotonic() < until:
                time.sleep(0.05)
            with patch.object(sys, "argv", ["run", "stop", str(self.path)]):
                apex_run.main()
        thread = threading.Thread(target=stop)
        thread.start()
        self.go(tutor)
        thread.join()
        events = [json.loads(line) for line in self.log.getvalue().splitlines()]
        self.assertEqual([e["started"] for e in events if "started" in e], ["ollama", "apex", "tailscale"])
        self.assertEqual([e["stopped"] for e in events if "stopped" in e], ["tailscale", "apex", "ollama"])
        self.assertTrue(all(child.poll() is not None for _, child, _ in self.alive))
        self.assertIn("serve --https=8443 http://127.0.0.1:8765", self.alive[-1][2])
        self.assertNotIn("funnel", self.alive[-1][2])
        self.assertFalse(tutor.stop_file.exists())

    def test_an_ollama_that_was_running_is_left_alone(self):
        self.write(arguments=["index.zip", "--model", "m"])
        tutor = self.tutor(up=["ollama"], command=[sys.executable, "-c", "import time; time.sleep(1.5)"])
        with self.assertRaisesRegex(IndexProblem, "apex stopped by itself"):
            self.go(tutor)
        self.assertEqual([name for name, *_ in self.alive], ["apex"])

    def test_refusals_leave_nothing_running(self):
        origin = ["index.zip", "--model", "m", "--tailscale-origin", "https://a.b.ts.net"]
        for case, options, data in (
                ("port in use", dict(up=["ollama", "apex"]), dict(arguments=["i.zip", "--model", "m"])),
                ("not installed", dict(model=False), dict(arguments=["i.zip", "--model", "m"])),
                ("already uses", dict(route=False), dict(arguments=origin, https_port=443))):
            with self.subTest(case=case):
                self.write(**data)
                with self.assertRaisesRegex(IndexProblem, case if case != "port in use" else "using this port"):
                    self.go(self.tutor(**options))
                self.assertTrue(all(child.poll() is not None for _, child, _ in self.alive))

    def test_settings_are_checked(self):
        for data in (dict(), dict(arguments="index.zip"), dict(arguments=["i.zip"]),
                     dict(arguments=["i.zip", "--model", "m"], https_port=8443),
                     dict(arguments=["i.zip", "--model", "m", "--tailscale-origin", "x"]),
                     dict(arguments=["i.zip", "--model", "m"], funnel=True)):
            with self.subTest(data=data), self.assertRaises(IndexProblem):
                self.write(**data)
                apex_run.settings(self.path)

    def test_a_taken_tailscale_port_is_seen(self):
        shown = '{"TCP":{"8443":{"HTTPS":true}},"Web":{"a.b.ts.net:8443":{}}}'
        done = apex_run.subprocess.CompletedProcess([], 0, stdout=shown)
        with patch.object(apex_run.subprocess, "run", return_value=done):
            self.assertFalse(apex_run.route_is_free("tailscale", 8443))
            self.assertTrue(apex_run.route_is_free("tailscale", 443))


if __name__ == "__main__":
    unittest.main()
