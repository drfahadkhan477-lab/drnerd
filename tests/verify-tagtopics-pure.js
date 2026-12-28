#!/usr/bin/env node
/*
 * The topics worked out for a bank on its owner's machine (scripts/tag-topics.js), and the build's use of them.
 *
 *   node tests/verify-tagtopics-pure.js
 *
 * Pure Node, on an invented bank in a temporary folder. Held here: what is sure, what is asked and what is left alone; that what
 * the owner said is never changed by a second run; that nothing of a question is in the file or in any line printed; and that
 * the build puts on the questions only what is sure or said, only from beside its own source, and only for that bank.
 */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const T = require('../scripts/tag-topics.js'), A = require('../scripts/assemble-app.js'), { EchoStudy } = require('../src/core/echostudy.js');
let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => { cond ? passed++ : failed++; console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : '')); };
const head = t => console.log('\n── ' + t + ' ──');
const J = JSON.stringify;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tagtopics-'));
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
/* Every invented question carries this word in its stem, its options and its commentary. */
const WORD = 'zyxquill', q = (id, s, o, ci, ex, more) => Object.assign({ id, ch: 'Invented', s: `${s} ${WORD}`, o: o.map((t, i) => ({ l: 'ABCDE'[i], t: `${t} ${WORD}` })), ci, ex: `${ex} ${WORD}` }, more);
const say = r => r ? r.state + ':' + r.hearts.join(',') : 'none';

head('what a question is about');
{
  const is = (label, want, ...a) => { const got = say(T.suggest(q('X', ...a))); ok(label, got === want, got); };
  is('a keyed option that names one heart is sure', 'sure:ms', 'An invented patient.', ['Mitral stenosis', 'Aortic stenosis', 'Anaemia'], 0, 'Invented.');
  is('it is the keyed option that is read, not another that names a heart', 'sure:as', 'An invented patient.', ['Mitral stenosis', 'Aortic stenosis', 'Anaemia'], 1, 'Invented.');
  is('a longer name is not also the shorter one inside it', 'sure:lflg', 'An invented patient.', ['Low-flow, low-gradient aortic stenosis', 'Anaemia'], 0, 'Invented.');
  is('secondary regurgitation is not primary', 'sure:fmr', 'An invented patient.', ['Secondary mitral regurgitation', 'Anaemia'], 0, 'Invented.');
  is('a stem that names one, with commentary about it most, is sure', 'sure:hcm', 'A patient with hypertrophic cardiomyopathy.', ['Drug one', 'Drug two'], 0, 'In hypertrophic cardiomyopathy, unlike amyloidosis, invented.');
  is('a stem that names one the commentary does not speak of is asked', 'ask:hcm', 'A patient with hypertrophic cardiomyopathy.', ['Drug one', 'Drug two'], 0, 'Invented.');
  is('a stem that names two is asked', 'ask:as,mr', 'A patient with aortic stenosis and mitral regurgitation.', ['Drug one', 'Drug two'], 0, 'Aortic stenosis.');
  is('two in the keyed option are asked', 'ask:as,ms', 'An invented patient.', ['Aortic stenosis and mitral stenosis', 'Anaemia'], 0, 'Invented.');
  is('one only among the wrong options is left alone', 'none', 'An invented patient.', ['Anaemia', 'Mitral stenosis'], 0, 'Invented.');
  is('one said not to be there is left alone', 'none', 'There is no evidence of aortic stenosis.', ['Drug one', 'Drug two'], 0, 'Invented.');
  is('a vessel that constricts is not a pericardium', 'none', 'There is constriction of a coronary artery.', ['Drug one', 'Drug two'], 0, 'Constriction. Constriction.');
}

head('the file, and what is printed');
const bank = [
  q('INV_1', 'An invented patient.', ['Mitral stenosis', 'Anaemia'], 0, 'Invented.'),
  q('INV_2', 'A patient with aortic stenosis and mitral regurgitation.', ['Drug one', 'Drug two'], 0, 'Invented.'),
  q('INV_3', 'An invented patient.', ['Drug one', 'Drug two'], 0, 'Invented.'),
  q('INV_4', 'An invented patient.', ['Cardiac tamponade', 'Anaemia'], 0, 'Invented.'),
  q('INV_5', 'An invented patient.', ['Cardiac amyloidosis', 'Anaemia'], 0, 'Invented.', { topics: ['Mitral stenosis'] }),
];
const folder = path.join(dir, 'bank'), file = path.join(folder, 'topics.json');
fs.mkdirSync(folder);
fs.writeFileSync(path.join(folder, 'manifest.json'), J({ schemaVersion: 1, bank: { id: 'invented', name: 'Invented' }, chapters: ['Invented'], questionCount: bank.length, contentVersion: 'x1' }));
fs.writeFileSync(path.join(folder, 'questions.json'), J(bank));
let printed = '';
const cli = (...a) => { const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'tag-topics.js'), ...a], { encoding: 'utf8', env: Object.assign({}, process.env, { SYSTOLE_SRC: '' }) }); printed += r.stdout + r.stderr; return r; };
{
  const first = cli(folder), d = T.readFile(file);
  ok('it writes beside the bank what it found, by id', first.status === 0 && !!d && d.bank === 'invented' && J(Object.keys(d.topics)) === J(['INV_1', 'INV_2', 'INV_4', 'INV_5']) && d.topics.INV_2.state === 'ask', first.stderr.trim().split('\n')[0]);
  const on = ['--source', folder];
  const said = [cli('--yes', 'INV_2', ...on), cli('--no', 'INV_4', ...on), cli('--set', 'INV_3=hfpef', ...on)].map(r => r.status);
  const mine = T.readFile(file).topics; cli(folder); const after = T.readFile(file).topics;
  ok('yes, no and set are kept, and running it again changes none of them', J(said) === '[0,0,0]' && J(after) === J(mine) && mine.INV_2.state === 'yes' && mine.INV_4.state === 'no' && J(mine.INV_3) === J({ hearts: ['hfpef'], state: 'yes' }));
  const before = fs.readFileSync(file, 'utf8'), bad = [cli('--no', 'INV_1', 'NOSUCH_1', ...on), cli('--set', 'INV_1=nosuch', ...on), cli('--yes', ...on), cli('--maybe', ...on)].map(r => r.status);
  ok('an id that is not in the bank, a heart there is not, and an option it does not have are refused, and nothing is changed', J(bad) === '[1,1,1,1]' && fs.readFileSync(file, 'utf8') === before, J(bad));
  cli('--check', ...on);
  ok('nothing of a question is in the file, or in anything printed', printed.length > 400 && printed.includes('INV_2  as,mr  (Invented 2)') && !printed.includes(WORD) && !/invented patient|Drug one|Anaemia/.test(printed + before) && !before.includes(WORD));
}

head('the build');
(async () => {
  const read = await A.readBank(folder), was = J(read.questions);
  const built = (tag) => JSON.parse(A.producers({ bank: read, tag })('payload', 'ALL_Q')), topics = qs => J(qs.map(x => x.topics || null));
  ok('without the file the bank is as it was', topics(built(null)) === J([null, null, null, null, ['Mitral stenosis']]));
  let r; const tagged = built((qs, id) => { r = T.applyTopics(qs, id, T.fileFor(folder)); });
  ok('what is sure or said is put on the question, by the heart\'s name, and a topic the bank gives is kept', topics(tagged) === J([['Mitral stenosis'], ['Aortic stenosis', 'Mitral regurgitation'], ['Heart failure with preserved ejection fraction'], ['none'], ['Mitral stenosis']]) && r.used === 3, topics(tagged));
  ok('the app offers that heart, and none where you said no, in a chapter that would offer its own', EchoStudy.forQuestion(tagged[0]).hearts[0] === 'ms' && EchoStudy.forQuestion(Object.assign({}, tagged[3], { ch: 'Pericardial Disease' })) === null);
  ok('nothing else of a question is changed', J(tagged.map(x => Object.assign({}, x, { topics: 0 }))) === J(built(null).map(x => Object.assign({}, x, { topics: 0 }))) && J(read.questions) === was);
  const put = d => fs.writeFileSync(file, J(d)), some = () => bank.map(x => ({ id: x.id }));
  put({ version: 1, bank: 'invented', topics: { INV_2: { hearts: ['as'], state: 'ask' }, GONE_1: { hearts: ['as'], state: 'sure' } } });
  let qs = some(), n = T.applyTopics(qs, 'invented', file);
  ok('one waiting to be looked at is not used, and one that is gone is counted', qs.every(x => !x.topics) && n.waiting === 1 && n.gone === 1 && n.used === 0, J(n));
  put({ version: 1, bank: 'another', topics: { INV_1: { hearts: ['as'], state: 'sure' } } }); qs = some(); n = T.applyTopics(qs, 'invented', file);
  ok('a file made for another bank is not used, and the build says whose it is', qs.every(x => !x.topics) && n.other === 'another');
  const refused = [{ version: 1, bank: 'invented', topics: { INV_1: { hearts: ['nosuch'], state: 'sure' } } }, { version: 1, bank: 'invented', topics: { INV_1: { hearts: ['as'], state: 'perhaps' } } }, { topics: {} }].map(d => { put(d); try { T.applyTopics(some(), 'invented', file); return ''; } catch (e) { return e.message; } });
  ok('a file the build cannot use stops it, by id', refused.every(Boolean) && refused[0].includes('INV_1'), refused[0]);
  put({ version: 1, bank: 'invented', topics: { INV_1: { hearts: ['as'], state: 'sure' } } });
  ok('there is no file beside a source that has none', T.applyTopics(some(), 'invented', T.fileFor(path.join(dir, 'export.html'))) === null);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.log('  FAIL  the build ran  → ' + e.message); process.exit(1); });
