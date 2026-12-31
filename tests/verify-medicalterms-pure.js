#!/usr/bin/env node
/*
 * Clinical tokens beside the lexical tokenizer — src/core/medicalterms.js, used by src/core/ranker.js.
 *
 *   node tests/verify-medicalterms-pure.js
 *
 * Terms.tok stays the baseline: it still drops numbers and "not", and still keeps STEMI apart from its full name.
 * Ranking adds tokens from the original text. Invented notes only. Each expected token is written here from the
 * rule, not read back from the module.
 *
 * What is measured:
 *   - an unambiguous abbreviation and its full name share one alias token, both ways, and a long query that
 *     names one is not outweighed by the other spelling's words;
 *   - STEMI is not NSTEMI, including non-STEMI and non-ST-elevation, HFrEF is not HFpEF, and LBBB is not RBBB;
 *   - AS, MS, MR, PE and RA are not aliases;
 *   - a comparator keeps its number, so EF ≥ 40% and EF < 35% are different queries, and an EF token is bound
 *     only when EF or LVEF is the label immediately before that comparator;
 *   - a negated word is marked, including don't, an affirmative query is not, and a cue does not cross a sentence;
 *   - a clinical token is not completed by prefix, so FFR < 0.8 is not FFR < 0.85;
 *   - on the invented library, each of those queries ranks the matching note first and keeps the other form,
 *     and does not keep the sibling diagnosis, including when the library is only the acronym note and the full name;
 *   - a query that names only a note's source returns that note and not the sibling, in both library orders,
 *     and a body query still finds its note when both notes share a source;
 *   - LBBB stays apart from RBBB, by acronym and by full name, in both library orders; a note that names both
 *     sides is still found, and a query that names neither side still returns both notes;
 *   - the page loads the module once, after Terms, and the ranker asks it for tokens.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);

const ROOT = path.join(__dirname, '..');
const ctx = {};
vm.createContext(ctx);
for (const f of ['src/core/terms.js', 'src/core/medicalterms.js', 'src/core/ranker.js']) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx);
}
const T = ctx.Terms, M = ctx.MedicalTerms, R = ctx.Ranker;
const tokens = s => M.tokens(s);

head('the lexical tokenizer is unchanged');
{
  ok('EF ≥ 40% and EF < 35% are still only the word ef', J(T.tok('EF ≥ 40%')) === J(['ef']) && J(T.tok('EF < 35%')) === J(['ef']), J(T.tok('EF ≥ 40%')) + ' / ' + J(T.tok('EF < 35%')));
  ok('do not give aspirin and do give aspirin are still the same two words', J(T.tok('do not give aspirin')) === J(['give', 'aspirin']) && J(T.tok('do give aspirin')) === J(['give', 'aspirin']));
  ok('STEMI is still not the terms of its full name', J(T.tok('STEMI')) === J(['stemi']) && J(T.tok('ST-elevation myocardial infarction')) === J(['st-elevat', 'elevat', 'myocardial', 'infarct']), J(T.tok('ST-elevation myocardial infarction')));
}

head('alias tokens');
{
  ok('STEMI and its full name share one alias token', J(tokens('STEMI')) === J(['~alias~stemi']) && J(tokens('ST-elevation myocardial infarction')) === J(['~alias~stemi']), J(tokens('STEMI')) + ' / ' + J(tokens('ST-elevation myocardial infarction')));
  ok('NSTEMI, non-STEMI and the non-ST full name are nstemi, not stemi', ['NSTEMI', 'non-STEMI', 'non-ST-elevation myocardial infarction'].every(s => J(tokens(s)) === J(['~alias~nstemi'])), ['NSTEMI', 'non-STEMI', 'non-ST-elevation myocardial infarction'].map(s => J(tokens(s))).join(' | '));
  ok('HFrEF is not HFpEF, by acronym or by full name', J(tokens('HFrEF')) === J(['~alias~hfref']) && J(tokens('heart failure with reduced ejection fraction')) === J(['~alias~hfref']) && J(tokens('HFpEF')) === J(['~alias~hfpef']) && J(tokens('heart failure with preserved ejection fraction')) === J(['~alias~hfpef']));
  ok('AS, MS, MR, PE and RA emit no alias', ['AS', 'MS', 'MR', 'PE', 'RA'].every(s => tokens(s).length === 0) && ['aortic stenosis', 'mitral stenosis'].every(s => !tokens(s).some(t => t.startsWith('~alias~'))), ['AS', 'PE', 'RA'].map(s => J(tokens(s))).join(' | '));
  ok('the alias list is version 2', M.VERSION === 2, String(M.VERSION));
}

head('comparators and negation');
{
  ok('EF ≥ 40% keeps the greater-or-equal threshold, with the percent', J(tokens('EF ≥ 40%')) === J(['~ge~40pct', '~ef~ge~40pct']), J(tokens('EF ≥ 40%')));
  ok('EF < 35% keeps the less-than threshold, and the two are not the same tokens', J(tokens('EF < 35%')) === J(['~lt~35pct', '~ef~lt~35pct']) && J(tokens('EF < 35%')) !== J(tokens('EF ≥ 40%')), J(tokens('EF < 35%')));
  ok('EF 60%; LVESD < 35 mm keeps the LVESD threshold and does not bind it to EF',
     J(tokens('EF 60%; LVESD < 35 mm')) === J(['~lt~35']) && J(tokens('EF < 35')) === J(['~lt~35', '~ef~lt~35']),
     J(tokens('EF 60%; LVESD < 35 mm')) + ' / ' + J(tokens('EF < 35')));
  ok('do not give aspirin marks give and aspirin as negated', J(tokens('do not give aspirin')) === J(['~neg~give', '~neg~aspirin']), J(tokens('do not give aspirin')));
  ok('don\'t give aspirin marks the same words', J(tokens("don't give aspirin")) === J(['~neg~give', '~neg~aspirin']), J(tokens("don't give aspirin")));
  ok('do give aspirin marks nothing', J(tokens('do give aspirin')) === J([]), J(tokens('do give aspirin')));
  ok('No pain. Give aspirin. marks pain and does not mark give or aspirin',
     J(tokens('No pain. Give aspirin.')) === J(['~neg~pain']), J(tokens('No pain. Give aspirin.')));
  ok('a decimal point does not clear negation before the word after it',
     J(tokens('Do not use 0.85 mg aspirin')) === J(['~dose~0.85mg', '~neg~use', '~neg~aspirin']), J(tokens('Do not use 0.85 mg aspirin')));
}

const refs = [
  { id: 'stemi', title: 'STEMI', tags: '', body: 'STEMI pathway and reperfusion.' },
  { id: 'full', title: 'Infarction', tags: '', body: 'ST-elevation myocardial infarction needs reperfusion.' },
  { id: 'nstemi', title: 'NSTEMI', tags: '', body: 'NSTEMI follow-up only.' },
  { id: 'nfull', title: 'NonSTEMI', tags: '', body: 'Non-ST-elevation myocardial infarction follow-up.' },
  { id: 'hfref', title: 'HFrEF', tags: '', body: 'HFrEF follow-up.' },
  { id: 'fullhf', title: 'Reduced', tags: '', body: 'Heart failure with reduced ejection fraction.' },
  { id: 'hfpef', title: 'HFpEF', tags: '', body: 'HFpEF follow-up.' },
  { id: 'fullpef', title: 'Preserved', tags: '', body: 'Heart failure with preserved ejection fraction.' },
  { id: 'both', title: 'Both', tags: '', body: 'STEMI and NSTEMI pathways differ.' },
  { id: 'ge', title: 'Higher', tags: '', body: 'EF ≥ 40% is the cutoff in this invented note.' },
  { id: 'lt', title: 'Lower', tags: '', body: 'EF < 35% is the cutoff in this invented note.' },
  { id: 'give', title: 'Give', tags: '', body: 'Do give aspirin after stenting.' },
  { id: 'deny', title: 'Deny', tags: '', body: 'Do not give aspirin after stenting.' },
  { id: 'aortic', title: 'Aortic', tags: '', body: 'Aortic stenosis murmur.' },
];
const idx = R.step(R.job([], refs), 0, () => 0);
const stubs = t => R.stubTerms(idx, () => Object.keys(idx.df).sort(), t);
const ids = q => R.search(idx, q, { kind: 'r', limit: 8 }, stubs).map(h => h.meta.id);
const has = (q, id) => ids(q).includes(id);
const first = q => ids(q)[0] || '';

head('ranking on invented notes');
{
  ok('STEMI finds the full-name note and the acronym note, full name first or acronym first, and not an NSTEMI-only note',
     (first('STEMI') === 'full' || first('STEMI') === 'stemi') && has('STEMI', 'full') && has('STEMI', 'stemi') && !has('STEMI', 'nstemi') && !has('STEMI', 'nfull'),
     ids('STEMI').join(','));
  ok('the full STEMI name finds the acronym note, and not an NSTEMI-only note',
     has('ST-elevation myocardial infarction', 'stemi') && has('ST-elevation myocardial infarction', 'full') && !has('ST-elevation myocardial infarction', 'nstemi') && !has('ST-elevation myocardial infarction', 'nfull'),
     ids('ST-elevation myocardial infarction').join(','));
  ok('NSTEMI finds its own notes and not a STEMI-only note',
     (first('NSTEMI') === 'nfull' || first('NSTEMI') === 'nstemi') && has('NSTEMI', 'nfull') && has('NSTEMI', 'nstemi') && !has('NSTEMI', 'stemi') && !has('NSTEMI', 'full'),
     ids('NSTEMI').join(','));
  ok('a note that names both STEMI and NSTEMI is still found by STEMI', has('STEMI', 'both'), ids('STEMI').join(','));
  ok('HFrEF finds the reduced notes and not a preserved note',
     has('HFrEF', 'hfref') && has('HFrEF', 'fullhf') && !has('HFrEF', 'hfpef') && !has('HFrEF', 'fullpef') && (first('HFrEF') === 'fullhf' || first('HFrEF') === 'hfref'),
     ids('HFrEF').join(','));
  ok('the reduced full name finds the HFrEF acronym note and not a preserved note',
     has('heart failure with reduced ejection fraction', 'hfref') && !has('heart failure with reduced ejection fraction', 'hfpef') && !has('heart failure with reduced ejection fraction', 'fullpef'),
     ids('heart failure with reduced ejection fraction').join(','));
  ok('HFpEF finds the preserved notes and not a reduced note',
     has('HFpEF', 'hfpef') && has('HFpEF', 'fullpef') && !has('HFpEF', 'hfref') && !has('HFpEF', 'fullhf'),
     ids('HFpEF').join(','));
  ok('heart failure, with no alias, still finds both reduced and preserved notes',
     has('heart failure', 'fullhf') && has('heart failure', 'fullpef'), ids('heart failure').join(','));
  ok('EF ≥ 40% ranks the ≥ 40% note first, and EF < 35% ranks the < 35% note first',
     first('EF ≥ 40%') === 'ge' && first('EF < 35%') === 'lt', first('EF ≥ 40%') + ' / ' + first('EF < 35%'));
  ok('do not give aspirin ranks the negated note first, and do give aspirin ranks the affirmative note first',
     first('do not give aspirin') === 'deny' && first('do give aspirin') === 'give', first('do not give aspirin') + ' / ' + first('do give aspirin'));
  ok('AS does not retrieve the aortic stenosis note', ids('AS').length === 0, ids('AS').join(',') || '(none)');
  ok('aortic stenosis still finds that note', first('aortic stenosis') === 'aortic', ids('aortic stenosis').join(','));
}

head('two notes, and a threshold the index does not hold');
{
  const pair = (a, b) => {
    const built = R.step(R.job([], [a, b]), 0, () => 0);
    const stub = t => R.stubTerms(built, () => Object.keys(built.df).sort(), t);
    return q => R.search(built, q, { kind: 'r', limit: 8 }, stub);
  };
  const hf = pair(
    { id: 'hfref', title: '', tags: '', body: 'HFrEF follow-up.' },
    { id: 'fullhf', title: '', tags: '', body: 'Heart failure with reduced ejection fraction follow-up.' });
  const hfIds = q => hf(q).map(h => h.meta.id);
  ok('with only those two notes, HFrEF still returns the acronym note and the full-name note',
     hfIds('HFrEF').includes('hfref') && hfIds('HFrEF').includes('fullhf'), hfIds('HFrEF').join(',') || '(none)');
  ok('and the reduced full name still returns both',
     hfIds('heart failure with reduced ejection fraction').includes('hfref') && hfIds('heart failure with reduced ejection fraction').includes('fullhf'),
     hfIds('heart failure with reduced ejection fraction').join(',') || '(none)');
  const tavr = pair(
    { id: 'tavr', title: '', tags: '', body: 'TAVR follow-up.' },
    { id: 'fulltavr', title: '', tags: '', body: 'Transcatheter aortic valve replacement follow-up.' });
  const tavrIds = q => tavr(q).map(h => h.meta.id);
  ok('with only those two notes, TAVR still returns the acronym note and the full-name note',
     tavrIds('TAVR').includes('tavr') && tavrIds('TAVR').includes('fulltavr'), tavrIds('TAVR').join(',') || '(none)');
  ok('and the TAVR full name still returns both',
     tavrIds('transcatheter aortic valve replacement').includes('tavr') && tavrIds('transcatheter aortic valve replacement').includes('fulltavr'),
     tavrIds('transcatheter aortic valve replacement').join(',') || '(none)');
  const ffr = pair(
    { id: 'lo', title: '', tags: '', body: 'FFR < 0.85.' },
    { id: 'plain', title: '', tags: '', body: 'FFR.' });
  const ffrScore = (q, id) => { const h = ffr(q).find(x => x.meta.id === id); return h ? h.score : 0; };
  ok('FFR < 0.8 scores the 0.85 note below FFR < 0.85, because 0.8 is not completed to 0.85',
     ffrScore('FFR < 0.8', 'lo') > 0 && ffrScore('FFR < 0.8', 'lo') < ffrScore('FFR < 0.85', 'lo'),
     ffrScore('FFR < 0.8', 'lo').toFixed(2) + ' / ' + ffrScore('FFR < 0.85', 'lo').toFixed(2));
}

head('a long query that names an alias');
{
  const built = R.step(R.job([], [
    { id: 'asked', title: '', tags: '', body: 'Restenosis in the proximal segment.' },
    { id: 'other', title: '', tags: '', body: 'Percutaneous coronary intervention overview.' }]), 0, () => 0);
  const stub = t => R.stubTerms(built, () => Object.keys(built.df).sort(), t);
  const got = R.search(built, 'PCI restenosis segment', { kind: 'r', limit: 8 }, stub).map(h => h.meta.id);
  ok('the words the fellow typed outrank the alias\'s other spelling, which is still found', got[0] === 'asked' && got.includes('other'), got.join(',') || '(none)');
}

head('a query that names only the publication');
{
  const narrow = { id: 'narrow', title: 'Aortic stenosis', tags: '', body: 'Valve narrowing and the systolic jet.', source: 'Melrose monograph' };
  const leak = { id: 'leak', title: 'Aortic regurgitation', tags: '', body: 'Valve leakage and diastolic reversal.', source: 'Fairhaven handbook' };
  const orders = [[narrow, leak], [leak, narrow]];
  const found = (refs, q) => {
    const built = R.step(R.job([], refs), 0, () => 0);
    const stub = t => R.stubTerms(built, () => Object.keys(built.df).sort(), t);
    return R.search(built, q, { kind: 'r', limit: 8 }, stub).map(h => h.meta.id);
  };
  const only = (q, id) => orders.every(refs => {
    const hit = found(refs, q);
    return hit.length === 1 && hit[0] === id;
  });
  ok('Melrose monograph returns the stenosis note and not the regurgitation note, in both library orders',
     only('Melrose monograph', 'narrow'), orders.map(refs => found(refs, 'Melrose monograph').join(',') || '(none)').join(' | '));
  ok('Fairhaven handbook returns the regurgitation note and not the stenosis note, in both library orders',
     only('Fairhaven handbook', 'leak'), orders.map(refs => found(refs, 'Fairhaven handbook').join(',') || '(none)').join(' | '));
  ok('a body query still returns the stenosis note when the publication name is absent from the query',
     orders.every(refs => found(refs, 'aortic stenosis systolic jet')[0] === 'narrow' && !found(refs, 'aortic stenosis systolic jet').includes('leak')),
     orders.map(refs => found(refs, 'aortic stenosis systolic jet').join(',') || '(none)').join(' | '));
  const shared = [
    { ...narrow, source: 'Seed' },
    { ...leak, source: 'Seed' }
  ];
  ok('when both notes share the source Seed, the systolic-jet query still returns the stenosis note and not the regurgitation note',
     [shared, shared.slice().reverse()].every(refs => {
       const hit = found(refs, 'systolic jet');
       return hit[0] === 'narrow' && !hit.includes('leak');
     }),
     [shared, shared.slice().reverse()].map(refs => found(refs, 'systolic jet').join(',') || '(none)').join(' | '));
}

head('a query that names one bundle branch block');
{
  const left = { id: 'left', title: 'Left bundle branch block', tags: '', body: 'Delayed activation on the left.' };
  const right = { id: 'right', title: 'Right bundle branch block', tags: '', body: 'Delayed activation on the right.' };
  const both = { id: 'bothsides', title: 'Bundle branch block', tags: '', body: 'LBBB and RBBB delay activation on different sides.' };
  const orders = [[left, right], [right, left]];
  const found = (refs, q) => {
    const built = R.step(R.job([], refs), 0, () => 0);
    const stub = t => R.stubTerms(built, () => Object.keys(built.df).sort(), t);
    return R.search(built, q, { kind: 'r', limit: 8 }, stub).map(h => h.meta.id);
  };
  const only = (q, id) => orders.every(refs => {
    const hit = found(refs, q);
    return hit.length === 1 && hit[0] === id;
  });
  ok('LBBB returns the left note and not the right note, in both library orders',
     only('LBBB', 'left'), orders.map(refs => found(refs, 'LBBB').join(',') || '(none)').join(' | '));
  ok('RBBB returns the right note and not the left note, in both library orders',
     only('RBBB', 'right'), orders.map(refs => found(refs, 'RBBB').join(',') || '(none)').join(' | '));
  ok('the left full name returns the left note and not the right note, in both library orders',
     only('left bundle branch block', 'left'), orders.map(refs => found(refs, 'left bundle branch block').join(',') || '(none)').join(' | '));
  ok('the right full name returns the right note and not the left note, in both library orders',
     only('right bundle branch block', 'right'), orders.map(refs => found(refs, 'right bundle branch block').join(',') || '(none)').join(' | '));
  ok('a note that names both LBBB and RBBB is still found by LBBB',
     [[left, right, both], [both, right, left]].every(refs => found(refs, 'LBBB').includes('bothsides') && !found(refs, 'LBBB').includes('right')),
     [[left, right, both], [both, right, left]].map(refs => found(refs, 'LBBB').join(',') || '(none)').join(' | '));
  ok('bundle branch block, naming neither side, still returns both notes, in both library orders',
     orders.every(refs => {
       const hit = found(refs, 'bundle branch block');
       return hit.includes('left') && hit.includes('right');
     }),
     orders.map(refs => found(refs, 'bundle branch block').join(',') || '(none)').join(' | '));
}

head('other words for the same thing');
{
  const said = s => tokens(s).filter(t => t.startsWith('~same~')).sort().join();
  const same = (id, list) => ok(id + ' by each of its names', list.every(s => said(s) === '~same~' + id), J(list.filter(s => said(s) !== '~same~' + id).map(s => [s, said(s)])));
  same('aortic-leak', ['leaky aortic valve', 'a leaking aortic valve', 'aortic regurgitation', 'aortic insufficiency', 'aortic valve leakage', 'Aortic-valve regurgitation']);
  same('aortic-narrow', ['tight aortic valve', 'narrowed aortic valve', 'aortic stenosis', 'aortic valve stenosis', 'narrowing of the aortic valve']);
  same('mitral-leak', ['leaky mitral valve', 'mitral regurgitation']);
  same('pulmonary-narrow', ['pulmonic stenosis', 'pulmonary valve stenosis', 'tight pulmonary valve']);
  same('anticoagulant', ['blood thinner', 'blood thinners', 'anticoagulants', 'on anticoagulation']);
  same('surgery', ['before surgery', 'a planned operation', 'surgical day']);
  ok('plain words are never an alias, which would keep every weak note that has them', ['leaky aortic valve', 'mitral stenosis', 'blood thinner', 'surgery'].every(s => !tokens(s).some(t => t.startsWith('~alias~'))));
  const none = ['aortic valve replacement', 'tight control of pressure in aortic valve disease', 'the leak stopped and the aortic valve was seen', 'aortic root', 'pulmonary insufficiency', 'antiplatelet therapy',
    'AS, MS, MR, PE and RA', 'thin blood films'];
  ok('words that only stand near each other name nothing', none.every(s => !said(s)), J(none.map(said)));
  ok('one valve is not another, and a leak is not a narrowing', new Set(['leaky aortic valve', 'leaky mitral valve', 'tight aortic valve', 'tight mitral valve'].map(said)).size === 4);
  // Both can be true of one valve, so naming one must not drop a note about the other as STEMI drops NSTEMI.
  const tf = Object.fromEntries(tokens('aortic regurgitation').map(t => [t, 1]));
  ok('a note about the leak is kept for a question about the narrowing', M.conflicts(tokens('tight aortic valve'), tf) === false);
}

head('doses');
{
  const dose = s => tokens(s).filter(t => t.startsWith('~dose~'));
  ok('a dose keeps its number and unit, spaced, closed up or hyphened', ['zetamine 5 mg', '5mg zetamine', 'a 5-mg tablet'].every(s => J(dose(s)) === J(['~dose~5mg'])), J(['zetamine 5 mg', '5mg zetamine', 'a 5-mg tablet'].map(dose)));
  ok('5, 50, 0.5 and 5.5 mg are four doses, and .5 is 0.5', J(['5 mg', '50 mg', '0.5 mg', '5.5 mg', '.5 mg'].map(s => dose(s)[0])) === J(['~dose~5mg', '~dose~50mg', '~dose~0.5mg', '~dose~5.5mg', '~dose~0.5mg']), J(['5 mg', '50 mg', '0.5 mg', '5.5 mg', '.5 mg'].map(dose)));
  ok('mg is not mcg, g or mL, and each way to write mcg is one', J(['5 mcg', '5 µg', '5 μg', '5 ug', '5 micrograms'].map(s => dose(s)[0])) === J(Array(5).fill('~dose~5mcg')) && J(['5 g', '5 mL', '5 milligrams'].map(s => dose(s)[0])) === J(['~dose~5g', '~dose~5ml', '~dose~5mg']), J(['5 mcg', '5 µg', '5 μg', '5 ug', '5 micrograms', '5 g', '5 mL', '5 milligrams'].map(dose)));
  ok('5 mg/kg and 5 mg/dL are not 5 mg, and per kg is /kg', J(['5 mg/kg', '5 mg per kg', '5 mg/dL', '5 mg/kg/min', '5 mg/day'].map(s => dose(s)[0])) === J(['~dose~5mg/kg', '~dose~5mg/kg', '~dose~5mg/dl', '~dose~5mg/kg/min', '~dose~5mg']), J(['5 mg/kg', '5 mg per kg', '5 mg/dL', '5 mg/kg/min', '5 mg/day'].map(dose)));
  const spelled = { '5 mg per kilogram': '5mg/kg', '5 mg per deciliter': '5mg/dl', '5 mg per decilitre': '5mg/dl', '5 mg per millilitre': '5mg/ml', '5 mg per litre': '5mg/l', '5 mcg per kilogram per minute': '5mcg/kg/min', '5 mg per hour': '5mg/h', '5 mg per square metre': '5mg/m2' };
  ok('what a dose is per is the same written out', Object.keys(spelled).every(s => J(dose(s)) === J(['~dose~' + spelled[s]])), J(Object.keys(spelled).map(dose)));
  const strength = { '5 mg/5 mL': '5mg/5ml', '5 mg per 5 mL': '5mg/5ml', '5 mg/12 h': '5mg/12h', '5 mg/24 h': '5mg', '5 mg/day': '5mg' };
  ok('a strength or a rate is not a dose of that many mg, and 24 hours are a day', Object.keys(strength).every(s => J(dose(s)) === J(['~dose~' + strength[s]])), J(Object.keys(strength).map(dose)));
  const large = { '5 mg/1000 mL': '5mg/1000ml', '5 mg/1,000 mL': '5mg/1000ml', '5 mg/2.5 mL': '5mg/2.5ml', '5 mg/1 mL': '5mg/ml' };
  ok('a strength keeps a large or a decimal volume, and per 1 mL is per mL', Object.keys(large).every(s => J(dose(s)) === J(['~dose~' + large[s]])), J(Object.keys(large).map(dose)));
  ok('a bare U is a unit, not an IU, and the U of U.S. is no unit', J(['5 U', '50 U', '5 U/kg', '5 units', '5 U.S. sites'].map(s => dose(s).join())) === J(['~dose~5units', '~dose~50units', '~dose~5units/kg', '~dose~5units', '']), J(['5 U', '50 U', '5 U/kg', '5 units', '5 U.S. sites'].map(dose)));
  const limits = ['less than 5 mg', 'more than 5 mg', 'at least 5 mg', 'At most 5 mg', 'up to 5 mg', 'exceeding 5 mg', 'above 5 mg', '5 mg or more', '5 mg/kg or less'];
  ok('a limit written out is not a dose', limits.every(s => !dose(s).length), J(limits.map(dose)));
  ok('a dose near such words is still one', J(['give 5 mg at least twice', '5 mg over 10 minutes', '5 mg or 10 mg', 'handover 5 mg'].map(s => dose(s).join())) === J(['~dose~5mg', '~dose~5mg', '~dose~5mg,~dose~10mg', '~dose~5mg']), J(['give 5 mg at least twice', '5 mg over 10 minutes', '5 mg or 10 mg', 'handover 5 mg'].map(dose)));
  ok('international units are not another unit, by either name', J(['5 IU', '5 international units', '5 units'].map(s => dose(s).join())) === J(['~dose~5iu', '~dose~5iu', '~dose~5units']), J(['5 IU', '5 international units', '5 units'].map(dose)));
  ok('both ends of a range are doses, and thousands are one number', J(dose('5-10 mg')) === J(['~dose~5mg', '~dose~10mg']) && J(dose('5 to 10 mg')) === J(['~dose~5mg', '~dose~10mg']) && J(dose('5,000 units')) === J(['~dose~5000units']), J([dose('5-10 mg'), dose('5 to 10 mg'), dose('5,000 units')]));
  ok('a number with no unit, a word that begins like one, and a limit are not doses', ['5 members', 'type 5 mgmt', 'T5 mg', '≥ 5 mg', '< 5 mg', 'NYHA 3'].every(s => !dose(s).length), J(['5 members', 'type 5 mgmt', 'T5 mg', '≥ 5 mg', '< 5 mg', 'NYHA 3'].map(dose)));
  const five = { id: 'five', title: 'Zetamine, ordinary members', body: 'The fictional clinic starts zetamine at 5 mg at night.' };
  const fifty = { id: 'fifty', title: 'Zetamine, resistant members', body: 'The fictional clinic starts zetamine at 50 mg at night.' };
  const both = [[five, fifty], [fifty, five]];
  const found = (refs, q) => { const j = R.job([], refs), idx = R.step(j, 0); const v = Object.keys(idx.df).sort(); return R.search(idx, q, { kind: 'r' }, t => R.stubTerms(idx, () => v, t)).map(h => h.meta.id); };
  ok('the note with the dose asked for comes first, and the other is still found, in both library orders',
     both.every(refs => J(found(refs, 'zetamine 5 mg')) === J(['five', 'fifty']) && J(found(refs, 'zetamine 50 mg')) === J(['fifty', 'five'])),
     both.map(refs => found(refs, 'zetamine 5 mg') + ' ' + found(refs, 'zetamine 50 mg')).join(' | '));
  ok('a dose no note holds changes nothing: both are found', both.every(refs => found(refs, 'zetamine 500 mg').length === 2), both.map(refs => found(refs, 'zetamine 500 mg').join()).join(' | '));
}

head('the page and the ranker');
{
  const page = blankComments(fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8'));
  const terms = page.indexOf('@@SLOT[src:src/core/terms.js]@@');
  const med = page.indexOf('@@SLOT[src:src/core/medicalterms.js]@@');
  const tok = page.indexOf('function tok(s){ return Terms.tok(s); }');
  ok('the module is written into the page once, after Terms and after tok()',
     med >= 0 && page.split('@@SLOT[src:src/core/medicalterms.js]@@').length === 2 && terms >= 0 && med > terms && tok > terms && med > tok,
     'terms ' + terms + ', tok ' + tok + ', medical ' + med);
  const src = blankComments(fs.readFileSync(path.join(ROOT, 'src', 'core', 'ranker.js'), 'utf8'));
  ok('the ranker asks MedicalTerms for tokens and a sibling conflict',
     src.includes('root.MedicalTerms.tokens') && src.includes('root.MedicalTerms.conflicts'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
