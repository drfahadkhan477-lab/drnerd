"""Make a standalone offline citation worksheet from blank review metadata."""
import argparse
import csv
from importlib.resources import files
import json
from pathlib import Path

from .apex_chroma import IndexProblem
from .apex_pages import blank_ranges
from .apex_recover import _COLUMNS
from .apex_review import read_candidates


def _render(folder):
    digest, spans = blank_ranges(folder / "review.csv")
    groups = read_candidates(folder / "candidates.csv", spans)
    if any(n is not None and n > 999999999 for row in groups for n in row):
        raise IndexProblem("Unexpected candidate value")
    # Only a checked lowercase digest, fixed field names and integers enter the page.
    data = dict(digest=digest, groups=groups, columns=["markdown_sha256", *_COLUMNS])
    assets = files(__package__)
    html = assets.joinpath("apex_sheet.html").read_text(encoding="utf-8")
    script = assets.joinpath("apex_sheet.js").read_text(encoding="utf-8")
    html = html.replace("@@SHEET_DATA@@", json.dumps(data, separators=(",", ":")))
    html = html.replace("@@SHEET_JS@@", script)
    return html, len(groups)


def generate(folder, output):
    html, count = _render(folder)
    with output.open("x", encoding="utf-8") as stream:
        stream.write(html)
    return count


def sheet_app(folder, origin=None, login=None):
    from fastapi.responses import HTMLResponse
    from .apex_api import private_app

    app = private_app(origin, login)
    html, _ = _render(folder)

    @app.get("/", include_in_schema=False)
    def worksheet():
        return HTMLResponse(html, headers={"Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY"})

    return app


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="Original page-review folder")
    parser.add_argument("output", type=Path, nargs="?", help="New standalone HTML file")
    parser.add_argument("--serve", action="store_true", help="Serve only the worksheet on loopback")
    parser.add_argument("--port", type=int)
    parser.add_argument("--tailscale-origin")
    parser.add_argument("--tailscale-login")
    args = parser.parse_args()
    if args.serve == (args.output is not None):
        parser.error("Choose an output file or --serve")
    if not args.serve and any(v is not None for v in (args.port, args.tailscale_origin, args.tailscale_login)):
        parser.error("Server options require --serve")
    if args.port is not None and not 1 <= args.port <= 65535:
        parser.error("Invalid port")
    try:
        if args.serve:
            import uvicorn
            app = sheet_app(args.folder, args.tailscale_origin, args.tailscale_login)
            uvicorn.run(app, host="127.0.0.1", port=args.port or 8767, access_log=False, proxy_headers=False)
        else:
            print(json.dumps({"groups": generate(args.folder, args.output)}))
        return 0
    except IndexProblem as exc:
        message = str(exc)
    except ImportError:
        message = "Install the Apex API requirements for serving"
    except FileExistsError:
        message = "Choose a new output file"
    except (OSError, ValueError, csv.Error):
        message = "Check the input files and output permissions"
    print(json.dumps({"error": message}))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
