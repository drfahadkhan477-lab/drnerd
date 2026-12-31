#!/usr/bin/env node
/*
 * What Apex remembers, and how much of it it is allowed to say — in bare Node.
 *
 *   node tests/verify-memory-pure.js
 *
 * memory.js depends on two app globals and nothing else, so it loads here with
 * loadJSON/saveJSON stubbed and needs no browser and no build. It was one of
 * four core modules with no direct test at all: verify-memory.js drives it
 * through the built app, which is thorough and also means every check costs a
 * forty-minute build on the one laptop that has the licensed export.
 *
 * WHAT IS PROVEN HERE.
 *
 * 1. PROVENANCE. Both writers are the model — the `remember` tool and the
 *    summariser — and nothing recorded which, nor the difference that matters
 *    more: whether the fellow SAID it or Apex CONCLUDED it. Stored identically,
 *    rendered identically, read back as established fact. An inference
 *    presented as their own words is how a tutor ends up confidently teaching
 *    around a weakness they never had.
 *
 * 2. THE BUDGET, and this one was found by measuring rather than reasoning.
 *    verify-memory.js has always asserted the whole block stays under 1600
 *    chars, and BUDGET bounds only the LINES — so the preamble's length was
 *    never accounted for anywhere. Adding provenance markers lengthened it, and
 *    a full store came out at 1641. Over the bound, in a check that only runs
 *    on the laptop. The worst case is asserted here now, so the next person to
 *    lengthen that preamble finds out in CI.
 *
 * 3. GROUNDED MODE, where the memory block meets the rule about the answer
 *    key. Cut from app/systole.html, so it reads the page and not memory.js.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { blankComments } = require('./_source.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

/* A fresh store per test. memory.js reads once at load, so each call reloads
   the module rather than trying to reset it — closer to what a page reload
   does anyway. */
const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'memory.js'), 'utf8');
function fresh(seed) {
  let store = seed === undefined ? null : seed;
  const root = {
    loadJSON: (k, d) => (store === null ? d : store),
    saveJSON: (k, v) => { store = v; },
  };
  new Function('loadJSON', 'saveJSON', SRC).call(root, root.loadJSON, root.saveJSON);
  return { M: root.Memory, dump: () => store };
}

head('duplicate detection preserves non-ASCII memories');
{
  const { M, dump } = fresh();
  M.add('تعلم ألفا', 'preference'); M.add('تعلم بيتا', 'preference');
  ok('different Arabic memories are retained separately and persisted', M.count() === 2 && dump().length === 2);
  const { M: chinese } = fresh();
  chinese.add('学习甲', 'preference'); chinese.add('学习乙', 'preference');
  ok('different Chinese memories are retained separately', chinese.count() === 2);
}

head('a memory records where it came from');
{
  const { M } = fresh();
  const stated = M.add('Sitting the boards in October 2026.', 'fact', { src: 'tool', said: true });
  ok('a fact the fellow stated is marked as said', stated.said === true);
  ok('and records which mechanism wrote it', stated.src === 'tool', String(stated.src));

  const guessed = M.add('Keeps reading constrictive as restrictive.', 'gap', { src: 'tool' });
  /* The safe default, and the reason it is the default: "did they really say
     that?" answered by omission has to mean no. */
  ok('an unmarked memory is stored as an inference, not as their words',
     guessed.said === false, String(guessed.said));

  const summary = M.add('Answered twelve on valvular disease.', 'session', { src: 'summary', said: false });
  ok('a session summary is always the summariser and never their words',
     summary.src === 'summary' && summary.said === false);

  const bare = M.add('Added the old way, with no meta at all.', 'fact');
  ok('a two-argument call still works and is treated as an inference',
     bare.said === false && bare.src === 'tool', `${bare.src}/${bare.said}`);
  ok('an unknown src is not stored as given', M.add('x'.repeat(12), 'fact', { src: 'nonsense' }).src === 'tool');
}

head('confirmation moves one way only');
{
  const { M } = fresh();
  const first = M.add('Sitting the boards in October.', 'fact', { src: 'tool' });
  ok('starts as an inference', first.said === false);
  const again = M.add('Sitting the boards in October.', 'fact', { src: 'tool', said: true });
  ok('saying it twice is still one memory', M.count() === 1, String(M.count()));
  ok('but the fellow confirming it upgrades it', again.said === true && again.id === first.id);
  /* And never back again: an inference must not quietly demote something they
     actually told you. */
  M.add('Sitting the boards in October.', 'fact', { src: 'tool', said: false });
  ok('and a later inference does not demote it', M.all()[0].said === true);
}

head('the model is told which is which');
{
  const { M } = fresh();
  M.add('Sitting the boards in October 2026.', 'fact', { src: 'tool', said: true });
  M.add('Keeps reading constrictive pericarditis as restrictive.', 'gap', { src: 'tool' });
  const block = M.build();
  ok('what they said carries no marker — the plain case is the strong one',
     /• \[m[a-z0-9]+\] Sitting the boards/.test(block));
  ok('what Apex concluded is marked', /\(inferred\) Keeps reading constrictive/.test(block));
  ok('and the marker is explained once, not on every line',
     (block.match(/\(inferred\)/g) || []).length === 2, 'once in the preamble, once on the line');
  ok('the preamble says what unmarked means', /Unmarked means they told you/.test(block));
  ok('and how to confirm one', /call remember again with said/.test(block));

  /* A record written before provenance existed is neither, and says so rather
     than being backfilled — the rule logReview follows for `ef`. */
  const { M: M2 } = fresh([{ id: 'mold1', text: 'Written before any of this existed.', kind: 'fact', created: 1, seq: 1 }]);
  ok('a record predating the field is marked unrecorded, not guessed at',
     /\(unrecorded\) Written before/.test(M2.build()));
  ok('and it is not silently backfilled', M2.all()[0].said === undefined, String(M2.all()[0].said));
}

head('the block fits the prompt budget it claims to');
{
  /* THE ONE THAT WAS ACTUALLY OVER. verify-memory.js asserts the whole block
     is under 1600 chars; BUDGET bounds only the lines. Filling the store with
     tagged memories is the worst case, because every line then carries a
     marker AND the preamble is at full length. */
  const { M } = fresh();
  for (let i = 0; i < 40; i++)
    M.add(`Confuses entity ${i} with entity ${i + 1} whenever the stem mentions a gradient.`, 'gap', { src: 'tool' });
  for (let i = 0; i < 20; i++)
    M.add(`Prefers explanation style ${i} with the mechanism stated before any trial data.`, 'preference', { src: 'tool' });
  const block = M.build();
  ok('a full store of marked memories stays under the 1600 verify-memory asserts',
     block.length < 1600, `${block.length} chars`);
  ok('and it is not trivially short — the budget is actually being used',
     block.length > 900, `${block.length} chars`);
  ok('an empty store says nothing at all', fresh().M.build() === '');
}

head('one long memory does not hide the others');
{
  const { M } = fresh();
  M.add('Sitting the boards in October 2026.', 'fact', { src: 'tool', said: true });
  /* Longer than the whole budget, and the newest, so build() meets it first. A store can already hold one: nothing
     capped a memory before the tool did, and a restored backup is taken as it is. */
  M.add('Invented revision plan. '.repeat(60), 'fact', { src: 'tool', said: true });
  const block = M.build();
  ok('an older fact still reaches the model past a newer one that cannot fit',
     block.includes('boards in October'), `${block.length} chars`);
  ok('and the one that cannot fit is left out whole, not cut', !block.includes('Invented revision plan'));
  const { M: M2 } = fresh();
  const most = 'b'.repeat(M2.MAX_TEXT || 0);
  M2.add(most, 'fact', { src: 'tool' });
  ok('a memory at the tool\'s limit fits the block', most.length > 0 && M2.build().includes(most), String(M2.MAX_TEXT));
  const { M: M3 } = fresh();
  M3.add('Mixes up A and B.', 'gap', { src: 'tool' });
  ok('has() knows a memory again as add() does, and no other', M3.has('mixes up  a and b') === true && M3.has('Mixes up A and C.') === false);
  const told = /name:'remember'[\s\S]*?One sentence, (\d+) characters at most/
    .exec(blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8')));
  ok('the tool tells Apex the limit the module holds', !!told && Number(told[1]) === M3.MAX_TEXT, told && told[1]);
}

head('grounded mode keeps who is taught, and withholds the key');
{
  /* verify-memory.js's grounded section, without a build, and with the half
     it never measured. aiCtx() sends this block in both modes, because a
     memory is who is taught, not what is taught from; grounded mode also tells
     the model the answer key is withheld. The check that said so read only the
     commentary heading, while the keyed option went out marked "← CORRECT",
     every option with how many candidates chose it, and search_question_bank
     handed back bank items with their answer. So the
     ranker, the fences, aiCtx() and runTool() are cut from app/systole.html and
     run here as the page runs them, over one invented question keyed C and
     one invented note, both of which the query below finds. */
  const { cut } = require('./_appcut.js');
  const vm = require('vm');
  const APP = 'app/systole.html';
  /* The bank's name, as the page defines it, for the build that carries
     ACCSAP 12's (scripts/which-bank.js): the prompt names the bank from it. */
  const code = [
    cut(APP, 'const BANK=(window.SYSTOLE_BANK', '\n/* ═══════════ custom line-icon system'),
    /* The turn's state, as the page makes it (src/core/apexturn.js, APEX_TURN and the old names as views of it):
       runTool's grounded search spends groundedTurnLeft. Until the state had one owner this suite got that name
       from a `let` that happened to stand inside the next cut; with it gone, the search threw inside runTool and
       came back as "Tool error", citing nothing. `window` is this world itself, as in the page. */
    cut(APP, '@@SLOT[src:src/core/apexturn.js]@@', "pendingNav:apexTurnView('nav')});", { inclusive: true }),
    /* The ranker, the index's state and INDEX_ENV stand above REF's initializer since E1 part 7n: their own cut, first. */
    cut(APP, '@@SLOT[src:src/core/ranker.js]@@', 'stubTerms:t=>stubTerms(t)};', { inclusive: true }),
    cut(APP, '@@SLOT[src:src/core/terms.js]@@', 'function refAdd(title,body,tags,source){'),
    /* apexAway() is one line into src/app/mock.js since E1 part 7o: the module, as its slot writes it, comes too. */
    cut(APP, '@@SLOT[src:src/app/mock.js]@@', '\nfunction buildMock(){'),
    cut(APP, 'function apexAway(){', '\nfunction runTool(name,input){'),
    cut(APP, 'function runTool(name,input){', '\nfunction flushNav(){'),
    /* What aiCtx() reads about the answer just given and how the fellow answers: apexStandingLines() to apexDid(). */
    cut(APP, 'function apexStandingLines(){', '\nfunction aiCtx(q){'),
    cut(APP, 'function aiCtx(q){', '\nconst CHIPS=['),
  ].join('\n');
  /* The commentary's sentinel has to be something the prompt cannot hold by chance. A memory's id goes into the prompt,
     and it is 'm', the clock in base 36 and three random base-36 characters (src/core/memory.js); the fence is base 36
     in capitals. The sentinel was kz9, which an id can spell: at 2026-11-24T17:38:30.453Z the clock part was mwuzakz9,
     and CI's logic job said the commentary had leaked when it had not. The memory is made at that instant here, so a
     sentinel an id can spell fails every run; the sentinel holds an underscore, which neither an id nor a fence has. */
  const SENTINEL = 'kz_9';
  const { M } = fresh();
  const clock = Date.now; Date.now = () => Date.parse('2026-11-24T17:38:30.453Z');
  try { M.add('Sitting the boards in October 2026.', 'fact', { src: 'tool', said: true }); } finally { Date.now = clock; }
  const q = { id: 'ZZ_7', ch: 'Invented chapter', n: 7, ci: 2,
    s: 'An invented stem: transthyretin amyloidosis, tafamidis or not.',
    o: ['alpha', 'beta', 'gamma', 'delta', 'epsilon'].map((t, i) => ({ l: 'ABCDE'[i], t: t + 'opt', p: 10 + i })),
    ex: 'Invented commentary, keyed sentinel ' + SENTINEL + '.' };
  /* The world the answer-aware parts read: no block open, one question answered, the review log, and the module that turns them into
     lines. The page's own helpers run over it; nothing here is a copy of what they do. */
  const ctx = { ALL_Q: [q], POOL: [q], REF: [{ id: 'r1', title: 'Amyloidosis note', tags: '', body: 'Apical sparing on strain is the amyloidosis pattern.' }],
    Memory: M, Profile: { build: () => '\n\nINVENTED LEARNING PROFILE' },
    Vision: { figureContextLine: () => '' }, figsHeld: () => [], AI: { provider: 'gemini' }, AI_GROUNDED: false,
    BANK_INFO: require('../scripts/which-bank.js').ACCSAP,
    document: { documentElement: { hasAttribute: () => false } },
    ApexSignals: require('../src/core/apexsignals.js').ApexSignals, LOG: [], QBYID: { ZZ_7: q },
    S: { screen: 'home', questions: [q], qIdx: 0, answered: false, selected: null, answers: {}, flagged: new Set(), missed: new Set(), mocks: [], examDate: null },
    flaggedQs: () => [], FSRS: { todayISO: () => '2026-10-16', daysBetween: (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) } };
  ctx.window = ctx;
  vm.runInNewContext(code, ctx);
  /* A note outranks a question on shared words (notes are boosted), so the
     query carries words only the question has: both must come back. */
  const tool = () => ctx.runTool('search_question_bank', { query: 'tafamidis transthyretin amyloidosis' });

  /* Each option's line, and its shape with nothing appended: any mark on the
     keyed line, in any wording, breaks the shape. Grounded mode sends less:
     how many candidates chose each option hints at the key as the mark does,
     so a grounded line is the letter and the text alone. */
  const line = (t, L) => (t.match(new RegExp(`^  ${L}\\. .*$`, 'm')) || [''])[0];
  const BARE = /^  [A-E]\. [a-z]+opt  \[\d+% of candidates chose this\]$/;
  const BARE_GROUNDED = /^  [A-E]\. [a-z]+opt$/;
  const kinds = r => (r.cite || []).map(c => c.kind).join(',') || 'nothing cited';

  const open = ctx.aiCtx(q), openTool = tool();
  /* The fixture can show the leak: open mode marks the key and the tool
     returns the bank item with its answer. Unchanged behaviour, and the
     reason the grounded checks below are not passing on an empty fixture. */
  ok('open mode marks the keyed option, and only it, as it always has',
     /  ← CORRECT$/.test(line(open, 'C')) && [...'ABDE'].every(L => BARE.test(line(open, L))), line(open, 'C').trim());
  ok('and the bank tool returns the item with its answer, beside the note',
     /Correct: gammaopt/.test(openTool.result) && /Amyloidosis note/.test(openTool.result), kinds(openTool));

  ctx.AI_GROUNDED = true;
  const g = ctx.aiCtx(q), gTool = tool();
  ok('grounded mode is genuinely on', /commentary for this item is withheld/.test(g));
  ok('and the memory in it has the id made at that instant, which spells the old sentinel', /\[m[a-z0-9]*kz9[a-z0-9]*\]/.test(g), (g.match(/\[m[a-z0-9]{8,}\]/) || ['no memory id'])[0]);
  const beforeItem = /^INVENTED LEARNING PROFILE\n\n<<<MEMORY-([A-Z0-9]{12})>>>[\s\S]*?WHAT YOU ALREADY KNOW ABOUT THIS FELLOW[\s\S]*?boards in October 2026\.[\s\S]*?<<<\/MEMORY-\1>>>\n\n/;
  const oldFence = ctx.refFence();
  ctx.refFenceRoll();
  const browsing = ctx.aiCtx(null);
  ok('the profile and fenced memory precede the item or browsing context, and the fence rotates',
     [open, g, browsing].every(c => beforeItem.test(c))
       && browsing.replace(beforeItem, '').startsWith('The fellow is browsing')
       && [open, g].every(c => c.replace(beforeItem, '').startsWith('CURRENT QUESTION'))
       && browsing.match(beforeItem)?.[1] !== oldFence);
  ok('every option is there as its letter and text alone: none marked as the key, none with how many candidates chose it',
     [...'ABCDE'].every(L => BARE_GROUNDED.test(line(g, L))) && !/← CORRECT|of candidates chose/.test(g), line(g, 'C').trim());
  ok('and the commentary is not in it', !g.includes(SENTINEL) && !/OFFICIAL ACC COMMENTARY/.test(g));
  ok('the bank tool returns the note, fenced',
     /<<<NOTE-[A-Z0-9]{12}>>>/.test(gTool.result) && /Amyloidosis note/.test(gTool.result), kinds(gTool));
  ok('and no bank item: no answer, no commentary, no id',
     !/Correct:|Commentary:|ZZ_7/.test(gTool.result) && !gTool.result.includes(SENTINEL) && (gTool.cite || []).every(c => c.kind === 'r'), kinds(gTool));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
