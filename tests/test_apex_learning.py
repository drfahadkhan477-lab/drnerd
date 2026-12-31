"""The numbers of docs/APEX-LEARNING.md, worked out again from what the page says about them."""
from math import ceil
from pathlib import Path
import re
from statistics import NormalDist
import unittest

PAGE = (Path(__file__).resolve().parents[1] / "docs" / "APEX-LEARNING.md").read_text(encoding="utf-8")


def needed(before, after, *, level=.05, power=.8):
    """Answers for each kind, to tell two shares apart, each answer independent."""
    z = NormalDist().inv_cdf(1 - level / 2) + NormalDist().inv_cdf(power)
    return ceil(z ** 2 * (before * (1 - before) + after * (1 - after)) / (after - before) ** 2)


class Page(unittest.TestCase):
    def test_the_sum_is_the_usual_one(self):
        # By hand: (1.96 + 0.84) squared is 7.85; times 0.25 + 0.21, over 0.2 squared, is 90.3.
        self.assertEqual(needed(.5, .7), 91)
        self.assertEqual(needed(.6, .7), needed(.4, .3))

    def test_the_table_is_what_the_sum_gives(self):
        before = re.search(r"to see a true gain from (\d+)% four times in five, at the usual 5% level", PAGE)
        rows = re.findall(r"^\| (\d+)% \| (\d+) \| (\d+) \|$", PAGE, re.M)
        self.assertEqual((before[1], len(rows)), ("65", 4))
        for after, each, both in rows:
            with self.subTest(after=after):
                self.assertEqual(int(each), needed(int(before[1]) / 100, int(after) / 100))
                self.assertEqual(int(both), 2 * int(each))


if __name__ == "__main__":
    unittest.main()
