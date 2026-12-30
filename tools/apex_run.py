"""Start and stop the private tutor: Ollama if it is not running, the Apex server, then Tailscale Serve if asked.

The settings file is JSON, kept outside the checkout:
  {"arguments": ["/private/apex-index.zip", "--model", "tag", "--port", "8766"], "https_port": 8443}
arguments go to the server as they stand. https_port is optional and runs Tailscale Serve in the
foreground, so the route ends with this program. It is private to the tailnet and never a Funnel.
"run" stays in this window until Ctrl+C, or until "stop" is run on the same settings file.
"""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time

import httpx

from .apex_chroma import IndexProblem


def say(**event):
    print(json.dumps(event), flush=True)


def settings(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    arguments, https = data.get("arguments"), data.get("https_port")
    if set(data) - {"arguments", "https_port"} or not isinstance(arguments, list) or not all(
            isinstance(a, str) for a in arguments):
        raise IndexProblem("Settings need arguments, a list of texts, and optionally https_port")
    if https is not None and (type(https) is not int or not 1 <= https <= 65535):
        raise IndexProblem("https_port must be a port number")
    if (https is not None) != ("--tailscale-origin" in arguments):
        raise IndexProblem("https_port and --tailscale-origin go together")
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--model")
    parser.add_argument("--port", type=int, default=8765)
    known, _ = parser.parse_known_args(arguments)
    if not known.model:
        raise IndexProblem("Settings need --model and an installed tag")
    return arguments, known.model, known.port, https


def answers(url):
    try:
        with httpx.Client(trust_env=False, timeout=5) as client:
            return client.get(url).status_code
    except httpx.HTTPError:
        return None


def route_is_free(tailscale, port):
    """Read the routes in use. Never replace one, and refuse a public one on this port."""
    shown = subprocess.run([tailscale, "serve", "status", "--json"], capture_output=True, text=True, timeout=30)
    if shown.returncode:
        raise IndexProblem("Tailscale did not report its routes. Sign in and try again")
    return f'"{port}"' not in shown.stdout and f":{port}\"" not in shown.stdout


def server_command(arguments):
    if __file__.endswith(".py") and Path(__file__).is_file():
        return [sys.executable, "-m", "tools.apex_api", *arguments]
    # Inside the packaged program the path runs through the archive itself.
    return [sys.executable, str(Path(__file__).parents[1]), *arguments]


class Tutor:
    def __init__(self, path, *, patience=900):
        self.arguments, self.model, self.port, self.https = settings(path)
        self.stop_file = path.with_name(path.name + ".stop")
        self.patience, self.children = patience, []

    def start(self, name, command, **options):
        self.children.append((name, subprocess.Popen(command, **options)))
        say(started=name)

    def wait(self, ready, what):
        """True once ready() holds. False if the owner asked to stop meanwhile."""
        until = time.monotonic() + self.patience
        while not ready():
            self.check()
            if self.stop_file.exists():
                return False
            if time.monotonic() > until:
                raise IndexProblem(f"{what} did not become ready")
            time.sleep(0.5)
        return True

    def check(self):
        for name, child in self.children:
            if child.poll() is not None:
                raise IndexProblem(f"{name} stopped by itself")

    def run(self):
        from .apex_api import Ollama
        self.stop_file.unlink(missing_ok=True)
        base = f"http://127.0.0.1:{self.port}"
        try:
            if answers(base + "/health") is not None:
                raise IndexProblem("Another program is using this port. Stop it or choose another")
            if answers("http://127.0.0.1:11434/api/version") is None:
                ollama = shutil.which("ollama")
                if not ollama:
                    raise IndexProblem("Install Ollama first")
                self.start("ollama", [ollama, "serve"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                           env={**os.environ, "OLLAMA_NO_CLOUD": "1", "OLLAMA_HOST": "127.0.0.1:11434",
                                # Its cache of old prompts may take 8 GB, which ended the model on a 16 GB computer. No question is asked twice.
                                "LLAMA_ARG_CACHE_RAM": os.environ.get("LLAMA_ARG_CACHE_RAM", "256")})
                if not self.wait(lambda: answers("http://127.0.0.1:11434/api/version") == 200, "Ollama"):
                    return
            else:
                say(note="Ollama was already running. Check that it was started with OLLAMA_NO_CLOUD=1")
            if not Ollama(self.model).ready():
                raise IndexProblem("The chosen model is not installed in Ollama")
            self.start("apex", server_command(self.arguments))
            # Behind Tailscale a direct request is refused, which shows that the guard is up.
            if not self.wait(lambda: answers(base + "/ready") == (403 if self.https else 200), "Apex"):
                return
            if self.https:
                tailscale = shutil.which("tailscale")
                if not tailscale:
                    raise IndexProblem("Install Tailscale first")
                if not route_is_free(tailscale, self.https):
                    raise IndexProblem("Tailscale already uses this HTTPS port. Choose another")
                self.start("tailscale", [tailscale, "serve", f"--https={self.https}", base])
            say(status="ready")
            while not self.stop_file.exists():
                self.check()
                time.sleep(0.5)
        finally:
            self.close()

    def close(self):
        """The route first, so that nobody reaches a server that is going away. Only what this run started."""
        for name, child in reversed(self.children):
            if child.poll() is None:
                child.terminate()
                try:
                    child.wait(20)
                except subprocess.TimeoutExpired:
                    child.kill()
                    child.wait()
            say(stopped=name)
        self.children = []
        self.stop_file.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=("run", "stop"))
    parser.add_argument("settings", type=Path)
    args = parser.parse_args()
    try:
        if args.command == "stop":
            settings(args.settings)
            args.settings.with_name(args.settings.name + ".stop").touch()
            say(status="asked to stop")
            return 0
        Tutor(args.settings).run()
        return 0
    except KeyboardInterrupt:
        return 0
    except IndexProblem as exc:
        say(error=str(exc))
    except Exception:
        say(error="Check the settings file, Ollama and Tailscale")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
