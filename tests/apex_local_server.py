"""The real Apex server with invented passages and a scripted model, for tests/apex-local-browser.js."""
import base64
from pathlib import Path
import sys
import tempfile
import time

sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parents[1])]
import uvicorn

from test_apex_rag import fixtures
from tools.apex_api import create_app
from tools.apex_figures import pack, Pictures
from tools.apex_rag import HybridIndex


class Scripted:
    up = True

    def ready(self):
        return self.up

    def draft(self, question, hits):
        if "slowly" in question:
            time.sleep(4)
        if "stopped" in question:
            Scripted.up = False
            raise RuntimeError("the model stopped")
        Scripted.up = True
        claims = [dict(ref=i, evidence="amber | 3", text="The count for amber is three.")
                  for i, hit in enumerate(hits, 1) if "amber | 3" in hit.text and "amber" in question]
        return {"claims": claims[:1]}

    def verify(self, question, hits, claims):
        return {"supported": True}


PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAAEklEQVR4nGM4wcCAFWEXpZMEACM7JYF82yh3AAAAAElFTkSuQmCC")


if __name__ == "__main__":
    with tempfile.NamedTemporaryFile(suffix=".bin", delete=False) as file:
        file.write(pack("Synthetic library", [("T1", "5", PNG, 8, 6)]).replace(b"image/webp", b"image/png "))
    uvicorn.run(create_app(HybridIndex(fixtures()), Scripted(), app_file=Path(sys.argv[1]),
                           pictures=Pictures(file.name)),
                host="127.0.0.1", port=int(sys.argv[2]), log_level="error", access_log=False)
