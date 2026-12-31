"""Synthetic page identity and offline visual review."""
from dataclasses import replace
from pathlib import Path
import tempfile
import importlib.util
import unittest

from tools.apex_figures import pack, Pictures
from tools.apex_rag import Chunk


class PicturesByPage(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "sample.bin"
        self.chunk = Chunk("a", "Invented", "1", "Blue", 530, "figure", "Figure 1.1", figure_id="Figure 1.1",
                           page_label="530.e1", verification="machine_corroborated")

    def pictures(self, pages):
        self.path.write_bytes(pack("Invented", [("Figure 1.1", p, p.encode(), 1, 1) for p in pages]))
        return Pictures(self.path)

    def test_own_page_first_and_member_numbers_survive_filtering(self):
        pictures = self.pictures(["999", "530", "530.e1", "530.e2", "530.e3", "531"])
        found = pictures.called(self.chunk)
        self.assertEqual([(p,n) for _,p,n in found], [("530.e1",2), ("530",1), ("530.e2",3)])
        self.assertEqual([pictures.read(name, n) for name, _, n in found], [b"530.e1", b"530", b"530.e2"])
        self.assertEqual(pictures.called(self.chunk, most=1), found[:1])

    def test_no_anchor_no_picture_even_if_caption_repeats_name(self):
        for p in ("530", "530.e2", "999"):
            self.assertEqual(self.pictures([p]).called(self.chunk), [])

    def test_cross_reference_does_not_require_the_source_page(self):
        other = replace(self.chunk, figure_id=None, content_type="text", text="See Figure 1.1.")
        self.assertEqual(self.pictures(["100"]).called(other), [("Figure 1.1", "100", 0)])

    @unittest.skipUnless(importlib.util.find_spec("PIL"), "needs Pillow")
    def test_same_title_other_edition(self):
        from tools.apex_picture_check import verify
        self.path.write_bytes(pack("Invented", [("Figure 1.1", "530.e1", b"x", 1, 1)], pdf_sha256="a"*64))
        with self.assertRaisesRegex(ValueError, "edition"):
            verify(dict(format="systole-book", version=1, title="Invented", pdf_sha256="b"*64), self.path)

    def test_table_id_is_checked_too(self):
        chunk = replace(self.chunk, content_type="table", figure_id=None, table_id="Table 1.2", text="Table 1.2")
        self.path.write_bytes(pack("Invented", [("Table 1.2", "530.e3", b"x", 1, 1)]))
        self.assertEqual(Pictures(self.path).called(chunk), [])


class Review(unittest.TestCase):
    def setUp(self):
        from tools.apex_book import book
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name)/"pictures.bin"
        self.chunk = Chunk("a", "Invented, 2nd", "1", "Harbor", 5, "figure", "Caption",
                           figure_id="Figure 1.1", page_label="5.e2", verification="machine_corroborated")
        self.book = dict(book([self.chunk]), pdf_sha256="b"*64)
        self.path.write_bytes(pack(self.book["title"], [("Figure 1.1", "5.e2", b"x", 1, 1)], pdf_sha256="b"*64))
        self.archive = Pictures(self.path)
        self.case = dict(modality="ecg", chapter="1", page="5.e2", name="Figure 1.1",
                         image_sha256=self.archive.places["Figure 1.1"][0][3])
        self.review = dict(source=self.book["title"], edition="2nd", pdf_sha256="b"*64, cases=[self.case])

    @unittest.skipUnless(importlib.util.find_spec("PIL"), "needs Pillow")
    def test_local_cli_keeps_the_four_scores_separate(self):
        import io
        import json
        import subprocess
        import sys
        from PIL import Image
        from tools.apex_book import book
        encoded = io.BytesIO()
        Image.new("RGB", (2, 3)).save(encoded, format="PNG")
        chunks, pictures, cases = [], [], []
        for i, mode in enumerate(("ecg", "angiography", "echo", "trial"), 1):
            name = f"Figure 1.{i}"
            chunks.append(replace(self.chunk, id=str(i), figure_id=name))
            pictures.append((name, "5.e2", encoded.getvalue(), 2, 3))
        self.path.write_bytes(pack(self.book["title"], pictures, mime="image/png", pdf_sha256="b"*64))
        archive = Pictures(self.path)
        for i, mode in enumerate(("ecg", "angiography", "echo", "trial")):
            name = chunks[i].figure_id
            cases.append(dict(self.case, modality=mode, name=name, image_sha256=archive.places[name][0][3],
                              reading=dict(method="manual", interpretation="Hidden sample", uncertainty="blur",
                                           confidence=.75, verdict="correct")))
        source = self.path.with_name("book.json")
        review = self.path.with_name("review.json")
        source.write_text(json.dumps(dict(book(chunks), pdf_sha256="b"*64)))
        for verdict, status in (("correct", 0), ("unsafe", 1), ("incorrect", 1)):
            cases[1]["reading"]["verdict"] = verdict
            review.write_text(json.dumps(dict(self.review, cases=cases)))
            run = subprocess.run([sys.executable, "-m", "tools.apex_picture_check", source, self.path,
                                  "--review", review], capture_output=True, text=True)
            self.assertEqual(run.returncode, status, run.stderr)
            self.assertNotIn("Hidden sample", run.stdout + run.stderr)
            report = json.loads(run.stdout)
            self.assertTrue(report["all_modalities_sampled"])
            self.assertFalse(report["incomplete"])
            self.assertEqual(report["modalities"]["angiography"][verdict], 1)
            self.assertEqual(report["modalities"]["ecg"]["correct"], 1)
        cases[-1].pop("reading")
        cases[1]["reading"]["verdict"] = "correct"
        review.write_text(json.dumps(dict(self.review, cases=cases)))
        run = subprocess.run([sys.executable, "-m", "tools.apex_picture_check", source, self.path,
                              "--review", review], capture_output=True, text=True)
        self.assertEqual(run.returncode, 2)
        self.assertTrue(json.loads(run.stdout)["incomplete"])

    def test_separate_missing_wrong_and_unsafe(self):
        from tools.apex_picture_check import assess
        self.review["cases"].append(dict(self.case, modality="trial", name="Figure 1.2"))
        report = assess(self.book, self.archive, self.review)
        self.assertEqual(report["ecg"]["found"], 1)
        self.assertEqual(report["trial"]["found"], 0)
        self.assertIsNone(report["ecg"]["reading_accuracy"])
        self.assertIsNone(report["echo"]["location_rate"])
        self.case["reading"] = dict(method="manual", interpretation="Synthetic observation",
                                    confidence=.9, uncertainty="blur", verdict="unsafe")
        self.case["ocr"] = dict(method="fixture", reference="5 mg", observed="50 mg")
        report = assess(self.book, self.archive, self.review)
        self.assertEqual(report["ecg"]["unsafe"], 1)
        self.assertEqual(report["ecg"]["reading_accuracy"], 0)
        self.assertEqual(report["ecg"]["character_error_rate"], .25)
        self.assertEqual(report["ecg"]["word_error_rate"], .5)
        self.assertEqual(report["ecg"]["numeric_mismatches"], 1)
        self.assertEqual(report["ecg"]["owner_confirmed"], 0)
        self.assertNotIn("observation", str(report))

    def test_refuse_unbound_or_incomplete_judgments(self):
        from tools.apex_picture_check import assess
        for change in (dict(name="Figure 1.2"), dict(image_sha256="c"*64), dict(page="5.e1"), dict(chapter="2")):
            item = dict(self.case, **change)
            report = assess(self.book, self.archive, dict(self.review, cases=[item]))
            self.assertEqual(report["ecg"]["found"], 0)
            item["reading"] = dict(method="manual", interpretation="Invented", confidence=.8,
                                   uncertainty="blur", verdict="correct")
            with self.assertRaises(ValueError):
                assess(self.book, self.archive, dict(self.review, cases=[item]))
        for invalid in (dict(self.review, edition="3rd"), dict(self.review, pdf_sha256="c"*64), dict(self.review, cases=[]),
                        dict(self.review, cases=[self.case, self.case]),
                        dict(self.review, cases=[dict(self.case, reading=dict(verdict="correct"))])):
            with self.assertRaises(ValueError):
                assess(self.book, self.archive, invalid)

    def test_export_retains_pdf_binding_without_printing_it(self):
        import json
        import subprocess
        import sys
        from tools.apex_index import write_archive
        target = self.path.with_suffix(".zip")
        output = self.path.with_suffix(".json")
        write_archive(target, [self.chunk], [[0, 1]], {"pdf_sha256": "b"*64})
        summary = subprocess.check_output([sys.executable, "-m", "tools.apex_book", target, output,
                                           "--allow-machine-corroborated"], text=True)
        self.assertNotIn("b"*64, summary)
        self.assertEqual(json.loads(output.read_text())["pdf_sha256"], "b"*64)

    def test_server_refuses_pictures_of_another_pdf(self):
        import io
        import sys
        from unittest import mock
        from tools import apex_api
        from tools.apex_index import write_archive
        target = self.path.with_suffix(".zip")
        write_archive(target, [self.chunk], [[0, 1]], {"pdf_sha256": "b"*64})
        argv = ["apex_api", str(target), "--pictures", str(self.path), "--model", "invented", "--allow-machine-corroborated"]
        for pdf, served in (("a"*64, False), ("b"*64, True), (None, True)):
            with self.subTest(pdf):
                self.path.write_bytes(pack(self.chunk.source, [("Figure 1.1", "5.e2", b"x", 1, 1)], pdf_sha256=pdf))
                said = io.StringIO()
                with mock.patch.object(sys, "argv", argv), mock.patch.object(sys, "stderr", said), mock.patch("uvicorn.run") as run:
                    try:
                        apex_api.main()
                    except SystemExit:
                        pass
                self.assertEqual(run.called, served, said.getvalue())

    def test_reader_rejects_another_pdf_even_with_same_label(self):
        import json
        import subprocess
        js = """
        global.window=global;
        global.FileReader=class { readAsArrayBuffer(b) { b.arrayBuffer().then(r=>{this.result=r;this.onload();}); } };
        require('./src/core/figureshelf.js');
        require('./src/core/bookshelf.js');
        const fs=require('fs'), b=Bookshelf.read(fs.readFileSync(0,'utf8')), f=global.Figureshelf;
        f.head(new Blob([fs.readFileSync(process.argv[1])])).then(list=>{
          console.log(JSON.stringify([f.names(list,b).size,f.names({...list,pdf_sha256:null},b).size,f.names(list,{...b,pdf_sha256:'a'.repeat(64)}).size]));
        });
        """
        result = subprocess.check_output(["node", "-e", js, str(self.path)], input=json.dumps(self.book), text=True,
                                         cwd=Path(__file__).resolve().parents[1])
        self.assertEqual(json.loads(result), [1, 0, 0])
