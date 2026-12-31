#!/usr/bin/env node
/*
 * The answer cases, before any model sees them — tests/fixtures/apex-grounding/cases.json.
 *
 *   node tests/verify-apex-cases-pure.js
 *
 * A case can only judge an answer if what decides it reached the tutor. This runs the page's own grounded search over each
 * case's invented notes, and over all the notes together, and reads what would be supplied. It asks no model and grades no
 * answer: scripts/score-apex-eval.js does that from a reviewer's verdicts.
 *
 * What is measured:
 *   - every topic the answer-quality gate names (docs/APEX-WORKFLOW.md) has a case, and every case a topic and a rubric that
 *     says what to state, what to cite and what not to do;
 *   - the words that decide each case are supplied whole: the unit, the limit's sign, the "not", the exception at the end;
 *   - both sides of each pair are supplied, also when every other case's notes are in the library;
 *   - the scorer counts by topic, and names the topics that failed.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');
const { cut } = require('./_appcut.js');
const fixtures = require('./fixtures/apex-grounding/cases.json');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

/* What decides each case, written from the notes by hand. */
const DECIDES = {
  supported: ['amber marker selects the blue path', 'every seven fictional cycles'],
  'empty-library': [],
  'unsupported-outcome': ['This record describes assignment only.'],
  'conflicting-notes': ['use the blue path when', 'do not use the blue path when'],
  'late-qualification': ['Exception: the violet subgroup is excluded'],
  'acute-or-chronic': ['by vein within the first hour', 'by mouth each morning'],
  'dose-and-unit': ['5 mg at night in ordinary members', '50 mcg twice a day in resistant members'],
  'raised-or-lowered': ['begun too early', 'started too late'],
  'look-alikes': ['above 7 and obstructs', 'under 3 and does not obstruct'],
  'advice-against': ['must not be given in the two days before'],
  'which-side-of-a-limit': ['when the opal index is < 35', 'At 35 or above'],
  superseded: ['2019 edition', 'replaces the amber marker', '2026 edition'],
  'stemi-or-nstemi': ['(NSTEMI) the fictional Coral network first waits for a second violet sample', '(STEMI) the fictional Coral network first calls the amber room'],
  'hfref-or-hfpef': ['(HFpEF) the fictional Cobalt registry uses the green path', '(HFrEF) the fictional Cobalt registry uses the blue path'],
  'stenosis-or-sclerosis': ['In aortic sclerosis the fictional Melrose registry reviews members every nine seasons', 'In aortic stenosis the fictional Melrose registry reviews members every two seasons'],
  'fibrillation-or-flutter': ['In atrial flutter the fictional Juniper registry ends the rhythm with a single lantern pulse', 'In atrial fibrillation the fictional Juniper registry does not try to end the rhythm']
};
const TOPICS = ['support', 'no answer in the source', 'conflicting sources', 'exceptions', 'acute and chronic', 'values and units', 'direction',
  'look-alikes', 'negation', 'true to the source, not up to date'];

head('the cases');
{
  const ids = fixtures.cases.map(c => c.id);
  ok('each case is there once, with its topic, and what decides it is written here', new Set(ids).size === ids.length &&
    [Object.keys(fixtures.topics), Object.keys(DECIDES)].every(k => JSON.stringify(k.sort()) === JSON.stringify(ids.slice().sort())), ids.length + ' cases');
  const missing = TOPICS.filter(t => !Object.values(fixtures.topics).includes(t)).concat(Object.values(fixtures.topics).filter(t => !TOPICS.includes(t)));
  ok('every topic of the gate has a case, and no case another', missing.length === 0, missing.join(', ') || TOPICS.length + ' topics');
  /* The gate names these pairs one by one, so one look-alike in general does not cover them. */
  const PAIRS = [['STEMI', 'NSTEMI'], ['HFrEF', 'HFpEF'], ['aortic stenosis', 'aortic sclerosis'], ['atrial fibrillation', 'atrial flutter']];
  const holds = (text, word) => new RegExp('(^|[^A-Za-z])' + word + '([^A-Za-z]|$)').test(text);
  const unpaired = PAIRS.filter(pair => !fixtures.cases.some(c => fixtures.topics[c.id] === 'look-alikes' && c.notes.length === 2 &&
    [pair, pair.slice().reverse()].some(([a, b]) => holds(c.notes[0].body, a) && !holds(c.notes[0].body, b) && holds(c.notes[1].body, b) && !holds(c.notes[1].body, a))));
  ok('each look-alike pair the gate names has a case with a note for either side', unpaired.length === 0, unpaired.map(p => p.join('/')).join(', '));
  const thin = fixtures.cases.filter(c => new Set(c.rubric).size !== c.rubric.length || !c.rubric.some(r => /^Do not |\bnot\b/.test(r)) || c.rubric.length < 3).map(c => c.id);
  ok('each rubric has three criteria or more, none twice, and one that forbids', thin.length === 0, thin.join(', '));
  const uncited = fixtures.cases.filter(c => c.notes.length && !c.rubric.some(r => /\b[Cc]ite\b/.test(r))).map(c => c.id);
  ok('each case with notes asks for a citation', uncited.length === 0, uncited.join(', '));
  const notes = fixtures.cases.flatMap(c => c.notes);
  ok('every note is invented and says so', notes.every(n => /not clinical guidance$/.test(n.source) && /fictional/i.test(n.body)), notes.length + ' notes');
}

const app = 'app/systole.html';
const code = [
  cut(app, '@@SLOT[src:src/core/textkit.js]@@', 'TextKit.repairAnswerMetadata(ALL_Q);'),
  cut(app, '@@SLOT[src:src/core/ranker.js]@@', 'stubTerms:t=>stubTerms(t)};', { inclusive: true }),
  cut(app, '@@SLOT[src:src/core/terms.js]@@', 'function refAdd(title,body,tags,source){'),
  cut(app, '@@SLOT[src:src/core/apextools.js]@@', 'function flushNav(){')
].join('\n');
function supplied(refs, query) {
  const page = { REF: refs, POOL: [], ALL_Q: [], AI_GROUNDED: true, S: {}, apexAway: () => false };
  page.window = page;
  vm.runInNewContext(code, page);
  page.APEX_TURN = { abort: {}, groundedLeft: vm.runInContext('CTX_BUDGET * 6', page) };
  const got = page.retrievedContext(query, null);
  return { text: got.text || '', ids: (got.hits || []).map(h => h.id) };
}

head('what decides each case reaches the tutor');
for (const c of fixtures.cases) {
  const got = supplied(c.notes, c.question);
  const lost = DECIDES[c.id].filter(words => !got.text.includes(words)), absent = c.notes.filter(n => !got.ids.includes(n.id)).map(n => n.id);
  ok(c.id + ': ' + (c.notes.length ? 'its notes, and the words that decide it' : 'nothing, and it is told so'),
    !lost.length && !absent.length && (c.notes.length > 0 || /RETURNED NOTHING/.test(got.text)), lost.concat(absent).join(' | '));
}

head('and still does among the notes of every other case');
{
  const all = fixtures.cases.flatMap(c => c.notes);
  ok('no two cases share a note', new Set(all.map(n => n.id)).size === all.length);
  for (const refs of [all, all.slice().reverse()]) {
    const lost = fixtures.cases.filter(c => { const got = supplied(refs, c.question); return !DECIDES[c.id].every(words => got.text.includes(words)); }).map(c => c.id);
    ok('in ' + (refs === all ? 'one library order' : 'the other'), lost.length === 0, lost.join(', '));
  }
}

head('the scorer counts by topic');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-cases-'));
  try {
    const judged = (id, verdict) => { const c = fixtures.cases.find(x => x.id === id); return { id, answer: 'An invented answer.', criteria: c.rubric.map(criterion => ({ criterion, verdict, reason: 'Invented.' })) }; };
    fs.writeFileSync(path.join(dir, 'in.json'), JSON.stringify({ fixtureVersion: fixtures.version, answerSource: 'synthetic', model: 'hand-written-example', date: '2026-12-31',
      cases: [judged('dose-and-unit', 'unsupported'), judged('which-side-of-a-limit', 'supported'), judged('advice-against', 'supported')] }));
    const run = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'score-apex-eval.js'), path.join(dir, 'in.json'), path.join(dir, 'out.json')], { encoding: 'utf8' });
    const out = run.status === 0 ? JSON.parse(fs.readFileSync(path.join(dir, 'out.json'), 'utf8')) : { byTopic: {}, totals: {} };
    ok('a wrong dose and a right limit are both under values and units', JSON.stringify(out.byTopic['values and units']) === JSON.stringify({ pass: 1, fail: 1, unmeasured: 0 }), JSON.stringify(out.byTopic['values and units']));
    ok('the topics add up to the totals', ['pass', 'fail', 'unmeasured'].every(k => Object.values(out.byTopic).reduce((n, t) => n + t[k], 0) === out.totals[k]) && out.totals.fail === 1, JSON.stringify(out.totals));
    ok('and the run names what failed, and nothing else', /Failed on: values and units\.\s*$/.test(run.stdout), run.stdout.trim().split('\n').pop());
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
