"""Claims that turn their source round. Every drug effect and value here is invented for the test."""
import unittest

from tools.apex_claims import contradiction, opposed, pointer, quantities, sentence, valueless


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

    def outcomes(self, cases, withheld):
        for claim, evidence, *passage in cases:
            with self.subTest(claim, evidence=evidence):
                self.assertEqual(check(claim, evidence, *passage) is not None, withheld)

    def test_a_number_in_words_is_compared(self):
        self.outcomes([("Treat for three months.", "Treat for 6 months."), ("Treat for eighteen months.", "Treat for twelve months."),
                       ("Wait twenty-four hours.", "Wait 48 hours."), ("Treat for one and a half hours.", "Treat for 3 hours."),
                       ("Wait for a week.", "Wait for 3 weeks."), ("Give one hundred fifty mg.", "Give 300 mg."),
                       ("Two leads show it.", "It shows in 3 leads."), ("The rate rises threefold.", "The rate rises twofold."),
                       ("A third of patients respond.", "Half of patients respond."),
                       ("A third of patients respond.", "37% of patients respond."), ("Treat for eight days.", "Treat for 7 days.")], True)
        self.outcomes([("Treat for twelve months.", "Treat for 12 months."), ("Treat for two days.", "Treat for 48 hours."),
                       ("Repeat after one year.", "Repeat after a year."), ("One cause is a clot.", "Causes are a clot and air."),
                       ("One of the leads is flat.", "Of 3 leads, the last is flat."), ("It has two stages.", "It has an early and a late stage."),
                       ("About a third of patients respond.", "About 35% of patients respond."), ("A third of patients respond.", "36% of patients respond."),
                       ("Half of patients respond.", "About 50% of patients respond.")], False)

    def test_what_a_value_is_per_stays_with_it(self):
        self.outcomes([("Give 60 units.", "Give 60 units/kg."), ("Give 60 units.", "Give 60 units of amber per kilogram."),
                       ("Give 5 \u03bcg/kg.", "Give 5 \u03bcg/kg/min."), ("Give 5 \u03bcg/kg.", "Give 5 \u03bcg\u00b7kg\u207b\u00b9\u00b7min\u207b\u00b9."),
                       ("The range is 5 to 10 \u03bcg/kg.", "The range is 5 to 10 \u03bcg/kg/min."), ("Give 10 mg.", "Give 10 mg/h."),
                       ("Give 10 mg/kg.", "Give 10 mg."), ("Give 2 mg/min.", "Give 2 mg/h."), ("Operate above 25 mm.", "Operate above 25 mm/m\u00b2."),
                       ("Output is below 2.2 L/min.", "The index is below 2.2 L/min/m\u00b2."), ("The volume is 5 L.", "The output is 5 L/min."),
                       ("It grows by 0.5 cm.", "It grows by 0.5 cm per year."), ("Give 2 g.", "Give 2 g/day.")], True)
        self.outcomes([("Give 10 mg per kilogram.", "Give 10 mg/kg."), ("Give 5 \u03bcg/kg/min.", "Give 5 \u03bcg per kilogram per minute."),
                       ("Give 5 \u03bcg/kg/min.", "Give 5 \u03bcg\u00b7kg\u207b\u00b9\u00b7min\u207b\u00b9."), ("Give 10 mg an hour.", "Give 10 mg/h."),
                       ("Give 60 units/kg.", "Give 60 units of amber per kilogram."), ("Below 30 mL/min is low.", "Below 30 mL/min/1.73 m\u00b2 is low."),
                       ("It is 30 mm Hg an hour later.", "It is 30 mm Hg after an hour."), ("The annual risk is 3%.", "The risk is 3% per year."),
                       ("Aim below 110 bpm.", "Aim for <110/min."), ("The daily dose is 240 mg.", "Give 240 mg/day.")], False)
        passage = "Table 1. Doses\nAgent | Dose (\u03bcg/kg/min)\namber | 5\nviolet | 7"
        self.assertIsNone(check("The dose of amber is 5 \u03bcg/kg/min.", "amber | 5", passage, True))
        self.assertIsNotNone(check("The dose of amber is 5 \u03bcg/kg.", "amber | 5", passage, True))

    def test_how_often_is_compared(self):
        both = "Options are 5 mg of digoxin twice daily and 5 mg of warfarin once daily."
        self.outcomes([("Give 5 mg once daily.", "Give 5 mg twice daily."), ("Give 5 mg daily.", "Give 5 mg BID."), ("Give 5 mg daily.", "Give 5 mg weekly."),
                       ("Give 5 mg every 12 hours.", "Give 5 mg every 8 to 12 days."), ("Give 5 mg every day.", "Give 5 mg every other day."),
                       ("Give a daily dose of 5 mg.", "Give 5 mg twice daily."), ("Repeat it monthly.", "Repeat it annually."),
                       ("Give 5 mg every 8 hours.", "Give 5 mg every 9 hours."), ("Give 5 mg every 8 days.", "Give 5 mg every 7 days."),
                       ("Give 5 mg twice daily.", "Give 5 mg."), ("Warfarin is given at 5 mg twice daily.", both)], True)
        self.outcomes([("Give 5 mg two times a day.", "Give 5 mg twice daily."), ("Give 5 mg every day.", "Give 5 mg once daily."), ("Give 5 mg daily.", "Give 5 mg/day."),
                       ("Repeat it annually.", "Repeat it every 12 months."), ("It is a loss of 5% of weight in a year.", "It is a loss of 5% of weight in the past year."), ("Repeat it every 6 months.", "Repeat it at 6-month intervals."),
                       ("Give 30 mg monthly.", "Give 30 mg every 4 weeks."), ("Give 2.5 mg twice daily.", "Give 2.5 or 5 mg twice daily."),
                       ("The maximum daily dose is 80 mg.", "Give 40 mg twice daily (maximum 80 mg/day)."), ("The usual dose is 5 mg.", "The usual dose is 5 mg twice daily."),
                       ("Give 5 mg daily.", "amber 5 mg", "Therapy is with amber 5 mg daily."), ("It limits daily life.", "It limits daily activities."),
                       ("Once fever begins, operate.", "Operate when fever begins."), ("Digoxin is given at 5 mg twice daily.", both)], False)

    def test_what_was_once_done_is_not_given_as_what_is_done(self):
        self.outcomes([("A diet of less than 9 mg of amber was suggested for violet fever.", "In 1948, a physician emphasized a diet of less than 9 mg of amber for violet fever."),
                       ("Violet fever is treated with bed rest.", "Historically, violet fever was treated with bed rest."),
                       ("Bed rest is advised for violet fever.", "bed rest was used", "Amber is given today, but in 1948 bed rest was used for violet fever."),
                       ("Bed rest is the treatment of violet fever.", "treated with bed rest", "During the late 1950s, violet fever was treated with bed rest.")], True)
        self.outcomes([("In the 1940s, a diet of less than 9 mg of amber was used.", "In 1948, a physician emphasized a diet of less than 9 mg of amber."),
                       ("Violet fever was once treated with bed rest.", "Historically, violet fever was treated with bed rest."),
                       ("Violet fever is treated with amber.", "Violet fever is treated with amber (Green, 1998)."),
                       ("Amber is used for violet fever.", "Since 1990, amber has been used for violet fever."),
                       ("Amber is advised for violet fever.", "amber is recommended today for violet fever", "Bed rest was used in 1948, but amber is recommended today for violet fever."),
                       ("Amber is advised for violet fever.", "amber is recommended for violet fever", "Although bed rest was used in 1948, amber is recommended for violet fever."),
                       ("Amber lowered deaths.", "In 2019, a trial showed that amber lowered deaths.")], False)

    def test_a_result_stays_with_its_trial(self):
        passage = "Patients came late. There was a 5% rise in bleeding. It was stopped after the results of the AMBER UP trial. In AMBER UP, bleeding was rare."
        self.outcomes([("Bleeding rose by 5% in the AMBER UP trial.", "a 5% rise in bleeding", passage),
                       ("Bleeding rose by 5% in the AMBER UP trial.", "a 5% rise in bleeding was seen in VIOLET-2", "Here a 5% rise in bleeding was seen in VIOLET-2 after AMBER UP had enrolled the patients."),
                       ("Bleeding rose by 5% in the AMBER UP trial.", "a 5% rise in bleeding", "VIOLET saw a 5% rise in bleeding, whereas AMBER UP saw none.")], True)
        self.outcomes([("Bleeding was rare in the AMBER UP trial.", "bleeding was rare", passage), ("Bleeding rose by 5% in that trial.", "a 5% rise in bleeding", passage),
                       ("Bleeding rose by 5% in the VIOLET-2 trial.", "a 5% rise in bleeding", "VIOLET 2 enrolled few. There was a 5% rise in bleeding."),
                       ("Bleeding rose by 5% in the AMBER UP trial.", "a 5% rise in bleeding", "There was a 5% rise in bleeding in the AMBER UP trial."),
                       ("Bleeding rose by 5% in the AMBER UP trial.", "LVEF fell with a 5% rise in bleeding", "LVEF fell with a 5% rise in bleeding in AMBER UP.")], False)

    def test_a_name_or_a_flowchart_label_is_no_statement(self):
        chart = "Amber fever is common. In the figure: Amber fever; unstable; stable; Avoid violet; Give green; Consult"
        self.outcomes([("Violet is an option in amber fever.", "Violet", "Amber fever needs care. Violet"), ("Violet is given in amber fever.", "Avoid violet", chart),
                       ("Green is a choice in stable amber fever.", "Amber fever; unstable; stable; Avoid violet; Give green", chart),
                       ("Stable amber fever is seen by a consultant.", "stable; Avoid violet; Give green; Consult", chart),
                       ("Amber fever is unstable or stable.", "Amber fever; unstable; stable", chart),
                       ("Amber fever is unstable or stable.", "In the figure: Amber fever; unstable; stable", chart),
                       ("Amber fever is unstable or stable.", "Amber fever; unstable; stable", chart.replace("figure: ", "figure:\n"))], True)
        self.outcomes([("Amber fever is frequent.", "Amber fever is common.", chart), ("The count for amber is 3.", "amber | 3")], False)

    def test_a_choice_stays_a_choice(self):
        choice = "Either slow amber or emergency surgery is recommended."
        self.outcomes([("Slow amber is recommended.", choice), ("Surgery is recommended.", "either slow amber, or emergency surgery, is recommended"),
                       ("Slow amber is recommended, or the patient should wait.", choice),
                       ("Slow amber is recommended, or emergency surgery was studied.", choice),
                       ("Slow amber is recommended; emergency surgery may be studied.", choice), ("Slow amber is recommended and emergency surgery may be studied.", choice)], True)
        self.outcomes([("Slow amber or surgery is recommended.", choice), ("Surgical treatment or slow amber is recommended.", choice), ("Slow amber is one option.", choice), ("Slow amber may be used, and the other choice is surgery.", choice), ("Slow amber is advised.", "Slow amber is recommended."),
                       ("It is felt on both sides.", "It is felt on either side.")], False)

    def test_one_medicine_does_not_stand_for_another(self):
        self.outcomes([("Epinephrine is first.", "Norepinephrine is first."), ("Norepinephrine is first.", "Epinephrine is first."),
                       ("Adrenaline is first.", "Noradrenaline is first."), ("Prednisolone is given.", "Methylprednisolone is given."),
                       ("Omeprazole is given.", "Esomeprazole is given."), ("Bumetanide is given.", "Furosemide is given."),
                       ("Metoprolol is preferred.", "Carvedilol is preferred.", "Metoprolol came first. Carvedilol is preferred.")], True)
        self.outcomes([("Epinephrine is first.", "Adrenaline is first."), ("It acts as statin therapy does.", "Atorvastatin acts on it."),
                       ("Metoprolol is given.", "The agent is given.", "Metoprolol is old. The agent is given."),
                       ("Dronedarone is milder than amiodarone.", "Dronedarone is milder", "Amiodarone is old. Dronedarone is milder.")], False)

    def test_the_same_condition_in_other_words_passes_and_a_dropped_one_does_not(self):
        listed = "Amber is advised in the absence of (1) significant clots (see Table 9), (2) shock or (3) late arrival."
        valve = "For patients with a copper valve, amber has not been assessed and is not recommended."
        biopsy = "Lantern fever can be found by blood tests without the need for confirmatory harbor tissue biopsy when properly applied."
        edge = "Copper harbors have either no uptake, edge uptake, or other patterns."
        decide = "If use remains uncertain, it is reasonable to use testing in the decision to withhold, postpone, or initiate amber."
        self.outcomes([("Violet fever is not caused by clots.", "Violet fever is unrelated to clots."),
                       ("Violet fever is a loss of rhythm not caused by acute harbor clots.", "A loss of rhythm unrelated to acute harbor clots is called violet fever."),
                       ("Amber is advised if there are no clots, shock or late arrival.", listed),
                       ("Amber is not recommended for copper valves.", valve),
                       ("Lantern fever can be found by blood tests without a biopsy when applied well.", biopsy),
                       ("Amber is used after excluding clots.", "Amber is used following exclusion of clots."),
                       ("Copper harbors may have no uptake or edge uptake.", edge),
                       ("After testing, amber is withheld or started.", "After testing, withhold or start amber depending on the result."),
                       ("Testing is reasonable to decide on amber.", decide),
                       ("Testing is reasonable when the use of amber is uncertain.", decide)], False)
        self.outcomes([("Violet fever is related to clots.", "Violet fever is unrelated to clots."),
                       ("Violet fever is not unrelated to clots.", "Violet fever is unrelated to clots."),
                       ("Violet fever is not caused by clots.", "Violet fever is caused by clots."),
                       ("Amber is advised if there is a clot or shock.", listed), ("Amber is not given when late arrival is absent.", listed), ("Amber is recommended for copper valves.", valve),
                       ("Lantern fever can be found by biopsy without blood tests.", biopsy),
                       ("A slow pump is not when the rate fails to rise.", "A slow pump is when the rate fails to rise."),
                       ("Amber without fever lowers pressure.", "Amber without fever does not lower pressure."),
                       ("Amber without the need for fever lowers pressure.", "Amber without the need for fever does not lower pressure."),
                       ("Amber is used in clots.", "Amber is used after excluding clots."), ("Amber is used for fever.", "Amber is used for fever following exclusion of clots."), ("Copper harbors have no edge uptake.", "Copper harbors have no uptake or edge uptake."),
                       ("Amber was given without fever or chills.", "Amber was given without fever but with chills."),
                       ("Amber is not used in fever but is used in block.", "Amber is not used in block but is used in fever."),
                       ("Amber should be initiated after testing.", "After testing, withhold or initiate amber depending on the result."),
                       ("Amber is recommended after testing.", "After testing, withhold or initiate amber depending on the result."),
                       ("Amber is started when its use is uncertain.", decide), ("Amber is reasonable after testing.", decide),
                       ("Violet is not advised for copper valves.", "For patients with a copper valve, amber is not recommended and violet is advised."),
                       ("Clots are treated after excluding amber.", "Amber is used following exclusion of clots."),
                       ("Lantern fever is found by tissue without blood tests.", biopsy),
                       ("Lantern fever can be found by harbor tissue without a biopsy.", biopsy), ("Amber does not help violet.", "With violet, amber does not help."), ("Amber does not raise violet.", "In violet, amber does not raise the count."),
                       ("Testing is a reason to initiate amber.", "It is reasonable to withhold amber after testing.")], True)

    def test_two_limits_of_which_either_is_enough(self):
        choice = "Surgery is advisable with either a count of 5 or less or a span greater than 9 mm."
        self.outcomes([("Surgery is advised if the count is 5 or less or the span is over 9 mm.", choice)], False)
        self.outcomes([("Amber is recommended if amber is tolerated or surgery is done.", "Either amber or surgery is recommended."),
                       ("Amber is recommended if amber is over 5 mg or surgery is after 9 days.", "Either amber at 5 mg or surgery after 9 days is recommended."),
                       ("Amber is recommended if amber is late or surgery is done.", "For a calm patient with either amber or surgery, recovery is likely."),
                       ("Surgery is advised if the count is 5 or less.", choice), ("Surgery is advised if the count is 5 or less and the span is over 9 mm.", choice),
                       ("Slow amber is recommended if the count is low or emergency surgery is done.", "Either slow amber or emergency surgery is recommended if the count is low."),
                       ("Slow amber is recommended if possible or emergency surgery was studied.", "Either slow amber or emergency surgery is recommended.")], True)

    def test_a_pointer_is_not_filled_in_from_the_question(self):
        """The shape of a real wrong answer: the sentence means the grip, and the question asks about the squat."""
        grip = "Green noise is louder with a tight grip, unlike amber noise, which is softer with this maneuver."
        passage = f"Amber noise is loud. {grip} The harbor squat softens green noise."
        def found(question, claim, evidence, whole):
            at = whole.index(evidence)
            return pointer(question, claim, whole, (at, at + len(evidence)))
        squat = "How does the harbor squat change amber noise?"
        self.assertIn("this maneuver", found(squat, "Amber noise is softer with the harbor squat.", grip, passage))
        self.assertIn("this maneuver", found(squat, "Amber noise is softer with the harbor squat.", "which is softer with this maneuver", passage))
        for question, claim, evidence, whole in (
                ("How does a tight grip change amber noise?", "Amber noise is softer with a tight grip.", grip, passage),
                (squat, "Amber noise is softer with the harbor squat.", "With this maneuver amber noise is softer.", "The harbor squat is easy. With this maneuver amber noise is softer."),
                (squat, "Amber noise is softer.", grip, passage),
                ("Does the harbor squat reduce amber noise?", "The harbor squat reduces amber noise.", "amber noise, which is softer with this maneuver",
                 "The harbor squat changes amber noise, which is softer with this maneuver."),
                ("What does amber estimate?", "Amber can estimate the harbor count.", "Though amber can estimate the count, the accuracy of this test depends on light.",
                 "Though amber can estimate the count, the accuracy of this test depends on light.")):
            with self.subTest(claim, evidence=evidence):
                self.assertIsNone(found(question, claim, evidence, whole))

    def test_one_answer_does_not_go_both_ways(self):
        ask = "How does the harbor squat change the noise of lantern copper fever?"
        louder, softer = "The harbor squat makes the noise of lantern copper fever louder.", "The noise of lantern copper fever is reduced by the harbor squat."
        self.assertEqual(opposed(ask, [louder, "Amber is given.", softer]), (0, 2))
        self.assertEqual(opposed(ask, ["The early noise of LCF usually becomes louder during the harbor squat.", softer]), (0, 1))
        for question, claims in ((ask, [louder, louder]), (ask, [louder, "The harbor squat does not make the noise of lantern copper fever softer."]),
                                 ("What does amber do in shock?", ["Amber raises output in shock.", "Amber lowers pressure in shock."]),
                                 ("How do amber and violet change the rate?", ["Amber raises the rate.", "Violet lowers the rate."]),
                                 (ask, [louder, "The harbor squat lowers the noise of lantern copper fever after a long rest."])):
            with self.subTest(claims):
                self.assertEqual(opposed(question, claims), ())

    def test_a_question_for_a_value_gets_one(self):
        ask = "What are the normal harbor and lantern pressures?"
        self.assertTrue(valueless(ask, ["Normal harbor pressure has two sides.".replace("two", "tall")]))
        for question, claims in ((ask, ["Normal harbor pressure is 2 to 6 mm Hg."]), (ask, ["It has a tall side.", "It is five."]),
                                 ("What is the normal shape of the harbor wave?", ["It is tall."]), ("How many lanterns are lit?", ["None are lit."])):
            with self.subTest(claims):
                self.assertFalse(valueless(question, claims))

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
