#!/usr/bin/env node
/**
 * What Apex is handed from the fellow's library with each question: src/core/apexcontext.js, over a page written here
 * (roadmap E1).
 *
 *   node tests/verify-apexcontext-pure.js
 *
 * Grounded mode teaches from the notes alone: they are searched alone, each goes in the fence with its title, source and
 * tags made safe, a long one is marked as an excerpt, as many as fit the budget are kept and the rest said to be cut off,
 * and when the notes hold nothing Apex is told to say so and not to answer from its own knowledge. Open mode lets the
 * fellow's own words lead the search (the stem only fills in a short question), leaves the open question out, puts their
 * own notes first when the search found none, and keeps notes and related questions to the context budget. And the page
 * keeps both names as one line each, beside an env that has every part the module asks for.
 *
 * The system prompt, moved from the page (roadmap E1): over the page's own SYSTEM and GROUNDED, built from its own lines, the
 * page's systemPrompt() gives the prompt alone in open mode and the prompt then the grounding rule in grounded mode, nothing
 * added and nothing reordered (the stable head prompt caching depends on, roadmap A2); and both strings are the ones the page
 * gave before the move, by their SHA-256 and length, for the ACCSAP bank's name. An edit to the prompt's text is meant to
 * change those two lines, on purpose, in the same change.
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
const MOD = fs.readFileSync(path.join(ROOT, 'src', 'core', 'apexcontext.js'), 'utf8');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(MOD, ctx);
const C = ctx.ApexContext;

const Q = { id: 'q1', ch: 'Valves', n: 2, s: 'A stem about aortic stenosis ' + 's'.repeat(400), ci: 1, o: [{ t: 'no' }, { t: 'the keyed answer' }], ex: 'Commentary ' + 'c'.repeat(1200) };
const Q2 = { id: 'q2', ch: 'Failure', n: 5, s: 'Another stem', ci: 0, o: [{ t: 'yes' }], ex: 'Short commentary' };
const NOTES = [
  { id: 'r1', title: 'Stenosis', source: 'my reading', tags: 'valves', body: 'Note one. ' + 'a'.repeat(5000) },
  { id: 'r2', title: 'Second', tags: '', body: 'Note two, short.' },
  { id: 'r3', title: 'Third', body: 'Note three, short.' },
];
const clip = (s, n) => { s = String(s || ''); return s.length <= n ? s : s.slice(0, n) + '…'; };

/* A page whose search answers from a list of hits per call, recording what it was asked. */
function page(over = {}) {
  const calls = [];
  let answers = over.answers || [[{ meta: { kind: 'r', id: 'r1' } }, { meta: { kind: 'r', id: 'r2' } }]];
  const env = Object.assign({
    search: (t, o) => { calls.push({ t, o }); return answers.length > 1 ? answers.shift() : answers[0]; },
    refs: () => NOTES, bank: () => [Q, Q2], fence: (l, h, b) => `[[${l}|${h}|${b}]]`, safe: t => 'S(' + t + ')', clip,
    tok: t => String(t).split(/\s+/).filter(Boolean), grounded: () => false, bankBy: () => 'ACC ', ctxBudget: () => 5200,
  }, over.env || {});
  return { env, calls };
}

head('grounded: comparing named sources');
{
  // Fix the incoming order to isolate label selection from BM25 scores.
  const refs=['Catalogue','Atlas','Birch 2024','  ATLAS   2020 ','Birch 2024','Guidelines'].map((source,i)=>
    ({id:'s'+i,title:'Manual',source,body:'Statement '+i}));
  const compare=(query,n=2,budget=15600,rows=refs,q=null)=>{
    const p=page({answers:[rows.map(r=>({meta:{kind:'r',id:r.id}}))],env:{refs:()=>refs}});
    return C.grounded(query,q,n,budget,p.env);
  };
  const ids=r=>r.hits.map(h=>h.id).join(',');
  const named='Compare guidelines (Atlas 2020) vs. Birch  2024.';
  const pair=compare(named);
  ok('complete labels fold whitespace and case, preserve rank within the pair and precede repeats',
    ids(pair)==='s2,s3' && ids(compare(named,6))==='s2,s3,s0,s1,s5,s4');
  const one=compare(named,1), tight=compare(named,2,pair.used-1);
  ok('named comparisons respect the limit and charge only whole supplied blocks',
    ids(one)==='s2' && ids(tight)==='s2' && tight.full && tight.used===one.used &&
    !tight.text.includes('Statement 3') && tight.text.includes('Fewer than two distinct source labels'));
  ok('one name, a nested label and a partial year do not promote a pair',
    ['Compare guidelines from Atlas 2020','Compare guidelines XAtlas 2020 and Birch 2024',
     'Compare guidelines Atlas 2020 and Birch 20240'].every(q=>ids(compare(q))==='s0,s1'));
  ok('a shared year prefix before a decimal point does not name a different edition',
    ids(compare('Compare guidelines Atlas 2020 and Birch 2024.1'))==='s0,s1');
  ok('a source in the question stem cannot complete a pair named by the user',
    ids(compare('Compare guidelines from Atlas 2020',2,15600,refs,{s:'Birch 2024'}))==='s0,s1');
  ok('a source outside the ranked candidates cannot be brought back by name',
    ids(compare(named,2,15600,[refs[0],refs[2]]))==='s0,s2');
}

{
  const refs=['Atlas','Birch','Other','  BIRCH  ','Atlas'].map((source,i)=>({
    id:'r'+i,source,title:'Manual',body:i===1?'Omitted. '+'Details. '.repeat(150):'Statement '+i
  }));
  const named='Compare Atlas and Birch guidelines';
  const read=(query,limit,budget,rows=refs)=>{
    const p=page({answers:[rows.map(r=>({meta:{kind:'r',id:r.id}}))],env:{refs:()=>refs}});
    return C.grounded(query,null,limit,budget,p.env);
  };
  const ids=r=>r.hits.map(h=>h.id).join(',');
  const pair=read(named,2,15600,[refs[0],refs[3]]);
  const exact=read(named,4,pair.used);
  const short=read(named,4,pair.used-1);
  ok('the smaller note from the same publication can fit exactly, without substituting a third source',
    ids(exact)==='r0,r3' && exact.used===pair.used && exact.full && !exact.text.includes('Omitted.') &&
    !exact.text.includes('Statement 2') && ids(short)==='r0' && short.text.includes('Fewer than two'));
  ok('the comparison signals budget omissions even when both labels fit, and only on overflow',
    exact.text.includes('comparison is incomplete') && short.text.includes('comparison is incomplete') &&
    !pair.full && !pair.text.includes('comparison is incomplete'));
  const repeat=read(named,4,pair.used,[refs[0],refs[1],refs[4],refs[3]]);
  ok('a second note from the leading publication cannot spend the remaining space before the missing side',
    ids(repeat)==='r0,r3' && repeat.used===pair.used);
  const noLead=read(named,2,pair.used,[refs[1],refs[0]]);
  ok('a comparison with no room for its leading note never substitutes a lower match',
    noLead.full && !noLead.hits.length && noLead.used===0);
  ok('no expansion beyond the requested candidates and no skipping in ordinary searches',
    ids(read(named,2,pair.used))==='r0' && ids(read('omega',4,pair.used))==='r0');
}

head('grounded: the notes alone');
{
  const p = page({ env: { grounded: () => true } });
  const r = C.grounded('why the murmur', Q, 6, 15600, p.env);
  ok('only the notes are searched, the fellow\'s words three times and the stem clipped to 160, at the limit asked',
     p.calls.length === 1 && p.calls[0].o.kind === 'r' && p.calls[0].o.limit === 6 && p.calls[0].t === 'why the murmur '.repeat(3) + clip(Q.s, 160), JSON.stringify(p.calls[0].o));
  ok('each note is in the fence, its title, source and tags made safe', r.text.includes('[[NOTE|title: S(Stenosis)\n    source: S(my reading)\n    tags: S(valves)'));
  ok('a note over 4000 characters is clipped there and said to be an excerpt', /excerpt: truncated/.test(r.text) && !r.text.includes('a'.repeat(4001)) && r.text.includes('a'.repeat(3900)));
  ok('the notes are said to be the only material, and each is cited', /ONLY material you may teach from/.test(r.text) && r.hits.map(h => h.id).join(' ') === 'r1 r2' && r.full === false && r.used > 0);
  ok('each grounded result tracks clipping',
    r.hits[0].clipped===true && r.hits[1].clipped===false);
  const tight = C.grounded('x', null, 6, 200, page({ env: { grounded: () => true } }).env);
  ok('a budget too small for the first note keeps none and says it was full', tight.hits.length === 0 && tight.full === true && tight.used === 0);
  const one = page({ env: { grounded: () => true } });
  const first = C.grounded('x', null, 6, 15600, one.env);
  const mid = C.grounded('x', null, 6, first.used - 1, page({ env: { grounded: () => true } }).env);
  ok('and one that fits the first note but not the second keeps the first', mid.hits.map(h => h.id).join(' ') === 'r1' && mid.full === true, `${mid.used} of ${first.used - 1}`);
  const gone = C.grounded('x', null, 6, 15600, page({ answers: [[{ meta: { kind: 'r', id: 'deleted' } }, { meta: { kind: 'r', id: 'r3' } }]] }).env);
  ok('a note deleted since it was indexed is passed over', gone.hits.map(h => h.id).join(' ') === 'r3');
  const none = C.grounded('x', null, 6, 15600, page({ answers: [[]] }).env);
  ok('when the notes hold nothing, Apex is told to say so and not to answer from its own knowledge',
     /RETURNED NOTHING/.test(none.text) && /do not answer from your own knowledge/.test(none.text) && none.hits.length === 0);
  ok('without a question, the fellow\'s words alone', page().calls.length === 0 && (() => { const q = page(); C.grounded('abc', null, 6, 9, q.env); return q.calls[0].t === 'abc abc abc '; })());
}

head('open: the fellow\'s words lead, their notes first');
{
  const g = page({ env: { grounded: () => true } });
  C.retrieved('why', Q, g.env);
  ok('in grounded mode it is the grounded context, six notes in three budgets', g.calls.length === 1 && g.calls[0].o.kind === 'r' && g.calls[0].o.limit === 6);
  const p = page({ answers: [[{ meta: { kind: 'q', id: 'q2' } }, { meta: { kind: 'r', id: 'r2' } }]] });
  const r = C.retrieved('the long words of a real question', Q, p.env);
  ok('the fellow\'s words four times, the stem and key clipped to 160 when they wrote three words or more, the open question left out, six at most',
     p.calls[0].t === 'the long words of a real question '.repeat(4) + clip(Q.s + ' the keyed answer', 160) && p.calls[0].o.exclude === 'q1' && p.calls[0].o.limit === 6);
  const short = page(); C.retrieved('why', Q, short.env);
  ok('and to 300 when they wrote fewer', short.calls[0].t === 'why '.repeat(4) + clip(Q.s + ' the keyed answer', 300));
  ok('a related question is its chapter, number, stem, key and the bank\'s commentary, named for whose it is',
     r.text.includes('--- RELATED ITEM Failure, question 5\nAsked: Another stem\nCorrect answer: yes\nACC commentary: Short commentary'));
  const flagged = page({
    answers: [[{ meta: { kind: 'q', id: Q2.id } }]],
    env: { bank: () => [{ ...Q2, bad: true }], refs: () => [] }
  });
  const rejected = C.retrieved('why', Q, flagged.env);
  ok('a flagged search hit supplies neither a key nor a citation', !rejected.text && !rejected.hits.length);
  const plain = C.retrieved('why', Q, page({ answers: [[{ meta: { kind: 'q', id: 'q2' } }]], env: { bankBy: () => '', refs: () => [] } }).env);
  ok('and plain commentary when the bank names no one', plain.text.includes('\nCommentary: Short commentary'));
  ok('a note is in the fence, its body clipped to 1500', r.text.includes('[[NOTE|title: S(Second)|Note two, short.]]') && r.hits.map(h => h.id).join(' ') === 'q2 r2');
  const lead = page({ answers: [[{ meta: { kind: 'q', id: 'q2' } }], [{ meta: { kind: 'q', id: 'q1' } }, { meta: { kind: 'r', id: 'r3' } }, { meta: { kind: 'r', id: 'r2' } }, { meta: { kind: 'r', id: 'r1' } }]] });
  const rl = C.retrieved('why', Q, lead.env);
  ok('when the search found none of their notes, two of their own are searched for and lead',
     lead.calls.length === 2 && lead.calls[1].t === 'why' && lead.calls[1].o.limit === 60 && rl.hits.map(h => h.id).join(' ') === 'r3 r2 q2', rl.hits.map(h => h.id).join(' '));
  const noRefs = page({ answers: [[{ meta: { kind: 'q', id: 'q2' } }]], env: { refs: () => [] } });
  C.retrieved('why', Q, noRefs.env);
  ok('with no notes at all, no second search', noRefs.calls.length === 1);
  const empty = C.retrieved('why', Q, page({ answers: [[]], env: { refs: () => [] } }).env);
  ok('nothing found is nothing handed', empty.text === '' && empty.hits.length === 0);
  /* The first item's own size, then a budget ten characters over it: the second item, short as it is, no longer fits. */
  const ranked = [{meta:{kind:'r',id:'r1'}},{meta:{kind:'q',id:'q1'}},{meta:{kind:'q',id:'q2'}}];
  const supplied = C.retrieved('why', null, page({answers:[ranked]}).env);
  ok('open retrieval tracks both clipped fields and leaves the shared index unchanged',
     JSON.stringify(supplied.hits.map(h=>h.clipped))==='[true,true,false]' && ranked.every(h=>!('clipped' in h.meta)));
  const two = [[{ meta: { kind: 'q', id: 'q1' } }, { meta: { kind: 'q', id: 'q2' } }]];
  const alone = C.retrieved('why', Q, page({ answers: [[{ meta: { kind: 'q', id: 'q1' } }]], env: { refs: () => [] } }).env);
  const firstLen = alone.text.length - C.retrieved('why', Q, page({ answers: [[{ meta: { kind: 'q', id: 'q2' } }]], env: { refs: () => [] } }).env).text.length
                   + '--- RELATED ITEM Failure, question 5\nAsked: Another stem\nCorrect answer: yes\nACC commentary: Short commentary'.length;
  const both = C.retrieved('why', Q, page({ answers: two, env: { refs: () => [] } }).env);
  const big = C.retrieved('why', Q, page({ answers: two, env: { ctxBudget: () => firstLen + 10, refs: () => [] } }).env);
  ok('the context budget stops the next item that would overflow it', both.hits.length === 2 && big.hits.map(h => h.id).join(' ') === 'q1', `${big.hits.map(h => h.id).join(' ') || 'none'} at ${firstLen + 10}`);
  const none = C.retrieved('why', Q, page({ answers: [[{ meta: { kind: 'r', id: 'deleted' } }]], env: { refs: () => [{ id: 'x' }] } }).env);
  ok('and when nothing found can be shown, nothing is handed', none.text === '' && none.hits.length === 0);
}

head('the page keeps the names, and hands the module every part it asks for');
{
  const app = blankComments(fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8'));
  const lines = ['function groundedContext(userText,q,limit=6,budget=CTX_BUDGET*3,alreadySupplied){ return ApexContext.grounded(userText,q,limit,budget,{...APEX_CONTEXT_ENV,alreadySupplied}); }',
    'function retrievedContext(userText,q){ return ApexContext.retrieved(userText,q,APEX_CONTEXT_ENV); }'];
  ok('groundedContext and retrievedContext are one line each into the module', lines.every(l => app.split(l).length === 2));
  const slot = app.indexOf('@@SLOT[src:src/core/apexcontext.js]@@'), fence = app.indexOf('function refBlock('), env = app.indexOf('const APEX_CONTEXT_ENV={');
  ok('the module is slotted once, after the fence it is handed and before the env and the two names',
     app.split('@@SLOT[src:src/core/apexcontext.js]@@').length === 2 && fence >= 0 && fence < slot && slot < env && env < app.indexOf(lines[0]));
  const asked = [...new Set([...blankComments(MOD).matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...app.slice(env, app.indexOf(lines[0])).matchAll(/[{,]\s*(\w+):/g)].map(m => m[1]);
  const missing = asked.filter(k => !given.includes(k));
  ok('every part the module asks of env, the page\'s env gives', asked.length >= 9 && missing.length === 0, missing.join(', ') || `${asked.length} parts`);
}

head('the system prompt, moved from the page: the prompt first, the grounding rule after it, nothing else');
{
  const { cut } = require('./_appcut.js');
  const crypto = require('crypto');
  const raw = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
  const LINE = 'function systemPrompt(){ return ApexContext.system(AI_GROUNDED,SYSTEM,GROUNDED); }';
  const pg = { ALL_Q: [], BANK_INFO: require('../scripts/which-bank.js').ACCSAP, CH_ICONS: {} };
  pg.window = pg;
  vm.createContext(pg);
  let built = 'built';
  try {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'core', 'textkit.js'), 'utf8') + '\n' + MOD + '\n'
      + cut('app/systole.html', 'const BANK=(window.SYSTOLE_BANK', '\n/* ═══════════ custom line-icon system') + '\n'
      + cut('app/systole.html', 'const GROUNDED = `', '\n/* How the fellow answers, beyond right and wrong') + '\n'
      + 'var AI_GROUNDED=false;\n' + (raw.split('\n').find(l => l.startsWith('function systemPrompt(')) || ''), pg);
  } catch (err) { built = 'THREW ' + err.message; }
  const ask = g => { try { pg.AI_GROUNDED = g; vm.runInContext('AI_GROUNDED=' + g, pg); return vm.runInContext('systemPrompt()', pg); } catch (err) { return 'THREW ' + err.message; } };
  const SYS = built === 'built' ? vm.runInContext('SYSTEM', pg) : '', GR = built === 'built' ? vm.runInContext('GROUNDED', pg) : '';
  const open = ask(false), grounded = ask(true);
  ok('the page\'s own lines build: its prompt, its grounding rule and its systemPrompt()', built === 'built' && SYS.length > 1000 && GR.length > 200, built);
  ok('open mode is the prompt alone, which opens with who Apex is', open === SYS && /^You go by Apex\./.test(open), open.slice(0, 40));
  ok('grounded mode is the prompt first, then the grounding rule, and nothing else', grounded === SYS + GR && grounded.indexOf(SYS) === 0,
     grounded.startsWith(SYS) ? `${grounded.length - SYS.length - GR.length} characters besides` : grounded.slice(0, 40));
  const sha = t => crypto.createHash('sha256').update(t).digest('hex');
  /* Pinned again on 2 January 2027, when the exam in the prompt became FCPS-II: a prompt changes on purpose or not at all. */
  ok('and both are the strings last agreed (SHA-256 and length, the ACCSAP bank)',
     sha(open) === '038b9c0924c349c1f2ff1da6ce1a821e207715fe2dbccc574dfbb988e7565d6e' && open.length === 6496
     && sha(grounded) === '630a22e2322b9538b99484cf255a153df6223cd5aae9c668846bd0c8d74baa4d' && grounded.length === 7870,
     `open ${sha(open).slice(0, 12)}… ${open.length}, grounded ${sha(grounded).slice(0, 12)}… ${grounded.length}`);
  ok('the page keeps systemPrompt() as one line handing over AI_GROUNDED, SYSTEM and GROUNDED, defined once, with no copy of the joining',
     blankComments(raw).split(LINE).length === 2 && blankComments(raw).split('function systemPrompt(').length === 2 && !blankComments(raw).includes('SYSTEM+GROUNDED'), String(blankComments(raw).split(LINE).length - 1));
}

head('moved from the page in E1, part 7p: what Apex is told of the fellow and the question, and the instruction a turn carries');
{
  const J = JSON.stringify;
  const QQ = { id: 'qx', ch: 'Valves', n: 4, s: 'An invented stem.', ci: 1, ex: 'Invented commentary.', o: [{ l: 'A', t: 'first', p: 30 }, { l: 'B', t: 'second', p: 70 }] };
  const env = (over = {}) => Object.assign({ Profile: () => ({ build: () => 'PROFILE' }), Memory: () => ({ build: () => 'remembered' }), NOTES: () => ({ qx: [{ text: 'my own note' }, { text: '' }] }),
    BANK: () => ({ name: 'Invented bank' }), AI: () => ({ provider: 'gemini' }), Vision: () => ({ figureContextLine: (q, p, held) => '[fig ' + q.id + ' ' + p + ' held ' + held.join('+') + '] ' }), figsHeld: q => ['of', q.id],
    apexStanding: () => ' STANDING', apexDid: q => ' DID ' + q.id, fence: (l, h, b) => '<' + l + '|' + h + '|' + b + '>', grounded: () => false, bankBy: () => 'ACC ',
    systemPrompt: () => 'SYSTEM', aiCtx: q => 'CTX ' + (q && q.id) }, over);
  const open = C.ctx(QQ, env());
  ok('open mode: the profile, standing and fenced memory first, then the question, every option with its share and the key marked, the commentary, the figure line, their own note and what they did',
     open.startsWith('PROFILE STANDING\n\n<MEMORY|what you have learned about this fellow:|remembered>\n\nCURRENT QUESTION — Invented bank, Valves, item 4')
     && open.includes('  A. first  [30% of candidates chose this]\n  B. second  [70% of candidates chose this]  ← CORRECT') && open.includes('OFFICIAL ACC COMMENTARY\nInvented commentary.')
     && open.includes('[fig qx gemini held of+qx] Use this as the ground truth') && open.endsWith('\n<MEMORY|Unverified study annotations:|• my own note> DID qx'), open.slice(-260));
  const g = C.ctx(QQ, env({ grounded: () => true }));
  ok('grounded mode: each option its letter and text alone, no key and no commentary', g.includes('  A. first\n  B. second\n') && !g.includes('CORRECT') && !g.includes('Invented commentary') && !g.includes('%')
     && g.includes('(The official ACC commentary for this item is withheld in grounded mode.') && g.includes('[fig qx gemini held of+qx]'), g.slice(0, 400));
  const notes = { qx: [{ text: 'First thought' }, { text: '' }, { text: 'Second thought' }], other: [{ text: 'Other item' }] };
  const annotated = C.ctx(QQ, env({ grounded: () => true, Memory: () => undefined, NOTES: () => notes }));
  ok('Grounded keeps only this item’s annotations together as unverified context, even without saved memory',
     annotated.includes('Do not use these annotations as reference evidence.') &&
     annotated.endsWith('\n<MEMORY|Unverified study annotations:|• First thought\n• Second thought> DID qx') &&
     !annotated.includes('Other item') && !annotated.includes('Invented commentary'));
  const bare = C.ctx(null, env({ Profile: () => undefined, Memory: () => undefined, apexStanding: () => '' }));
  ok('with nothing known of the fellow and no question open, only the browsing line', bare === 'The fellow is browsing the question index; no question is open.', bare);
  const noNotes = C.ctx(QQ, env({ NOTES: () => undefined, Memory: () => ({ build: () => '' }) }));
  ok('without notes or a memory, neither block', !noNotes.includes('OWN NOTE') && !noNotes.includes('<MEMORY'), noNotes.slice(0, 80));
  ok('the instruction is the system prompt, then the context and what is added', C.instruction(QQ, ' +X', false, null, env()) === 'SYSTEM\n\nCTX qx +X');
  ok('explain-only adds its rule after the prompt, and a format joins the two halves', J(C.instruction(QQ, '', true, (p, c) => [p, c], env())) === J(['SYSTEM\n\nExplain the supplied context concisely. No tools are available in this mode. Do not claim to search, save or change study state. If the supplied evidence is insufficient, say so.', '\n\nCTX qx']));
  const app = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
  const LINES = ['function aiCtx(q){ return ApexContext.ctx(q,APEX_CONTEXT_ENV); }', 'function apexInstruction(q,extra,explainOnly,format){ return ApexContext.instruction(q,extra,explainOnly,format,APEX_CONTEXT_ENV); }'];
  ok('the page keeps both as one line into the module', LINES.every(l => blankComments(app).split(l).length === 2), LINES.filter(l => blankComments(app).split(l).length !== 2).join(' | '));
  const envText = (app.match(/const APEX_CONTEXT_ENV=\{[\s\S]*?\};\n/) || [''])[0];
  const NEW = ['Profile', 'Memory', 'NOTES', 'BANK', 'AI', 'Vision', 'figsHeld', 'apexStanding', 'apexDid', 'systemPrompt', 'aiCtx'];
  const pc = { calls: [] }; vm.createContext(pc);
  const ran = (() => { try {
    vm.runInContext(['figsHeld', 'apexStanding', 'apexDid', 'systemPrompt', 'aiCtx', 'search', 'refBlock', 'refSafe', 'clip', 'tok'].map(n => `function ${n}(){ calls.push('${n} ' + JSON.stringify([].slice.call(arguments))); return '${n}'; }`).join('\n')
      + "\nvar Memory='M', NOTES='N', BANK='B', AI='A', Vision='V', REF=1, ALL_Q=2, AI_GROUNDED=3, BANK_BY=4, CTX_BUDGET=5;\n" + envText.replace(/^const /, 'var '), pc);
    const E = pc.APEX_CONTEXT_ENV;
    return J([NEW.map(k => E[k]('q')), pc.calls]); } catch (err) { return 'THREW ' + err.message; } })();
  ok('APEX_CONTEXT_ENV, read from the page and run, lends the eleven names, undefined for a module the page lacks, and reaches each page function',
     ran === J([[undefined, 'M', 'N', 'B', 'A', 'V', 'figsHeld', 'apexStanding', 'apexDid', 'systemPrompt', 'aiCtx'], ['figsHeld ["q"]', 'apexStanding []', 'apexDid ["q"]', 'systemPrompt []', 'aiCtx ["q"]']]).replace('[undefined', '[null'), ran);
  const asked = [...new Set([...blankComments(MOD).matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...new Set([...blankComments(envText).matchAll(/[{,]\s*(\w+)\s*:/g)].map(m => m[1]))].sort();
  ok('and gives nothing the module does not ask for', J(asked) === J(given), J(given.filter(k => !asked.includes(k))));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
