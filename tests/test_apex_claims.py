"""Claims that turn their source round. Every drug effect and value here is invented for the test."""
import unittest

from tools.apex_claims import contradiction, quantities, sentence


def check(claim, evidence, passage=None, table=False, heading=""):
    passage = passage or evidence
    at = passage.index(evidence)
    return contradiction(claim, evidence, passage, (at, at + len(evidence)), heading, table)


class Claims(unittest.TestCase):
    def test_quantities(self):
        self.assertEqual(quantities("at least 40% or <5 mm Hg, 24 to 48 hours, three months or more"),
                         [("40", "%", "up"), ("5", "mm Hg", "down"), ("24", "hours", None), ("48", "hours", None),
                          ("3", "months", "up")])
        self.assertEqual(quantities("not more than 1,000 mg; 2.5 \u03bcg/kg; 1.5 cm\u00b2 or less; 90 beats/min"),
                         [("1000", "mg", "down"), ("2.5", "\u03bcg/kg", None), ("1.5", "cm\u00b2", "down"), ("90", "bpm", None)])

    def test_what_a_source_supports_passes(self):
        for claim, evidence in [
                ("Amber is advised when the gradient reaches 40 mm Hg or more.", "Amber is recommended for a gradient \u226540 mm Hg."),
                ("Violet should be avoided in block.", "Violet is contraindicated in patients with block."),
                ("Amber has no effect on survival.", "Amber did not improve survival."),
                ("Treat for three months.", "Therapy continues for 3 months."),
                ("Amber lowers pressure.", "Amber reduces pressure."),
                ("The cutoff is 40%.", "An ejection fraction \u226440% defines it."),
                ("Give 5 mg daily.", "The dose is 5 to 10 mg daily."),
                ("Amber is indicated after two hours.", "In the absence of contraindications, amber is indicated after 2 hours."),
                ("Give no more than 5 mg daily.", "The dose is at most 5 mg daily."),
                ("Give at most 5 mg daily.", "The dose should not exceed 5 mg daily."),
                ("Wait at least 2 days.", "Wait no less than 2 days."),
                ("Give at most 5 mg daily.", "Do not exceed a dose of 5 mg daily."),
                ("Give at most 5 mg.", "Amber should not exceed a total daily dose of 5 mg."),
                ("Amber improves survival.", "Amber therapy reduces the risk of death."),
                ("Amber improves survival.", "With amber therapy the risk of death was lower."),
                ("Amber increases survival.", "Amber reduces mortality."),
                ("Mortality is lower with amber.", "Survival is higher with amber."),
                ("Violet can cause a dangerous fall in pressure.", "Violet and other drugs may produce profound hypotension in block."),
                ("Avoid racing for 3 months.", "Patients are advised to refrain from racing for 3 months."),
                ("Harbor disease begins with fever.", "Harbor disease begins with fever, with or without chills."),
                ("Harbor disease weakens the pump.", "Harbor disease weakens the pump and may cause shock."),
                ("Violet lowers preload.", "Violet, like other nitrates, lowers preload."),
                ("Survival was not better with amber.", "Amber did not improve survival."),
                ("Admissions were fewer without amber.", "Those who did not receive amber had fewer admissions."),
                ("Metoprolol slows the rate.", "Metoprolol slows the ventricular rate.")]:
            with self.subTest(claim):
                self.assertIsNone(check(claim, evidence))
        # The sentence warns of violet. The claim is about its other half.
        self.assertIsNone(check("Amber is advised in block.", "Amber is recommended in block",
                                "Amber is recommended in block, and violet is contraindicated."))

    def test_what_a_source_does_not_say_is_withheld(self):
        for why, claim, evidence, passage in [
                ("reversed advice", "Amber is recommended in block.", "Amber is contraindicated in block.", None),
                ("reversed advice", "Amber should not be given early.", "Amber is recommended early.", None),
                ("reversed advice", "Violet is recommended in block.", "Violet in block", "Amber may be given. Violet in block is contraindicated."),
                ("threshold turned round", "Operate when the fraction is above 40%.", "Operate when the fraction is <40%.", None),
                ("threshold turned round", "Give it at less than 90 mm Hg.", "Give it if pressure is at least 90 mm Hg.", None),
                ("threshold turned round", "Give no less than 5 mg.", "Give at most 5 mg.", None),
                ("threshold turned round", "Give at least 5 mg daily.", "Do not exceed a dose of 5 mg daily.", None),
                ("limit as a value", "The dose is 5 mg daily.", "Do not exceed a dose of 5 mg daily.", None),
                ("limit as a value", "The gradient is 40 mm Hg.", "A gradient >40 mm Hg was seen.", None),
                ("wrong unit", "Give 5 mg of amber.", "Give 5 \u03bcg of amber.", None),
                ("wrong unit", "Wait 48 days.", "Wait 48 hours.", None),
                ("wrong unit", "Give 2 mg/kg.", "Give 2 mg as a bolus.", None),
                ("no unit there", "Amber lasts 5 days.", "Amber is class 5 here.", None),
                ("dropped not", "Amber improves survival.", "Amber did not improve survival.", None),
                ("dropped lack", "Amber has an antidote.", "Amber lacks an antidote.", None),
                ("added not", "Amber does not improve survival.", "Amber improves survival.", None),
                ("not moved", "Amber improves survival but not admissions.", "Amber did not improve survival but cut admissions.", None),
                ("not moved", "Use violet, not amber.", "Use amber, not violet.", None),
                ("added not", "Rates may not exceed those of violet.", "Rates may exceed those of violet.", None),
                ("evidence cut after its not", "Amber can be used in block.", "be used in block", "Amber should not be used in block."),
                ("up for down", "Amber increases mortality.", "Amber reduced mortality.", None),
                ("up for down", "Amber lowers survival.", "Amber increases survival.", None),
                ("dropped refrain", "Patients are advised to race for 3 months.", "Patients are advised to refrain from racing for 3 months.", None),
                ("warning left out", "Nitrates can lower preload in block.", "Because they lower preload, nitrates may produce profound hypotension in block.", None),
                ("warning left out", "Amber therapy improves survival.", "Amber therapy reduces the risk of death but may cause profound hypotension.", None),
                ("warning left out", "Amber therapy helps in block.", "Amber therapy helps in block but raises the risk of death.", None),
                ("warning left out", "Amber is an agent for block.", "Amber is an agent for block that needs caution.", None),
                ("another drug", "Verapamil slows the rate.", "The agent slows the rate.", None)]:
            with self.subTest(why, claim=claim):
                self.assertIsNotNone(check(claim, evidence, passage))

    def test_a_table_takes_its_unit_from_its_heading(self):
        passage = "Table 1. Doses\nAgent | Dose (mg)\namber | 5\nviolet | 7"
        self.assertIsNone(check("The dose of amber is 5 mg.", "amber | 5", passage, True))
        self.assertIsNotNone(check("The dose of amber is 5 \u03bcg.", "amber | 5", passage, True))

    def test_a_table_row_is_not_turned_round(self):
        passage = "Table 1. Use\nAgent | Advice\namber | contraindicated in block\nviolet | fair rate in the absence of fever"
        for claim, evidence, fine in [("Amber should be avoided in block.", "amber | contraindicated in block", True),
                                      ("Amber is recommended in block.", "amber | contraindicated in block", False),
                                      ("Violet needs a fair rate and no fever.", "violet | fair rate in the absence of fever", True),
                                      ("Violet needs a fair rate.", "violet | fair rate in the absence of fever", False)]:
            with self.subTest(claim):
                self.assertEqual(check(claim, evidence, passage, True) is None, fine)

    def test_the_sentence_around_the_evidence(self):
        text = "First one. The amber agent is given. Third."
        at = text.index("agent")
        self.assertEqual(sentence(text, (at, at + 5)).strip(), "The amber agent is given.")


if __name__ == "__main__":
    unittest.main()
