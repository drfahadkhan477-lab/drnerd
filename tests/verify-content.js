#!/usr/bin/env node
/*
 * The content-integrity fields — bad, flag, and the mechanism that sets
 * them — actually catch what they exist to catch.
 *
 *   node tests/verify-content.js /path/to/build.html
 *
 * Pure Node, no browser: everything here operates on the parsed question
 * bank and on scripts/content-flags.js's exported applyContentFlags(), the
 * same shape as verify-fsrs.js and verify-worker.js.
 *
 * TWO DIFFERENT CLAIMS, BOTH NECESSARY:
 *
 *   1. applyContentFlags() itself behaves correctly — idempotent on a bank
 *      that already carries its corrections, capable of restoring one that
 *      has lost them (which is exactly what happened to COR_85 before this
 *      mechanism existed: its `bad` field lived only in the untracked
 *      content bank, and a fresh extraction would have silently dropped it),
 *      and loud rather than silent if the export ever ships a fix to a
 *      question this file still thinks is broken.
 *
 *   2. THE GENERAL RULE, run against the REAL current bank rather than the
 *      two known ids: any question with imgopt set and no figure, or with
 *      empty commentary, must carry bad or flag. This is the automated
 *      validator that would have caught COR_89 and COR_85 without a human
 *      finding each by hand first — the actual gap an external audit named
 *      after both were already fixed one at a time: the fixes existed, but
 *      nothing would have caught a third one.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { FLAGS, applyContentFlags, ALL_Q_RE } = require('../scripts/content-flags.js');

const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-content.js <build.html>'); process.exit(1); }

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const html = fs.readFileSync(path.resolve(target), 'utf8');
const m = ALL_Q_RE.exec(html);
if (!m) { console.error('could not find "const ALL_Q=" in the build'); process.exit(1); }
const REAL_BANK = JSON.parse(m[1]);
const clone = () => JSON.parse(JSON.stringify(REAL_BANK));
/* A build made with the owner's private file has its answer panels, and its
   notices about them are settled: `until` (scripts/content-flags.js). What is
   asked of a notice below is asked of the ones this bank still needs. */
const settled = f => !!f.until && f.until(REAL_BANK.find(q => q.id === f.id));
const OPEN = FLAGS.filter(f => !settled(f));

head('applyContentFlags on the real, current bank');
{
  const bank = clone();
  const applied = applyContentFlags(bank);
  ok('every registered id exists in the real bank', applied.length === FLAGS.length,
     `${applied.length} of ${FLAGS.length}`);
  ok('and every one is already correctly set — nothing left to apply',
     applied.every(a => /already (flagged|marked bad)|has its answer panels/.test(a)), applied.join(' | '));
}

head('idempotent: applying twice changes nothing the second time');
{
  const bank = clone();
  applyContentFlags(bank);
  const once = JSON.stringify(bank);
  applyContentFlags(bank);
  const twice = JSON.stringify(bank);
  ok('the bank is byte-identical after a second pass', once === twice);
}

head('no figure the question asks about waits for its answer');
{
  /* The rule is scripts/figure-timing.js's, and this reads the bank without it: a number that follows "Figure" in the
     stem or an option, on its own. */
  const Timing = require('../scripts/figure-timing.js');
  const late = REAL_BANK.filter(q => q.figafter), again = clone();
  const said = Timing.applyFigureTiming(again);
  ok('some figures wait, and working it out again changes nothing', late.length > 0 && JSON.stringify(again) === JSON.stringify(REAL_BANK), Timing.timingLine(said));
  const asked = q => new Set([...[q.s, ...q.o.map(o => o.t)].join('\n').matchAll(/\bfigures?\s+(\d+)/gi)].map(m => +m[1]));
  const lost = late.filter(q => { const a = asked(q), named = [...a].filter(n => n <= q.img); return q.img - q.figafter.length < named.length || (a.has(1) && q.figafter.includes(0)); });
  ok('a question keeps at least as many figures in view as its stem and options name, and its Figure 1 where they name that', lost.length === 0, lost.map(q => q.id).join(', ') || `${late.length} questions`);
  const shape = late.filter(q => q.figafter.some((i, k) => !Number.isInteger(i) || i < 0 || i >= q.img || (k && i <= q.figafter[k - 1])));
  ok('every place is one of the question\'s figures, once, in order', shape.length === 0, shape.map(q => q.id).join(', ') || 'all');
  const panels = late.filter(q => q.imgopt && q.img >= q.o.length && q.figafter.some(i => i >= q.img - q.o.length));
  ok('and no option\'s own picture waits', panels.length === 0, panels.map(q => q.id).join(', ') || 'none');
}

head('durable: a corrections field lost from the bank is restored');
/* This is COR_85's actual history — its bad field lived only in the
   untracked content bank until this mechanism existed, so a fresh
   extraction would have silently dropped it. Simulated here by stripping
   every registered field and confirming applyContentFlags puts it back. */
{
  const bank = clone();
  for (const f of OPEN) {
    const q = bank.find(x => x.id === f.id);
    if (f.flag) delete q.flag;
    if (f.bad) delete q.bad;
  }
  const applied = applyContentFlags(bank).filter(a => !/has its answer panels/.test(a));
  ok('every stripped field is reported as freshly applied, not "already set"',
     applied.every(a => /^\S+\s+(flagged|marked bad):/.test(a)), applied.join(' | '));
  for (const f of OPEN) {
    const q = bank.find(x => x.id === f.id);
    if (f.flag) ok(`${f.id}'s flag is restored verbatim`, q.flag === f.flag);
    if (f.bad) ok(`${f.id}'s bad reason is restored verbatim`, q.bad === f.bad);
  }
}

head('loud, not silent: a question the export has since fixed must fail the build');
/* The assertion is the point — it must be possible for it to fail. A check
   that cannot fail proves nothing about the check, only about the fixture. */
{
  for (const f of OPEN) {
    if (f.wantFigs != null) {
      const bank = clone();
      const q = bank.find(x => x.id === f.id);
      q.figs = Array(f.wantFigs + 1).fill('now-shipped.webp');
      let threw = false;
      try { applyContentFlags(bank); } catch (_) { threw = true; }
      ok(`${f.id}: a figure appearing where none was recorded throws rather than re-flagging silently`, threw);
    }
    if (f.wantEx != null) {
      const bank = clone();
      const q = bank.find(x => x.id === f.id);
      q.ex = 'The export now explains this fully.';
      let threw = false;
      try { applyContentFlags(bank); } catch (_) { threw = true; }
      ok(`${f.id}: real commentary appearing where none was recorded throws rather than re-marking bad silently`, threw);
    }
  }
}

head('the general rule: any FUTURE occurrence of either defect must be caught automatically');
/* Run against the real bank as it ships today, not a fixture — this is the
   check an external audit asked for after finding COR_89 and COR_85 one at a
   time by hand. It must be genuinely general: a question is examined by its
   own shape, never by its id, or this degenerates back into a hand-maintained
   list wearing the shape of a validator. */
{
  /* img is a COUNT (how many figures this question's own extraction carries),
     not the figs array — that field belongs to a different population
     entirely, questions brought in later by an imported chapter (see
     assets-patch.js). Checked directly against the real bank before writing
     this: HEA_3, HEA_40 and HEA_56 carry imgopt with a
     real img count and empty/absent figs, and the app's own rendering code
     (buildQuiz, the per-chapter figure count, TOTAL_IMG) reads img
     everywhere a question's figure count actually matters — figs would have
     flagged all three of them as broken when none of them are. COR_102 and
     VAL_65 would pass this with nothing done, and should not: the figures they
     count are the commentary's, which no count can tell from the options'. They
     are held by name, in FLAGS. */
  const unresolvedImgopt = REAL_BANK.filter(q =>
    q.imgopt && !q.img && !q.bad && !q.flag);
  ok('no question ships with imgopt set, no figure, and no bad/flag notice',
     unresolvedImgopt.length === 0, unresolvedImgopt.map(q => q.id).join(', '));

  const unresolvedEmptyEx = REAL_BANK.filter(q => q.ex === '' && !q.bad && !q.flag);
  ok('no question ships with empty commentary and no bad/flag notice',
     unresolvedEmptyEx.length === 0, unresolvedEmptyEx.map(q => q.id).join(', '));
}

head('the general rule can actually fail — proven against a deliberately broken bank');
{
  const victim = REAL_BANK.find(q => !q.bad && !q.flag && q.ex !== '');
  if (!victim) {
    ok('a normal, unflagged question exists to sabotage', false, 'bank has no unflagged item at all');
  } else {
    const bank = clone();
    const v = bank.find(q => q.id === victim.id);
    v.ex = '';
    const found = bank.filter(q => q.ex === '' && !q.bad && !q.flag);
    ok('an artificially emptied commentary field is caught by the same rule that checks the real bank',
       found.some(q => q.id === victim.id), victim.id);
  }

  const figVictim = REAL_BANK.find(q => !q.imgopt && !q.bad && !q.flag);
  if (!figVictim) {
    ok('a normal, non-imgopt question exists to sabotage', false, 'bank has no such item at all');
  } else {
    const bank = clone();
    const v = bank.find(q => q.id === figVictim.id);
    v.imgopt = 1; v.img = 0;
    const found = bank.filter(q => q.imgopt && !q.img && !q.bad && !q.flag);
    ok('an artificially imgopt-with-no-figure question is caught by the same rule that checks the real bank',
       found.some(q => q.id === figVictim.id), figVictim.id);
  }
}

head('the CME administration boilerplate is gone from the teaching text');
/* From the second "molecular" external audit — the one finding in it worth
   acting on. 19 explanations ended with ACCSAP's course-credit administration
   sentence, which is not cardiology: it is the CME paperwork notice, and it
   also lands in whatever Apex retrieves when it reads an explanation. */
{
  const PHRASE = 'If you meet the minimum passing score';
  const dirty = REAL_BANK.filter(q => (q.ex || '').includes(PHRASE));
  ok('no explanation in the shipped bank still carries it',
     dirty.length === 0, dirty.length ? `${dirty.length}: ${dirty.slice(0, 6).map(q => q.id).join(', ')}…` : '');

  /* Not just "gone" — gone WITHOUT taking teaching text with it. Rebuild the
     boilerplate onto a clean bank and confirm the stripper returns exactly
     what was there before, byte for byte. */
  const TAIL = ' If you meet the minimum passing score, you will receive the designated ' +
               'credit(s) after completion of the course evaluation.';
  const bank = clone();
  const victims = bank.filter(q => (q.ex || '').length > 40).slice(0, 5);
  const before = victims.map(q => q.ex);
  victims.forEach(q => { q.ex = q.ex + TAIL; });
  applyContentFlags(bank);
  ok('stripping restores the explanation exactly, losing no teaching text',
     victims.every((q, i) => q.ex === before[i]),
     victims.map((q, i) => q.ex === before[i] ? '' : q.id).filter(Boolean).join(', '));

  /* Idempotence matters because applyContentFlags runs in both builds. */
  const twice = clone();
  applyContentFlags(twice);
  const once = JSON.stringify(twice);
  applyContentFlags(twice);
  ok('a second strip pass changes nothing', once === JSON.stringify(twice));

  /* And it must not fire on an explanation that merely mentions a score. */
  const decoy = clone();
  const d = decoy.find(q => (q.ex || '').length > 40);
  d.ex = 'A minimum passing score of 50% was used in the trial.';
  applyContentFlags(decoy);
  ok('an explanation that only mentions a passing score is left alone',
     decoy.find(q => q.id === d.id).ex === 'A minimum passing score of 50% was used in the trial.');
}


/* ── the structural rules, against the bank as it actually ships ─────────── */
/* THE GAP THIS CLOSES, which is the one the block above named and did not
   fill. The imgopt and empty-commentary rules catch two shapes of defect, and
   they exist because COR_89 and COR_85 were each found by hand, one at a time.
   Nothing caught a third — and "a third" means an answer index past the end of
   the options, two questions sharing an id, a question declaring three figures
   and carrying one. Those are machine-decidable and nothing was deciding them.

   THE RULE IS STILL "DISCLOSED", NOT "PERFECT". The bank is a licensed export;
   a defect in it cannot be fixed from this repository, so a gate demanding a
   clean bank would block every build on something nobody can repair and would
   be switched off within the week. A broken question must instead carry `bad`
   or `flag`, which the app SHOWS — the remedy is to add it to FLAGS in
   scripts/content-flags.js, putting a notice in front of the fellow rather than
   leaving them to wonder at 1am why an item made no sense.

   The rules themselves are proven in tests/verify-contentrules.js, against
   synthetic banks, in bare Node — so they are testable without the licensed
   export, which is the only way they get tested anywhere but one laptop. */
head('the bank has no structural defect the fellow is not told about');
{
  const { check, undisclosed, stemKey } = require('../scripts/content-checks.js');

  /* Read the questions before judging them. If the stem field cannot be found,
     the STEM and DUPLICATE_STEM rules silently examine nothing — and a checker
     reporting "clean" because it read nothing is worse than no checker. */
  const stem = stemKey(REAL_BANK);
  ok('the question text was actually found and read', stem !== null,
     stem ? `field "${stem}"` : 'NO STEM FIELD FOUND — the text rules examined nothing');

  const all = check(REAL_BANK);
  const open = undisclosed(REAL_BANK);
  const byRule = {};
  for (const f of open) byRule[f.rule] = (byRule[f.rule] || 0) + 1;

  ok('no question is structurally broken without a bad/flag notice',
     open.length === 0,
     open.length
       ? `${Object.entries(byRule).map(([r, n]) => `${r} ${n}`).join(', ')}  ` +
         `— e.g. ${open.slice(0, 3).map(f => `${f.id} (${f.detail})`).join('; ')}  ` +
         `— add these to FLAGS in scripts/content-flags.js so the app says so`
       : 'none');

  /* Disclosed defects are expected and are reported, not asserted away: this
     line is how you notice the list growing. */
  const disclosed = all.length - open.length;
  ok('and every defect that does exist is disclosed', open.length === 0,
     `${all.length} structural finding(s), ${disclosed} already carrying bad/flag`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
