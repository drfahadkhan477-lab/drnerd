#!/usr/bin/env node
/*
 * Which of a question's figures belong to its commentary, and so wait for the
 * answer.
 *
 * A library: scripts/assemble-app.js and build-pwa.js (through
 * scripts/which-bank.js) apply it to ACCSAP 12's bank, after the answer
 * pictures are in (question-fixes.js). The export gives a question its figures
 * as one list and never says which the stem asks about and which come with the
 * explanation, so the app drew them all beside the stem: a management
 * algorithm, or the tracing with the arrow on it, before the question was
 * answered. This leaves on each question
 *
 *     figafter   the places in that list, from 0, of the figures to hold
 *
 * and src/app/quiz.js draws those under the commentary once it is answered.
 *
 * HOW A FIGURE IS PLACED. ACCSAP numbers a question's figures from 1, in the
 * order the list has them, and its text names them by number ("Figure 2",
 * "Figures 1, 2a, and 2b"). A figure waits when the commentary names it and
 * neither the stem nor an option does, and only when the numbers named account
 * for every figure the question has: one that no text names, or a count that
 * does not come out, and all of them stay in view, because a figure held
 * wrongly leaves a question nobody can answer and one shown wrongly gives a
 * hint. A number past a gap (a 3 with no 2) is another article's figure, quoted
 * in a caption, and is not counted.
 *
 * The pictures of the options themselves come last in the list and are never
 * held.
 *
 * CHECKED AGAINST THE SOURCE PDF in December 2026, which prints a question's
 * figures above the options and the commentary's after the references: the rule
 * and the page agree on every figure of the bank but VAS_14's, below. No word
 * of a question is here, and none is printed.
 */
'use strict';

/* Figures the rule would hold and that stay in view. `figs` is asserted, as
   content-flags.js asserts what it records. */
const STAY = [
  { id: 'VAS_14', figs: 1,
    why: 'the PDF prints it above the options, and its stem names no figure: only the commentary does.' },
  { id: 'CON_8', figs: 1,
    why: 'the stem asks what a video shows, the export carries no video, and this still from it is the only view of the finding.' },
];

/* "Figure 1", "Figures 1 and 2", "Figures 2a, b, c", "Figures 1-3", as labels: '1', '2a'. */
const NAMED = /\bfigures?\s+(\d+[a-h]?(?:(?:\s*,\s*(?:and\s+)?|\s+and\s+|\s*[-\u2013]\s*|\s+(?:to|through)\s+)(?:\d+[a-h]?|[a-h])\b)*)/gi;
const PART = /(\d+)([a-h]?)|\b([a-h])\b|([-\u2013]|\bto\b|\bthrough\b)/gi;
function labels(text) {
  const out = new Set();
  for (const m of String(text == null ? '' : text).matchAll(NAMED)) {
    let n = 0, range = false;
    for (const p of m[1].matchAll(PART)) {
      if (p[4]) { range = true; continue; }
      if (p[1]) {
        const to = +p[1];
        if (range && !p[2] && to - n <= 12) for (let k = n + 1; k < to; k++) out.add(String(k));
        n = to; out.add(n + p[2].toLowerCase());
      } else out.add(n + p[3].toLowerCase());
      range = false;
    }
  }
  return out;
}

/* In the order the list has them, as far as the numbers run without a gap. */
function inOrder(set) {
  const all = [...set].map(l => ({ l, n: parseInt(l, 10), sub: l.replace(/\d+/, '') }))
    .sort((a, b) => a.n - b.n || (a.sub < b.sub ? -1 : a.sub > b.sub ? 1 : 0));
  const out = [];
  let last = 0;
  for (const x of all) { if (x.n > last + 1) break; last = x.n; out.push(x.l); }
  return out;
}

/* As content-flags.js counts them: figs where a bank carries it, img otherwise. */
const figures = q => Array.isArray(q.figs) && q.figs.length ? q.figs.length : (q.img || 0);

/* The places of the figures of one question that wait for its answer. */
function waiting(q) {
  const all = figures(q), options = Array.isArray(q.o) ? q.o : [];
  /* One picture for each option, where the question has them, is last (figLabel, src/app/quiz.js). */
  const own = q.imgopt && all >= options.length ? all - options.length : all;
  if (!own) return [];
  const asked = labels([q.s, ...options.map(o => (o && typeof o === 'object' ? o.t : o))].join('\n'));
  const named = inOrder(new Set([...asked, ...labels(q.ex)]));
  if (named.length !== own) return [];
  return named.map((l, i) => (asked.has(l) ? -1 : i)).filter(i => i >= 0);
}

/* Every question of a parsed bank, in place. The same bank twice gives the same
   answer, so one taken out of a built app builds again. Returns
   { questions, figures }, how many wait. */
function applyFigureTiming(bank, stay = STAY) {
  const byId = new Map(bank.map(q => [q.id, q]));
  for (const s of stay) {
    const q = byId.get(s.id);
    if (!q) throw new Error(`[${s.id}] not in the bank`);
    if (figures(q) !== s.figs) throw new Error(`[${s.id}] now ships ${figures(q)} figure(s), not ${s.figs} as recorded here.\n  Recheck which of them the question needs before changing it (scripts/figure-timing.js).`);
  }
  const kept = new Set(stay.map(s => s.id)), out = { questions: 0, figures: 0 };
  for (const q of bank) {
    const after = kept.has(q.id) ? [] : waiting(q);
    if (after.length) { q.figafter = after; out.questions++; out.figures += after.length; } else delete q.figafter;
  }
  return out;
}
const timingLine = t => `${t.figures} commentary figure(s), in ${t.questions} question(s), wait for the answer`;

module.exports = { STAY, labels, waiting, applyFigureTiming, timingLine };
