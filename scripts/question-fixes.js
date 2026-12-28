#!/usr/bin/env node
/*
 * Questions whose text or answer panels the export lost on the way in.
 *
 * A library: scripts/assemble-app.js and build-pwa.js (through
 * scripts/which-bank.js) apply it to ACCSAP 12's bank, after the answer keys
 * (answer-keys.js) and before the notices (content-flags.js).
 *
 * TWO HALVES, BECAUSE THIS REPOSITORY IS PUBLIC AND THE BANK IS LICENSED.
 *
 *   TEXT_FIXES     a slip that can be put right without writing any of the
 *                  bank down: a hyphen lost where the source PDF broke a line
 *                  inside a number range, and an option that ran on into the
 *                  text of another. They are here, and every build has them.
 *
 *   PANELS         an answer table and answer pictures that ARE in the source
 *                  PDF and never reached the export. Those are the ACC's, so
 *                  they are not here. They come from a private file the owner
 *                  keeps, content/question-fixes.json, which `npm run build`
 *                  names (--fixes). Without it the build says which questions
 *                  still lack their panels, and content-flags.js puts a notice
 *                  on each, so no one is left with half a question.
 *
 * ALL OR NOTHING, PER QUESTION. The private file carries, for each question, a
 * digest of the question it was made for and one of what it becomes. A question
 * that is already what it becomes is left alone, so a bank taken out of a built
 * app builds again; one that is neither stops the build, by id, rather than
 * having new panels put under a question nobody checked them against. No
 * message here carries a word of a question.
 */
'use strict';
const fs = require('fs');
const crypto = require('crypto');

/* `was` is asserted: a question with neither reading stops the build. A
   question may have more than one entry, so each `was` and `now` is long enough
   to be the only one of its kind in the field. */
const LINE_BREAK = 'the PDF breaks the line at the hyphen of the range, and the export joined the two numbers into one.';
const TEXT_FIXES = [
  { id: 'PER_19', field: 'ex', was: '7501000 mg', now: '750-1000 mg',
    why: 'the PDF breaks the line at the hyphen of the aspirin dose, and the export joined the two numbers into one.' },
  { id: 'COR_100', option: 'C', endsWith: 'E',
    why: 'option C runs on into option E: the text after its own full stop is option E, word for word.' },
  { id: 'ARR_34', field: 'ex', was: '100250 bpm', now: '100-250 bpm', why: LINE_BREAK },
  { id: 'COR_122', field: 's', was: '00.04 ng/mL', now: '0-0.04 ng/mL', why: LINE_BREAK },
  { id: 'HEA_12', field: 'ex', was: '2035%', now: '20-35%', why: LINE_BREAK },
  { id: 'HEA_18', field: 'ex', was: '71:113048', now: '71:1130-48', why: 'the same slip, in the pages of a citation.' },
  { id: 'HEA_83', field: 'ex', was: 'within 12 weeks', now: 'within 1-2 weeks', why: LINE_BREAK + ' It reads as a plausible twelve.' },
  { id: 'VAL_55', field: 'ex', was: 'of aspirin 75100 mg', now: 'of aspirin 75-100 mg', why: LINE_BREAK },
  { id: 'VAL_55', field: 'ex', was: 'plus aspirin 750100 mg', now: 'plus aspirin 75-100 mg',
    why: 'NOT the export\'s slip: the PDF prints it so, in the note under a figure whose every aspirin dose is 75-100 mg, as the commentary\'s is.' },
  { id: 'VAL_94', field: 'ex', was: '612 weeks', now: '6-12 weeks', why: LINE_BREAK },
  { id: 'VAS_3', field: 'ex', was: '(11.4)', now: '(1-1.4)', why: LINE_BREAK },
  { id: 'VAS_37', field: 'ex', was: '(2050%', now: '(20-50%', why: LINE_BREAK },
];

/* The questions the private file completes. `has` reads the question alone, so
   the split build and the notices can ask it of a bank with no file in sight.
   `lacks` is what the build says is missing. */
const PANELS = [
  { id: 'COR_85', lacks: 'five specimens', has: q => q.o.length === 5 && figures(q) === 2 },
  { id: 'COR_89', lacks: 'answer table', has: q => !q.imgopt },
  { id: 'COR_108', lacks: 'five ECGs', has: q => figures(q) === q.o.length },
  /* These two came with figures, and they are the commentary's: one and two of them, before the options' own. */
  { id: 'COR_102', lacks: 'five ECGs', has: q => figures(q) === q.o.length + 1 },
  { id: 'VAL_65', lacks: 'five echo images', has: q => figures(q) === q.o.length + 2 },
];
/* As content-flags.js counts them: figs where a bank carries it, img otherwise. */
const figures = q => Array.isArray(q.figs) && q.figs.length ? q.figs.length : (q.img || 0);
const hasPanels = id => { const p = PANELS.find(x => x.id === id); return q => !!p && p.has(q); };

const LETTERS = 'ABCDEFGH';
const count = (text, part) => String(text).split(part).length - 1;

/* Every text fix, on a parsed bank, in place. Returns the ids it changed: []
   for a bank that has them already. */
function applyTextFixes(bank, fixes = TEXT_FIXES) {
  const byId = new Map(bank.map(q => [q.id, q])), changed = [];
  const stop = (f, what) => { throw new Error(`[${f.id}] ${what}\n  This text fix was written against a different export. Recheck the question before changing it.`); };
  for (const f of fixes) {
    const q = byId.get(f.id);
    if (!q) throw new Error(`[${f.id}] not in the bank`);
    if (f.field) {
      const wrong = count(q[f.field], f.was), right = count(q[f.field], f.now);
      if (wrong === 0 && right === 1) continue;
      if (wrong !== 1 || right !== 0) stop(f, `its ${f.field} has the wrong reading ${wrong} time(s) and the right one ${right}, not once and never`);
      q[f.field] = q[f.field].replace(f.was, () => f.now);
    } else {
      const o = q.o[LETTERS.indexOf(f.option)], other = q.o[LETTERS.indexOf(f.endsWith)];
      if (!o || !other || !o.t || !other.t) stop(f, `it has no option ${f.option} or no option ${f.endsWith}`);
      if (!o.t.includes(other.t)) continue;
      const own = o.t.slice(0, -other.t.length).trim();
      if (!o.t.endsWith(' ' + other.t) || !own || own.includes(other.t)) stop(f, `option ${f.option} holds option ${f.endsWith}'s text, but not only at its end`);
      o.t = own;
    }
    if (!changed.includes(f.id)) changed.push(f.id);
  }
  return changed;
}

/* ── the private file ────────────────────────────────────────────────────── */
const KIND = 'systole-question-fixes', VERSION = 2;
const MAGIC = {
  'image/webp': b => b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP',
  'image/png': b => b.length > 8 && b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG',
  'image/jpeg': b => b.length > 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF,
};

/* What a reader sees of a question before answering it, as one digest. The key,
   the notices and the peer statistics are other steps' business. */
function digest(q) {
  const seen = [q.s, q.o.map(o => [o.l, o.t]), figures(q), q.imgopt ? 1 : 0];
  return crypto.createHash('sha256').update(JSON.stringify(seen)).digest('hex').slice(0, 32);
}

/* The question with one entry of the file put in: a new object. */
function completed(q, fix) {
  const out = { ...q };
  if (fix.stem != null) out.s = fix.stem;
  out.o = fix.options.map((t, i) => q.o[i] ? { ...q.o[i], t }
    : { l: LETTERS[i], t, ...(q.o.every(o => typeof o.p === 'number') ? { p: 0 } : {}) });
  if (fix.panels) out.imgopt = 1; else delete out.imgopt;
  out.img = figures(q) + fix.figures.length;
  return out;
}

/* parseFixes(text) → { ID: { was, now, stem, options, panels, figures } }, or an
   error that says what is wrong with the file and never what is in it. */
function parseFixes(text, name = 'the question fixes') {
  const no = why => { throw new Error(`${name} cannot be used: ${why}. Nothing was built.`); };
  let d;
  try { d = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (_) { no('it is not whole JSON (was the download cut short?)'); }
  if (!d || d.kind !== KIND) no('it is not a Systole question-fixes file');
  if (d.version !== VERSION) no(`it is version ${Number(d.version) || '?'}, and this build reads version ${VERSION}: ` +
    (d.version < VERSION ? 'save the newer question-fixes.json over it' : 'update this checkout (git pull)'));
  const entries = d.questions && typeof d.questions === 'object' ? d.questions : {};
  for (const [id, f] of Object.entries(entries)) {
    if (!PANELS.some(p => p.id === id)) no(`it names ${/^[A-Z]{3}_\d+$/.test(id) ? id : 'a question'}, which this build does not complete`);
    const words = t => typeof t === 'string' && t.trim() !== '';
    if (!f || !words(f.was) || !words(f.now) || !Array.isArray(f.options) || f.options.length < 2 || f.options.length > LETTERS.length
      || !f.options.every(words) || !(f.stem == null || words(f.stem)) || !Array.isArray(f.figures)) no(`${id} is not complete`);
    for (const url of f.figures) {
      const m = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(url));
      if (!m || !MAGIC[m[1]] || !MAGIC[m[1]](Buffer.from(m[2], 'base64'))) no(`a picture of ${id} is damaged`);
    }
  }
  const absent = PANELS.filter(p => !entries[p.id]).map(p => p.id);
  if (absent.length) no(`it has nothing for ${absent.join(', ')}`);
  return entries;
}
/* The file, or null where there is none. */
function readFixes(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  return parseFixes(text, require('path').basename(file));
}

/* Put the file's panels into a parsed bank, in place. Returns the pictures to
   add to each question's own, by id: {} for a bank that has them already. */
function applyPanels(bank, fixes) {
  const add = {};
  if (!fixes) return add;
  for (const p of PANELS) {
    const at = bank.findIndex(q => q.id === p.id), fix = fixes[p.id];
    if (at < 0) throw new Error(`[${p.id}] not in the bank`);
    const have = digest(bank[at]);
    if (have === fix.now) continue;
    if (have !== fix.was) throw new Error(`[${p.id}] is not the question the private file was made for, so its panels were not put in.\n  The export has changed: make the file again from the PDF.`);
    const q = completed(bank[at], fix);
    if (digest(q) !== fix.now || !p.has(q) || !(q.ci >= 0 && q.ci < q.o.length)) throw new Error(`[${p.id}] the private file does not complete it as it says. Make the file again.`);
    bank[at] = q;
    if (fix.figures.length) add[p.id] = fix.figures;
  }
  return add;
}

/* The questions of a bank still without their panels: [{ id, lacks }]. */
function missingPanels(bank) {
  const byId = new Map(bank.map(q => [q.id, q]));
  return PANELS.filter(p => byId.has(p.id) && !p.has(byId.get(p.id))).map(({ id, lacks }) => ({ id, lacks }));
}
/* What a build says about them. */
function panelLines(bank) {
  const gone = missingPanels(bank);
  if (!gone.length) return [`answer panels: ${PANELS.map(p => p.id).join(', ')} are complete`];
  return ['NOT IN THIS BUILD: ' + gone.map(g => `${g.id}'s ${g.lacks}`).join(', ') + '.',
    '  They are licensed, so they come from a private file: put question-fixes.json in the content folder and run',
    '  npm run build again. Until then those questions carry a notice or stay out of the quizzes (docs/BUILD.md).'];
}

module.exports = { TEXT_FIXES, PANELS, KIND, VERSION, applyTextFixes, applyPanels, parseFixes, readFixes, digest, completed, hasPanels, missingPanels, panelLines };
