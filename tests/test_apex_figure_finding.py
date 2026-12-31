"""Offline caption finding only. Run from the repo with PYTHONPATH=. python tests/test_apex_figure_finding.py"""
from dataclasses import replace
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from tools.apex_figures import pack, Pictures
from tools.apex_rag import Chunk, HybridIndex

CASES = json.loads((Path(__file__).parent / "fixtures/apex-figures/captions.json").read_text(encoding="utf8"))
TITLE = "Invented atlas, edition 1"


def caption(row):
    mode, name, page, text, _ = row
    return Chunk(name, TITLE, name.split()[1].split(".")[0], mode, int(page.split(".")[0]),
                 "figure", text, figure_id=name, page_label=page if "." in page else None,
                 verification="machine_corroborated")


def matches(pictures, hit, name, page):
    # The right name in a cross-reference, even with its right picture, is not a hit.
    return (hit.figure_id == name and (hit.page_label or str(hit.page)) == page
            and any((n, p) == (name, page) for n, p, _ in pictures.called(hit)))


def report():
    index = HybridIndex(map(caption, CASES))
    groups = {}
    with TemporaryDirectory() as tmp:
        path = Path(tmp) / "figures.bin"
        path.write_bytes(pack(TITLE, [(name, page, b"opaque", 1, 1) for _, name, page, _, _ in CASES]))
        pictures = Pictures(path)
        for mode, name, page, _, query in CASES:
            group = groups.setdefault(mode, dict(questions=0, found_at_1=0, found_at_3=0))
            group["questions"] += 1
            hits = index.search(query, limit=3)
            for k in (1, 3):
                group[f"found_at_{k}"] += any(matches(pictures, h, name, page) for h in hits[:k])
    return groups


class Finding(unittest.TestCase):
    def test_each_modality_separately(self):
        self.assertEqual(report(), {m: dict(questions=2, found_at_1=2, found_at_3=2)
                                    for m in ("ecg", "angiography", "echo", "trial")})

    def test_a_reference_does_not_count(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "figures.bin"
            path.write_bytes(pack(TITLE, [(n, p, b"opaque", 1, 1) for _, n, p, _, _ in CASES]))
            pictures = Pictures(path)
            for i, row in enumerate(CASES):
                hit = caption(row)
                _, name, page, _, _ = CASES[i ^ 1]
                self.assertIn((name, page, 0), pictures.called(hit))
                self.assertFalse(matches(pictures, hit, name, page))
                self.assertEqual(pictures.called(replace(hit, source="Other")), [])

    def test_exact_anchor_required_and_member_numbers_preserved(self):
        hit = caption(CASES[1])
        name = hit.figure_id
        hit = replace(hit, text="See " + name)
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "figures.bin"
            for pages, expected in [(["999", "14.e2"], []),
                                    (["999", "14.e2", "14.e1", "14.e3"], [2, 1])]:
                path.write_bytes(pack(TITLE, [(name, p, p.encode(), 1, 1) for p in pages]))
                pictures = Pictures(path)
                self.assertEqual(pictures.called(hit), [(name, pages[i], i) for i in expected])
                for n, p, i in pictures.called(hit):
                    self.assertEqual(pictures.read(n, i), p.encode())


if __name__ == "__main__":
    print(json.dumps(report(), indent=2))
