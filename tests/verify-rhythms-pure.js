#!/usr/bin/env node
/*
 * A rhythm in the menu that nothing knows how to draw.
 *
 *   node tests/verify-rhythms-pure.js
 *
 * Its last part holds the base engine, src/core/rhythms.js (docs/ROADMAP.md, E1): a beat's P wave, ST segment and R
 * wave where the formulas put them, the base rhythms, sinus at its rate, an unknown kind as a sinus beat, asystole, a
 * paced spike, the extras drawn by the extras, fibrillation's irregular intervals kept in the caller's state, and the
 * page's table, rhythmMV() and slot.
 *
 * Pure Node, no browser, no build. rhythms-extra.js duplicates the beat model
 * rather than importing it precisely so it can be tested alone — its header has
 * said so since it was written, and until now nothing took it up on that.
 *
 * THE FAILURE THIS EXISTS FOR. The module holds two things that must agree and
 * are written hundreds of lines apart: EXTRA, the table of {name, hr, desc}
 * that the picker reads, and a switch that turns a key into millivolts.
 * app/systole.html merges the first into the app's shared registry —
 *
 *     Object.assign(RHYTHMS, RhythmsExtra.EXTRA);
 *
 * — and wires the second in front of the base engine's own dispatcher:
 *
 *     const extra = RhythmsExtra.extraRhythmMV(kind, tms, st);
 *     if (extra !== null) return extra;
 *
 * So adding a rhythm to EXTRA and forgetting its case does not throw, does not
 * warn, and does not render an empty strip. extraRhythmMV returns null, the
 * host falls through to a switch that has no case for it either, and
 * `RHYTHMS[kind] || RHYTHMS.sinus` resolves to the merged EXTRA entry — so the
 * app shows the new rhythm's NAME, labels it with the new rhythm's RATE, and
 * draws a normal sinus beat underneath.
 *
 * A study aid that labels a normal tracing "Mobitz II" is worse than one that
 * draws nothing: the fellow learns a wrong pattern and is confident about it.
 * The whole point of these fifteen is single-lead recognition.
 *
 * WHAT IS DELIBERATELY NOT CHECKED HERE. Rate. Counting R peaks over a minute
 * and comparing to the declared `hr` looks like the obvious test and is a trap:
 * rbbb's RSR' is two peaks per QRS by definition, hyperkalemia's peaked T
 * clears any sane threshold, and mobitz drops beats on purpose, so the
 * ventricular rate is SUPPOSED to sit below the atrial rate it is labelled
 * with. A peak counter naive enough to run on all fifteen would be encoding
 * its own naivety as the specification, and the three "failures" it reported
 * would all be the module being right. Rate belongs to an eye on a strip.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { blankComments } = require('./_source.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const SRC = path.join(__dirname, '..', 'src', 'core', 'rhythms-extra.js');
const text = fs.readFileSync(SRC, 'utf8');
const root = {};
new Function(text).call(root);
const R = root.RhythmsExtra;

/* One full minute at 2 ms, which covers the slowest rhythm here
   (idioventricular at 34 bpm) many times over and every grouped-beating cycle
   mobitz I builds up to. */
const SWEEP = [];
for (let t = 0; t < 60000; t += 2) SWEEP.push(t);

head('the module loaded and exposes what the host patches in');
{
  ok('RhythmsExtra is exported', !!R);
  ok('extraRhythmMV is a function', typeof R.extraRhythmMV === 'function');
  ok('EXTRA is a non-empty table', R.EXTRA && Object.keys(R.EXTRA).length > 0,
     Object.keys(R.EXTRA || {}).length + ' rhythms');
}

head('every rhythm the picker offers can actually be drawn');
{
  /* The check the file exists for. A key is "dead" if it never produces a
     number anywhere in a full minute — not at one sampled instant, which any
     rhythm can legitimately spend on the baseline. */
  const dead = Object.keys(R.EXTRA).filter(k =>
    SWEEP.every(t => R.extraRhythmMV(k, t, {}) === null));
  ok('no key in EXTRA is missing its generator', dead.length === 0,
     dead.length ? dead.join(', ') + ' would render as sinus under a pathology label' : '');
}

head('and nothing draws a rhythm the picker never offers');
{
  /* The other direction. A `case` for a key absent from EXTRA is unreachable —
     the dispatcher returns null before the switch when EXTRA has no entry — so
     it is dead code, and the usual way it appears is a key renamed in one place
     only. The check above already fails in that situation; this one names the
     cause instead of the symptom.

     Read from the comment-BLANKED source: this file's own header quotes the
     dispatcher, and a scan that reads comments would find case labels in the
     prose explaining the scan. */
  const body = blankComments(text);
  const cases = [...body.matchAll(/case\s+'([a-z0-9_]+)'/g)].map(m => m[1]);
  const orphan = cases.filter(k => !(k in R.EXTRA));
  ok('every case label has an EXTRA entry', orphan.length === 0,
     orphan.length ? orphan.join(', ') + ' — renamed in EXTRA but not in the switch?' : '');
  ok('the scan found the switch at all', cases.length >= 10, cases.length + ' case labels');
}

head('the fall-through sentinel is exactly null');
{
  /* The host tests `extra !== null`. Any other falsy return — 0 for a moment on
     the baseline, undefined from a missing branch — would be taken as a real
     sample and short-circuit the base engine for every rhythm it owns. */
  const unknown = R.extraRhythmMV('no_such_rhythm', 0, {});
  ok('an unknown kind returns null', unknown === null, 'got ' + JSON.stringify(unknown));
  ok('not merely falsy', unknown !== 0 && unknown !== undefined && unknown !== false);
  ok('a missing kind is null too', R.extraRhythmMV(undefined, 0, {}) === null);
  ok('and a numeric kind is null', R.extraRhythmMV(0, 0, {}) === null);
}

head('every sample is a number the canvas can plot');
{
  /* NaN does not throw and does not show: a path command with NaN in it is
     dropped, so a generator that divides by zero once per cycle draws a strip
     with invisible gaps rather than an error. */
  const bad = [];
  for (const k of Object.keys(R.EXTRA)) {
    for (const t of SWEEP) {
      const v = R.extraRhythmMV(k, t, {});
      if (typeof v !== 'number' || !Number.isFinite(v)) { bad.push(`${k}@${t}ms=${v}`); break; }
    }
  }
  ok('no NaN, no Infinity, no undefined in a full minute', bad.length === 0, bad.join(', '));
}

head('and stays inside a plottable envelope');
{
  /* A backstop against a runaway gaussian, not a pin on today's numbers. The
     real traces peak near 1.3 mV; 5 is far enough above that a legitimate
     morphology change never trips it and a sign error always does. */
  const LIMIT = 5;
  const over = [];
  for (const k of Object.keys(R.EXTRA)) {
    let peak = 0;
    for (const t of SWEEP) peak = Math.max(peak, Math.abs(R.extraRhythmMV(k, t, {})));
    if (peak > LIMIT) over.push(`${k} ${peak.toFixed(1)}mV`);
  }
  ok(`no rhythm exceeds ${LIMIT} mV`, over.length === 0, over.join(', '));
}

head('arriving at an instant two different ways gives the same trace');
{
  /* Five of these carry state between calls — the RR accumulators behind
     Wenckebach's lengthening PR, the PAC's early beat, bigeminy's alternation.
     The app steps that state forward one animation frame at a time; a test, a
     resumed tab, or a frame the browser dropped arrives at the same instant
     cold, and the while-loops catch up from zero.

     Those two paths must agree, and nothing made them. The property is that
     st is a CATCH-UP CACHE and never an accumulator: everything in it must be
     rebuildable from zero by the while-loop, so that how many times the
     function has been called cannot change what it returns. A generator that
     instead advanced something per call — a counter, a phase, a nudge — looks
     perfect in a continuous run and changes shape after any dropped frame,
     which is the kind of bug that gets blamed on the canvas for a week.

     WHAT IT DOES NOT CATCH, checked rather than assumed: arithmetic drift. The
     first thing tried here was rounding each RR as it went into st.next, and
     this check passed — because the cold path replays the same while-loop with
     the same rounding from the same t=0, so both paths drift identically. Only
     call-count dependence diverges. The narrower claim is the true one. */
  const diverged = [];
  for (const k of Object.keys(R.EXTRA)) {
    const warm = {};
    for (let t = 0; t < 20000; t += 16) {          // 16ms ≈ one frame at 60fps
      const stepped = R.extraRhythmMV(k, t, warm);
      const sought = R.extraRhythmMV(k, t, {});
      if (Math.abs(stepped - sought) > 1e-9) { diverged.push(`${k}@${t}ms`); break; }
    }
  }
  ok('stepped frame by frame matches seeking straight there', diverged.length === 0,
     diverged.join(', '));
}

head('the AV-block strips show the interval they are named for');
{
  /* Each strip is read as a reader reads it: the gap from the top of the P wave to the top
     of the R that follows it. A first-degree block drawn with a normal-looking P-to-R gap, or a
     Wenckebach whose PR never lengthens, is a normal beat with the wrong name on it. This is
     also the one place the interval is measured at all: the suite above holds that these
     rhythms are drawn, not that they look like what they are called. */
  const MS = 1;
  function pToR(kind, seconds) {
    const st = {}, n = seconds * 1000 / MS, s = new Float64Array(n);
    for (let i = 0; i < n; i++) s[i] = R.extraRhythmMV(kind, i * MS, st);
    const beats = [];
    for (let i = 450; i < n - 5; i++) {
      if (s[i] > 0.7 && s[i] >= s[i - 1] && s[i] >= s[i + 1] && (!beats.length || i - beats[beats.length - 1].r > 300)) {
        let p = i - 60, best = -Infinity;
        for (let j = i - 340; j <= i - 60; j++) if (s[j] > best) { best = s[j]; p = j; }
        beats.push({ r: i, gap: i - p });
      }
    }
    return beats;
  }
  const sinus = pToR('sinus_arrhythmia', 12);
  const base = sinus[3].gap;
  ok('a normal beat has a P-to-R gap of about 140 ms (the yardstick the rest are held to)', base > 120 && base < 160, base + ' ms');
  ok('and it does not change from beat to beat in a rhythm with a normal PR, however the rate varies', sinus.length > 8 && sinus.every(b => Math.abs(b.gap - base) <= 3), sinus.length + ' beats');

  const first = pToR('avb1', 12);
  ok('first-degree block: the P-to-R gap is far longer than a normal beat\'s (PR over 200 ms)', first.length > 5 && first.every(b => b.gap >= base * 1.8), first.slice(0, 3).map(b => b.gap).join(',') + ' ms against ' + base);
  ok('and the same on every beat: it is a fixed delay', first.every(b => Math.abs(b.gap - first[0].gap) <= 3));

  const w = pToR('mobitz1', 40);
  /* runs of conducted beats are separated by a pause (the dropped one) */
  const between = []; for (let i = 1; i < w.length; i++) between.push(w[i].r - w[i - 1].r);
  const usual = between.slice().sort((a, b) => a - b)[Math.floor(between.length / 3)];   // a conducted-to-conducted gap
  const runs = [[w[0]]];
  for (let i = 1; i < w.length; i++) { if (w[i].r - w[i - 1].r > 1.3 * usual) runs.push([]); runs[runs.length - 1].push(w[i]); }
  const full = runs.filter(r => r.length === 3);
  /* the first group is cut by the start of the strip, and the last by its end */
  ok('Mobitz I: beats come in groups of three, each followed by a dropped beat', full.length >= 3 && runs.slice(1, -1).every(r => r.length === 3), runs.map(r => r.length).join(','));
  ok('and within each group the PR lengthens: longer, longer, then the drop', full.every(r => r[1].gap >= r[0].gap + 30 && r[2].gap >= r[1].gap + 30), full.slice(0, 2).map(r => r.map(b => b.gap).join('→')).join(' | '));
  ok('and the first beat after a pause has the shortest PR again', full.length > 1 && full.slice(1).every((r, k) => r[0].gap <= full[k][2].gap - 60), '');

  ok('and the R to R shortens as it does, because each step is smaller than the last', full.every(r => r[2].r - r[1].r < r[1].r - r[0].r - 15), full.slice(0, 1).map(r => [r[1].r - r[0].r, r[2].r - r[1].r].join(' then ')).join(''));

  /* PREMATURE MEANS EARLY. Both of these had the short wait on the wrong side: the PVC came after the pause, and the odd P
     wave stood on a beat that was on time (the review of 2 January 2027). Found by shape here, and then timed. */
  const fine = (k, secs) => { const st = {}, v = []; for (let t = 0; t < secs * 1000; t++) v.push(R.extraRhythmMV(k, t, st)); return v; };
  const peaks = (v, over) => { const at = []; for (let i = 1; i < v.length - 1; i++) if (v[i] > over && v[i] >= v[i - 1] && v[i] > v[i + 1] && (!at.length || i - at[at.length - 1] > 200)) at.push(i); return at; };
  const waits = (v, rs, odd) => rs.slice(1, -1).map((r, i) => ({ odd: odd(v, r), before: r - rs[i], after: rs[i + 2] - r }));
  const big = fine('bigeminy', 20), bigW = waits(big, peaks(big, 0.6), (v, r) => v[r + 12] > v[r] * 0.6);
  ok('bigeminy: every wide beat comes early and the pause follows it', bigW.some(b => b.odd) && bigW.some(b => !b.odd) && bigW.every(b => b.odd === (b.before < b.after * 0.6)), bigW.slice(0, 2).map(b => `${b.odd ? 'wide' : 'narrow'} ${b.before} then ${b.after}`).join(', '));
  ok('and the early beat and its pause add up to two sinus beats', bigW.filter(b => b.odd).every(b => Math.abs(b.before + b.after - 2 * 60000 / R.EXTRA.bigeminy.hr) < 10));
  const pac = fine('pac', 30), pacW = waits(pac, peaks(pac, 0.6), (v, r) => v[r - 121] < 0.125 && v[r - 141] < v[r - 121]);
  ok('atrial ectopics: the beat with the small, odd P wave is the one that comes early', pacW.some(b => b.odd) && pacW.every(b => b.odd === (b.before < 600)), pacW.slice(0, 4).map(b => `${b.odd ? 'odd' : 'usual'} ${b.before}`).join(', '));
  const stepAt = k => { const st = {}; let was = R.extraRhythmMV(k, 0, st), worst = 0; for (let t = 0.1; t < 12000; t += 0.1) { const v = R.extraRhythmMV(k, t, st); worst = Math.max(worst, Math.abs(v - was)); was = v; } return worst; };
  const steps = Object.keys(R.EXTRA).map(k => [k, stepAt(k)]).filter(x => x[1] > 0.02);
  ok('no tracing jumps: each is one line, with no wave cut off where the next beat starts', steps.length === 0, steps.map(x => x[0] + ' ' + x[1].toFixed(3)).join(', '));

  const m2 = pToR('mobitz2', 40);
  ok('Mobitz II: the PR does not change before the beats that do conduct', m2.length > 8 && m2.every(b => Math.abs(b.gap - m2[0].gap) <= 3), m2.slice(0, 4).map(b => b.gap).join(',') + ' ms');
  ok('and it is a normal PR (under 200 ms), not a long one: the block shows only in the dropped beats', m2[0].gap >= base && m2[0].gap <= base + 40, m2[0].gap + ' ms against ' + base);
  const gaps = []; for (let i = 1; i < m2.length; i++) gaps.push(m2[i].r - m2[i - 1].r);
  ok('which leave a pause twice the usual interval', gaps.some(g => g > 1.9 * Math.min(...gaps) && g < 2.1 * Math.min(...gaps)), Math.min(...gaps) + ' and ' + Math.max(...gaps) + ' ms');
}

head('the base engine: a beat, the base rhythms, and the page\'s table (src/core/rhythms.js)');
{
  const E = require('../src/core/rhythms.js').Rhythms;
  const TABLE = Object.assign({}, E.BASE, R.EXTRA);   // as the page builds it
  const mv = (k, t, st) => E.mv(k, t, st, TABLE, R);
  const near = (a, b, tol) => Math.abs(a - b) <= (tol || 1e-9);
  /* A gaussian peaks at its amplitude on its centre, and one width away is e^-1/2 of it, the same either side. */
  ok('a bump peaks at its amplitude, and one width either side is e^-1/2 of it', E.gauss(45, 45, 20, 0.13) === 0.13
     && near(E.gauss(65, 45, 20, 0.13), 0.13 * Math.exp(-0.5)) && E.gauss(25, 45, 20, 0.13) === E.gauss(65, 45, 20, 0.13), String(E.gauss(65, 45, 20, 0.13)));
  /* At 45 ms the P wave's bump is at its centre and every other bump is at least 24 widths away. */
  ok('a beat\'s P wave is 0.13 mV at 45 ms, and gone when its amplitude is 0', near(E.beatMV(45), 0.13, 1e-6) && near(E.beatMV(45, { pAmp: 0 }), 0, 1e-6), [E.beatMV(45), E.beatMV(45, { pAmp: 0 })].join(' '));
  /* The ST segment runs from 60 widths after the QRS onset at 160 ms, for 120 ms: 220 to 340 for a normal QRS. */
  const st = t => E.beatMV(t, { stElev: 0.32 }) - E.beatMV(t);
  ok('an ST shift is added exactly over the segment, 220 to 340 ms, and nowhere else', near(st(221), 0.32) && near(st(339), 0.32) && st(220) === 0 && st(340) === 0 && st(100) === 0, [st(221), st(220), st(340)].join(' '));
  /* The R wave's centre is 26 widths after the onset: 186 ms, and 219.8 for a QRS 2.3 times as wide. */
  const peakNear = (c, o) => [c - 3, c + 3].every(t => E.beatMV(c, o) > E.beatMV(t, o));
  ok('the R wave peaks 26 widths after the QRS onset: 186 ms, or 219.8 ms for a QRS 2.3 times as wide', peakNear(186, {}) && peakNear(219.8, { qrsW: 2.3 }) && !peakNear(186, { qrsW: 2.3 }));
  ok('the base rhythms each have a name and a rate, and the page\'s table is them with the extras after', Object.keys(E.BASE).length === 12 && Object.values(E.BASE).every(r => r.name && typeof r.hr === 'number' && r.desc)
     && JSON.stringify(Object.keys(TABLE)) === JSON.stringify(Object.keys(E.BASE).concat(Object.keys(R.EXTRA))), Object.keys(E.BASE).join(' '));
  /* Sinus at 68 a minute is one beat every 60000/68 ms. */
  const rr = 60000 / 68;
  ok('a sinus beat repeats every 60000/68 ms, and a kind the table does not know is a sinus beat', [10, 186, 500].every(t => near(mv('sinus', t), mv('sinus', t + rr), 1e-9))
     && [10, 186, 500, 1000, 1500, 2600].every(t => mv('no-such-rhythm', t) === mv('sinus', t)),
     /* Past the first beat (882 ms), where a sinus beat at any other rate is somewhere else in its cycle. */
     [1000, 1500, 2600].map(t => mv('no-such-rhythm', t).toFixed(4) + '/' + mv('sinus', t).toFixed(4)).join(' '));
  /* What a T wave cut off by the next beat, or an ST segment ending on its own, leaves behind: a step that no heart makes.
     The steepest honest thing here is an R wave, 0.07 mV in a millisecond, or 0.09 on a fibrillating baseline; only
     the pacing spike may pass it. */
  const jumps = Object.keys(E.BASE).filter(k => k !== 'paced').map(k => { const st = {}; let at = 0, most = 0, prev = mv(k, 0, st);
    for (let t = 1; t < 30000; t++) { const v = mv(k, t, st), d = Math.abs(v - prev), s = Math.abs(v - 2 * prev + (mv(k, Math.max(0, t - 2), {}) || 0)); if (k !== 'afib' && s > most) { most = s; at = t; } if (k === 'afib' && d > most) { most = d; at = t; } prev = v; }
    return [k, most, at]; });
  const stepped = jumps.filter(([k, m]) => m > (k === 'afib' ? 0.09 : 0.02));
  ok('no base rhythm steps from one millisecond to the next', stepped.length === 0, jumps.map(([k, m]) => `${k} ${m.toFixed(3)}`).join(', '));
  const h3 = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'heart3d.js'), 'utf8')), eng = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'rhythms.js'), 'utf8'));
  ok('in complete heart block the 3D heart\'s atria and ventricles keep the trace\'s two rates', /CHB_ATRIAL=88, CHB_VENTRICULAR=38/.test(eng) && /aPhase = tms % \(60000 \/ 88\)/.test(h3) && /vPhase = tms % \(60000 \/ 38\)/.test(h3));
  ok('asystole stays within 0.008 mV of the line', Array.from({ length: 400 }, (_, i) => mv('asystole', i * 50)).every(v => Math.abs(v) <= 0.008));
  /* A paced beat: a 1.1 mV artefact between 150 and 156 ms into each cycle, on a wide beat. */
  const paced = t => mv('paced', t) - E.beatMV(t % (60000 / 70), { pAmp: 0, qrsW: 2.0, tAmp: -0.3 });
  ok('a paced beat carries a 1.1 mV spike from 150 to 156 ms of its cycle, and none outside it', near(paced(153), 1.1) && paced(149) === 0 && paced(157) === 0, [paced(153), paced(149)].join(' '));
  const extraKey = Object.keys(R.EXTRA)[0];
  ok('a rhythm of the extras is the extras\' own drawing', [0, 333, 1717].every(t => mv(extraKey, t, {}) === R.extraRhythmMV(extraKey, t, {})), extraKey);
  /* Fibrillation's intervals are kept in the state the caller hands back: 380 to 1000 ms each, never two the same in a row. */
  const af = {}; for (let t = 0; t < 30000; t += 5) mv('afib', t, af);
  const rrs = []; const af2 = {}; let last = -1;
  for (let t = 0; t < 30000; t += 5) { mv('afib', t, af2); if (af2.n !== last) { rrs.push(af2.rr); last = af2.n; } }
  ok('atrial fibrillation keeps its place in the state it is handed: intervals of 380 to 1000 ms, irregular', af.n > 20 && rrs.every(x => x >= 380 && x < 1000) && new Set(rrs.map(x => Math.round(x))).size > rrs.length / 2,
     af.n + ' beats, ' + rrs.length + ' intervals');
  /* Read with its comments blanked: the shell explains itself, and quotes what is looked for. */
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const n = t => page.split(t).length - 1;
  const slot = page.indexOf('@@SLOT[src:src/core/rhythms.js]@@');
  ok('the page\'s table is the base merged with the extras, its rhythmMV() is one line into mv(), and the module is written in above them',
     n('const RHYTHMS=Object.assign({},Rhythms.BASE);') === 1 && n('Object.assign(RHYTHMS, RhythmsExtra.EXTRA);') === 1 && n('function rhythmMV(kind,tms,state){ return Rhythms.mv(kind,tms,state,RHYTHMS,RhythmsExtra); }') === 1
     && slot >= 0 && n('@@SLOT[src:src/core/rhythms.js]@@') === 1 && slot < page.indexOf('const RHYTHMS='), slot < 0 ? 'no slot' : 'slot at ' + slot);
  ok('and the page keeps no copy of the engine', n('function beatMV(') === 0 && n('function gauss(') === 0 && n("sinus:      {name:'Normal Sinus'") === 0);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
