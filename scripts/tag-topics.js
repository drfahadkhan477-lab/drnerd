#!/usr/bin/env node
/*
 * What each question of your bank is about, worked out on this machine, for the link from a question to its heart in Echo
 * Studio (src/core/echostudy.js). ACCSAP's export has no topics, and nothing else in it says.
 *
 *   node scripts/tag-topics.js [export.html | bank folder]     suggest topics, and write topics.json beside it
 *   node scripts/tag-topics.js --check                         say what the file holds, and what the build would do with it
 *   node scripts/tag-topics.js --yes  PER_1 VAL_12             these suggestions are right
 *   node scripts/tag-topics.js --no   PER_4                    these questions are about no heart Echo Studio draws
 *   node scripts/tag-topics.js --set  VAL_30=ms,mr             these are about these hearts (at most two)
 *
 * With no path, the export is the one in source/, as npm run build finds it; after --check, --yes, --no or --set, --source
 * names another. The ids above are examples.
 *
 * NOTHING OF A QUESTION LEAVES IT. The text is read here to suggest, and is never printed, written or sent. The file holds ids
 * and hearts; a printed line, those and the question's chapter and number. The app never reads a question's text for this. Beside the
 * owner's export the file is in source/, which Git ignores and scripts/leak-guard.js refuses.
 *
 * A SUGGESTION IS NOT A TAG until it is sure, or you say so:
 *   sure     the keyed option names one heart and no other option names another, or the stem names it and the commentary is
 *            about it more than any other. The build uses these.
 *   ask      a heart is named, but not so plainly. The build leaves these out until --yes or --set.
 *   yes, no  yours. Running this again never changes one.
 * How often a sure suggestion is right has been measured on invented questions only. Look some up in the app before you rely on
 * them; a wrong one offers the wrong heart, after the question is answered, and changes nothing else.
 *
 * scripts/assemble-app.js reads the file (applyTopics) beside the source it builds from, and only for the bank it was made for. A question that has `topics` already keeps
 * them. tests/verify-tagtopics-pure.js holds it, on an invented bank.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { EchoStudy } = require('../src/core/echostudy.js');
const { replaceWhole } = require('./atomic.js');

/* The file of a source: beside an export, inside a bank folder. */
const fileFor = source => path.join(fs.existsSync(source) && fs.statSync(source).isDirectory() ? source : path.dirname(source), 'topics.json');
const HEARTS = Object.keys(EchoStudy.TOPICS), STATES = ['sure', 'ask', 'yes', 'no'];

/* ── reading a question ── */
const plain = t => ' ' + String(t == null ? '' : t).replace(/<[^>]*>/g, ' ').toLowerCase().replace(/&[a-z#0-9]+;/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
/* The words that name each heart: the topics that mean it, and what a question calls it when it does not use the name. Longer
   first, and each is taken out of the text once counted, so "low-flow low-gradient aortic stenosis" is not aortic stenosis too. */
const ALSO = {
  as: ['stenotic aortic valve', 'transcatheter aortic valve replacement', 'tavr', 'tavi'],
  mr: ['flail leaflet', 'flail posterior leaflet', 'myxomatous mitral valve', 'mitral valve repair'], fmr: ['functional mr', 'secondary mr', 'ischemic mr'], amr: ['acute mr', 'ruptured papillary muscle'],
  ms: ['percutaneous mitral balloon', 'mitral commissurotomy', 'balloon valvuloplasty of the mitral'], hcm: ['septal myectomy', 'alcohol septal ablation', 'asymmetric septal hypertrophy'],
  amyloid: ['transthyretin', 'attr cm', 'light chain amyloid', 'technetium pyrophosphate', 'tafamidis'], tamponade: ['pericardiocentesis', 'tamponade physiology'], constriction: ['pericardiectomy', 'constrictive physiology'],
  'rv-strain': ['massive pulmonary embolism', 'submassive pulmonary embolism', 'mcconnell sign'], rvi: ['right ventricular myocardial infarction', 'inferior infarction with right ventricular'],
};
/* Topics that are too loose to look for in a sentence: a vessel constricts too. */
const LOOSE = ['constriction'];
const WORDS = [].concat(...HEARTS.map(id => EchoStudy.TOPICS[id].concat(ALSO[id] || []).filter(t => !LOOSE.includes(t)).map(t => ({ id, t: plain(t) })))).filter((w, i, a) => a.findIndex(x => x.t === w.t) === i).sort((a, b) => b.t.length - a.t.length);
/* "No evidence of aortic stenosis" is not about aortic stenosis. */
const NOT = / (?:no|without|not|denies|rule out|ruled out|excludes?|excluded|absence of|rather than|unlike|negative for)(?: [a-z0-9]+){0,3} $/;
function named(text) {
  let left = plain(text); const n = {}, first = {};
  for (const w of WORDS) for (let at = left.indexOf(w.t); at >= 0; at = left.indexOf(w.t, at)) {
    if (!NOT.test(left.slice(Math.max(0, at - 48), at + 1))) { n[w.id] = (n[w.id] || 0) + 1; first[w.id] = Math.min(at, w.id in first ? first[w.id] : at); }
    /* As many characters as were there, so a place in what is left is a place in the text. */
    left = left.slice(0, at) + ' ' + '#'.repeat(w.t.length - 2) + ' ' + left.slice(at + w.t.length);
  }
  /* In the order the text names them. */
  return Object.keys(n).sort((a, b) => first[a] - first[b]).reduce((o, id) => { o[id] = n[id]; return o; }, {});
}
const ids = n => Object.keys(n);
/* { hearts, state } for a question, or null where no heart is named where it counts. */
function suggest(q) {
  const opts = (q.o || []).map(o => named(o && typeof o === 'object' ? o.t : o)), key = ids(opts[q.ci] || {}), stem = named(q.s), ex = named(q.ex);
  const others = new Set([].concat(...opts.filter((_, i) => i !== q.ci).map(ids)).filter(id => key.indexOf(id) < 0));
  const rank = ids(ex).sort((a, b) => ex[b] - ex[a]), top = rank[0], lead = top ? ex[top] - (rank[1] ? ex[rank[1]] : 0) : 0;
  if (key.length === 1) return { hearts: key, state: 'sure' };
  const inStem = ids(stem).filter(id => !others.has(id));
  if (key.length === 0 && inStem.length === 1 && top === inStem[0] && lead >= 1) return { hearts: inStem, state: 'sure' };
  const maybe = key.concat(ids(stem)).concat(top && ex[top] >= 2 ? [top] : []).filter((id, i, a) => a.indexOf(id) === i);
  return maybe.length ? { hearts: maybe.slice(0, 2), state: 'ask' } : null;
}

/* ── the file ── */
function readFile(file) {
  if (!fs.existsSync(file)) return null;
  let d; try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { throw new Error(`${path.basename(file)} is not JSON`); }
  const bad = [];
  if (!d || d.version !== 1 || typeof d.bank !== 'string' || !d.topics || typeof d.topics !== 'object' || Array.isArray(d.topics)) throw new Error(`${path.basename(file)} is not a topics file: it needs version 1, bank and topics`);
  for (const [id, t] of Object.entries(d.topics)) if (!t || !STATES.includes(t.state) || !Array.isArray(t.hearts) || t.hearts.length > 2 || t.hearts.some(h => !HEARTS.includes(h)) || (t.state !== 'no') !== (t.hearts.length > 0)) bad.push(id);
  if (bad.length) throw new Error(`${path.basename(file)} holds ${bad.length} entr${bad.length === 1 ? 'y' : 'ies'} the build cannot use: ${bad.slice(0, 8).join(', ')}`);
  return d;
}
const write = (file, d) => { fs.mkdirSync(path.dirname(file), { recursive: true }); const topics = {}; Object.keys(d.topics).sort().forEach(id => { topics[id] = d.topics[id]; }); replaceWhole(file, JSON.stringify({ version: 1, bank: d.bank, topics }, null, 1) + '\n'); };
/* Suggestions laid over what is there: yours stay, an old suggestion is made again. */
function merge(questions, bank, was) {
  const topics = {}; if (was && was.bank === bank) for (const id of Object.keys(was.topics)) if (['yes', 'no'].includes(was.topics[id].state)) topics[id] = was.topics[id];
  for (const q of questions) if (!topics[q.id]) { const s = suggest(q); if (s) topics[q.id] = s; }
  return { version: 1, bank, topics };
}
/* The build's side: the topics it may use put on the questions, in place. → { used, waiting, gone } */
function applyTopics(questions, bank, file) {
  const d = readFile(file); if (!d) return null;
  if (d.bank !== bank) return { used: 0, waiting: 0, gone: 0, other: d.bank };
  const byId = new Map(questions.map(q => [q.id, q])), out = { used: 0, waiting: 0, gone: 0 };
  for (const [id, t] of Object.entries(d.topics)) {
    const q = byId.get(id); if (!q) { out.gone++; continue; }
    if (t.state === 'ask') { out.waiting++; continue; }
    if (q.topics != null) continue;
    /* "no" is said too: a question with a topic that is no heart is offered none, not its chapter's (forQuestion). */
    q.topics = t.state === 'no' ? ['none'] : t.hearts.map(EchoStudy.nameOf); if (t.state !== 'no') out.used++;
  }
  return out;
}
function counts(d) { const n = { sure: 0, ask: 0, yes: 0, no: 0 }, by = {}; for (const t of Object.values(d.topics)) { n[t.state]++; if (t.state === 'sure' || t.state === 'yes') t.hearts.forEach(h => { by[h] = (by[h] || 0) + 1; }); } return { n, by }; }

module.exports = { suggest, named, merge, readFile, write, applyTopics, counts, fileFor, HEARTS };

async function main(args) {
  /* A question is found in the app by its chapter and number, so those are printed; nothing it asks is. */
  const say = (d, questions) => {
    const at = new Map(questions.map(q => [q.id, `${q.ch} ${q.n == null ? '' : q.n}`.trim()]));
    const { n, by } = counts(d); console.log(`  sure ${n.sure} · yours: yes ${n.yes}, no ${n.no} · to look at ${n.ask}`);
    for (const h of HEARTS) if (by[h]) console.log(`    ${String(by[h]).padStart(4)}  ${EchoStudy.nameOf(h)}`);
    const ask = Object.keys(d.topics).filter(id => d.topics[id].state === 'ask');
    if (ask.length) { console.log('  To look at in the app, by chapter and number, then --yes, --no or --set:'); ask.forEach(id => console.log(`    ${id}  ${d.topics[id].hearts.join(',')}  (${at.get(id) || 'not in this bank'})`)); }
  };
  const Assemble = require('./assemble-app.js');
  const FLAGS = ['--check', '--yes', '--no', '--set'], from = args.indexOf('--source'), source = Assemble.findSource(from >= 0 ? args[from + 1] : FLAGS.includes(args[0]) ? undefined : args[0]);
  if (from >= 0) args = args.slice(0, from).concat(args.slice(from + 2));
  const file = fileFor(source), flag = args[0], rest = args.slice(1);
  if (FLAGS.includes(flag)) {
    const d = readFile(file); if (!d) throw new Error('there is no topics.json yet: run node scripts/tag-topics.js first');
    const { questions } = await load(source);
    if (flag !== '--check') {
      if (!rest.length) throw new Error(`${flag} needs question ids`);
      const known = new Set(questions.map(q => q.id));
      for (const r of rest) {
        const [id, list] = r.split('='), h = (list || '').split(',').filter(Boolean), was = d.topics[id];
        if (!known.has(id)) throw new Error(`${id} is not in this bank; nothing was changed`);
        if (flag === '--set' && (!h.length || h.length > 2 || h.some(x => !HEARTS.includes(x)))) throw new Error(`${id}: name one or two of ${HEARTS.join(' ')}`);
        if (flag === '--yes' && !(was && was.hearts.length)) throw new Error(`${id} has no suggestion to say yes to: use --set ${id}=heart`);
        d.topics[id] = flag === '--no' ? { hearts: [], state: 'no' } : { hearts: flag === '--set' ? h : was.hearts, state: 'yes' };
      }
      write(file, d);
    }
    console.log('topics.json, for ' + d.bank); say(d, questions); return;
  }
  if (flag && flag.startsWith('--')) throw new Error(`unknown option ${flag}`);
  const { questions, bank } = await load(source), d = merge(questions, bank, readFile(file)); write(file, d);
  console.log(`topics.json: ${Object.keys(d.topics).length} of ${questions.length} questions are about a heart Echo Studio draws, or may be`); say(d, questions);
}
/* The questions as the build has them, so with ACCSAP's answer keys corrected. */
async function load(source) {
  const A = require('./assemble-app.js'), { ACCSAP, bankOf } = require('./which-bank.js');
  if (/\.zip$/i.test(source)) throw new Error('name a bank folder or an export, not a package: the topics are kept beside it');
  const bank = A.isBankSource(source) ? await A.readBank(source) : null, which = bank ? bankOf(bank.manifest) : ACCSAP;
  return { questions: A.sourceQuestions({ exportHtml: bank ? null : fs.readFileSync(source, 'utf8'), bank }, which), bank: which.id };
}
if (require.main === module) main(process.argv.slice(2)).catch(e => { console.error('tag-topics: ' + e.message); process.exit(1); });
