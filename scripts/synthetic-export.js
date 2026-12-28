#!/usr/bin/env node
/*
 * A synthetic export: the shape of the ACCSAP 12 export, none of its content.
 *
 *   node scripts/synthetic-export.js [out.html] [--per-chapter N] [--bank <dir>]
 *   node scripts/assemble-app.js out.html --refs <dir>/refs --ref-images <dir>/refs-images \
 *                                --out build/systole.html
 *
 * Beside out.html it writes refs/ and refs-images/: a synthetic reference
 * library, in the shape content/refs and content/refs-images have.
 *
 * --bank <dir> also writes the same bank in the content schema
 * (docs/CONTENT-SCHEMA.md): manifest.json, questions.json and figures/, the
 * folder assemble-app.js builds from as it builds from the export. The
 * questions are the export's, uncorrected as the export's are, each naming
 * its figure files as extract-content.js names them.
 *
 * WHY. The real app could only be built on the owner's machine, where the
 * licensed export is, so every browser suite that needs a build ran there or
 * not at all. scripts/assemble-app.js builds the app from app/systole.html and
 * whatever export it is given. Given this one, CI can build the real app (the
 * real code, every module, every patch's result) around invented questions and
 * run the browser suites on it.
 *
 * WHAT IS IN IT. Only the two lines assemble-app reads: `const ALL_Q=[…];` and
 * `const IMGS={…};`, in the field names the app reads (id, ch, n, s,
 * o[{l, t, p}], ci, ex, img). Every stem, option and commentary is invented placeholder
 * text. The chapters are the app's own CH_COLORS names. The ids that
 * answer-keys.js, question-fixes.js and content-flags.js correct are included,
 * keyed and shaped as their CORRECTIONS, TEXT_FIXES and FLAGS record, because the assembler applies those
 * corrections and refuses a bank they do not fit. Those ids and letters are
 * already in this repository; nothing else about those questions is.
 *
 * THE REFERENCE LIBRARY. Without notes the app's REF is empty, and every suite
 * that reads a note (pearls, the Apex figure strip) fails on the empty library
 * rather than on the app. So this also writes one markdown file per chapter in
 * the format ref-seed.js parses (front matter, one note per `##` section), each
 * note carrying a sentence Pearl.harvest accepts and citing a refimg://
 * figure. Every note, which the real library does not do: verify-chatfigs
 * sends its question before it pins the note it reads, so what reaches the
 * model is whatever retrieval found, and only a library where every note has
 * a figure makes that reliably one with a figure. On the real library it is
 * one by the library's luck.
 *
 * Two properties of the real library are reproduced because suites test
 * against them: it is large (verify-pearl wants over 100 pearls), and every
 * source names the same book with "Heart" in its title (verify-pearl checks a
 * chapter word that matches the whole shelf is not used to aim).
 *
 * Deterministic: the same arguments give the same bytes, so a build made from
 * it is reproducible.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { CORRECTIONS } = require('./answer-keys.js');
const { FLAGS } = require('./content-flags.js');
const { STAY } = require('./figure-timing.js');
const { TEXT_FIXES } = require('./question-fixes.js');

/* The app's chapters (CH_COLORS in app/systole.html), each with an id prefix.
   The real prefixes are used where the corrections already name them; the
   rest are invented and only need to be consistent, which content-checks
   holds them to. */
const CHAPTERS = [
  ['Arrhythmias', 'ARR'], ['Congenital Heart Disease', 'CON'], ['Coronary Artery Disease', 'COR'],
  ['Heart Failure & Cardiomyopathies', 'HEA'], ['Miscellaneous Topics', 'MIS'], ['Pericardial Disease', 'PER'],
  ['Pulmonary Circulation Disorders', 'PUL'], ['Systemic Disorders', 'SDX'],
  ['Systemic Hypertension & Hypotension', 'SYS'], ['Valvular Disease', 'VAL'], ['Vascular Disease', 'VAS'],
];
const LETTERS = 'ABCDE';

/* A figure: a real PNG the browser decodes, of the size the bank's figures
   are, and no one's figure. verify-figzoom reads every figure's header and
   wants them over 400px tall at the median; verify-selftest removes the
   viewer's max-height and needs figures taller than its 834px frame to
   overflow, as most of the bank's are. So heights run 480 to 1200px, as before.
   What is drawn looks like a figure (docs/DESIGN-PLAN.md, F3): three in four are
   rhythm strips on ECG paper, rows of a rhythm drawn by the app's own generator
   (src/core/rhythms.js) on its 1 mm and 5 mm grid; one in four is an echo-like
   sector of speckle on black. Which rhythm, where each row starts and the speckle
   all follow the seed, so no two are the same bytes and a build is the same twice.
   Encoded here, with zlib, because the repository has no image library. */
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return buf => { let c = 0xffffffff; for (const b of buf) c = t[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
})();
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(CRC(td));
  return Buffer.concat([len, td, crc]);
}
const { Rhythms } = require('../src/core/rhythms.js');
const { RhythmsExtra } = require('../src/core/rhythms-extra.js');
const RHYTHM_TABLE = Object.assign({}, Rhythms.BASE, RhythmsExtra.EXTRA);
const STRIP_KINDS = ['sinus', 'afib', 'flutter', 'vt', 'chb', 'stemi', 'brady', 'tachy', 'lbbb', 'rbbb', 'wpw', 'mobitz1', 'svt', 'hyperk'];

function seeded(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ (s + 0x6D2B79F5)) >>> 0) / 4294967296; }

/* Rows of a rhythm on ECG paper: 8px to the millimetre, 25 mm/s and 10 mm/mV, as a printed strip is read. */
function drawStrip(px, w, h, seed) {
  const put = (x, y, c) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const i = y * (w * 3 + 1) + 1 + x * 3; px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; };
  const paper = [255, 247, 246], minor = [246, 214, 212], major = [232, 160, 158], ink = [32, 30, 44];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(x, y, x % 40 === 0 || y % 40 === 0 ? major : x % 8 === 0 || y % 8 === 0 ? minor : paper);
  const kind = STRIP_KINDS[seed % STRIP_KINDS.length], rnd = seeded(seed), rowH = 160, rows = Math.max(1, Math.floor(h / rowH));
  const msPerPx = 1000 / (25 * 8), pxPerMv = 10 * 8;
  for (let r = 0; r < rows; r++) {
    const base = Math.round(r * rowH + rowH * 0.62), state = {}, t0 = Math.round(rnd() * 3000) + r * w * msPerPx;
    let prev = null;
    for (let x = 0; x < w; x++) {
      const mv = Rhythms.mv(kind, t0 + x * msPerPx, state, RHYTHM_TABLE, RhythmsExtra);
      const y = Math.round(base - mv * pxPerMv);
      const a = prev === null ? y : prev, lo = Math.min(a, y), hi = Math.max(a, y);
      for (let yy = lo - 1; yy <= hi + 1; yy++) { put(x, yy, ink); put(x + 1, yy, ink); }
      prev = y;
    }
  }
}

/* An echo-like sector: a fan of speckle on black, brighter where the "walls" are. */
function drawSector(px, w, h, seed) {
  const rnd = seeded(seed), cx = w / 2, top = 24, R = Math.min(h - 48, w * 0.95), half = 0.62;
  const walls = [0.32 + rnd() * 0.1, 0.55 + rnd() * 0.1, 0.8 + rnd() * 0.08];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * (w * 3 + 1) + 1 + x * 3, dx = x - cx, dy = y - top, r = Math.hypot(dx, dy), a = Math.atan2(dx, dy);
    let v = 0;
    if (dy > 0 && r < R && Math.abs(a) < half) {
      const d = r / R, wall = walls.reduce((m, c) => Math.max(m, Math.exp(-(((d - c) * 26) ** 2))), 0);
      /* Speckle in cells of 6x3 pixels and twelve grey levels, hashed from the cell: noise drawn pixel by pixel does not
         compress, and made each sector half a megabyte (the single file went from 12 to 56 MB). */
      const cell = Math.imul((x / 6 | 0) * 73856093 ^ (y / 3 | 0) * 19349663 ^ seed * 83492791, 2654435761) >>> 0;
      const grain = 0.45 + 0.55 * ((cell >>> 8) % 1000) / 1000;
      v = Math.round(Math.min(1, (0.12 + 0.75 * wall) * grain) * 11) * 23;
    }
    px[i] = px[i + 1] = px[i + 2] = v;
  }
}

function figurePng(seed, w = 900, h = [480, 640, 820, 1000, 1200][seed % 5]) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2;                       // 8-bit RGB
  const raw = Buffer.alloc((w * 3 + 1) * h);      // each row starts with filter byte 0
  if (seed % 4 === 3) drawSector(raw, w, h, seed); else drawStrip(raw, w, h, seed);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const dataUrl = png => 'data:image/png;base64,' + png.toString('base64');

/* Ordinary words a stem names, so that search has something to find: two
   suites search the bank for a term (verify-stage0 for "amyloidosis",
   verify-apex for "amyloid"). Each reference note names one too, which is
   what lets retrieval connect a question to a note at all: every other word
   in this library is in every document and scores nothing. The words are the
   field's vocabulary, not any question's text. None of them is a word
   verify-references asks its own notes about: a short synthetic stem naming
   "aortic stenosis" outranked the note that suite expects for its aortic
   stenosis question, which measured this fixture, not the app. */
const TOPICS = ['amyloidosis', 'pericarditis', 'endocarditis', 'tamponade', 'takotsubo',
                'myocarditis', 'coarctation', 'pulmonary embolism', 'sarcoidosis', 'syncope', 'vasculitis'];

/* Stress text (docs/DESIGN-PLAN.md, F2, the half that needs no real numbers): what the bank's text has and the
   placeholders did not, so layout meets it before the owner's build does. Invented, the field's notation, not any
   question's words: units and symbols (≤ ≥ ± Δ μ, sub- and superscripts), long drug names and long unbroken words,
   a stem of several sentences, and a commentary with a table set as aligned rows of plain text, as the export carries
   one (q.ex is plain text, its blank lines paragraphs). Each keeps its placeholder prefix (verify-synthetic-pure). */
const STRESS_OPTIONS = [
  ' — start sacubitril/valsartan 24/26 mg twice daily, titrated to 97/103 mg',
  ' — IV amiodarone 150 mg over 10 min, then 1 mg/min for 6 h (QTc ≤ 500 ms)',
  ' — isosorbide dinitrate–hydralazine with empagliflozin 10 mg, if eGFR ≥ 20 mL/min/1.73 m²',
  ' — norepinephrine 0.05–0.1 μg/kg/min, aiming at MAP ≥ 65 mmHg and lactate < 2 mmol/L',
  ' — percutaneous transluminal septal myocardial ablation (ΔP ≥ 50 mmHg ± provocation)',
];
const STRESS_STEM = ' Invented values: BP 92/58 mmHg, HR 128 bpm, SpO₂ 91% on 4 L/min, Na⁺ 131 mmol/L, K⁺ 5.9 mmol/L,'
  + ' eGFR 28 mL/min/1.73 m², NT-proBNP 4,850 pg/mL, hs-TnT 86 ng/L (≤ 14), LVEF 35 ± 5%, peak velocity 4.3 m/s,'
  + ' mean ΔP 46 mmHg, AVA 0.8 cm² (0.45 cm²/m² indexed), QTc 512 ms. The invented patient takes'
  + ' sacubitril/valsartan, bisoprolol 2.5 mg, spironolactone 25 mg, dapagliflozin 10 mg and apixaban 5 mg twice daily,'
  + ' and an invented electrophysiological study found atrioventricular-nodal-reentrant tachycardia at 180 bpm.';
const STRESS_TABLE = '\n\nInvented values, for layout only:\nMeasure\tBefore\tAfter\n'
  + 'LVEF (%)\t35 ± 5\t48 ± 4\nmean ΔP (mmHg)\t46\t≤ 10\nNT-proBNP (pg/mL)\t4,850\t1,120\nβ-blocker dose (mg)\t2.5\t10';

/* Real lengths, no real text (docs/DESIGN-PLAN.md, F2): tests/fixtures/text-lengths.json, written on the owner's laptop
   by tools/text-lengths.js, holds the bank's 50th, 90th and 99th percentile lengths of stems, options and commentaries,
   and nothing else. With it, each placeholder is padded with invented filler to a length drawn from those percentiles,
   the same length for the same id every time (deterministic, as the rest of this file is): half of them up to the
   median, from a third of it, then the 90th and the 99th at their shares. A text already longer is left as it is.
   Without it, the placeholders are as they were. Chapter names are the app's own (CH_COLORS) and are not padded. */
const LENGTHS_FILE = path.join(__dirname, '..', 'tests', 'fixtures', 'text-lengths.json');
function readLengths() {
  try { return JSON.parse(fs.readFileSync(LENGTHS_FILE, 'utf8')); } catch (_) { return null; }
}
function share(key) {           // a fixed number in [0, 1) from a string (FNV-1a)
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h / 4294967296;
}
function lengthAt(p, u) {
  const pts = [[0, Math.round(p.p50 / 3)], [.5, p.p50], [.9, p.p90], [.99, p.p99], [1, p.p99]];
  for (let i = 1; i < pts.length; i++) if (u <= pts[i][0]) {
    const [u0, l0] = pts[i - 1], [u1, l1] = pts[i];
    return Math.round(l0 + (l1 - l0) * (u - u0) / (u1 - u0 || 1));
  }
  return p.p99;
}
const FILLER = ' Invented filler, for length only.';
function padded(text, p, key) {
  if (!p || !(p.p50 > 0)) return text;
  const want = lengthAt(p, share(key)), have = [...text].length;
  if (have >= want) return text;
  let out = text;
  while ([...out].length < want) out += FILLER;
  return [...out].slice(0, want).join('');
}

/* With lengths, a text keeps its stress variant only where its drawn length has room for it, and is otherwise the plain
   placeholder: padding never shortens, so stress text longer than its draw piled up above the median (a median of 63
   characters where the bank's was 45). It lands among the long texts, where the bank's units and drug names are. The
   plain option is the bare `Synthetic option A`: the bank's options run to 26 characters at the median, and the
   placeholder with its id (25 or more) kept the shorter half long (a median of 29). */
function fit(stressed, plain, p, key) {
  if (!p || !(p.p50 > 0)) return stressed;
  const want = lengthAt(p, share(key));
  return padded([...stressed].length <= want ? stressed : plain, p, key);
}
function question(id, ch, n, ci, opts = {}) {
  const L = opts.lengths;
  const q = questionText(id, ch, n, ci, opts);
  if (!L) return q;
  const plain = questionText(id, ch, n, ci, { ...opts, plain: true });
  // The percentiles say nothing about the shortest stems. A third of the
  // measured median already exceeds the daily card's 240 characters.
  // Keep the lowest fifth of figure-free draws short for the Home layout checks.
  const stemKey = id + ':s';
  q.s = !q.img && share(stemKey) < .2 ? plain.s : fit(q.s, plain.s, L.stem, stemKey);
  q.o = q.o.map((o, i) => ({ ...o, t: fit(o.t, plain.o[i].t, L.option, id + ':o:' + o.l) }));
  if (opts.ex === undefined) q.ex = fit(q.ex, plain.ex, L.explanation, id + ':ex');
  return q;
}

function questionText(id, ch, n, ci, opts = {}) {
  return {
    id, ch, n,
    s: `Synthetic stem ${id}: an invented patient with ${TOPICS[n % TOPICS.length]} presents with an invented finding.${!opts.plain && n % 6 === 3 ? STRESS_STEM : ''} Which invented next step is best?`,
    /* p, the share of candidates who chose each option, as the export carries
       it: invented, with the keyed option the most chosen, as every keyed
       option in the export is (scripts/answer-keys.js). */
    o: [...LETTERS].map((L, i) => ({ l: L, t: opts.plain ? `Synthetic option ${L}` : `Synthetic option ${L} for ${id}${n % 6 === 5 ? STRESS_OPTIONS[i % STRESS_OPTIONS.length] : ''}`, p: i === ci ? 60 : 10 })),
    ci,
    ex: opts.ex !== undefined ? opts.ex : `Synthetic commentary for ${id}. Option ${LETTERS[ci]} is keyed as correct in this invented bank.${!opts.plain && n % 6 === 3 ? STRESS_TABLE : ''}`,
    img: opts.img || 0,
  };
}

/* Ids run PREFIX_1 upward, as the bank's do, so a suite naming ARR_2 finds a
   question. The ids answer-keys.js, question-fixes.js, figure-timing.js and content-flags.js name take the
   shape those expect, wherever they fall. Every other question has a figure. */
function syntheticBank(perChapter = 20, lengths = readLengths()) {
  const need = new Map();
  for (const c of CORRECTIONS) need.set(c.id, Object.assign(need.get(c.id) || {}, { was: c.was }));
  for (const f of FLAGS) need.set(f.id, Object.assign(need.get(f.id) || {}, { wantEx: f.wantEx, wantFigs: f.wantFigs, imgopt: !!f.until }));
  for (const f of TEXT_FIXES) need.set(f.id, Object.assign(need.get(f.id) || {}, { faults: [...((need.get(f.id) || {}).faults || []), f] }));
  for (const s of STAY) need.set(s.id, Object.assign(need.get(s.id) || {}, { wantFigs: s.figs }));
  const prefixCh = new Map(CHAPTERS.map(([ch, p]) => [p, ch]));
  for (const id of need.keys())
    if (!prefixCh.has(id.split('_')[0])) throw new Error(`synthetic-export: no chapter for the prefix of ${id}`);

  /* Two questions in the shape of those whose commentary has a figure of its own (scripts/figure-timing.js): one with
     nothing else, one whose stem has the first and whose commentary the second. The second's picture has a seed of its
     own, so every other question keeps the picture it had. */
  const LATE = { COR_102: { s: '', ex: ' An invented comparison (Figure 1).' }, ARR_12: { s: ' The invented tracing is shown (Figure 1).', ex: ' An invented algorithm (Figure 2).', more: 3000 } };
  const bank = [], imgs = {};
  let seed = 0;
  const add = (id, ch, n) => {
    const want = need.get(id) || {};
    /* A flagged question carries the figures content-flags.js records. */
    const img = want.wantFigs != null ? want.wantFigs : n % 2 === 0 ? 1 : 0;
    bank.push(question(id, ch, n, want.was ? LETTERS.indexOf(want.was) : (n - 1) % LETTERS.length,
                       { img, ex: want.wantEx, lengths }));
    /* A question whose lettered panels are missing, and the two text faults, as the export has them. */
    const q = bank[bank.length - 1], opt = L => q.o[LETTERS.indexOf(L)];
    if (want.imgopt) q.imgopt = 1;
    for (const f of want.faults || []) {
      if (f.field) q[f.field] += ` An invented reading is ${f.was} here.`;
      else opt(f.option).t += ' ' + opt(f.endsWith).t;
    }
    if (img) imgs[id] = Array.from({ length: img }, () => dataUrl(figurePng(++seed)));
    const late = LATE[id];
    if (late && img) {
      q.s += late.s; q.ex += late.ex;
      if (late.more) { q.img++; imgs[id].push(dataUrl(figurePng(late.more))); }
    }
  };
  for (const [ch, p] of CHAPTERS) {
    let last = perChapter;
    for (const id of need.keys()) if (id.startsWith(p + '_')) last = Math.max(last, +id.split('_')[1]);
    for (let n = 1; n <= last; n++) if (n <= perChapter || need.has(`${p}_${n}`)) add(`${p}_${n}`, ch, n);
  }
  bank[0][MARK_KEY] = true;
  return { bank, imgs };
}

/* THE MARK. The first question carries "_synthetic":true, and the key
   corrections and content flags keep unknown fields, so the mark survives
   into the built app's ALL_Q. scripts/verify.js reads it and will not write
   tests/test-stats.json for a synthetic build: a record of suites run on
   invented questions, quoted in the docs as the app's numbers, would be
   prose about the wrong thing.
   The exact text cannot occur inside any string in a JSON bank, because
   JSON.stringify escapes every quote a string contains. */
const MARK_KEY = '_synthetic';
const MARK = JSON.stringify(MARK_KEY) + ':true';
function isSyntheticBuild(file) {
  try { return fs.readFileSync(file, 'utf8').includes(MARK); } catch (_) { return false; }
}

/* shapedNotes(ch, p, images) — three long notes per chapter in the SHAPE of
   the owner's library, every word invented. The short notes above are what
   the suites were written against; these exist so that layout, the pearl
   engine and its headings meet, in public CI, what the real notes are like:
   measured over the licensed library (numbers only, 28 October 2026), a note
   runs to ~1400 characters (p90 ~2300), a paragraph to ~260 (p90 ~820), a
   sentence to ~125 (p95 ~330), with ~4 bold terms and ~12 abbreviations a
   note, a figure in more than half, the odd reference number left after a
   full stop, a heading in lower case, and a clause that goes on ", or in
   whom…". Deterministic: the same text on every run. */
function shapedNotes(ch, p, images) {
  const t = k => TOPICS[(p.charCodeAt(0) + k) % TOPICS.length];
  const ac = `SYN-${p}`, trial = `INVENTA-${p.charCodeAt(1) % 9 + 1}`;
  const heads = [`Invented ${t(1)} strategy in ${ac}`, `the invented ${t(2)} window`, `Outrank, unusual`];
  let md = '';
  heads.forEach((h, i) => {
    const key = `synthetic-${p.toLowerCase()}-shape-${i + 1}.png`;
    md += `\n## ${h}\n\n`
      + `In patients with **invented ${t(i)} syndrome** and ${ac}, the invented early strategy reduced the invented composite end point at 30 days in ${trial}, but at 5 years the benefit of an early invasive strategy over a selective approach was no longer apparent, in part because of crossover to the invented procedure in the latter group.17 `
      + `Thus an invasive strategy is recommended in patients with ${ac} who have an invented marker rise on admission, or in whom these invented high-risk features develop over the subsequent 24 hours, provided the invented anatomy is suitable and no contraindication applies.\n\n`
      + `**Invented agent ${p}${i + 7}** should be started at 2.5 mg twice daily and titrated every 2 weeks to the invented target of 10 mg, whereas **invented agent ${p}${i + 8}** should be avoided in ${ac} with an invented ejection fraction below 40%, because the invented ${t(i + 1)} response is blunted and the invented pressure falls further. `
      + `The invented ${t(i + 2)} score (IVS) and the invented ${t(i + 3)} index (IVI) were compared in ${trial}; neither predicted the invented outcome as well as the invented biomarker measured twice, 6 hours apart, and the second reading decided the invented course of action. `
      + `Where the invented marker is unavailable, the invented echocardiographic gradient above 40 mmHg is the accepted surrogate, but it overestimates the invented severity in low-flow states and should be confirmed with an invented stress study before any invented procedure is offered.\n\n`
      + `![Invented ${t(i)} gradient across the synthetic ${ch} valve, measured twice ${p}-S${i + 1}](refimg://${key})\n\n`
      + `- invented bullet: the ${ac} threshold is lower in the invented elderly\n`
      + `- invented bullet: the ${trial} result did not extend to the invented subgroup\n\n`
      + `This closing paragraph is synthetic filler for the ${ch} library, long enough that the note sits in the same range of lengths the real notes do, and carries nothing a reader should learn.\n`;
    images.push([key, figurePng(2000 + images.length)]);
  });
  return md;
}

/* syntheticRefs(perChapter) → { files: [[name, text]], images: [[key, Buffer]] }
   One file per chapter, perChapter notes in each, every one of them over the
   forty-word floor ref-seed.js enforces. */
function syntheticRefs(perChapter = 10) {
  const files = [], images = [];
  for (const [ch, p] of CHAPTERS) {
    let md = `---\ntitle: Synthetic ${ch}\ntags: synthetic\nsource: The Synthetic Heart Library, invented text\n---\n`;
    for (let k = 1; k <= perChapter; k++) {
      const key = `synthetic-${p.toLowerCase()}-${k}.png`;
      md += `\n## Point ${k}\n\n`
         + `In ${TOPICS[k % TOPICS.length]}, invented agent ${p}${k} should be started within 24 hours of the invented finding, whereas invented agent ${p}${k + 1} should be avoided until the invented marker falls.`
         + ` The invented ${TOPICS[k % TOPICS.length]} marker is measured twice, and the second reading decides the invented course of action in this synthetic note.\n`
         + `\n![Synthetic ${TOPICS[k % TOPICS.length]} comparison figure ${p}-${k}](refimg://${key})\n`
         + `\nThis paragraph is filler for the synthetic ${ch} library, written so the section clears the forty-word floor every seeded note is held to.\n`;
      images.push([key, figurePng(1000 + images.length)]);
    }
    md += shapedNotes(ch, p, images);
    files.push([`synthetic-${p.toLowerCase()}.md`, md]);
  }
  return { files, images };
}

/* writeBankFolder(dir, { bank, imgs }, which) — a bank and its data-URL
   figures as a content-schema folder. Figures are named <id>_<n>.<ext>,
   extract-content's names; each question keeps img and gains figs. which, a
   bank block for the manifest ({ id, name, by }), is left out by default: a
   manifest without one is ACCSAP 12's (scripts/which-bank.js), as this bank's
   shape is. */
const EXT = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' };
function writeBankFolder(dir, { bank, imgs }, which) {
  fs.mkdirSync(path.join(dir, 'figures'), { recursive: true });
  let figures = 0;
  const questions = bank.map(q => {
    const figs = (imgs[q.id] || []).map((url, i) => {
      const m = /^data:([^;]+);base64,(.*)$/s.exec(url);
      const name = `${q.id}_${i + 1}.${EXT[m[1]]}`;
      fs.writeFileSync(path.join(dir, 'figures', name), Buffer.from(m[2], 'base64'));
      figures++;
      return name;
    });
    return { ...q, figs };
  });
  fs.writeFileSync(path.join(dir, 'questions.json'), JSON.stringify(questions));
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({
    schemaVersion: 1, ...(which ? { bank: which } : {}),
    questions: questions.length, figures, chapters: [...new Set(questions.map(q => q.ch))].sort(),
  }, null, 2));
  return { questions: questions.length, figures };
}

function syntheticExport(perChapter) {
  const { bank, imgs } = syntheticBank(perChapter);
  return '<!doctype html><html><head><meta charset="utf-8"><title>synthetic export</title></head><body>\n' +
         `<script>\nconst ALL_Q=${JSON.stringify(bank)};\nconst IMGS=${JSON.stringify(imgs)};\n</script>\n</body></html>\n`;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--per-chapter');
  const per = i >= 0 ? parseInt(args[i + 1], 10) : undefined;
  const b = args.indexOf('--bank');
  const bankDir = b >= 0 ? args[b + 1] : undefined;
  const out = args.find((a, k) => !a.startsWith('--') && !['--per-chapter', '--bank'].includes(args[k - 1])) || path.join(__dirname, '..', 'build', 'synthetic-export.html');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, syntheticExport(per));
  const { bank, imgs } = syntheticBank(per);
  console.log(`synthetic export → ${out}  (${bank.length} questions, ${Object.keys(imgs).length} with a figure, none real)`);
  if (bankDir) {
    const w = writeBankFolder(bankDir, { bank, imgs });
    console.log(`synthetic bank   → ${bankDir}  (${w.questions} questions, ${w.figures} figures, the same bank)`);
  }
  const dir = path.dirname(out), refs = syntheticRefs();
  fs.mkdirSync(path.join(dir, 'refs'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'refs-images'), { recursive: true });
  for (const [name, text] of refs.files) fs.writeFileSync(path.join(dir, 'refs', name), text);
  for (const [key, buf] of refs.images) fs.writeFileSync(path.join(dir, 'refs-images', key), buf);
  console.log(`synthetic refs   → ${path.join(dir, 'refs')}  (${refs.files.length} files, ${refs.images.length} figures)`);
}

module.exports = { syntheticBank, syntheticExport, syntheticRefs, writeBankFolder, figurePng, isSyntheticBuild, MARK, CHAPTERS, LENGTHS_FILE };
