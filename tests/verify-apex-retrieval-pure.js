#!/usr/bin/env node
/* node tests/verify-apex-retrieval-pure.js
   Offline Grounded retrieval over invented notes only. The thresholds and
   actions below are labels for fictional cohorts, never recommendations.
   Exercise the page's prompt path with no open question and its normal limit.
   Reverse the library too, so an insertion-order tie cannot earn first place. */
'use strict';
const vm = require('node:vm');
const { cut } = require('./_appcut.js');

const notes = [
  ['narrow', 'Aortic stenosis', 'Valve narrowing and the systolic jet.', 'Melrose monograph'],
  ['leak', 'Aortic regurgitation', 'Valve leakage and diastolic reversal.', 'Fairhaven handbook'],
  ['reduced', 'Heart failure with reduced ejection fraction', 'Cobalt registry group.'],
  ['preserved', 'Heart failure with preserved ejection fraction', 'Indigo registry group.'],
  ['left', 'Left bundle branch block', 'Delayed activation on the left.'],
  ['right', 'Right bundle branch block', 'Delayed activation on the right.'],
  ['elevation', 'ST-elevation myocardial infarction', 'Coral registry entry.'],
  ['other', 'Non-ST-elevation myocardial infarction', 'Cedar registry entry.'],
  ['low', 'Amber cohort', 'Entry requires EF < 35%.'],
  ['high', 'Amber cohort', 'Entry requires EF ≥ 35%.'],
  ['small', 'Quartz cohort', 'Entry requires gradient > 12.5 mmHg.'],
  ['large', 'Quartz cohort', 'Entry requires gradient > 17.5 mmHg.'],
  ['allow', 'Orchid protocol', 'Give the fictional violet marker.'],
  ['withhold', 'Orchid protocol', 'Do not give the fictional violet marker.'],
  ['present', 'Juniper registry', 'Participants with atrial fibrillation.'],
  ['absent', 'Juniper registry', 'Participants without atrial fibrillation.']
].map(([id, title, body, source = '']) => ({ id, title, body, source }));

// Query, target and confusable sibling, then the original BM25 scores
// (0a905ac7) and the new floor with medical terms (d4994b87).
// R returned, F first, I returned with sibling excluded.
// A dash records a miss. A later improvement can only add successes.
const cases = [
  ['diagnosis', 'aortic stenosis systolic jet', 'narrow', 'leak', 'RFI', 'RFI'],
  ['diagnosis', 'aortic regurgitation diastolic reversal', 'leak', 'narrow', 'RFI', 'RFI'],
  ['diagnosis', 'heart failure with reduced ejection fraction', 'reduced', 'preserved', 'RF', 'RFI'],
  ['diagnosis', 'heart failure with preserved ejection fraction', 'preserved', 'reduced', 'RF', 'RFI'],
  ['source', 'Melrose monograph', 'narrow', 'leak', '-', '-'],
  ['source', 'Fairhaven handbook', 'leak', 'narrow', '-', '-'],
  ['abbreviation', 'HFrEF', 'reduced', 'preserved', '-', 'RFI'],
  ['abbreviation', 'HFpEF', 'preserved', 'reduced', '-', 'RFI'],
  ['abbreviation', 'LBBB', 'left', 'right', '-', 'RF'],
  ['abbreviation', 'STEMI', 'elevation', 'other', '-', 'RFI'],
  ['threshold', 'Amber EF < 35%', 'low', 'high', 'R', 'RF'],
  ['threshold', 'Amber EF ≥ 35%', 'high', 'low', 'R', 'RF'],
  ['threshold', 'Quartz gradient > 12.5 mmHg', 'small', 'large', 'R', 'RF'],
  ['threshold', 'Quartz gradient > 17.5 mmHg', 'large', 'small', 'R', 'RF'],
  ['negation', 'Orchid give the fictional violet marker', 'allow', 'withhold', 'R', 'RF'],
  ['negation', 'Orchid do not give the fictional violet marker', 'withhold', 'allow', 'R', 'RF'],
  ['negation', 'Juniper with atrial fibrillation', 'present', 'absent', 'RF', 'RF'],
  ['negation', 'Juniper without atrial fibrillation', 'absent', 'present', 'RF', 'RF']
];

const app = 'app/systole.html';
const code = [
  cut(app, '@@SLOT[src:src/core/textkit.js]@@', 'TextKit.repairAnswerMetadata(ALL_Q);'),
  cut(app, '@@SLOT[src:src/core/ranker.js]@@', 'stubTerms:t=>stubTerms(t)};', { inclusive: true }),
  cut(app, '@@SLOT[src:src/core/terms.js]@@', 'function refAdd(title,body,tags,source){')
].join('\n');

function library(refs) {
  const page = { REF: refs, POOL: [], AI_GROUNDED: true };
  page.window = page;
  vm.runInNewContext(code, page);
  return query => page.retrievedContext(query, null).hits.map(h => h.id);
}
const searches = [library(notes), library(notes.slice().reverse())];
const scores = cases.map(([group, query, expected, sibling, bm25, baseline]) => {
  const results = searches.map(search => search(query));
  const returned = results.every(ids => ids.includes(expected));
  const first = results.every(ids => ids[0] === expected);
  const isolated = returned && results.every(ids => !ids.includes(sibling));
  const score = (returned ? 'R' : '') + (first ? 'F' : '') + (isolated ? 'I' : '');
  return { group, query, expected, sibling, bm25, baseline, score: score || '-' };
});
console.table(scores);

let passed = 0, failed = 0;
function check(label, condition) {
  if (condition) passed++;
  else failed++;
  console.log((condition ? '  PASS  ' : '  FAIL  ') + label);
}

const ids = new Set(notes.map(note => note.id));
check('all invented cases have unique queries, distinct known notes and valid scores',
  ids.size === notes.length && new Set(cases.map(c => c[1])).size === 18 && cases.length === 18 &&
  scores.every(r => r.expected !== r.sibling && ids.has(r.expected) && ids.has(r.sibling) &&
    [r.bm25, r.baseline].every(code => /^(?:-|RF?I?)$/.test(code)) &&
    [...r.bm25].every(key => key === '-' || r.baseline.includes(key))));

const metrics = { R: 'returned', F: 'first', I: 'isolated' };
for (const group of [...new Set(scores.map(r => r.group)), 'overall']) {
  const rows = scores.filter(r => group === 'overall' || r.group === group);
  const counts = field => Object.keys(metrics).map(k => rows.filter(r => r[field].includes(k)).length).join('/');
  console.log(group, 'out of', rows.length, 'returned/first/isolated', counts('score'), 'floor', counts('baseline'), 'original BM25', counts('bm25'));
}
// Preserve individual successes. A new win must never offset a lost case.
for (const [key, label] of Object.entries(metrics)) {
  const losses = scores.filter(r => r.baseline.includes(key) && !r.score.includes(key));
  check(label + ' on every previous success' + losses.map(r => ' — ' + r.query).join(''), !losses.length);
}
console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
