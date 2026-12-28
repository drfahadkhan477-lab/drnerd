"""Offline review HTML generation and browser CSV interoperability."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from test_apex_rag import fixtures
from tools.apex_chroma import IndexProblem
from tools.apex_pages import save_review
from tools.apex_recover import read_ranges
from tools.apex_sheet import generate


class Sheet(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.md = "\n".join(c.text for c in fixtures())

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name) / "review"
        self.output = self.folder / "sheet.html"
        self.groups = [(1, 1, 7, None, 1), (2, 4, 8, 5, 4), (5, 5, 8, 5, 1)]
        save_review(self.folder, self.groups, self.md)

    def test_numeric_payload_only(self):
        (self.folder / "verified.csv").write_text("private annotations")
        generate(self.folder, self.output)
        html = self.output.read_text()
        self.assertIn("default-src 'none'", html)
        self.assertNotIn("private annotations", html)
        self.assertNotIn("amber", html)
        self.assertNotIn("@@SHEET", html)
        self.assertNotIn('src="http', html)
        with self.assertRaises(FileExistsError):
            generate(self.folder, self.output)

    def test_private_sheet_serves_no_files_or_tutor(self):
        from fastapi.testclient import TestClient
        from tools.apex_sheet import sheet_app
        host = "owner.demo.ts.net:8443"
        headers = {"x-forwarded-host": host, "x-forwarded-proto": "https",
                   "tailscale-user-login": "owner@example.com"}
        (self.folder / "verified.csv").write_text("private annotations")
        app = sheet_app(self.folder, "https://" + host, "owner@example.com")
        with TestClient(app, base_url="http://" + host, client=("127.0.0.1", 4321)) as client:
            self.assertEqual(client.get("/").status_code, 403)
            wrong = {**headers, "tailscale-user-login": "other@example.com"}
            self.assertEqual(client.get("/", headers=wrong).status_code, 403)
            page = client.get("/", headers=headers)
            self.assertEqual(page.status_code, 200)
            self.assertEqual(page.headers["cache-control"], "no-store")
            self.assertEqual(page.headers["x-frame-options"], "DENY")
            self.assertIn("Citation review", page.text)
            self.assertNotIn("private annotations", page.text)
            self.assertNotIn("apex-local", page.text)
            for path in ("/ask", "/verified.csv", "/review.csv", "/candidates.csv"):
                self.assertEqual(client.get(path, headers=headers).status_code, 404)
            self.assertEqual(client.post("/ask", headers={**headers, "origin": "https://" + host},
                                         json={"question": "amber"}).status_code, 404)
        with TestClient(sheet_app(self.folder), base_url="http://localhost") as client:
            self.assertEqual(client.get("/").status_code, 200)
            self.assertEqual(client.get("/", headers=headers).status_code, 403)

    def test_untrusted_input_rejected(self):
        for name, col, value in [("review.csv", 0, "</script>"), ("review.csv", 0, "a"*64),
                                 ("review.csv", 4, "prefilled"), ("candidates.csv", 2, "1e3"),
                                 ("candidates.csv", 3, "9"*22), ("candidates.csv", 1, "2")]:
            with self.subTest(name=name, col=col):
                path = self.folder / name
                original = path.read_text()
                rows = original.splitlines()
                row = rows[1].split(",")
                row[col] = value
                rows[1] = ",".join(row)
                path.write_text("\n".join(rows))
                with self.assertRaises(IndexProblem):
                    generate(self.folder, self.output)
                self.assertFalse(self.output.exists())
                path.write_text(original)

    def test_csv_round_trip_and_guards(self):
        generate(self.folder, self.output)
        html = self.output.read_text()
        data = html.split('<script id="data" type="application/json">')[1].split('</script>')[0]
        self.assertEqual(json.loads(data)["groups"], [list(g) for g in self.groups])
        script = r"""
const assert = require('node:assert/strict');
const lib = require('./tools/apex_sheet.js');
const spec = JSON.parse(process.argv[1]);
const book = lib.ledger(spec);
const fields = ['Demo, "Edition"', '7', 'Part A', '99', 'table', 'T1', ''];
assert.throws(()=>book.csv());
assert.throws(()=>book.confirm(8,[1],fields,true));
assert.throws(()=>book.confirm(8,[2],fields,false));
for (const [i,v] of [[0,'=bad'],[1,''],[2,' '],[3,''],[3,'0'],[3,'5.4'],[4,'image'],[6,'F1']]){
 const bad=fields.slice(); bad[i]=v;
 assert.throws(()=>book.confirm(8,[2],bad,true));
}
assert.equal(book.rows.size,0);
book.confirm(8,[2],fields,true);
const csv = book.csv();
assert.throws(()=>book.confirm(8,[5,2],fields,true));
assert.equal(book.rows.size,1);
const copy = lib.ledger(spec);
copy.merge('\ufeff'+csv);
assert.equal(copy.csv(),csv);
for(const bad of [csv.replace(spec.digest, 'b'.repeat(64)),csv.replace(',2,4,',',2,5,'),
                  csv.replace('99,table','44,table'),csv.replace('T1','@bad'),csv+'bad']){
 assert.throws(()=>copy.merge(bad));
 assert.equal(copy.csv(),csv);
}
copy.remove(2);
assert.equal(copy.rows.size,0);
copy.confirm(8,[2,5],fields,true);
assert.equal(copy.rows.size,2);
process.stdout.write(csv);
"""
        csv = subprocess.check_output(["node", "-e", script, data], text=True)
        path = self.folder / "verified.csv"
        path.write_text(csv)
        row, = read_ranges(path, self.md)
        self.assertEqual(row[:2], (2, 4))
        self.assertEqual(row[2]["source"], 'Demo, "Edition"')
        self.assertEqual(row[2]["page"], 99)
        self.assertEqual(row[2]["table_id"], "T1")
