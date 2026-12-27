#!/usr/bin/env node
/**
 * The search index and its ranking, src/core/ranker.js, on documents written here (roadmap E1).
 *
 *   node tests/verify-ranker-pure.js
 *
 * What the Search screen finds and what Apex is handed from the notes are ranked by this module. It left
 * app/systole.html whole; tests/verify-phrase-pure.js and verify-indexwarm-pure.js still run it as the page includes it.
 * This suite holds its rules one at a time on a small library: the index it builds, and the same index built a slice at
 * a time; BM25's rarer word counting for more; the fellow's notes boosted over long commentaries; a kind, an exclusion
 * and a limit honoured; the weak tail cut; a stub standing for the words it begins, and a short or known word never one;
 * the query's words in order credited. Notes-only find ranks a notes-only index, so bank commentary cannot
 * change which notes survive. And that the page keeps each old name as one line into the module.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');   // scans of this repository's own source read it through this (REVIEW-2026-12-14 finding 15)

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const ROOT = path.join(__dirname, '..');
const ctx = {};
vm.createContext(ctx);
for (const f of ['src/core/terms.js', 'src/core/medicalterms.js', 'src/core/ranker.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx);
const R = ctx.Ranker;

/* A question as the bank holds it: stem, four options, the key, the commentary. */
const Q = (id, s, ex, ch = 'Valves') => ({ id, ch, n: 1, s, ci: 0, ex, o: [{ t: 'one' }, { t: 'two' }, { t: 'three' }, { t: 'four' }] });
const FILL = ' ' + 'lorem ipsum dolor sit amet consectetur adipiscing elit sed tempor incididunt labore magna aliqua '.repeat(12);
const QS = [
  Q('q1', 'A murmur of aortic stenosis radiates to the carotids.', 'The commentary on aortic stenosis.' + FILL),
  Q('q2', 'Mitral regurgitation and the v wave.', 'The commentary on mitral regurgitation.' + FILL),
  Q('q3', 'Pericardial tamponade and pulsus paradoxus.', 'Pulsus paradoxus is the inspiratory fall.' + FILL, 'Pericardium'),
  Q('q4', 'Aortic regurgitation widens the pulse pressure.', 'The commentary on aortic regurgitation.' + FILL),
];
const REFS = [
  { id: 'r1', title: 'Aortic stenosis', tags: 'valves', body: 'Aortic stenosis: a crescendo murmur, a slow rising pulse.' },
  { id: 'r2', title: 'Constriction', tags: 'pericardium', body: 'Constriction against tamponade, and the pericardial knock.' },
  /* The same two words, once each: r3 holds them as the phrase and is the longer; r4 scatters them and is shorter, so BM25
     alone ranks r4 first and only the phrase credit can put r3 above it. */
  { id: 'r3', title: 'Clinic', tags: 'hf', body: 'Heart failure clinic, twice weekly.' },
  { id: 'r4', title: 'Ward', tags: 'hf', body: 'Failure of the heart.' },
];
const whole = (qs = QS, refs = REFS) => R.step(R.job(qs, refs), 0, () => 0);
const IDX = whole();
let vocab = null;
const stubs = t => R.stubTerms(IDX, () => vocab || (vocab = Object.keys(IDX.df).sort()), t);
const search = (q, o) => R.search(IDX, q, o, stubs);
const ids = hits => hits.map(h => h.meta.id).join(' ');

head('the index');
{
  ok('every question and note is a document, keyed by kind and id, with its metadata',
     IDX.N === 8 && IDX.docs.map(d => d.key).join(' ') === 'q:q1 q:q2 q:q3 q:q4 r:r1 r:r2 r:r3 r:r4'
     && IDX.docs[0].meta.kind === 'q' && IDX.docs[0].meta.ch === 'Valves' && IDX.docs[4].meta.title === 'Aortic stenosis', IDX.docs.map(d => d.key).join(' '));
  const t = ctx.Terms.tok('stenosis')[0];
  ok('a term\'s document frequency, and its postings, the documents that hold it', IDX.df[t] === 2 && JSON.stringify(IDX.post[t]) === '[0,4]',
     `df ${IDX.df[t]}, postings ${JSON.stringify(IDX.post[t])}`);
  const pair = ctx.Terms.tok('aortic stenosis').join('\u0001');
  ok('adjacent pairs are counted by document, presence not repetition', IDX.bgdf[pair] === 2 && IDX.docs[4].bg[pair] === 1, `bgdf ${IDX.bgdf[pair]}`);
  ok('a document of no words is not one', whole([], [{ id: 'x', title: '', body: 'the of and' }]).N === 0);
  /* A clock that moves one millisecond each time it is read: the job stops at the deadline and is resumed where it stood. */
  let clock = 0;
  const job = R.job(QS, REFS);
  const first = R.step(job, 3, () => clock++);
  const stoppedAt = job.i;
  let idx = first;
  while (!idx) { clock = 0; idx = R.step(job, 3, () => clock++); }
  ok('built a slice at a time, it stops at its deadline, resumes where it stood, and ends as the index built at once',
     first === null && stoppedAt > 0 && stoppedAt < 8 && JSON.stringify(idx) === JSON.stringify(IDX), `stopped after ${stoppedAt} of 8`);
}

head('BM25 and the boosts');
{
  /* A word no document holds is the case the weak-tail cut cannot hide: with nothing scored, a document of score 0 would be kept. */
  ok('a document holding the words ranks, one without them does not', ids(search('tamponade', { kind: 'q' })) === 'q3' && ids(search('tamponade', { kind: 'r' })) === 'r2'
     && search('quokka wombat').length === 0,
     `${ids(search('tamponade', { kind: 'q' }))} / ${ids(search('tamponade', { kind: 'r' }))}`);
  const note = search('aortic stenosis', { kind: 'r' })[0], qn = search('aortic stenosis', { kind: 'q' })[0];
  /* The boost on its own: a commentary that says the words five times outscores a note that says them once, on BM25 alone.
     The note holds them out of order, so the phrase credit is no part of its score. */
  const loud = whole([Q('qx', 'Aortic stenosis.', 'Aortic stenosis, aortic stenosis, aortic stenosis, aortic stenosis.')], [{ id: 'rx', title: 'Valves', tags: '', body: 'Stenosis of the valve, briefly: aortic, among the lesions seen in clinic this week.' }]);
  const lq = R.search(loud, 'aortic stenosis', { kind: 'q' }, () => null)[0], ln = R.search(loud, 'aortic stenosis', { kind: 'r' }, () => null)[0];
  ok('the fellow\'s own note scores above a commentary that holds the same words more often: the notes\' boost',
     note.meta.id === 'r1' && qn.meta.id === 'q1' && ln.score > lq.score, `note ${ln.score.toFixed(1)}, commentary ${lq.score.toFixed(1)}`);
  const both = search('aortic stenosis');
  ok('ranked together, the boosted note leaves the question under the weak-tail cut: why a questions-only search asks for kind q',
     ids(both) === 'r1' && qn.score < note.score * 0.32, ids(both));
  const many = search('aortic regurgitation', { limit: 20, kind: 'q' });
  ok('scores fall in order, best first', many.length > 1 && many.every((h, i) => i === 0 || h.score <= many[i - 1].score), many.map(h => h.score.toFixed(1)).join(' '));
  /* One match each, of a word in one document (carotids) and of a word in three (commentary): rarity is what separates them. */
  const rare = search('carotids', { kind: 'q' })[0], common = search('commentary', { kind: 'q' }).find(h => h.meta.id === 'q2');
  ok('a rarer word counts for more: one match of a word in one document outscores one match of a word in three', rare.score > common.score * 1.5,
     `${rare.score.toFixed(2)} against ${common.score.toFixed(2)}`);
  const ordered = search('heart failure', { kind: 'r' });
  ok('the query\'s words in its order: the note holding the phrase ranks above one with the words scattered', ids(ordered).startsWith('r3'), ids(ordered));
}

head('kind, exclude, limit and the weak tail');
{
  const qOnly = search('aortic stenosis', { kind: 'q' });
  ok('kind q ranks questions alone, so a note that holds the words cannot cut them', qOnly.length >= 1 && qOnly.every(h => h.meta.kind === 'q') && qOnly[0].meta.id === 'q1', ids(qOnly));
  ok('exclude leaves that question out', !search('aortic', { exclude: 'q1', limit: 20, kind: 'q' }).some(h => h.meta.id === 'q1') && search('aortic', { limit: 20, kind: 'q' }).some(h => h.meta.id === 'q1'));
  ok('limit holds the count', search('aortic', { limit: 1, kind: 'q' }).length === 1 && search('aortic', { limit: 20, kind: 'q' }).length > 1);
  ok('the defaults are the page\'s: no options is five at most, and a limit set to null is none', search('the commentary on', undefined).length <= 5 && search('aortic', { limit: null }).length === 0);
  const all = R.search(IDX, 'aortic regurgitation murmur', { limit: 20 }, stubs);
  ok('the weak tail is cut: nothing under 32% of the best score is kept', all.every(h => h.score >= all[0].score * 0.32), all.map(h => h.score.toFixed(1)).join(' '));
  ok('an empty query, or one of stopwords only, finds nothing', search('').length === 0 && search('the and of').length === 0);
}

head('stubs: a word not yet finished');
{
  const t = ctx.Terms.tok('pericardial')[0];
  const stub = t.slice(0, 6);
  ok('a token the index does not know, of four letters or more, stands for every term it begins', JSON.stringify(stubs(stub)) === JSON.stringify(Object.keys(IDX.df).sort().filter(x => x.startsWith(stub))) && stubs(stub).length >= 1,
     `${stub} → ${JSON.stringify(stubs(stub))}`);
  ok('a word the index knows is never a stub, nor a token shorter than PREFIX_MIN', stubs(ctx.Terms.tok('aortic')[0]) === null && stubs('aor') === null && R.PREFIX_MIN === 4);
  ok('a stub nothing begins stands for nothing', stubs('zzzzz') === null);
  const score = q => { const h = search(q, { limit: 20 }).find(x => x.meta.id === 'r2'); return h ? h.score : 0; };
  ok('typed three times, as a grounded search repeats it, a stub weighs what it weighs once', score(stub) > 0 && score([stub, stub, stub].join(' ')) === score(stub), `${score(stub)} / ${score([stub, stub, stub].join(' '))}`);
  ok('a typed stub finds what the finished word finds', ids(search(stub)) === ids(search('pericardial')), `${ids(search(stub))} / ${ids(search('pericardial'))}`);
}

head('the page keeps the names');
{
  const page = blankComments(fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8'));
  const lines = [
    'function stubTerms(t){ return Ranker.stubTerms(IDX,()=>VOCAB||(VOCAB=Object.keys(IDX.df).sort()),t); }',
    'function indexJob(){ return Ranker.job(POOL,REF.slice()); }',
    'function indexAdd(job,key,text,meta){ return Ranker.add(job,key,text,meta); }',
    'function indexStep(job,until){ return Ranker.indexStep(job,until,INDEX_ENV); }',
    'function buildIndex(){ return Ranker.build(INDEX_ENV); }',
    'function warmIndex(){ return Ranker.warm(INDEX_ENV); }',
    'function invalidateIndex(){ return Ranker.invalidate(INDEX_ENV); }',
    'function search(query,opts){ return Ranker.find(query,opts,INDEX_ENV); }',
  ];
  const missing = lines.filter(l => page.split(l).length !== 2);
  ok('the page\'s stubTerms, indexJob, indexAdd, indexStep, buildIndex, warmIndex, invalidateIndex and search are each one line into the module',
     missing.length === 0, missing.map(l => l.slice(0, 40)).join(' | ') || 'all eight');
  /* REF's initializer reaches invalidateIndex() at load (refSeedApply, when the seed adds or changes a note), so the slot, the
     state and INDEX_ENV stand above it (E1 part 7n); the module reads Terms only when it is called. */
  const slot = page.indexOf('@@SLOT[src:src/core/ranker.js]@@'), env = page.indexOf('const INDEX_ENV='), ref = page.indexOf('let REF = refSeedApply(');
  const idx = ['let IDX=null;', 'let VOCAB=null;', 'let IDXJOB=null;', 'let IDXWARM=null;'].map(d => page.indexOf(d));
  ok('and the module is slotted once, with the index\'s state and INDEX_ENV, above REF\'s initializer and the first line that calls it',
     page.split('@@SLOT[src:src/core/ranker.js]@@').length === 2 && slot >= 0 && idx.every(i => i > slot && i < env) && env > slot && ref > env &&
     ref < page.indexOf(lines[0]), `slot ${slot}, state ${idx}, env ${env}, REF ${ref}`);
  const src = blankComments(fs.readFileSync(path.join(ROOT, 'src', 'core', 'ranker.js'), 'utf8'));
  ok('the module reads Terms only inside a function, never as it loads', !/^[^\s/*].*\bTerms\.(?!tok\(s\))/m.test(src) && /^const tok = s => root\.Terms\.tok\(s\);$/m.test(src));
}

head('the page\'s index over INDEX_ENV (E1 part 7n): build, warm, invalidate and find, as the page wrote them');
{
  /* A stub env: the page's state as plain fields, its names as recording arrows; a job of three documents. */
  const R = ctx.Ranker; let clock = 0; ctx.performance = { now: () => clock++ };   // the page's clock, a millisecond a look
  const mk = () => {
    const calls = [], queue = [];
    const env = { IDX: null, VOCAB: 'v', IDXJOB: null, IDXWARM: null, pearlCache: 'p', INDEX_SLICE_MS: 8,
      indexJob: () => { calls.push('job'); const j = R.job([], []); R.add(j, 'r:a', 'mitral valve', { id: 'a' }); R.add(j, 'r:b', 'aortic valve', { id: 'b' }); return j; },
      indexStep: (j, u) => { calls.push('step ' + u); return R.indexStep(j, u, env); }, buildIndex: () => { calls.push('build'); return R.build(env); },
      indexYield: f => { calls.push('yield'); queue.push(f); }, stubTerms: t => R.stubTerms(env.IDX, () => Object.keys(env.IDX.df).sort(), t) };
    return { env, calls, queue };
  };
  const a = mk();
  const built = R.build(a.env);
  ok('build: a new job, stepped to the end at once (until 0), the index set through the env and returned', built && built === a.env.IDX && a.env.IDXJOB === null && JSON.stringify(a.calls) === JSON.stringify(['job', 'step 0']), JSON.stringify(a.calls));
  const h = mk(), half = h.env.indexJob(); h.calls.length = 0; h.env.IDXJOB = half;
  const hb = R.build(h.env);
  ok('and with a job half built, build finishes that one, makes none, and lets it go', hb && hb.docs.length === 2 && h.env.IDXJOB === null && JSON.stringify(h.calls) === JSON.stringify(['step 0']),
     JSON.stringify(h.calls) + ' job ' + (h.env.IDXJOB === null ? 'gone' : 'still held'));
  const hits = R.find('mitral', { limit: 5 }, a.env);
  ok('find: over the index there is, not built again, ranked by search()', hits.length === 1 && hits[0].meta.id === 'a' && !a.calls.includes('build'), JSON.stringify(hits.map(h => h.meta.id)));
  const b = mk();
  let bh; try { bh = R.find('aortic', {}, b.env); } catch (err) { bh = []; b.calls.push('THREW ' + err.message); }
  ok('find with no index builds it first, through the page\'s buildIndex', b.calls[0] === 'build' && bh.length === 1 && bh[0].meta.id === 'b', JSON.stringify(b.calls));
  R.invalidate(b.env);
  ok('invalidate: the index, its vocabulary, the job and the pearl\'s cache all thrown away', b.env.IDX === null && b.env.VOCAB === null && b.env.IDXJOB === null && b.env.pearlCache === null,
     JSON.stringify([b.env.IDX, b.env.VOCAB, b.env.IDXJOB, b.env.pearlCache]));
  /* Grounded Apex asks find() for notes alone. Bank documents must not enter
     that ranking's document frequencies, average length or prefix vocabulary. */
  const notes = [{ id: 'a', title: 'Alpha', tags: '', body: 'alpha' }, { id: 'b', title: 'Beta', tags: '', body: 'beta' }];
  const bankOf = ex => Array.from({ length: 60 }, (_, i) => Q('bank-' + i, 'synthetic', ex));
  const ranked = [];
  for (const ex of ['alpha', 'beta']) {
    const env = { IDX: null, VOCAB: null, IDXJOB: null, IDXWARM: null, pearlCache: null, INDEX_SLICE_MS: 8,
      indexJob: () => R.job(bankOf(ex), notes),
      indexStep: (j, u) => R.indexStep(j, u, env), buildIndex: () => R.build(env),
      indexYield: () => {}, stubTerms: t => R.stubTerms(env.IDX, () => env.VOCAB || (env.VOCAB = Object.keys(env.IDX.df).sort()), t) };
    const hits = R.find(('alpha beta ').repeat(3), { kind: 'r', limit: 6 }, env);
    ranked.push(hits.map(h => h.meta.id).join());
  }
  ok('notes-only find ranks the same notes whichever commentary the bank holds', ranked[0] === 'a,b' && ranked[1] === 'a,b', ranked.join(' / '));
  const c = mk();
  R.warm(c.env); R.warm(c.env);
  ok('warm: one job made and marked, one slice queued, however many ask', c.env.IDXJOB && c.env.IDXWARM === c.env.IDXJOB && c.queue.length === 1 && c.calls.filter(x => x === 'job').length === 1, JSON.stringify(c.calls));
  while (c.queue.length) c.queue.shift()();
  ok('and its slices, run, leave the index whole and the job and the mark cleared', c.env.IDX && c.env.IDX.docs.length === 2 && c.env.IDXJOB === null && c.env.IDXWARM === null);
  const d = mk(); d.env.IDX = { df: {}, docs: [] };
  R.warm(d.env);
  ok('and with an index there, warm does nothing', d.calls.length === 0 && d.queue.length === 0, JSON.stringify(d.calls));
  const page = blankComments(fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8'));
  const envText = (page.match(/const INDEX_ENV=\{[\s\S]*?\};/) || [''])[0];
  const want = ['get IDX(){ return IDX; }', 'set IDX(v){ IDX=v; }', 'set VOCAB(v){ VOCAB=v; }', 'get IDXJOB(){ return IDXJOB; }', 'set IDXJOB(v){ IDXJOB=v; }',
    'get IDXWARM(){ return IDXWARM; }', 'set IDXWARM(v){ IDXWARM=v; }', 'set pearlCache(v){ pearlCache=v; }', 'get INDEX_SLICE_MS(){ return INDEX_SLICE_MS; }',
    'indexJob:()=>indexJob()', 'indexStep:(j,u)=>indexStep(j,u)', 'buildIndex:()=>buildIndex()', 'indexYield:f=>indexYield(f)', 'stubTerms:t=>stubTerms(t)'];
  const lacks = want.filter(w => !envText.includes(w));
  ok('INDEX_ENV lends the page\'s state by getter and setter and an arrow into each page name called', envText && lacks.length === 0, lacks.join(' | '));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
