"""What tools/apex_figures.py cuts out of a page, on invented pages, and that the app reads the file it writes."""
from dataclasses import replace
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from test_apex_rag import fixtures
from tools.apex_figures import cut, cut_all, pack, Pictures, tables
from tools.apex_structure import Line, Page

ROOT = Path(__file__).resolve().parents[1]
CAN_DRAW = all(importlib.util.find_spec(m) for m in ("pymupdf", "PIL"))
PROSE, LABEL, SMALL, ART = ("CheltenhamStd-Light", 8.5), ("FrutigerLTStd-BoldCn", 7.0), ("FrutigerLTStd-Light", 7.0), ("Helvetica", 8.0)


def line(text, x0, y0, x1, font=PROSE, lead=None, high=9, upright=True):
    return Line(text, (x0, y0, x1, y0 + high), upright, *font, *(lead or font), text)


def caption(name, x0, y0, x1):
    return line(name + " An invented lantern.", x0, y0, x1, SMALL, LABEL)


def page(*lines, position=1):
    return Page(position, "1", 600, 780, True, "x", list(lines))


def column(x0, y0, y1):
    return [line("the quiet harbor keeps its lantern", x0, y, x0 + 250) for y in range(y0, y1, 11)]


class Cut(unittest.TestCase):
    def test_what_is_drawn_over_a_caption_is_its_figure_with_its_letters(self):
        p = page(line("Voltage", 60, 90, 110, ART), caption("FIGURE 1.1", 40, 300, 290), *column(40, 330, 600))
        found, loose = cut(p, [(70, 100, 180, 200), (190, 100, 280, 280)])
        self.assertEqual(found, {"Figure 1.1": ((60, 90, 280, 280), [(40, 300, 290, 309)])})
        self.assertEqual(loose, [])

    def test_a_caption_at_the_side_keeps_the_prose_below_it_out(self):
        p = page(caption("FIGURE 1.1", 320, 60, 560), *column(320, 90, 600), *column(40, 420, 600))
        (art, _), = cut(p, [(40, 60, 290, 400)])[0].values()
        self.assertEqual(art, (40, 60, 290, 400))

    def test_nothing_is_taken_across_prose(self):
        p = page(*column(40, 300, 340), caption("FIGURE 1.1", 40, 500, 290))
        found, loose = cut(p, [(40, 100, 290, 280), (40, 380, 290, 490)])
        self.assertEqual(found["Figure 1.1"][0], (40, 380, 290, 490))
        self.assertEqual(loose, [(40, 100, 290, 280)])
        self.assertIsNone(cut(p, [(40, 100, 290, 280)])[0]["Figure 1.1"][0])

    def test_a_picture_that_runs_off_the_page_is_still_a_picture(self):
        p = page(caption("FIGURE 1.1", 40, 300, 290), *column(40, 330, 600))
        self.assertEqual(cut(p, [(40, -20, 290, 290)])[0]["Figure 1.1"][0], (40, 0, 290, 290))

    def test_two_figures_one_over_the_other_keep_their_own(self):
        p = page(caption("FIGURE 1.1", 40, 250, 290), caption("eFIGURE 1.2", 40, 500, 290))
        found, _ = cut(p, [(40, 60, 290, 240), (40, 270, 290, 490)])
        self.assertEqual({n: a[0][1] for n, a in found.items()}, {"Figure 1.1": 60, "eFigure 1.2": 270})
        close, _ = cut(p, [(40, 60, 290, 240), (40, 262, 290, 470)])      # nearer the caption over it than its own
        self.assertEqual({n: a[0][1] for n, a in close.items()}, {"Figure 1.1": 60, "eFigure 1.2": 262})
        beside = page(caption("FIGURE 1.1", 320, 60, 470), caption("FIGURE 1.2", 320, 230, 470), *column(40, 420, 600))
        side, _ = cut(beside, [(40, 60, 300, 180), (100, 190, 240, 200), (40, 220, 300, 360)])      # its axis title, below its caption
        self.assertEqual({n: a[0][1::2] for n, a in side.items()}, {"Figure 1.1": (60, 200), "Figure 1.2": (220, 360)})
        hidden, _ = cut(p, [(40, 60, 290, 240), (40, 270, 290, 490), (60, 60, 200, 480)])
        self.assertEqual({n: a[0][1] for n, a in hidden.items()}, {"Figure 1.1": 60, "eFigure 1.2": 270})

    def test_the_pages_own_rules_tabs_and_tints_are_no_part_of_it(self):
        p = page(caption("FIGURE 1.1", 40, 300, 560), *column(40, 330, 500))
        furniture = [(-10, -10, 610, 5), (585, 10, 600, 50), (20, 60, 580, 61), (30, 320, 300, 510)]
        found, loose = cut(p, [(50, 80, 500, 290), *furniture])
        self.assertEqual(loose, [])
        self.assertEqual(found["Figure 1.1"][0], (50, 80, 500, 290))

    def test_a_table_is_cut_whole_and_around_other_print(self):
        head = line("TABLE 1.3 Counts", 40, 60, 290, SMALL, LABEL)
        rows = [line("amber", 40, y, 290, SMALL) for y in (72, 84, 96)]
        self.assertEqual(tables(page(head, *rows)), {"Table 1.3": [(40, 60, 290, 105)]})
        wide = line("goes on", 320, 60, 560, SMALL)
        found = tables(page(head, *rows, wide, line("the quiet harbor keeps its lantern", 320, 84, 560)))
        self.assertEqual(found, {"Table 1.3": [(40, 60, 290, 105), (320, 60, 560, 69)]})


class File(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "pictures.bin"
        self.path.write_bytes(pack("Synthetic library", [("Table T1", "5", b"first", 8, 6), ("Figure 1.1", "6", b"second", 8, 6),
                                                         ("Figure 1.1", "7", b"third", 8, 6)]))

    def test_the_app_reads_what_is_written(self):
        script = """
        global.window = global;
        global.FileReader = class { readAsArrayBuffer(b) { b.arrayBuffer().then(r => { this.result = r; this.onload(); }); } };
        require('./src/core/figureshelf.js');
        const fs = require('fs'), f = global.Figureshelf;
        const say = t => f.head(new Blob([t])).then(h => [h.title, h.type, h.pics.map(p => p.slice(0, 5)), [...f.names(h)]], e => e.message);
        const whole = fs.readFileSync(process.argv[1]);
        Promise.all([say(whole), say(whole.subarray(0, -1)), say(Buffer.from('{"format":"systole-book"}'))]).then(r => console.log(JSON.stringify(r)));
        """
        read, short, other = json.loads(subprocess.check_output(["node", "-e", script, str(self.path)], cwd=ROOT))
        self.assertEqual(read, ["Synthetic library", "image/webp", [["Table T1", "5", 8, 6, 5], ["Figure 1.1", "6", 8, 6, 6],
                                                                       ["Figure 1.1", "7", 8, 6, 5]], [["Table T1", [0]], ["Figure 1.1", [1, 2]]]])
        self.assertIn("damaged", short)
        self.assertIn("not a picture file", other)

    def test_one_is_read_by_name_and_a_changed_one_is_refused(self):
        self.assertEqual(Pictures(self.path).read("Figure 1.1", 1), b"third")
        self.path.write_bytes(self.path.read_bytes().replace(b"third", b"thirt"))
        with self.assertRaises(ValueError):
            Pictures(self.path).read("Figure 1.1", 1)
        self.path.write_bytes(self.path.read_bytes()[:-1])
        with self.assertRaises(ValueError):
            Pictures(self.path)

    def test_a_passage_brings_its_own_and_those_its_words_call(self):
        text, _, _ = fixtures()
        pictures, called = Pictures(self.path), replace(text, text="Two lanterns (see Figs. 1.1 and 9.9).")
        self.assertEqual(pictures.called(called), [("Figure 1.1", "6", 0), ("Figure 1.1", "7", 1)])
        self.assertEqual(pictures.called(replace(called, source="Another book")), [])
        self.assertEqual(pictures.called(replace(called, page=5, content_type="table", table_id="Table T1", text="x")), [("Table T1", "5", 0)])

    @unittest.skipUnless(CAN_DRAW, "needs PyMuPDF and Pillow")
    def test_a_picture_holds_its_drawing_and_caption_and_no_neighbour(self):
        import io
        import pymupdf
        from PIL import Image
        path = self.path.with_name("book.pdf")
        with pymupdf.open() as doc:
            for _ in range(2):
                sheet = doc.new_page(width=600, height=780)
                sheet.draw_rect((40, 60, 290, 400), color=(1, 0, 0), fill=(1, 0, 0))
                sheet.draw_rect((320, 60, 560, 69), color=(0, 0, 1), fill=(0, 0, 1))          # where the caption stands
                sheet.draw_rect((330, 100, 550, 380), color=(0, 1, 0), fill=(0, 1, 0))        # where the prose stands
            doc.save(path)
        pages = [page(caption("FIGURE 1.1", 320, 60, 560), *column(320, 90, 390), position=n) for n in (1, 2)]
        rows = [dict(printed_page="6"), dict(printed_page="6.e1")]
        cited = lambda p: dict(passages=[[0, 0, p, 2, "Figure 1.1", 0, "x"], [0, 0, "9", 1, "Table 1.9", 0, "x"]])
        kept, left, missing = cut_all(path, pages, rows, cited("6"), workers=1)
        self.assertEqual([k[:2] for k in kept], [("Figure 1.1", "6"), ("Figure 1.1", "6.e1")])   # and where it goes on
        self.assertEqual((left, missing), (0, ["Table 1.9"]))
        self.assertEqual(cut_all(path, pages, rows, cited("70"), workers=1)[:2], ([], 2))
        image = Image.open(io.BytesIO(kept[0][2])).convert("RGB")
        self.assertEqual(image.size, kept[0][3:])
        colours = {name: any(abs(c[i] - 255) < 40 and sum(c) < 330 for _, c in image.getcolors(1 << 24))
                   for i, name in enumerate(("drawing", "prose", "caption"))}
        self.assertGreater(image.getpixel((image.width - 40, image.height // 2)), (240, 240, 240))
        self.assertEqual(colours, dict(drawing=True, prose=False, caption=True))

    @unittest.skipUnless(CAN_DRAW, "needs PyMuPDF and Pillow")
    def test_sideways_table_is_upright_and_keeps_its_printed_page(self):
        import io
        import pymupdf
        from PIL import Image
        path = self.path.with_name("sideways.pdf")
        # In the original coordinates the title runs from the foot to the head.
        heading = line("TABLE 1.2", 40, 60, 200, SMALL, LABEL)
        upright = [heading] + [line("sample", 40, y, 200, SMALL) for y in range(72, 193, 12)]
        rotated = []
        with pymupdf.open() as doc:
            sheet = doc.new_page(width=600, height=780)
            for i, item in enumerate(upright):
                x, y, right, bottom = item.box
                box = (y, 780 - right, bottom, 780 - x)
                rotated.append(replace(item, upright=False, box=box))
                colour = (1, 0, 0) if i == 0 else (0, 0, 1)
                sheet.draw_rect(box, color=colour, fill=colour)
            doc.save(path)
        book = dict(passages=[[0, 0, "17", 1, "Table 1.2", 0, "sample"]])
        kept, left, missing = cut_all(path, [page(*rotated)], [dict(printed_page="17")], book, workers=1)
        self.assertEqual((len(kept), left, missing), (1, 0, []))
        name, label, data, w, h = kept[0]
        self.assertEqual((name, label), ("Table 1.2", "17"))
        image = Image.open(io.BytesIO(data)).convert("RGB")
        self.assertEqual(image.size, (w, h))
        self.assertGreater(image.getpixel((w // 2, 15))[0], 220)
        self.assertGreater(image.getpixel((w // 2, h - 15))[2], 220)

    @unittest.skipUnless(CAN_DRAW, "needs PyMuPDF and Pillow")
    def test_jpeg_picture_file_for_older_ipads(self):
        import io
        import pymupdf
        from PIL import Image
        path = self.path.with_name("jpeg.pdf")
        with pymupdf.open() as doc:
            sheet = doc.new_page(width=600, height=780)
            sheet.draw_rect((40, 60, 290, 300), fill=(0, 0, 1))
            doc.save(path)
        pages = [page(caption("FIGURE 1.1", 40, 305, 290))]
        book = dict(passages=[[0, 0, "6", 2, "Figure 1.1", 0, "x"]])
        kept, _, _ = cut_all(path, pages, [dict(printed_page="6")], book, workers=1, jpeg=True)
        self.path.write_bytes(pack("Synthetic library", kept, mime="image/jpeg"))
        archive = Pictures(self.path)
        self.assertEqual(archive.type, "image/jpeg")
        with Image.open(io.BytesIO(archive.read("Figure 1.1", 0))) as image:
            image.load()
            self.assertEqual(image.format, "JPEG")
            self.assertEqual(image.size, kept[0][3:])

    @unittest.skipUnless(CAN_DRAW, "needs PyMuPDF and Pillow")
    def test_cutting_pictures_needs_no_search_packages(self):
        # docs/BOOK.md asks for PyMuPDF and Pillow only.
        import hashlib
        import pymupdf
        pdf, book, output = (self.path.with_name(name) for name in ("plain.pdf", "book.json", "out.bin"))
        with pymupdf.open() as doc:
            doc.new_page()
            doc.save(pdf)
        book.write_text(json.dumps(dict(format="systole-book", version=1, title="Invented", passages=[])))
        code = "import runpy, sys; sys.modules['numpy'] = None; runpy.run_module('tools.apex_figures', run_name='__main__')"
        done = subprocess.run([sys.executable, "-c", code, str(pdf), str(book), str(output), "--workers", "1"],
                              cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, done.stderr)
        data = output.read_bytes()      # a blank page has no picture, so only the header is read
        head = json.loads(data[12:12 + int.from_bytes(data[8:12], "little")])
        self.assertEqual(head["pdf_sha256"], hashlib.sha256(pdf.read_bytes()).hexdigest())

    def test_a_failure_names_no_path(self):
        for arguments, says in (((self.path, self.path, self.path), "already exists"),
                                ((self.path, self.path, self.path.with_name("new.bin")), "Could not cut the pictures")):
            done = subprocess.run([sys.executable, "-m", "tools.apex_figures", *map(str, arguments)], cwd=ROOT, capture_output=True, text=True)
            self.assertEqual(done.returncode, 1)
            self.assertIn(says, done.stderr)
            self.assertNotIn(str(self.path.parent), done.stderr)


if __name__ == "__main__":
    unittest.main()
