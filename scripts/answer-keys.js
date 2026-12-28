#!/usr/bin/env node
/*
 * The answer keys the export gets wrong.
 *
 * A library: scripts/assemble-app.js and build-pwa.js call
 * applyKeyCorrections() on the bank, when it is ACCSAP 12's
 * (scripts/which-bank.js). (It was the keys-patch.js step of the patch chain,
 * now deleted.)
 *
 * HOW THEY GOT WRONG. In the export, `ci` — the index of the correct option —
 * is the most-chosen option in 638 of the 638 questions that carry a response
 * distribution. Not 637. Every single one. A real answer key cannot look like
 * that: a hard question is precisely one where most candidates pick the wrong
 * option, and 28 of these questions were answered correctly by under half the
 * cohort. `ci` was evidently derived from the statistics rather than from the
 * key, which lands on the right answer whenever the majority happened to be
 * right, and on the popular wrong answer whenever they were not.
 *
 * HOW THEY WERE FOUND. Half the ACCSAP commentaries name their answer in prose
 * — "The correct answer choice is antihypertensive therapy", or the reverse,
 * "Measurement of troponin is the correct answer choice". That sentence is
 * written by the author; `ci` is a number in a data file. Two independent
 * records of the same fact, so where they disagree, one is wrong. Matching the
 * prose against the option texts over 320 checkable questions produced nine
 * candidates; reading all nine, six are genuine and three are the matcher
 * tripping over an acronym. Every one of the six is confirmed below by a
 * sentence in which the commentary either names the option it does mark, or
 * calls the option the data marks a distractor.
 *
 * The remaining 319 questions state no answer in prose and cannot be checked
 * this way. The 38 of those in the hardest band — under 60% choosing the keyed
 * option, where a majority-derived key is most likely to have gone wrong —
 * were read by hand and all 38 agreed with their commentary.
 *
 * THE SECOND ROUND, December 2026. Every question was then read in full against
 * its commentary, not only those the matcher could check. It found PER_4, whose
 * commentary names its answer with an abbreviation the matcher does not score as
 * the option, so the key passed. COR_85 has no commentary to check and no
 * response distribution: its key was a default, and the correction is the
 * owner's ruling on the case and the specimens, not the ACC's word. It stays
 * marked bad, and so out of the quizzes (scripts/content-flags.js).
 *
 * ROUNDS. A bank extracted from a build made before the second round carries the
 * first round's keys corrected and the second's not. `round` is what lets that
 * bank be brought up to date while any other mix is still refused.
 *
 * WHY IT IS A PATCH AND NOT AN EDIT. content/ is the licensed export and is
 * gitignored; it never gets hand-edited, and a fresh extraction would silently
 * undo any edit made there. Correcting it here means the fix lives in the build
 * and survives re-extraction, and the assertion below means a differently keyed
 * export fails loudly rather than being quietly "corrected" to the wrong thing.
 *
 * AND IT HAS TO REACH BOTH BUILDS. This step rewrites the ALL_Q embedded in the
 * HTML, which is the whole of the single-file build's bank — but the split build
 * does not read that. build-pwa.js serves content/questions.json, and used to
 * copy it from the licensed export byte-for-byte, which meant every correction
 * here stopped at the single-file build and the iPad shipped the export's own
 * wrong keys. A wrong key is not a visible failure: it marks a right answer
 * wrong and teaches the distractor as fact.
 *
 * So the list and the applying are exported rather than run only as a CLI, and
 * build-pwa.js applies the SAME list to the JSON bank, with the same `was`
 * assertion. One list, two consumers — the alternative is two lists that agree
 * until the day they don't.
 */
'use strict';
const fs = require('fs');

/* id, the key the export records, the key the commentary states, and the words
   that settle it. `was` is asserted: if the export ever ships a different value
   this build stops rather than overwriting a key nobody checked. `round` is the
   pass that found it; a later pass takes the next number. */
const CORRECTIONS = [
  { id: 'CON_16', was: 'A', now: 'C',
    why: '"The correct answer choice is antihypertensive therapy" — and the commentary states this repaired tetralogy does not meet criteria for pulmonary valve replacement, the option the data marks.' },
  { id: 'MIS_25', was: 'E', now: 'D',
    why: '"Genetic testing … is the correct answer in this question" for suspected Fabry disease; of the marked option it says "a technetium pyrophosphate scan is used to diagnose transthyretin cardiac amyloidosis".' },
  { id: 'PER_9',  was: 'D', now: 'A',
    why: '"The correct answer choice is malignancy" — a normal CRP points away from an inflammatory effusion, and the commentary discusses tuberculosis only to set it aside.' },
  { id: 'SYS_9',  was: 'B', now: 'A',
    why: '"The correct answer choice is referral to an endocrinologist", named as a Class 1 indication once primary aldosteronism screens positive.' },
  { id: 'SYS_26', was: 'A', now: 'C',
    why: '"The correct answer choice is lower incidence of hip and pelvic fractures" with thiazides; nephrolithiasis is lower on a thiazide, not higher.' },
  { id: 'SYS_44', was: 'A', now: 'E',
    why: '"The correct answer choice is older age." Sodium sensitivity tracks with Black race and older age, and the stem\'s patient is Asian, which is what makes age the answer here.' },
  { id: 'PER_4', was: 'D', now: 'B', round: 2,
    why: 'The commentary names option B: a right atrial pressure that falls by less than half after drainage marks effusive-constrictive disease. The option the data marks is seen in tamponade too, so it cannot tell the two apart.' },
  { id: 'COR_85', was: 'A', now: 'B', round: 2,
    why: 'Ruled by the owner, with no commentary to confirm it: the case is a non-ST-elevation infarct, and B is the only specimen with thrombus on a ruptured plaque.' },
];

/* Apply every correction to a parsed bank, in place. Asserts `was` on each, so
   an export that has since been rekeyed stops the build instead of being
   silently "corrected" to something nobody rechecked. Returns the descriptions
   of what it changed. Shared by this CLI and by build-pwa.js. */
function applyKeyCorrections(bank, corrections = CORRECTIONS) {
  const byId = new Map(bank.map(q => [q.id, q]));
  const applied = [];
  for (const c of corrections) {
    const q = byId.get(c.id);
    if (!q) throw new Error(`[${c.id}] not in the bank`);
    const cur = 'ABCDEFGH'[q.ci];
    if (cur !== c.was) {
      throw new Error(`[${c.id}] the export now keys ${cur}, not ${c.was} as recorded here.\n` +
                      `  This correction was written against a different export. Recheck the question before changing it.`);
    }
    const to = 'ABCDEFGH'.indexOf(c.now);
    if (to < 0 || to >= q.o.length) throw new Error(`[${c.id}] no option ${c.now}`);
    q.ci = to;
    applied.push(`${c.id}  ${c.was} → ${c.now}   ${q.o[to].t}`);
  }
  return applied;
}

/* For a bank that may have been through a build already: one extracted from a
   built app (scripts/extract-content.js) carries every key corrected that was in
   this list when the app was built, one taken from the export carries none. The
   rounds already there in full, counted from the first, are left alone and the
   later ones go through applyKeyCorrections(), whose `was` assertion refuses a
   round with some keys corrected and some not, a later round without an earlier
   one, or a key that is neither. Returns what it changed: [] for a corrected
   bank. */
const roundOf = c => c.round || 1;
function ensureKeyCorrections(bank) {
  const byId = new Map(bank.map(q => [q.id, q]));
  const there = c => { const q = byId.get(c.id); return !!q && 'ABCDEFGH'[q.ci] === c.now; };
  const last = Math.max(...CORRECTIONS.map(roundOf));
  let done = 0;
  while (done < last && CORRECTIONS.filter(c => roundOf(c) === done + 1).every(there)) done++;
  return applyKeyCorrections(bank, CORRECTIONS.filter(c => roundOf(c) > done));
}

/* Same anchor the extractor uses, so the two agree about where the bank is. */
const ALL_Q_RE = /\nconst ALL_Q=(\[[\s\S]*?\]);\n/;

module.exports = { CORRECTIONS, applyKeyCorrections, ensureKeyCorrections, ALL_Q_RE };
