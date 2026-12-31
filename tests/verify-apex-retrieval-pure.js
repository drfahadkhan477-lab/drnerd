#!/usr/bin/env node
/* node tests/verify-apex-retrieval-pure.js
   Offline Grounded retrieval over invented notes only. The thresholds and
   actions below are labels for fictional cohorts, never recommendations.
   Exercise the page's prompt and first tool search at their default limits.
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
// (0a905ac7) and the floor after medical terms and source indexing (857a2090).
// R returned, F first, I returned with sibling excluded.
// A dash records a miss. A later improvement can only add successes.
const cases = [
  ['diagnosis', 'aortic stenosis systolic jet', 'narrow', 'leak', 'RFI', 'RFI'],
  ['diagnosis', 'aortic regurgitation diastolic reversal', 'leak', 'narrow', 'RFI', 'RFI'],
  ['diagnosis', 'heart failure with reduced ejection fraction', 'reduced', 'preserved', 'RF', 'RFI'],
  ['diagnosis', 'heart failure with preserved ejection fraction', 'preserved', 'reduced', 'RF', 'RFI'],
  ['source', 'Melrose monograph', 'narrow', 'leak', '-', 'RFI'],
  ['source', 'Fairhaven handbook', 'leak', 'narrow', '-', 'RFI'],
  ['abbreviation', 'HFrEF', 'reduced', 'preserved', '-', 'RFI'],
  ['abbreviation', 'HFpEF', 'preserved', 'reduced', '-', 'RFI'],
  ['abbreviation', 'LBBB', 'left', 'right', '-', 'RFI'],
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

// The same sibling that can distract in a lookup is required for an
// explicit comparison. These pairs have no publication labels.
const comparisons = [
  ['Compare Amber notes for EF < 35% versus EF ≥ 35%', 'low', 'high'],
  ['Compare Quartz notes for gradient > 12.5 mmHg versus gradient > 17.5 mmHg', 'small', 'large'],
  ['Compare Orchid notes to give versus do not give the fictional violet marker', 'allow', 'withhold'],
  ['Compare Juniper notes for participants with versus without atrial fibrillation', 'present', 'absent']
];

// Harder lookups over the same notes and these: other words for the same thing, several notes about one medicine, and
// near twins that carry no label. Written before they were scored. A dash is a miss that a better search could mend,
// and the floor is what it finds today, so a gain shows and a loss fails.
const crowd = [
  ['stop', 'Violetan before an operation', 'Violetan is stopped two days before a planned operation in the fictional Heron clinic.'],
  ['kidney', 'Violetan and clearance', 'The fictional Heron clinic halves violetan when clearance is low and avoids it on dialysis.'],
  ['antidote', 'Violetan antidote', 'Cloverine reverses violetan within the hour in the fictional Heron clinic.'],
  ['switch', 'Violetan to amberin', 'Members who change from violetan to amberin take the first amberin dose when violetan would be due.'],
  ['five', 'Zetamine, ordinary members', 'The fictional Heron clinic starts zetamine at 5 mg at night.'],
  ['fifty', 'Zetamine, resistant members', 'The fictional Heron clinic starts zetamine at 50 mg at night.'],
  ['rise', 'Raised garnet marker', 'A raised garnet marker without pain was common after long races.'],
  ['fall', 'Falling garnet marker', 'A falling garnet marker meant that the injury was already some days old.']
].map(([id, title, body]) => ({ id, title, body, source: '' }));
const hard = [
  ['other words', 'leaky aortic valve', 'leak', 'narrow', 'RF'],
  ['other words', 'tight aortic valve', 'narrow', 'leak', 'RF'],
  ['other words', 'blood thinner before surgery', 'stop', 'antidote', 'RF'],
  ['other words', 'how is the anticoagulant reversed', 'antidote', 'stop', 'RI'],
  ['other words', 'renal impairment and violetan', 'kidney', 'switch', 'R'],
  ['crowded', 'violetan on dialysis', 'kidney', 'stop', 'RF'],
  ['crowded', 'when is violetan stopped for a planned operation', 'stop', 'kidney', 'RFI'],
  ['crowded', 'changing from violetan to amberin', 'switch', 'antidote', 'RFI'],
  ['dose', 'zetamine 5 mg', 'five', 'fifty', 'RF'],
  ['dose', 'zetamine 50 mg', 'fifty', 'five', 'RF'],
  ['direction', 'garnet marker going up', 'rise', 'fall', 'R'],
  ['direction', 'garnet marker coming down', 'fall', 'rise', 'RF']
];

const app = 'app/systole.html';
const code = [
  cut(app, '@@SLOT[src:src/core/textkit.js]@@', 'TextKit.repairAnswerMetadata(ALL_Q);'),
  cut(app, '@@SLOT[src:src/core/ranker.js]@@', 'stubTerms:t=>stubTerms(t)};', { inclusive: true }),
  cut(app, '@@SLOT[src:src/core/terms.js]@@', 'function refAdd(title,body,tags,source){'),
  cut(app, '@@SLOT[src:src/core/apextools.js]@@', 'function flushNav(){')
].join('\n');

function library(refs) {
  const page = { REF: refs, POOL: [], ALL_Q: [], AI_GROUNDED: true, S: {}, apexAway: () => false };
  page.window = page;
  vm.runInNewContext(code, page);
  const budget = vm.runInContext('CTX_BUDGET * 6', page);
  return query => {
    // Each independent query starts a fresh reply. Reusing its controller
    // would suppress the very notes we need in a later comparison.
    page.APEX_TURN = { abort: {}, groundedLeft: budget };
    const prompt = page.retrievedContext(query, null);
    const tool = page.runTool('search_question_bank', { query });
    return { prompt: { hits: prompt.hits || [], text: prompt.text || '' },
      tool: { hits: tool.cite || [], text: tool.result || '' } };
  };
}

// Paired notes often share a title. Check the complete short body in its
// own fence, in source-list order, so a citation alone cannot earn credit.
const byId = new Map(notes.map(note => [note.id, note]));
function delivered({ hits, text }) {
  const blocks = [...text.matchAll(/<<<NOTE-([A-Z0-9]{12})>>>([\s\S]*?)<<<\/NOTE-\1>>>/g)];
  return hits.length > 0 && hits.length === blocks.length && hits.every((h, i) =>
    h.kind === 'r' && byId.has(h.id) && blocks[i][2].endsWith('\n' + byId.get(h.id).body + '\n'));
}

const searches = [library(notes), library(notes.slice().reverse())];
const queries = cases.map(c => c[1]).concat(comparisons.map(c => c[0]));
const runs = new Map(queries.map(query => [query, searches.map(search => search(query))]));
function score(results, expected, sibling) {
  const returned = results.every(ids => ids.includes(expected));
  const first = results.every(ids => ids[0] === expected);
  const isolated = returned && results.every(ids => !ids.includes(sibling));
  return (returned ? 'R' : '') + (first ? 'F' : '') + (isolated ? 'I' : '') || '-';
}

let passed = 0, failed = 0;
function check(label, condition) {
  if (condition) passed++;
  else failed++;
  console.log((condition ? '  PASS  ' : '  FAIL  ') + label);
}

check('unique queries, distinct known targets and valid lookup floors',
  byId.size === notes.length && runs.size === queries.length && cases.length === 18 &&
  cases.every(([group, , target, sibling, bm25, floor]) =>
    target !== sibling && byId.has(target) && byId.has(sibling) && /^(?:-|RF?I?)$/.test(bm25) &&
    (floor === 'RFI' || (floor === 'RF' && ['threshold', 'negation'].includes(group))) &&
    [...bm25].every(key => key === '-' || floor.includes(key))));
const paired = cases.filter(([group]) => group === 'threshold' || group === 'negation');
const directions = new Set(paired.map(([, , a, b]) => a + '/' + b));
const required = comparisons.flatMap(([, a, b]) => [a + '/' + b, b + '/' + a]);
check('each threshold and negation pair has one comparison and both lookup directions',
  comparisons.length === 4 && paired.length === required.length && directions.size === paired.length &&
  new Set(required).size === required.length && required.every(pair => directions.has(pair)));

const metrics = { R: 'returned', F: 'first', I: 'isolated' };
for (const route of ['prompt', 'tool']) {
  const evidence = query => runs.get(query).map(run => run[route]);
  const ids = query => evidence(query).map(r => r.hits.map(h => h.id));
  const missing = queries.filter(query => !evidence(query).every(delivered));
  check(route + ' supplies each cited note in order' + missing.map(q => ' — ' + q).join(''), !missing.length);

  const scores = cases.map(([group, query, expected, sibling, bm25, floor]) =>
    ({ group, query, expected, sibling, bm25, floor, score: score(ids(query), expected, sibling) }));
  console.table(scores);
  for (const group of [...new Set(scores.map(r => r.group)), 'overall']) {
    const rows = scores.filter(r => group === 'overall' || r.group === group);
    const counts = field => Object.keys(metrics).map(k => rows.filter(r => r[field].includes(k)).length).join('/');
    console.log(route, group, 'out of', rows.length, 'returned/first/isolated', counts('score'), 'floor', counts('floor'), 'original BM25 prompt', counts('bm25'));
  }
  // Preserve individual successes. A new win must never offset a lost case.
  for (const [key, label] of Object.entries(metrics)) {
    const losses = scores.filter(r => r.floor.includes(key) && !r.score.includes(key));
    check(route + ' ' + label + ' on every previous success' + losses.map(r => ' — ' + r.query).join(''), !losses.length);
  }
  // Both IDs can also survive ordinary BM25. Verify the comparison
  // instruction independently, so silently losing that path is visible.
  check(route + ' warns about missing source labels on explicit comparisons only',
    comparisons.every(([query]) => evidence(query).every(r => r.text.includes('Fewer than two distinct source labels'))) &&
    cases.every(([, query]) => evidence(query).every(r => !r.text.includes('Fewer than two distinct source labels'))));
  const incomplete = comparisons.filter(([query, a, b]) =>
    !ids(query).every(row => row.includes(a) && row.includes(b)));
  console.log(route, 'comparisons with both notes', comparisons.length - incomplete.length, 'out of', comparisons.length);
  check(route + ' retains both sides of each comparison' + incomplete.map(c => ' — ' + c[0]).join(''), !incomplete.length);
}
{
  const all = notes.concat(crowd);
  crowd.forEach(note => byId.set(note.id, note));
  const both = [library(all), library(all.slice().reverse())];
  const found = new Map(hard.map(([, query]) => [query, both.map(search => search(query))]));
  check('harder lookups are their own, with known targets',
    byId.size === all.length && found.size === hard.length && hard.length === 12 && hard.every(([, query, target, sibling]) =>
      !queries.includes(query) && target !== sibling && byId.has(target) && byId.has(sibling)));
  for (const route of ['prompt', 'tool']) {
    const scores = hard.map(([group, query, expected, sibling, floor]) => {
      const runs = found.get(query).map(run => run[route]);
      return { group, query, expected, floor, whole: runs.every(r => !r.hits.length || delivered(r)), score: score(runs.map(r => r.hits.map(h => h.id)), expected, sibling) };
    });
    console.table(scores.map(({ whole, ...row }) => row));
    console.log(route, 'harder out of', scores.length, 'returned/first/isolated', Object.keys(metrics).map(k => scores.filter(r => r.score.includes(k)).length).join('/'));
    // First in one library order and not in the other is a tie, whatever the score says.
    const ties = hard.filter(([, query]) => new Set(found.get(query).map(run => (run[route].hits[0] || {}).id)).size > 1).map(([, query]) => query);
    console.log(route, 'first place follows the order of the library for', ties.length ? ties.join(', ') : 'none');
    const losses = scores.filter(r => !r.whole || [...r.floor].some(key => key !== '-' && !r.score.includes(key)));
    check(route + ' keeps every harder lookup it had' + losses.map(r => ' — ' + r.query).join(''), !losses.length);
  }
}
console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
