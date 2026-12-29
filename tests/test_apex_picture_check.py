"""Only invented labels, pages and in-memory images."""
import io
import importlib.util
import tempfile
import unittest
from pathlib import Path

from tools.apex_figures import pack
from tools.apex_picture_check import verify


@unittest.skipUnless(importlib.util.find_spec("PIL"), "needs Pillow")
class Check(unittest.TestCase):
    def setUp(self):
        from PIL import Image
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.file = Path(tmp.name) / "pictures.bin"
        stream = io.BytesIO()
        Image.new("RGB", (77, 33), "orange").save(stream, "JPEG")
        self.row = ("Figure 1.2", "17", stream.getvalue(), 77, 33)
        self.book = dict(format="systole-book", version=1, title="Example",
                         passages=[[0, 0, "17", 2, "Figure 1.2", 0, "Example caption"]])
        self.write(self.row)

    def write(self, *rows):
        self.file.write_bytes(pack("Example", rows, mime="image/jpeg"))

    def test_companion_requires_a_matching_page(self):
        self.write(self.row, ("Figure 1.2", "18", *self.row[2:]))
        result = verify(self.book, self.file)
        self.assertEqual(result["decoded"], 2)
        self.assertEqual(result["direct_matches"], 1)
        self.assertEqual(result["other_pages"], 1)
        self.assertEqual(result["missing_names"], 0)
        self.write(("Figure 1.2", "18", *self.row[2:]))
        self.assertEqual(verify(self.book, self.file)["missing_names"], 1)

    def test_rejects_bad_bytes_wrong_book_and_bad_dimensions(self):
        with self.assertRaises(ValueError):
            verify(dict(self.book, title="Another"), self.file)
        self.file.write_bytes(self.file.read_bytes()[:-1] + b"X")
        with self.assertRaises(ValueError):
            verify(self.book, self.file)
        self.write((*self.row[:3], 78, 33))
        with self.assertRaises(ValueError):
            verify(self.book, self.file)

    def test_uncited_names_do_not_count(self):
        self.write(("Figure 1.3", *self.row[1:]))
        result = verify(self.book, self.file)
        self.assertEqual(result["unknown_names"], 1)
        self.assertEqual(result["missing_names"], 1)
