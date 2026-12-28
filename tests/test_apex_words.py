"""What a book file is given besides its passages, on invented text: apex_words and apex_sense."""
import base64
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from tools import apex_sense, apex_words

ROOT = Path(__file__).resolve().parents[1]


class Words(unittest.TestCase):
    def test_abbreviations_are_read_where_the_book_explains_them(self):
        text = ["Copper valve disease (CVD) is rare.", "In copper valve disease (CVDs; see below) it is not.",
                "The amber relay (AR) opens. An amber relay (AR) shuts. An atrial rhythm (AR) follows.",
                "Quiet harbor light (QHL) is named once.", "Of all lanterns (see page) none (XQZ) or (XQZ) match."]
        self.assertEqual(apex_words.abbreviations(text),
                         {"AR": "amber relay or atrial rhythm", "CVD": "copper valve disease"})
        self.assertEqual(apex_words.written_out("PAH", "treat pulmonary arterial hypertension"), "pulmonary arterial hypertension")
        self.assertIsNone(apex_words.written_out("PAH", "arterial hypertension"))
        self.assertIsNone(apex_words.written_out("PAH", "stop arterial hypertension"))

    def test_an_everyday_phrase_leads_to_the_name_the_book_prefers(self):
        book = ["Ferric valves are common."] * 7 + ["A red lamp is a ferric valve."] * 2 + ["Copper beats and copper rhythm."] * 4
        groups = [{"red lamp", "ferric valves", "ferric valve", "unheard name"}, {"copper beats", "copper beat"},
                  {"copper rhythm", "copper beats"}, {"zirconia", "amber"}]
        self.assertEqual(apex_words.everyday(book, groups), {"red lamp": "ferric valves", "unheard name": "ferric valves"})

    def test_the_two_public_lists_are_read(self):
        with tempfile.TemporaryDirectory() as folder:
            tsv, xml = Path(folder, "v.tsv"), Path(folder, "t.xml")
            tsv.write_text("C1\tred lamp\tFerric Valve\t\\N\t\tno\tno\tno\nC1\tredd lampp\tFerric Valve\t\\N\t\tno\tno\tyes\n")
            xml.write_text('<t><health-topic title="Copper Rhythm" language="English"><also-called>Slow beat</also-called>'
                           '</health-topic><health-topic title="Ritmo" language="Spanish"/></t>')
            self.assertEqual(sorted(map(sorted, apex_words.names(tsv, xml))), [["copper rhythm", "slow beat"], ["ferric valve", "red lamp"]])


class Sense(unittest.TestCase):
    DATA = dict(format="systole-book", version=1, title="B", chapters=["1. Harbor"], sections=["Light"],
                passages=[[0, 0, "1", 0, "", 0, f"filler {i}"] for i in range(400)])

    def test_the_app_reads_the_lists_as_they_were_packed(self):
        vocabulary, weights = ["blue", "glow", "[PAD]"], [2.0, 1.5, 0.0]
        found = {3: {0: 1.0, 1: 0.5, 2: 9.0}, 390: {0: 0.5}, 7: {1: 0.0001}}
        packed = apex_sense.pack(found, vocabulary, weights, keep=2)
        script = """
        global.window = global;
        for (const f of ['terms', 'bookshelf']) require('./src/core/' + f + '.js');
        const b = global.Bookshelf, ix = b.step(b.job(b.read(require('fs').readFileSync(0, 'utf8'))), 1e9);
        console.log(JSON.stringify(b.search(ix, 'blue sky', 9).map(h => [h.i, Math.round(h.score * 100)])));
        """
        out = subprocess.check_output(["node", "-e", script], cwd=ROOT, input=json.dumps({**self.DATA, "sense": packed}).encode())
        self.assertEqual(json.loads(out), [[3, 50], [390, 25]])
        self.assertEqual(packed["lists"][2], "")
        self.assertEqual(packed["weights"], [200, 150, 0])

    def test_only_the_words_that_count_most_are_kept(self):
        packed = apex_sense.pack({0: {0: 1.0, 1: 0.9, 2: 0.5}}, ["a", "b", "c"], [1, 5, 1], keep=2)
        self.assertEqual([len(base64.b64decode(x)) for x in packed["lists"]], [2, 2, 0])

    def test_a_long_table_is_read_to_its_end(self):
        data = {**self.DATA, "passages": [[0, 0, "1", 1, "", 0, "x" * 4000 + "END"], [0, 0, "2", 0, "", 0, "short"]]}
        parts = list(apex_sense.windows(data))
        self.assertEqual([i for i, _ in parts], [0, 0, 0, 1])
        self.assertTrue(parts[2][1].startswith("Harbor. Light. ") and parts[2][1].endswith("END"))

    def test_a_passage_keeps_its_highest_weight_over_its_parts(self):
        data = {**self.DATA, "passages": [[0, 0, "1", 0, "", 0, "y" * 2000]]}

        class Encoder:
            vocabulary, weights = ["blue"], [1.0]

            def __call__(self, texts):
                return [{0: 0.2 if len(t) > 1000 else 1.0} for t in texts]

        self.assertEqual(base64.b64decode(apex_sense.sense(data, Encoder())["lists"][0]), bytes([0, 255]))
        data["passages"].append([0, 0, "2", 0, "", 0, "short"])
        first = type("First", (Encoder,), {"__call__": lambda _, texts: [{0: 1.0 if len(t) > 1000 else 0.2} for t in texts]})
        self.assertEqual(base64.b64decode(apex_sense.sense(data, first())["lists"][0]), bytes([0, 255, 1, 51]))


if __name__ == "__main__":
    unittest.main()
