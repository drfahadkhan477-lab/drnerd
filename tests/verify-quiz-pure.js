#!/usr/bin/env node
/*
 * The question screen — src/app/quiz.js.
 *
 *   node tests/verify-quiz-pure.js
 *
 * Pure Node, over invented questions. The module is given the page's state, the log, the chapters' colours and a
 * kit, and returns markup; nothing in the first seven parts has a page. The kit there is stand-ins that say what
 * they were asked (e('x') is "E(x)", fsrsPreview() says the card and grade it was given), so what the screen is
 * expected to say is worked out here and never read back from the module.
 *
 * What is measured, rather than assumed:
 *   - where the reader is: not on this screen; nothing is left of the card that said it (chapter, bar, score and start
 *     over), which became the master Apex Brain (src/ui/sessionbrain.js, held by verify-sessionbrain-pure);
 *   - the question: its words, number, chapter, flag and pencil badges, figure note and notice;
 *   - the options: before answering, and after, right and chosen, with peer percentages where there are any;
 *   - the reveal: right or wrong, the right answer cut at 58, the commentary in paragraphs, what is said of
 *     the bank's export, and the peer distribution only where every option has a percentage;
 *   - "How sure?" before answering, and "Why did you miss it?" after a miss, each with the one marked;
 *   - the review ratings, each with when the card would come back, until the card is rated;
 *   - the actions: home, back, flag, next or skip, and "View Results" at the end; the keys or a tap;
 *   - that it reads the names of the state and the kit it is given, and changes nothing;
 *   - the question's figures: what each is called, a card for each in order with its picture, the one enlarged and
 *     only it marked and scaled, the number the reader sees, the full-screen button beside the card and not in it,
 *     none for a question without one; and the page's figLabel() and buildFigures() as one line each;
 *   - the page's one line, its handlers and ids, and that line over the page's own helpers, RATINGS and
 *     fsrsPreview() and the real Calib, FSRS and ReviewQueue;
 *   - answering and moving, moved from the page (docs/ROADMAP.md, E1), over an env that writes down what it is
 *     asked: an answer counted once, a deck finished, a question arrived at; a first miss in a practice deck dealt
 *     again at its end, answered there without being counted, and a reason suggested where the answer says it
 *     (src/core/weaklist.js); the twenty-one names it asks of the env,
 *     and the page's four lines;
 *   - marking the question, moved from the page too, over the real FlagSet: how sure, why missed and the flag, each
 *     painted in place, a reason chosen marked as the reader's own; the eight names it asks of the env, and the
 *     page's four lines;
 *   - rating, moved from the page too: once per answered question, the due review credited, the card scheduled from
 *     the one it had, and on by the page's nextQ(); its ten names and the page's line;
 *   - starting a quiz, moved from the page too (E1, part 4c), over an env that writes down each name it is asked: an
 *     empty deck toasted and nothing else; a resumed deck's state, its answer restored only where the page has
 *     restoreQuizState, the call order and the live region's words; a fresh deck shuffled or not, kept for resuming,
 *     the call order; its fourteen names, the page's one line and QUIZ_START_ENV read from the page and run as they stand;
 *   - the figure zoom and the keys, moved from the page too: a figure enlarged and shrunk in place, and every branch
 *     of the keydown listener. That the old bodies and these behave alike on every input was replayed when they
 *     moved, outside this suite.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');
const M = require('../src/app/quiz.js').QuizScreen;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + String(detail).replace(/\s+/g, ' ') : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);
const run = f => { try { return String(f()); } catch (err) { return 'THREW ' + err.message; } };
const g1 = (s, re) => (s.match(re) || [])[1];
const times = (html, text) => html.split(text).length - 1;

const RATINGS = Object.freeze([['again', 'Again', 1, '#E00'], ['good', 'Good', 3, '#0A0']]);
const CALIB = Object.freeze({ BANDS: [{ id: 0, label: 'Guess' }, { id: 2, label: 'Sure' }], REASONS: [{ id: 'gap', label: 'Did not know' }, { id: 'slip', label: 'Slipped' }] });
const kitOf = over => Object.assign({
  BANK: { name: 'Bank<1>' }, RATINGS, IMGS: { q1: ['f1'], q2: [] }, Calib: CALIB, commentary: t => 'COMMENTARY(' + t + ')', hasPeers: q => q.o.every(o => typeof o.p === 'number'), hasMarkup: () => false,
  fmtInterval: d => 'IVL(' + d + ')', fsrsPreview: (card, g) => ({ ivl: (card ? card.tag : 'new') + '/' + g }),
  chIcon: (ch, cls) => '[chapter ' + ch + (cls ? ' ' + cls : '') + ']', e: s => 'E(' + s + ')', icon: (name, cls) => '[icon ' + name + (cls ? ' ' + cls : '') + ']', window: { innerWidth: 1194 },
}, over);
const question = (id, over) => Object.assign({ id, ch: 'Rhythm', n: 7, s: 'the stem', ex: 'one\n\ntwo\nthree', o: [{ l: 'A', t: 'first', p: 20 }, { l: 'B', t: 'second', p: 80 }], ci: 1 }, over);
const state = over => Object.assign({ questions: [question('q1'), question('q2')], qIdx: 0, selected: null, answered: false, answers: {}, mode: 'all', flagged: new Set(), srs: {}, resumed: false, quizCorrect: 0, quizTotal: 0 }, over);
const draw = (sOver, kOver, LOG) => run(() => M.screenHtml(state(sOver), LOG || [], kitOf(kOver)));
const optsOf = html => html.split('<button class="opt').slice(1).map(s => ({ cls: 'opt' + s.slice(0, s.indexOf('"')), dis: / disabled /.test(s.slice(0, 40)), idx: g1(s, /data-idx="(\d+)"/), pressed: g1(s, /aria-pressed="([^"]*)"/), text: g1(s, /class="opt-text">([^<]*)</), pct: g1(s, /class="opt-pct" style="color:([^"]*)">([^<]*)</) }));
/* docs/ROADMAP.md, E2. Attribute names, read tag by tag with each value consumed whole, so text inside a value is never
   taken for a name; and the actions the markup names, in the order drawn. */
const attrsOf = tag => [...tag.replace(/^<[a-z0-9-]+/i, '').matchAll(/([^\s=>"'\/]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g)].map(m => m[1].toLowerCase());
const inlineOf = html => [...html.matchAll(/<[a-z][^>"']*(?:("[^"]*"|'[^']*')[^>"']*)*>/gi)].flatMap(m => attrsOf(m[0])).filter(n => /^on/.test(n));
const actionsOf = html => [...html.matchAll(/data-action="([^"]*)"/g)].map(m => m[1]);
const actions = html => actionsOf(g1(html, /<div class="actions">([\s\S]*)<\/div>\s*<\/div>\s*$/) || '');

head('what the session is called, for the results screen\'s heading (roadmap D1)');
{
  const name = o => M.sessionName(Object.assign({ chapter: null, mode: 'all' }, o));
  const cases = [[{ chapter: 'Valves' }, 'Valves'], [{ chapter: 'Valves', mode: 'due' }, 'Valves'], [{ mode: 'due' }, 'Review session'], [{ mode: 'missed' }, 'Missed questions'],
    [{ mode: 'flagged' }, 'Flagged questions'], [{ mode: 'certain' }, 'Certain, and wrong'], [{ mode: 'pick' }, 'Picked questions'], [{ mode: 'all' }, 'All chapters'],
    [{ mode: undefined }, 'All chapters'], [{ chapter: '', mode: 'missed' }, 'Missed questions']];
  ok('the chapter when there is one; else the kind of session; else all chapters', cases.every(([o, want]) => name(o) === want), J(cases.map(([o]) => name(o))));
  ok('and the question screen itself still has no heading: it opens on the question', !/page-head|<h1/.test(draw({ qIdx: 0 })), draw({ qIdx: 0 }).slice(0, 80));
}

head('what a session missed, and retrying it alone');
{
  /* a right; b wrong, dealt again at the end and right then; c not answered; d wrong; e a confidence chosen and no answer. */
  const q = id => ({ id, ci: 1 }), qs = ['a', 'b', 'c', 'd', 'e', 'b'].map(q);
  const S = { questions: qs, answers: { 0: { selected: 1 }, 1: { selected: 0 }, 3: { selected: 0 }, 4: { selected: null, cf: 2 }, 5: { selected: 1 } } };
  const ids = s => { try { return M.sessionMisses(s).map(x => x.id).join(' '); } catch (e) { return 'THREW ' + e.message; } };
  ok('its misses are those first answered wrong, in order, once each: not one left unanswered, and one put right when it came back is still one', ids(S) === 'b d', ids(S));
  ok('a miss missed again is one', ids(Object.assign({}, S, { answers: Object.assign({}, S.answers, { 5: { selected: 0 } }) })) === 'b d');
  ok('none in a session with no miss, with nothing answered, or with no questions', [{ questions: [q('a')], answers: { 0: { selected: 1 } } }, { questions: qs, answers: {} }, {}].every(s => ids(s) === ''));
  const dealt = [], env = s => ({ S: () => s, startAdhocQuiz: (d, ch) => dealt.push(d.map(x => x.id).join(' ') + ' ' + ch) });
  const did = (() => { try { M.retrySession(env(S)); M.retrySession(env({ questions: qs, answers: {} })); return 'ran'; } catch (e) { return e.message; } })();
  ok('retrySession() deals those and no other, of no one chapter, and starts nothing when there are none', did === 'ran' && J(dealt) === J(['b d null']), did + ' ' + J(dealt));
}

head('where the reader is');
{
  /* The card over the question (the chapter, "k of n", start over, the bar and the score) went, the owner's choice of
     November 2026, to the master Apex Brain: the Apex button wears the session and its panel begins with it (the page's,
     held by verify-sessionbrain-pure). The screen opens on the question. */
  const html = draw({ qIdx: 1, resumed: true, quizCorrect: 2, quizTotal: 3 });
  ok('the screen opens on the question, with nothing of the session over it', /^<div class="quiz-wrap">\s*<div class="reading-columns">/.test(html) && !/sb-|sessionBrain/.test(html), html.slice(0, 80));
  ok('and nothing is left of the card it replaced: no chapter badge, bar, score or start over of the screen\'s own',
     !/ch-badge|prog-track|prog-fill|qstats|q-restart|quizStartOver|q-counter/.test(html), (html.match(/ch-badge|prog-track|prog-fill|qstats|q-restart|quizStartOver|q-counter/g) || []).join(' ') || 'none');
  /* Coronary's red, Pulmonary's green and Pericardial's amber stood on the card's edge, its dot and every option before an
     answer was given (design review, December 2026). */
  const plain = draw({ questions: [question('q1', { ch: 'Coronary Artery Disease' })] }), other = draw({ questions: [question('q1', { ch: 'Rhythm' })] });
  const strip = (h, ch) => h.split(ch).join('CH');
  ok('its chapter is said by its icon and its name, and changes nothing else on the card or its options: no hue', plain.includes('id="qTag">[chapter Coronary Artery Disease]Question E(7) · E(Coronary Artery Disease)') && strip(plain, 'Coronary Artery Disease') === strip(other, 'Rhythm') && !/border-left-color|--chapter|#[0-9a-f]{6}/i.test(plain), plain.slice(0, 260));
}

head('the question');
{
  const html = draw();
  ok('its words, through e(), with its number and chapter', html.includes('E(the stem)') && html.includes('Question E(7) · E(Rhythm)'));
  ok('the flagged badge is hidden unless flagged', html.includes('id="qFlagBadge" hidden>') && draw({ flagged: new Set(['q1']) }).includes('id="qFlagBadge">'));
  ok('"annotated" when the reader has marked it', draw({}, { hasMarkup: id => id === 'q1' }).includes('[icon pencil icon-sm] annotated') && !html.includes('annotated</span>'));
  ok('a note that the options are the figure\'s panels, and a question\'s notice, through e()', draw({ questions: [question('q1', { imgopt: true, flag: 'Corrected <x>' })] }).includes('Answer options refer to the labelled panels in the figure.</div>') && draw({ questions: [question('q1', { flag: 'Corrected <x>' })] }).includes('<span>E(Corrected <x>)</span>'));
  const noted = over => { const h = draw(Object.assign({ questions: [question('q1', { flag: 'N<x>' })] }, over)); return [h.split('<span>E(N<x>)</span>').length - 1, h.indexOf('E(N<x>)') > 0 && h.indexOf('E(N<x>)') < h.indexOf('<div class="opts">')]; };
  ok('the notice stands once, above the options, before the answer and after it', J(noted({})) === J([1, true]) && J(noted({ answered: true, selected: 0 })) === J([1, true]), J([noted({}), noted({ answered: true, selected: 0 })]));
  const cols = h => g1(h, /<div class="reading-question">([\s\S]*?)<div class="q-card/);
  ok('a figure question\'s figure has a column of its own, the stem and options another', cols(draw({ questions: [question('q1', { img: true })] })) === '<div class="reading-figs"><div class="fig-zone"></div></div><div class="reading-text">\n    ', cols(draw({ questions: [question('q1', { img: true })] })));
  ok('no figure column for a question without a figure, whose figures are missing or whose list is empty', [{ questions: [question('q1')] }, { questions: [question('q3', { img: true })] }, { questions: [question('q2', { img: true })] }].every(o => cols(draw(o)) === '<div class="fig-zone"></div><div class="reading-text">\n    '), [{ questions: [question('q3', { img: true })] }, { questions: [question('q2', { img: true })] }].map(o => cols(draw(o))).join(' | '));
  /* Where the element that opens at i closes: the end of its own </div>, counting the divs between. */
  const closeOf = (h, i) => { let depth = 0; const re = /<(\/?)div\b[^>]*>/g; re.lastIndex = i; for (let m; (m = re.exec(h));) { depth += m[1] ? -1 : 1; if (!depth) return re.lastIndex; } return -1; };
  const textCol = h => { const i = h.indexOf('<div class="reading-text">'), end = closeOf(h, i), q = h.indexOf('<div class="reading-question">'), qEnd = closeOf(h, q);
    return i < 0 || end < 0 || q < 0 ? null : { inner: h.slice(i, end), between: h.slice(end, qEnd), after: h.slice(qEnd, qEnd + 40) }; };
  const tc = [draw(), draw({ questions: [question('q1', { img: true })], answered: true, selected: 0 })].map(textCol);
  ok('the text column holds the card, the options and the hint, and the question column closes with it, before the explanation', tc.every(t => t && /^<div class="reading-text">\n    <div class="q-card/.test(t.inner) && t.inner.includes('<div class="opts">') && t.inner.includes('kb-hint') && t.between === '</div>' && /^\n    <div class="reading-explanation">/.test(t.after)), tc.map(t => t && J(t.between) + ' ' + J(t.after)).join(' | '));
  ok('with no questions, one line says so', draw({ questions: [] }) === '<div style="padding:60px;text-align:center;color:var(--muted)">No questions found.</div>');
}

head('the options');
{
  const before = optsOf(draw());
  ok('before answering: one for each, by index, its letter and words, not pressed, not disabled, no percentages',
     J(before.map(o => [o.cls, o.idx, o.text, o.pressed, o.dis, o.pct])) === J([['opt', '0', 'E(first)', 'false', false, undefined], ['opt', '1', 'E(second)', 'false', false, undefined]]), J(before));
  const wrong = optsOf(draw({ answered: true, selected: 0 }));
  ok('after a wrong answer: the right one marked right, the chosen one wrong and pressed, all disabled',
     wrong[1].cls === 'opt correct' && wrong[0].cls === 'opt wrong' && wrong[0].pressed === 'true' && wrong[1].pressed === 'false' && wrong.every(o => o.dis), J(wrong.map(o => o.cls)));
  const peers = draw({ answered: true, selected: 0 });
  ok('only answered options get written verdicts, and percentages sit outside the clipped bars',
     !draw().includes('opt-verdict') && peers.includes('class="opt-verdict">Your answer<') && peers.includes('class="opt-verdict">Correct<')
     && (peers.match(/<\/div><\/div>\s*<span class="dist-pct">/g) || []).length === 2);
  ok('with peer figures, each option says its percentage in the ink of right, wrong or neither',
     peers.includes('<span class="opt-pct" style="color:var(--green-ink)">80%</span>') && peers.includes('<span class="opt-pct" style="color:var(--red-ink)">20%</span>'));
  const held = optsOf(draw({ selected: 0, answered: false }));
  ok('before answering no option is pressed, whatever was chosen before', held.every(o => o.pressed === 'false'), J(held.map(o => o.pressed)));
  ok('an option for a figure\'s panel is marked so', draw({ questions: [question('q1', { imgopt: true })] }).includes('class="opt img-opt"'));
}

head('the reveal');
{
  const right = draw({ answered: true, selected: 1 }), wrong = draw({ answered: true, selected: 0 });
  ok('after a right answer: "Correct!", and how many candidates were right', right.includes('<div class="reveal-verdict">Correct!</div>') && right.includes('80% of candidates answered correctly'));
  ok('after a wrong one: the right letter, through e(), and the right answer\'s words', wrong.includes('Incorrect — Answer: E(B)') && wrong.includes('Correct: E(second)'));
  const long = draw({ answered: true, selected: 0, questions: [question('q1', { o: [{ l: 'A', t: 'x' }, { l: 'B', t: 'y'.repeat(70) }] })] });
  ok('a long right answer is cut at 58 letters, through e()', long.includes('Correct: E(' + 'y'.repeat(58) + ')…'));
  ok('the commentary as TextKit.commentary() draws it, which escapes it, handed whole', right.includes('<div class="exp-text">COMMENTARY(one\n\ntwo\nthree)</div>'), g1(right, /<div class="exp-text">([\s\S]*?)<\/div>/));
  ok('the export\'s truncation and its verification are said, naming the bank through e()',
     draw({ answered: true, questions: [question('q1', { tr: true, src: true })] }).includes('The E(Bank<1>) text export truncated this commentary') && draw({ answered: true, questions: [question('q1', { src: true })] }).includes('verified against the E(Bank<1>) source export'));
  ok('nothing is said of the export for a question whose commentary is whole and not verified', !right.includes('exp-trunc'));
  const rows = [...wrong.matchAll(/<div class="(dist-row[^"]*)">/g)].map(m => m[1]);
  ok('in the distribution the right option\'s row is marked right and the chosen one wrong', J(rows) === J(['dist-row wrong-row', 'dist-row correct-row']), J(rows));
  const noFig = draw({ answered: true, selected: 1, questions: [question('q1', { o: [{ l: 'A', t: 'x' }, { l: 'B', t: 'y' }] })] });
  ok('with no figure for the right answer, nothing is said of candidates', g1(noFig, /<div class="reveal-sub">([^<]*)<\/div>/) === '', g1(noFig, /<div class="reveal-sub">([^<]*)<\/div>/));
  ok('the peer distribution where every option has a figure, and not otherwise', right.includes('Answer Distribution') && times(right, 'class="dist-row') === 2 && !draw({ answered: true, questions: [question('q1', { o: [{ l: 'A', t: 'x', p: 1 }, { l: 'B', t: 'y' }] })] }).includes('Answer Distribution'));
  ok('a bar as long as its share, and never shorter than 0.6', right.includes('clip-path:inset(0 80.00% 0 0 round 5px)') && draw({ answered: true, questions: [question('q1', { o: [{ l: 'A', t: 'x', p: 0 }, { l: 'B', t: 'y', p: 100 }] })] }).includes('clip-path:inset(0 99.40% 0 0'));
  ok('no reveal before answering', !draw().includes('reveal-card'));
}

head('how sure, and why missed');
{
  const cf = draw({ answers: { 0: { cf: 2 } } });
  ok('before answering: a chip for each band, the chosen one marked', cf.includes('data-cf="0" aria-pressed="false" data-action="setConfidence">E(Guess)</button>') && cf.includes('class="cf-chip on" type="button" data-cf="2" aria-pressed="true" data-action="setConfidence">E(Sure)'));
  ok('none once answered', !draw({ answered: true }).includes('cf-row') && run(() => M.cfRowHtml(state({ answered: true }), kitOf())) === '');
  const LOG = [{ q: 'q1', why: 'gap' }, { q: 'q2', why: 'slip' }, { q: 'q1', why: 'slip' }];
  const miss = draw({ answered: true, selected: 0 }, {}, LOG);
  ok('after a miss: a chip for each reason, the one last given for this question marked', miss.includes('class="miss-chip on" type="button" data-why="slip" aria-pressed="true" data-action="setMissReason">') && miss.includes('data-why="gap" aria-pressed="false" data-action="setMissReason">'));
  const other = draw({ answered: true, selected: 0 }, {}, [{ q: 'q1', why: 'gap' }, { q: 'q2', why: 'slip' }]);
  ok('a reason given for another question since is not this one\'s', other.includes('class="miss-chip on" type="button" data-why="gap"') && !other.includes('class="miss-chip on" type="button" data-why="slip"'));
  ok('and a way to ask Apex why, by the askApexWhy action', miss.includes('<button class="miss-ask" type="button" data-action="askApexWhy">[icon zap icon-sm] Ask Apex why</button>'));
  ok('none after a right answer', !draw({ answered: true, selected: 1 }, {}, LOG).includes('miss-row') && run(() => M.missRowHtml(state(), LOG, kitOf(), true)) === '');
  const sug = draw({ answered: true, selected: 0 }, {}, [{ q: 'q1', why: 'gap', wa: 1 }]);
  ok('a reason the app suggested from the answer is marked, and said to be a suggestion (src/core/weaklist.js)',
    sug.includes('class="miss-chip on" type="button" data-why="gap"') && sug.includes('Why did you miss it? <span class="miss-suggestion">Suggested from how you answered. Tap to confirm or choose another.</span>'));
  const chosen = draw({ answered: true, selected: 0 }, {}, [{ q: 'q1', why: 'gap', wa: 0 }]);
  ok('one the reader chose is not', chosen.includes('<span class="miss-lab">Why did you miss it?</span>') && !miss.includes('Suggested from'));
}

head('a miss dealt again (src/core/weaklist.js)');
{
  const again = draw({ questions: [question('q1'), question('q2'), question('q1')], qIdx: 2 });
  ok('the question dealt again says so, and that only the first answer counts', times(again, 'class="src-badge retry-badge"') === 1 && again.includes('[icon repeat icon-sm] again: missed earlier in this session, and only the first answer counts'));
  ok('its first showing, and every other question, does not', !draw({ questions: [question('q1'), question('q2'), question('q1')], qIdx: 0 }).includes('retry-badge') && !draw().includes('retry-badge'));
}

head('the review ratings');
{
  const html = draw({ mode: 'due', answered: true, selected: 1, srs: { q1: { tag: 'card' } } });
  const rates = [...html.matchAll(/<button class="rate-btn" style="--rc:([^"]*)" data-action="rateReview" data-grade="(\d+)">\s*<span class="rate-label">([^<]*)<\/span>\s*<span class="rate-sched">([^<]*)<\/span>/g)].map(m => m.slice(1));
  ok('in a review, answered and not yet rated: a button for each rating, with when the card would come back', J(rates) === J([['#E00', '1', 'Again', 'IVL(card/1)'], ['#0A0', '3', 'Good', 'IVL(card/3)']]), J(rates));
  ok('and the flag in the prompt, with no other action', html.includes('<div class="rate-flag"><button class="btn btn-flag" id="qFlag"') && actions(html).length === 0, J(actions(html)));
  /* In the reveal they were under a figure's question, off the screen. A sticky part is held only inside its parent, so the
     prompt has to be the quiz's own child: as deep as the columns and the actions row beside it. verify-stage2 measures it. */
  ok('and the ratings are the quiz\'s own child, after the columns and before the actions, so they can be held at the foot', (() => {
    const depth = c => { const i = html.indexOf(c); return i < 0 ? -1 : (html.slice(0, i).match(/<div\b/g) || []).length - (html.slice(0, i).match(/<\/div>/g) || []).length; };
    const at = ['class="reading-columns', 'class="rate-prompt', 'class="actions'];
    return at.every(c => depth(c) === 2) && html.indexOf(at[0]) < html.indexOf(at[1]) && html.indexOf(at[1]) < html.indexOf(at[2]); })());
  ok('once rated, no ratings', !draw({ mode: 'due', answered: true, answers: { 0: { rated: true } } }).includes('rate-prompt'));
  ok('not in practice', !draw({ mode: 'all', answered: true }).includes('rate-prompt'));
  /* A review's miss answered Certain (src/core/weaklist.js): Again is its one rating, and the prompt says it comes back. */
  const rateBtns = h => [...h.matchAll(/data-action="rateReview" data-grade="(\d+)"/g)].map(m => m[1]);
  const sure = draw({ mode: 'due', answered: true, selected: 0, answers: { 0: { selected: 0, rated: false, cf: 3 } } });
  ok('a review\'s miss answered Certain: Again only, and the prompt says why and that it comes back',
     J(rateBtns(sure)) === J(['1']) && sure.includes('Certain, and wrong: this is rated Again, and comes back before this review ends.'), J(rateBtns(sure)));
  const lessSure = draw({ mode: 'due', answered: true, selected: 0, answers: { 0: { selected: 0, rated: false, cf: 2 } } });
  const sureRight = draw({ mode: 'due', answered: true, selected: 1, answers: { 0: { selected: 1, rated: false, cf: 3 } } });
  ok('a miss answered less sure, or a right answer answered Certain, keeps every rating',
     J(rateBtns(lessSure)) === J(['1', '3']) && J(rateBtns(sureRight)) === J(['1', '3']) && !lessSure.includes('Certain, and wrong'), J([rateBtns(lessSure), rateBtns(sureRight)]));
  const retried = draw({ mode: 'due', questions: [question('q1'), question('q2'), question('q1')], qIdx: 2, answered: true, selected: 0, answers: { 2: { selected: 0, rated: false, cf: 3 } } });
  ok('its retry in the review is not rated again: no ratings, and Next to move on', !retried.includes('rate-prompt') && actions(retried).includes('nextQ'), J(actions(retried)));
}

head('the actions and the keys');
{
  ok('before answering: home, flag and skip; back from the second on', J(actions(draw())) === J(['goHome', 'toggleFlag', 'nextQ']) && J(actions(draw({ qIdx: 1 }))) === J(['goHome', 'prevQ', 'toggleFlag', 'nextQ']) && J(actions(draw({ answered: true }))) === J(['goHome', 'toggleFlag', 'nextQ']), J(actions(draw({ qIdx: 1 }))));
  ok('"Skip" before answering, "Next Question" after, "View Results" at the end', draw().includes('Skip [icon arrow-right icon-sm]') && draw({ answered: true }).includes('Next Question [icon arrow-right icon-sm]') && draw({ answered: true, qIdx: 1 }).includes('View Results [icon arrow-right icon-sm]'));
  ok('the flag is a toggle: named Flag, pressed when on', draw().includes('aria-pressed="false"\n    title="Flag this question') && draw({ flagged: new Set(['q1']) }).includes('class="btn btn-flag on" id="qFlag" type="button" data-action="toggleFlag" aria-pressed="true"'));
  ok('a wide screen is told the keys, the letters of this question\'s options, through e()', draw().includes('Press <kbd>E(A)</kbd><kbd>E(B)</kbd> to answer') && draw({ answered: true }).includes('Press <kbd>Enter</kbd> or <kbd>Space</kbd> for next'));
  const three = draw({ qIdx: 1, questions: [question('q1'), question('q2', { o: [{ l: 'A', t: 'x' }, { l: 'B', t: 'y' }, { l: 'C', t: 'z' }] })] });
  ok('the letters are those of the question on screen', three.includes('Press <kbd>E(A)</kbd><kbd>E(B)</kbd><kbd>E(C)</kbd> to answer'));
  /* An imported bank's own text: letters and numbers reach the page as every other word of it does. */
  const bad = '<img src=x>', planted = draw({ answered: true, selected: 0, questions: [question('q1', { n: bad, o: [{ l: bad + 1, t: 'x', p: 20 }, { l: bad + 2, t: 'y', p: 80 }] })] });
  ok('no option letter or question number is written without e()', planted.includes('E(' + bad + ')') && planted.split(bad).length > 5 && !planted.replace(/E\([^)]*\)/g, '').includes(bad), planted.replace(/E\([^)]*\)/g, '').split(bad).length - 1 + ' bare');
  ok('a screen narrower than 768 is told to tap', draw({}, { window: { innerWidth: 767 } }).includes('>Tap to answer</div>') && draw({ answered: true }, { window: { innerWidth: 390 } }).includes('>Tap Next to continue</div>') && !draw({}, { window: { innerWidth: 768 } }).includes('Tap to answer'));
  ok('a wide screen is told the rating keys, and 1 alone after a miss answered Certain; a phone is told neither', (() => {
    const at = (w, x) => draw(Object.assign({ mode: 'due', answered: true }, x || {}), { window: { innerWidth: w } });
    const sureMiss = { selected: 0, answers: { 0: { selected: 0, rated: false, cf: 3 } } };
    return at(1000).includes('<kbd>1</kbd> Again to <kbd>4</kbd> Easy') && at(1000, sureMiss).includes('<kbd>1</kbd> for Again') && !at(1000, sureMiss).includes('<kbd>4</kbd>') && !at(390).includes('<kbd>1</kbd>'); })());
  /* A review's card has no Next until it is rated, and the hint told the reader to tap one. */
  ok('a review waiting for its rating is told to rate it, not to press a Next that is not there', [390, 1000].every(innerWidth => {
    const h = draw({ answered: true, mode: 'due' }, { window: { innerWidth } });
    return h.includes('class="rate-btn"') && !h.includes('data-action="nextQ"') && h.includes('Rate it to continue') && !/Tap Next|for next/.test(h); }));
  /* The keys are offered only once a key is pressed (the page's data-keys; app/css/home-quiz.css): an iPad with no keyboard
     showed "Press A to answer" to a finger. So the hints that name keys say so (kb-keys), and a phone's tap hint does not. */
  ok('the hints that name keys are marked as keys (kb-keys), and a phone\'s hint to tap is not',
     draw().includes('<div class="kb-hint kbd-row kb-keys">Press ') && draw({ answered: true }).includes('<div class="kb-hint kb-keys">Press ')
     && draw({}, { window: { innerWidth: 767 } }).includes('<div class="kb-hint kbd-row">Tap to answer') && draw({ answered: true }, { window: { innerWidth: 767 } }).includes('<div class="kb-hint">Tap Next'));
}

head('it reads what it is given, and changes nothing');
const KIT_READS = new Set(), S_READS = new Set();
{
  const wrote = [];
  const watched = (o, into, name) => new Proxy(o, {
    get(t, k) { if (typeof k === 'string') into.add(k); return t[k]; },
    set(t, k) { wrote.push(name + ' set ' + String(k)); return true; },
    deleteProperty(t, k) { wrote.push(name + ' delete ' + String(k)); return true; },
    defineProperty(t, k) { wrote.push(name + ' define ' + String(k)); return true; },
  });
  const LOG = [{ q: 'q1', why: 'gap' }];
  const sts = [{ questions: [question('q1', { img: true })] }, { answered: true, selected: 0, quizTotal: 2, quizCorrect: 1, resumed: true }, { mode: 'due', answered: true, selected: 1, srs: { q1: { tag: 'c' } } }];
  const outs = sts.map(o => run(() => M.screenHtml(watched(state(Object.assign({ screen: 'quiz', chapter: 'x' }, o)), S_READS, 'S'), watched(LOG, new Set(), 'LOG'), watched(kitOf(), KIT_READS, 'kit'))));
  const names = s => [...s].sort().join(' ');
  ok('of the state it reads the names below and nothing else', !outs.some(o => o.startsWith('THREW')) && names(S_READS) === 'answered answers flagged mode qIdx questions selected srs', names(S_READS));
  ok('of the kit, thirteen names', names(KIT_READS) === 'BANK Calib IMGS RATINGS chIcon commentary e fmtInterval fsrsPreview hasMarkup hasPeers icon window', names(KIT_READS));
  ok('it sets, deletes and defines nothing on any of them', wrote.length === 0, wrote.join(', ') || 'nothing');
  const deep = o => { if (o && typeof o === 'object' && !(o instanceof Set)) { Object.values(o).forEach(deep); Object.freeze(o); } return o; };
  const frozen = run(() => M.screenHtml(deep(state({ answered: true, selected: 0, answers: { 0: { cf: 2 } } })), deep([{ q: 'q1', why: 'gap' }]), deep(kitOf())));
  ok('given everything frozen, it draws the same screen', !frozen.startsWith('THREW') && frozen === draw({ answered: true, selected: 0, answers: { 0: { cf: 2 } } }, {}, [{ q: 'q1', why: 'gap' }]), frozen.slice(0, 60));
}

head('the question\'s figures');
{
  const K = kitOf();
  const F = (q, src, at) => run(() => M.figuresHtml(q, src, at, { e: K.e, icon: K.icon }));
  const L = (q, i, n) => run(() => M.figLabel(q, i, n));
  const lettered = { imgopt: 1, o: ['A', 'B'].map(l => ({ l, t: 'Trace ' + l })) };
  ok('where the commentary\'s figures come before one for each option, each keeps its own name',
     [0, 1, 2, 3].map(i => L(lettered, i, 4)).join() === 'Figure 1,Figure 2,Trace A,Trace B', [0, 1, 2, 3].map(i => L(lettered, i, 4)).join());
  ok('and with fewer figures than options they are figures, by number', L(lettered, 0, 1) === 'Figure' && [0, 1].map(i => L({ ...lettered, o: [...lettered.o, { l: 'C', t: 'Trace C' }] }, i, 2)).join() === 'Figure 1,Figure 2');
  const panels = question('qp', { img: 1, imgopt: 1, o: [{ l: 'A', t: 'ECG A' }, { l: 'B', t: 'ECG B' }] });
  ok('a figure per labelled option is called by the option: "ECG A", "ECG B"', L(panels, 0, 2) === 'ECG A' && L(panels, 1, 2) === 'ECG B', L(panels, 0, 2) + ' / ' + L(panels, 1, 2));
  ok('otherwise one figure is "Figure", and of several each is numbered from 1', L(question('q9'), 0, 3) === 'Figure 1' && L(question('q9'), 2, 3) === 'Figure 3' && L(panels, 0, 1) === 'Figure'
     && L(question('q9'), 1, 2) === 'Figure 2', [L(question('q9'), 0, 3), L(panels, 0, 1), L(question('q9'), 1, 2)].join(' / '));
  const q = question('q1', { img: 1 });
  ok('a question without a figure, or whose figures are not on the device, has none', F(question('q1'), ['f1'], { zoomed: -1, num: 7 }) === '' && F(q, undefined, { zoomed: -1, num: 7 }) === '' && F(q, [], { zoomed: -1, num: 7 }) === '');
  const two = F(q, ['u0', 'u1'], { zoomed: -1, num: 7 });
  const slots = two.split('<div class="fig-slot">').slice(1);
  ok('each picture is a card in a slot of its own, in order', slots.length === 2 && g1(slots[0], /data-fig="(\d+)"/) === '0' && g1(slots[1], /data-fig="(\d+)"/) === '1'
     && g1(slots[0], /<img class="fig-img" src="([^"]*)"/) === 'u0' && g1(slots[1], /<img class="fig-img" src="([^"]*)"/) === 'u1', slots.length + ' slots');
  ok('the card says what it is and that a tap enlarges it, and its picture whose question it is', g1(slots[0], /role="button" tabindex="0"\s+aria-label="([^"]*)"/) === 'E(Figure 1) — tap to enlarge'
     && g1(slots[1], /alt="([^"]*)"/) === 'E(Figure 2) for question E(7)' && times(slots[0], 'Tap to enlarge') === 1 && times(slots[0], '[icon image icon-sm] E(Figure 1)') === 1, g1(slots[1], /alt="([^"]*)"/));
  ok('beside the card, not inside it, a button opens it full screen', /<\/div>\s*<button class="fig-full" type="button" aria-label="Open E\(Figure 1\) full screen"\s+data-action="openQuestionFigures" data-qid="E\(q1\)" data-i="0">\[icon expand icon-sm\]<\/button>\s*<\/div>$/.test(slots[0])
     && slots.every(t => { const pre = t.slice(0, t.indexOf('<button class="fig-full"')); return times(pre, '<div') === times(pre, '</div>'); }), slots[0].slice(-170));
  const z = F(q, ['u0', 'u1'], { zoomed: 1, num: 7 }).split('<div class="fig-slot">').slice(1);
  ok('the one enlarged, and only it, is marked, scaled, and says a tap shrinks it', z.length === 2 && !/fig-card zoomed/.test(z[0]) && /fig-card zoomed/.test(z[1])
     && /transform:scale\(1\);/.test(z[0]) && /transform:scale\(1\.8\) translateY\(10%\);/.test(z[1]) && /tap to shrink/.test(z[1]) && /Tap to shrink/.test(z[1]) && /Tap to enlarge/.test(z[0]),
     z.map(t => (t.match(/transform:[^;]*/) || [''])[0]).join(' | '));
  const lab = F(panels, ['p0', 'p1'], { zoomed: -1, num: 9 });
  ok('a labelled panel is called by its option everywhere, and the number is the one the reader sees', times(lab, 'E(ECG B)') === 4 && times(lab, 'E(Figure') === 0 && times(lab, 'for question E(9)') === 2, times(lab, 'E(ECG B)') + ' uses');
  /* The commentary's own figures (q.figafter, scripts/figure-timing.js) wait for the answer. */
  const mixed = question('q1', { img: 3, figafter: [1, 2] }), IM = { IMGS: { q1: ['u0', 'u1', 'u2'] } };
  const figsIn = h => [...h.matchAll(/data-fig="(\d+)"/g)].map(m => m[1]).join();
  const before = F(mixed, ['u0', 'u1', 'u2'], { zoomed: -1, num: 7 }), after = F(mixed, ['u0', 'u1', 'u2'], { after: true, zoomed: -1, num: 7 });
  ok('the question\'s figures are drawn without the commentary\'s, and the commentary\'s without the question\'s', figsIn(before) === '0' && !/u1|u2/.test(before) && figsIn(after) === '1,2' && !/u0/.test(after), figsIn(before) + ' | ' + figsIn(after));
  ok('and each keeps the name the commentary calls it by', before.includes('E(Figure 1)') && after.includes('E(Figure 2)') && after.includes('E(Figure 3)') && !after.includes('E(Figure 1)'));
  ok('a question none of whose figures wait has nothing to draw under its commentary', F(q, ['u0', 'u1'], { after: true, zoomed: -1, num: 7 }) === '');
  const given = { answered: true, selected: 0 }, at = (fa, o) => draw({ questions: [question('q1', { img: 3, figafter: fa })], ...o }, IM);
  ok('before the answer the screen has no place for them: the question\'s own column, or none where every figure is the commentary\'s',
     /reading-figs/.test(at([1, 2])) && !/reading-figs/.test(at([0, 1, 2])) && !/fig-after/.test(at([1, 2]) + at([0, 1, 2])));
  ok('after it they have one, under the commentary, and the question\'s column stays as it was', /exp-text[\s\S]*<div class="fig-after"><\/div><\/div><\/div>/.test(at([1, 2], given)) && /reading-figs/.test(at([1, 2], given))
     && /fig-after/.test(at([0, 1, 2], given)) && !/reading-figs/.test(at([0, 1, 2], given)), String(at([0, 1, 2], given)).slice(0, 60));
  ok('and a question with none of them, or whose figures are not on the device, has no such place', !/fig-after/.test(at(undefined, given)) && !/fig-after/.test(draw({ questions: [mixed], ...given }, { IMGS: {} })));
  const H = (qq, over) => J(run(() => J(M.figsHeld(qq, state({ screen: 'quiz', questions: [mixed], ...over })))));
  ok('they may not be seen before the answer, in a mock block, or from another question; answered on the quiz screen, they may',
     H(mixed) === J('[1,2]') && H(mixed, { ...given, screen: 'mock' }) === J('[1,2]') && H({ ...mixed }, given) === J('[1,2]') && H(mixed, given) === J('[]') && H(null, given) === J('[]') && H(question('q1'), {}) === J('[]'),
     [H(mixed), H(mixed, given)].join(' '));
  /* Read with its comments blanked: the shell explains itself, and quotes what is looked for. */
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const n = t => page.split(t).length - 1;
  const lines = ['function figLabel(q,i,n){ return QuizScreen.figLabel(q,i,n); }',
    "function buildFigures(q,after){ return QuizScreen.figuresHtml(q,IMGS[q.id],{after,zoomed:S.zoomed,num:S.screen==='mock'&&S.mock?S.mock.i+1:q.n},{e,icon}); }"];
  ok('the page\'s figLabel() and buildFigures() are one line each, handing over the pictures, the one enlarged and the number shown',
     lines.every(l => n(l) === 1) && n('function figLabel(') === 1 && n('function buildFigures(') === 1, lines.filter(l => n(l) !== 1).join(' | ') || 'both');
  ok('and the page keeps no copy of the cards', n('data-action="openQuestionFigures" data-qid=') === 0 && n("'Figure '+(i+1)") === 0);
}

head('the page hands the module what it has, and keeps what the markup names');
{
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw);
  const count = text => page.split(text).length - 1;
  const SLOT = '@@SLOT[src:src/app/quiz.js]@@';
  const LINE = 'function buildQuiz(){ return QuizScreen.screenHtml(S,LOG,{BANK,RATINGS,IMGS,Calib,commentary,hasPeers,hasMarkup,fmtInterval,fsrsPreview,chIcon,e,icon,window}); }';
  ok('buildQuiz() is one line: the state, the log, the colours and the kit', count(LINE) === 1 && count('function buildQuiz(') === 1);
  ok('the module is written into the page once, above that line', count(SLOT) === 1 && page.indexOf(LINE) > page.indexOf(SLOT));
  const handed = String(g1(page, /QuizScreen\.screenHtml\(S,LOG,\{([^}]*)\}\); \}/));
  ok('the kit is the thirteen names the module was seen to ask for, each the page\'s own under its own name', KIT_READS.size === 13 && handed.split(',').sort().join(' ') === [...KIT_READS].sort().join(' '), handed);
  ok('cfRowHtml() and missRowHtml() are no longer the page\'s; fsrsPreview(), fmtInterval() and hasPeers are', count('function cfRowHtml(') === 0 && count('function missRowHtml(') === 0 && count('function fsrsPreview(card,rating,id){') === 1 && count('function fmtInterval(days){') === 1 && count('const hasPeers=q=>') === 1);
  const WORDS = ['How sure?', 'Why did you miss it?', 'Answer Distribution', 'Resumed · start over', 'How well did you know this'];
  ok('and the screen\'s own words are no longer in the page', WORDS.every(t => count(t) === 0), WORDS.map(t => count(t)).join(' '));
  const all = draw({ resumed: true, qIdx: 1 }) + draw({ answered: true, selected: 0 }, {}, [{ q: 'q1', why: null }]) + draw({ mode: 'due', answered: true, selected: 1 });
  const named = [...new Set(actionsOf(all))].sort();
  ok('its markup names eight actions and carries no inline handler (start over is the session\'s, at the head of Apex\'s panel, now)', J(named) === J(['askApexWhy', 'goHome', 'nextQ', 'prevQ', 'rateReview', 'setConfidence', 'setMissReason', 'toggleFlag']) && inlineOf(all).length === 0, named.join(' ') + ' · ' + (inlineOf(all).join(' ') || 'no on* attribute'));
  const TABLES = ['ACTIONS', 'INPUT_ACTIONS', 'CHANGE_ACTIONS'];
  const tableOf = name => (page.match(new RegExp('const ' + name + '=\\{([\\s\\S]*?)\\n\\};')) || [])[1] || '';
  const keyed = (t, n) => (tableOf(t).match(new RegExp('(^|\\s)' + n + ':', 'g')) || []).length;
  const ENTRY = { setConfidence: 'setConfidence:el=>setConfidence(Number(el.dataset.cf)),', setMissReason: 'setMissReason:el=>setMissReason(el.dataset.why),', askApexWhy: 'askApexWhy:()=>askApexWhy(),',
    toggleFlag: 'toggleFlag:()=>toggleFlag(),', rateReview: 'rateReview:el=>rateReview(Number(el.dataset.grade)),', prevQ: 'prevQ:()=>prevQ(),', nextQ: 'nextQ:()=>nextQ(),', quizStartOver: 'quizStartOver:()=>restartQuiz(),', goHome: 'goHome:()=>goHome(),' };
  ok('each is in the page\'s ACTIONS table once, as written, and in neither of the others: the numbers read back as numbers',
     named.length === 8 && named.every(n => ENTRY[n] && tableOf('ACTIONS').split(ENTRY[n]).length === 2 && keyed('ACTIONS', n) === 1 && keyed('INPUT_ACTIONS', n) === 0 && keyed('CHANGE_ACTIONS', n) === 0),
     named.map(n => n + ':' + TABLES.map(t => keyed(t, n)).join('/') + (ENTRY[n] && tableOf('ACTIONS').split(ENTRY[n]).length === 2 ? '' : ' (not as written)')).join(' '));
  const CALLS = ['askApexWhy', 'goHome', 'nextQ', 'prevQ', 'rateReview', 'setConfidence', 'setMissReason', 'toggleFlag'];
  ok('they call eight functions the page declares, once each, and the page listens for taps on the document', CALLS.every(n => count('function ' + n + '(') === 1) && count('Actions.install(document,ACTIONS);') === 1, CALLS.map(n => n + ':' + count('function ' + n + '(')).join(' '));
  /* Marking the question moved into the module (docs/ROADMAP.md, E1): the look-ups are its own, over the document it is handed. */
  const MOD = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'quiz.js'), 'utf8')), inMod = t => MOD.split(t).length - 1;
  ok('the chips confidence() and missReason() repaint are found by the classes the module draws', inMod('doc.querySelectorAll(".cf-chip")') === 1 && inMod('doc.querySelectorAll(".miss-chip")') === 1 && count('querySelectorAll(".cf-chip")') === 0 && count('querySelectorAll(".miss-chip")') === 0 && all.includes('class="cf-chip') && all.includes('class="miss-chip'));
  const ids = ['qFlag', 'qFlagBadge'];
  ok('the ids the module looks up are drawn, and the page no longer looks them up', ids.every(id => inMod("doc.getElementById('" + id + "')") === 1 && count("getElementById('" + id + "')") + count("'#" + id) === 0 && draw().includes('id="' + id + '"')), ids.map(id => id + ':' + inMod("doc.getElementById('" + id + "')") + '/' + (count("getElementById('" + id + "')") + count("'#" + id))).join(' '));

  /* The page's own line and helpers, RATINGS, hasPeers, fsrsPreview() and fmtInterval(), with the real Calib, FSRS and
     ReviewQueue and this module, the clock held at one moment. */
  const whole = (from, to) => { const a = page.indexOf(from); if (a < 0 || page.indexOf(from, a + 1) >= 0) return '\nthrow new Error("not in the page once: ' + from.replace(/["\\]/g, '') + '");\n'; const b = page.indexOf(to, a); return raw.slice(a, b + to.length); };
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const parts = ['calib', 'fsrs', 'reviewqueue', 'textkit'].map(m => read('src/core/' + m + '.js')).concat([whole('function icon(name, cls){', '\n'), whole('const e=s=>', '\n'), whole('function chIcon(ch,cls){', '\n'), whole('const THEME_ENV={', '};\n'), fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'page.js'), 'utf8'),
    whole('const hasPeers=q=>', '\n'), whole('const commentary=t=>', '\n'), whole("const RATINGS=[['again'", '];'), whole('function isoLocal(d){', '\n'), whole('function todayISO(){', '\n'), whole('function fsrsPreview(card,rating,id){', '\n'),
    whole('function fmtInterval(days){', '\n'), read('src/app/quiz.js'), whole('function buildQuiz(){', '\n')]).join('\n');
  const NOW = new Date(2026, 10, 15, 9, 0).getTime();
  class FixedDate extends Date { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } }
  const ctx = { Date: FixedDate, innerWidth: 1194, BANK: { name: 'Test Bank' }, IMGS: { a1: ['f1'] }, CH_ICONS: {}, LOG: [], themeIsDark: () => false, hasMarkup: () => false,
    S: { questions: [{ id: 'a1', ch: 'Valves & more', n: 3, s: 'A <b>stem</b>', ex: 'Why.', o: [{ l: 'A', t: 'One', p: 30 }, { l: 'B', t: 'Two & three', p: 70 }], ci: 1, img: true }], qIdx: 0, selected: 1, answered: true, answers: { 0: { selected: 1 } }, mode: 'due', flagged: new Set(), srs: {}, resumed: false, quizCorrect: 1, quizTotal: 1 } };
  ctx.window = ctx; vm.createContext(ctx);
  const ask = code => { try { return vm.runInContext(code, ctx); } catch (err) { return 'THREW ' + err.message; } };
  const loaded = ask(parts + '\n"loaded"');
  const html = String(ask('buildQuiz()'));
  ok('the page\'s own line draws the question over the real modules, its words escaped by the page\'s e(), its figure in a column of its own', loaded === 'loaded' && html.includes('A &lt;b&gt;stem&lt;/b&gt;') && html.includes('<span class="opt-text">Two &amp; three</span>') && html.includes('<div class="reading-figs"><div class="fig-zone"></div></div>'), String(loaded).slice(0, 60) + ' · ' + html.slice(0, 60));
  const scheds = [...html.matchAll(/<span class="rate-label">([^<]*)<\/span>\s*<span class="rate-sched">([^<]*)<\/span>/g)].map(m => [m[1], m[2]]);
  /* Named by the question's id, as a rating names it (S4): the day a button shows is the day a tap gives. */
  const want = String(ask('JSON.stringify(RATINGS.map(([k,l,g])=>[l, ReviewQueue.fmtInterval(FSRS.update(undefined,g,todayISO(),"a1").ivl)]))'));
  const unnamed = String(ask('JSON.stringify(RATINGS.map(([k,l,g])=>[l, ReviewQueue.fmtInterval(FSRS.update(undefined,g,todayISO()).ivl)]))'));
  ok('for this question, naming the card changes at least one rating\'s day, so the next check can tell (precondition)', want !== unnamed, want + ' vs ' + unnamed);
  ok('a new card\'s four ratings, each with when the real FSRS would bring this card back, as the real ReviewQueue says it', scheds.length === 4 && J(scheds) === want, J(scheds));
  ok('and the page\'s own line draws nothing of where the reader is, which the Apex button holds', !/sb-|q-counter|qstats/.test(html), (html.match(/sb-[a-z]+|q-counter|qstats/g) || []).join(' ') || 'none');
  /* A tap, as the page takes it: the real src/core/actions.js listening on a stand-in document over the page's own
     tables, with a recording stand-in for each function they call, and as the element each button the page's own line
     drew over the real Calib and RATINGS, its attributes read back as a browser reads them, in the order drawn. Three
     drawings: a review waiting for its rating; a resumed session's second question, not yet answered; and a miss. */
  const rating = html;
  ask(`S.questions.push({ id: 'a2', ch: 'Valves & more', n: 4, s: 'S', ex: 'E', o: [{ l: 'A', t: 'x' }, { l: 'B', t: 'y' }], ci: 0 }); S.qIdx = 1; S.answered = false; S.selected = null; S.mode = 'all'; S.resumed = true; S.answers = {};`);
  const asking = String(ask('buildQuiz()'));
  ask(`S.answered = true; S.selected = 1; S.resumed = false; LOG.push({ q: 'a2', why: null });`);
  const missed = String(ask('buildQuiz()'));
  const tcalls = [];
  const tctx = { tcalls }; tctx.window = tctx; vm.createContext(tctx);
  const tables = TABLES.map(t => (page.match(new RegExp('const ' + t + '=\\{[\\s\\S]*?\\n\\};')) || ['const ' + t + '={};'])[0].replace(/^const /, 'var ')).join('\n');
  const called = [...new Set([...tables.matchAll(/([A-Za-z_$][\w$]*)\(/g)].map(m => m[1]))].filter(n => n !== 'Number');
  vm.runInContext(read('src/core/actions.js') + '\nvar S={chapter:null}, offlineJob={busy:false};\n'
    + called.map(n => `function ${n}(){ tcalls.push(${J(n)} + (arguments.length ? " " + JSON.stringify([].slice.call(arguments)) : "")); }`).join('\n') + '\n' + tables
    + '\nvar listeners=[]; var doc={ addEventListener:(t,f)=>listeners.push([t,f]), removeEventListener(){}, contains:()=>true };\nActions.install(doc,ACTIONS);\nActions.install(doc,INPUT_ACTIONS,"input");\nActions.install(doc,CHANGE_ACTIONS,"change");', tctx);
  const unescape = v => v.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const tapAll = h => { tcalls.length = 0; [...h.matchAll(/<button\b([^>]*)>/g)].forEach(m => {
    const at = Object.fromEntries([...m[1].matchAll(/([a-z-]+)="([^"]*)"/g)].map(x => [x[1], unescape(x[2])]));
    const dataset = Object.fromEntries(Object.keys(at).filter(k => k.startsWith('data-')).map(k => [k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()), at[k]]));
    const el = { nodeType: 1, dataset, getAttribute: k => (k in at ? at[k] : null), closest: sel => (sel === '[data-action]' && 'data-action' in at ? el : null) };
    tctx.listeners.filter(l => l[0] === 'click').forEach(l => l[1]({ type: 'click', target: el })); }); return tcalls.slice(); };
  const tr = tapAll(rating), ta = tapAll(asking), tm = tapAll(missed);
  ok('tapped through the real Actions and the page\'s tables, waiting for a rating: the flag, on the prompt\'s own line, then each rating with its grade as a number (Again 1 to Easy 4)',
     J(tr) === J(['toggleFlag', 'rateReview [1]', 'rateReview [2]', 'rateReview [3]', 'rateReview [4]']), J(tr));
  ok('a resumed session\'s second question (start over is in Apex\'s panel): each band as a number, home, back, flag and skip',
     J(ta) === J(['setConfidence [0]', 'setConfidence [1]', 'setConfidence [2]', 'setConfidence [3]', 'goHome', 'prevQ', 'toggleFlag', 'nextQ']), J(ta));
  ok('a miss: each of the real reasons, Ask Apex why, home, back, flag and next',
     J(tm) === J(['setMissReason ["gap"]', 'setMissReason ["misread"]', 'setMissReason ["mixed"]', 'setMissReason ["slip"]', 'setMissReason ["guess"]', 'askApexWhy', 'goHome', 'prevQ', 'toggleFlag', 'nextQ']), J(tm));

}

head('answering and moving through a quiz (docs/ROADMAP.md, E1)');
{
  /* The module's four over an env that writes down what it is asked, in order, and a stand-in document. A deck of three:
     a (right answer 1 of 3 options), b and c. Every answer is worked out here. */
  const W = require('../src/app/quiz.js').QuizScreen;
  const WL = require('../src/core/weaklist.js').WeakList;
  const Q = k => ({ id: 'q' + k, ci: 1, o: [{ l: 'A', t: 'x' }, { l: 'B', t: 'right' }, { l: 'C', t: 'z' }] });
  const make = o => {
    o = o || {}; const log = [];
    const S = Object.assign({ screen: 'quiz', questions: [Q(0), Q(1), Q(2)], qIdx: 0, answers: {}, answered: false, selected: null, quizTotal: 0, quizCorrect: 0, mode: 'all', chapter: 'V', resumed: true, mockLast: null }, o.S || {});
    const LOG = o.LOG || [];
    const env = { state: () => S, weak: () => WL, log: () => LOG, saveLog: () => log.push('saveLog'), record: (q, ok, mode, x) => log.push('record ' + q.id + ' ' + ok + ' ' + mode + ' ' + J(x)), seed: (q, ok, cf, mode) => log.push('seed ' + q.id + ' ' + ok + ' ' + cf + ' ' + mode),
      recordResume: () => log.push('recordResume'), saveResume: () => log.push('saveResume'), clearResume: (ch, mode) => { log.push('clearResume ' + ch + ' ' + mode); return !!o.cleared; },
      save: () => log.push('save'), render: () => log.push('render ' + S.screen + ' ' + S.qIdx), top: () => log.push('top'), announce: (ok, corr) => { log.push('announce ' + ok + ' ' + corr.t); if (o.announceThrows) throw new Error('x'); },
      blip: (host, ok) => { log.push('blip ' + (host && host.id) + ' ' + ok); if (o.blipThrows) throw new Error('y'); }, haptic: ok => { log.push('haptic ' + ok); if (o.hapticThrows) throw new Error('h'); }, focus: sel => log.push('focus ' + sel),
      restore: () => log.push('restore'), quiet: () => log.push('quiet'), mark: () => log.push('mark'), studied: () => log.push('studied'), summarise: () => { log.push('summarise'); if (o.summaryThrows) throw new Error('z'); } };
    return { S, env, log, LOG };
  };
  const doc = { querySelector: sel => (sel === '.reveal-header' ? { id: 'verdict' } : null) };

  /* select() */
  let w = make({ S: { answers: { 0: { cf: 2 } } } }); W.select(doc, 1, w.env);
  ok('select() of the right option: counted right, logged with the pick, its first card seeded with the confidence chosen before, kept, saved and drawn, then said, focused, blipped and felt',
     w.S.quizTotal === 1 && w.S.quizCorrect === 1 && w.S.selected === 1 && w.S.answered === true && J(w.S.answers[0]) === J({ selected: 1, rated: false, cf: 2 })
     && J(w.log) === J(['record q0 true all {"pick":1}', 'seed q0 true 2 all', 'recordResume', 'save', 'render quiz 0', 'announce true right', 'focus .reveal-header', 'blip verdict true', 'haptic true']), J(w.log));
  w = make(); W.select(doc, 0, w.env);
  ok('select() of a wrong option: counted, not right, with no confidence chosen', w.S.quizTotal === 1 && w.S.quizCorrect === 0 && J(w.S.answers[0]) === J({ selected: 0, rated: false, cf: null }) && w.log[0] === 'record q0 false all {"pick":0}' && w.log[1] === 'seed q0 false null all', J(w.log.slice(0, 2)));
  /* A miss comes back (src/core/weaklist.js). */
  w = make(); W.select(doc, 0, w.env);
  ok('select() of a wrong option in a practice deck deals the question once more, at the end', J(w.S.questions.map(q => q.id)) === J(['q0', 'q1', 'q2', 'q0']), J(w.S.questions.map(q => q.id)));
  w = make(); W.select(doc, 1, w.env);
  ok('a right answer is not dealt again', w.S.questions.length === 3);
  const noRetry = ['due', 'exam', 'mockreview'].map(mode => { const x = make({ S: { mode } }); W.select(doc, 0, x.env); return x.S.questions.length; });
  ok('nor is a miss in a review, a mock block or its review', J(noRetry) === J([3, 3, 3]), J(noRetry));
  /* Except a review's miss answered Certain (Memorizer's rateWith). */
  const byCf = [3, 2, null].map(cf => { const x = make({ S: { mode: 'due', answers: { 0: { cf } } } }); W.select(doc, 0, x.env); return x.S.questions.map(q => q.id).join(','); });
  ok('a miss in a review answered Certain is dealt once more at the end; a less sure one is not', J(byCf) === J(['q0,q1,q2,q0', 'q0,q1,q2', 'q0,q1,q2']), J(byCf));
  w = make({ S: { questions: [Q(0), Q(1), Q(2), Q(0)], qIdx: 3, quizTotal: 3, quizCorrect: 2 }, LOG: [{ q: 'q0', why: null }] }); W.select(doc, 0, w.env);
  ok('the question dealt again is answered but not counted, logged or carded, and not dealt a third time',
    w.S.quizTotal === 3 && w.S.quizCorrect === 2 && w.S.answered === true && J(w.S.answers[3]) === J({ selected: 0, rated: false, cf: null }) && !w.log.some(l => /^(record|seed) /.test(l)) && w.S.questions.length === 4, J(w.log.slice(0, 3)));
  ok('missed again, its first answer\'s row is given "did not know it" as a suggestion, and the log saved soon', w.LOG[0].why === 'gap' && w.LOG[0].wa === 1 && w.log.includes('saveLog'), J(w.LOG));
  w = make({ S: { answers: { 0: { cf: 0 } } }, LOG: [{ q: 'q0', why: null }] }); W.select(doc, 0, w.env);
  ok('a miss marked Guess before answering is given "guessed" as a suggestion', w.LOG[0].why === 'guess' && w.LOG[0].wa === 1, J(w.LOG));
  w = make({ S: { answers: { 0: { cf: 3 } } }, LOG: [{ q: 'q0', why: null }] }); W.select(doc, 0, w.env);
  ok('a miss marked Certain is given nothing: the reader says why', w.LOG[0].why === null && !('wa' in w.LOG[0]) && !w.log.includes('saveLog'), J(w.LOG));
  w = make({ S: { answered: true } }); W.select(doc, 1, w.env); const once = w.log.length;
  w = make(); W.select(doc, 3, w.env); const beyond = w.log.length + w.S.quizTotal; W.select(doc, -1, w.env);
  ok('select() once answered, or of an option the question does not have: nothing', once === 0 && beyond === 0 && w.log.length === 0 && w.S.answered === false, once + ' ' + beyond);
  w = make({ announceThrows: true, blipThrows: true }); const r = (() => { try { W.select(doc, 1, w.env); return 'ran'; } catch (err) { return 'THREW ' + err.message; } })();
  w = make({ hapticThrows: true }); const rh = (() => { try { W.select(doc, 0, w.env); return 'ran'; } catch (err) { return 'THREW ' + err.message; } })();
  ok('select(): a haptic that fails is let go too, and the answer stands', rh === 'ran' && w.S.answered && w.log[w.log.length - 1] === 'haptic false', rh);
  w = make({ announceThrows: true, blipThrows: true }); const r2 = (() => { try { W.select(doc, 1, w.env); return 'ran'; } catch (err) { return 'THREW ' + err.message; } })();
  ok('select(): a verdict, a focus or a blip that fails stops neither the answer nor the haptic', r === 'ran' && r2 === 'ran' && w.S.answered && w.log[w.log.length - 1] === 'haptic true' && !w.log.includes('focus .reveal-header'), J(w.log.slice(-3)));

  /* next(), prev(), goTo() */
  const arrived = i => ['restore', 'render quiz ' + i, 'quiet', 'focus .q-card', 'mark', 'saveResume'];
  w = make(); W.next(w.env);
  ok('next(): at its top, the next question drawn fresh, the live region quiet, the keyboard on the card, the moment noted, the place kept', w.S.qIdx === 1 && J(w.log) === J(['top', ...arrived(1)]), J(w.log));
  w = make({ S: { qIdx: 2, quizTotal: 3 } }); W.next(w.env);
  ok('next() on the last question: the deck counted as studied, the resume cleared, saved because nothing was there to clear, the results shown, and the session summarised',
     w.S.screen === 'results' && w.S.resumed === false && w.S.qIdx === 2 && J(w.log) === J(['top', 'studied', 'clearResume V all', 'save', 'render results 2', 'summarise']), J(w.log));
  w = make({ S: { qIdx: 2, quizTotal: 3 }, cleared: true }); W.next(w.env);
  ok('next() on the last, with a resume to clear: clearing it saves, so no second save', J(w.log) === J(['top', 'studied', 'clearResume V all', 'render results 2', 'summarise']), J(w.log));
  w = make({ S: { qIdx: 2, quizTotal: 0 } }); W.next(w.env);
  ok('next() on the last with nothing answered: not studied, and not saved', J(w.log) === J(['top', 'clearResume V all', 'render results 2', 'summarise']), J(w.log));
  w = make({ S: { qIdx: 2, quizTotal: 2, mode: 'mockreview', mockLast: { ids: [] } }, summaryThrows: true }); const rr = (() => { try { W.next(w.env); return 'ran'; } catch (err) { return 'THREW'; } })();
  ok('next() at the end of a mock review: not studied, back to the mock report; a summary that fails is let go', rr === 'ran' && w.S.screen === 'mockreport' && !w.log.includes('studied') && !w.log.includes('save'), J(w.log));
  w = make({ S: { qIdx: 2, mode: 'mockreview', mockLast: null } }); W.next(w.env);
  ok('next() at the end of a mock review with no report kept: the results', w.S.screen === 'results', w.S.screen);
  w = make({ S: { screen: 'study' } }); W.next(w.env);
  ok('next() off the quiz: nothing', w.log.length === 0 && w.S.qIdx === 0, J(w.log));
  w = make({ S: { qIdx: 2 } }); W.prev(w.env); const back = J(w.log) + w.S.qIdx;
  w = make(); W.prev(w.env);
  ok('prev(): the question before, arrived at as next() arrives; on the first, nothing', back === J(['top', ...arrived(1)]) + '1' && w.log.length === 0 && w.S.qIdx === 0, back);
  w = make(); W.goTo(2, w.env);
  ok('goTo(): straight to that question, arrived at as next() arrives', w.S.qIdx === 2 && J(w.log) === J(['top', ...arrived(2)]), J(w.log));
  w = make({ S: { qIdx: 1 } }); W.goTo(1, w.env); W.goTo(3, w.env); W.goTo(-1, w.env); W.goTo(NaN, w.env);
  ok('goTo() of the question on screen, or of none in the session: nothing', w.log.length === 0 && w.S.qIdx === 1, J(w.log));

  /* What the four ask of the env. */
  const names = new Set(), spyOf = x => new Proxy(x.env, { get: (t, k) => { names.add(String(k)); return t[k]; } });
  const a = make(); W.select(doc, 1, spyOf(a)); W.next(spyOf(a)); W.prev(spyOf(a)); W.goTo(2, spyOf(a)); W.next(spyOf(a));
  const b = make({ S: { answers: { 0: { cf: 0 } } }, LOG: [{ q: 'q0', why: null }] }); W.select(doc, 0, spyOf(b));
  const NAMES = ['announce', 'blip', 'clearResume', 'focus', 'haptic', 'log', 'mark', 'quiet', 'record', 'recordResume', 'render', 'restore', 'save', 'saveLog', 'saveResume', 'seed', 'state', 'studied', 'summarise', 'top', 'weak'];
  ok('the four ask the env for twenty-one names and no other', NAMES.length === 21 && J([...names].sort()) === J(NAMES), J([...names].sort()));

  /* The page: four one-line names over one env, the bodies gone. */
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw), count = t => page.split(t).length - 1, SLOT = '@@SLOT[src:src/app/quiz.js]@@';
  const LINES = ['function selectOpt(idx){ QuizScreen.select(document,idx,QUIZ_ENV); }', 'function nextQ(){ QuizScreen.next(QUIZ_ENV); }', 'function prevQ(){ QuizScreen.prev(QUIZ_ENV); }', 'function goToQ(i){ QuizScreen.goTo(i,QUIZ_ENV); }'];
  ok('the page keeps the four names, each one line over the page\'s env, below the module\'s slot', LINES.every(l => count(l) === 1 && page.indexOf(l) > page.indexOf(SLOT)), LINES.map(l => count(l)).join(' '));
  const ENV = (page.match(/const QUIZ_ENV=\{[\s\S]*?\};/) || [''])[0];
  const LENDS = ['state:()=>S', 'weak:()=>WeakList', 'log:()=>LOG', 'saveLog:()=>saveLogSoon()', 'record:(q,ok,mode,extra)=>recordAnswer(q,ok,mode,extra)', 'seed:(q,ok,cf,mode)=>seedFirstCard(q,ok,cf,mode)', 'recordResume:()=>recordResume()', 'saveResume:()=>saveResume()',
    'clearResume:(ch,mode)=>clearResume(ch,mode)', 'save:()=>save()', 'render:()=>render()', 'top:()=>toTop()', 'announce:(ok,corr)=>announceResult(ok,corr)', 'blip:(host,ok)=>feedbackBlip(host,ok)',
    'haptic:ok=>hapticAnswer(ok)', 'focus:sel=>focusEl(sel)', 'restore:()=>restoreQuizState()', 'quiet:()=>clearAnnounce()', 'mark:()=>markShown()', 'studied:()=>logStudyCompletion()', 'summarise:()=>summariseSession()'];
  const lent = ENV.replace(/^const QUIZ_ENV=\{|\};$/g, '').replace(/\s*\n\s*/g, '');
  ok('the env lends the twenty-one names, each the page\'s own, asked when used', count('const QUIZ_ENV={') === 1 && LENDS.every(l => ENV.includes(l)) && lent.length === LENDS.join(',').length, lent.slice(0, 160));
  const GONE = ['recordAnswer(q,ok,S.mode,{pick:idx})', "S.screen=S.mode==='mockreview'&&S.mockLast?'mockreport':'results'", 'S.qIdx--;restoreQuizState()', 'S.qIdx=i;restoreQuizState()', "feedbackBlip(document.querySelector('.reveal-header'),ok)"];
  ok('and the bodies are no longer the page\'s', GONE.every(t => count(t) === 0), GONE.map(t => t.slice(0, 22) + ':' + count(t)).join(' '));
}

head('marking the question: how sure, why missed and the flag (docs/ROADMAP.md, E1)');
{
  /* The module's four over the real FlagSet, an env that writes down what it is asked, and stand-in chips and buttons
     that say what they were told. Every answer is worked out here. */
  const W = require('../src/app/quiz.js').QuizScreen;
  const FS = require('../src/core/flagset.js').FlagSet;
  const chip = (attr, v) => { const set = new Set(), at = {}; return { dataset: { [attr]: v }, at, set, classList: { toggle: (c, on) => (on ? set.add(c) : set.delete(c)) }, setAttribute: (k, val) => { at[k] = val; } }; };
  const make = o => {
    o = o || {}; const log = [];
    const S = Object.assign({ screen: 'quiz', questions: [{ id: 'q0' }, { id: 'q1' }], qIdx: 0, answers: {}, answered: false, flagged: new Set(['zz']) }, o.S || {});
    const LOG = o.LOG || [{ q: 'q0', why: null }, { q: 'q1', why: null }, { q: 'q0', why: 'gap' }];
    const env = { state: () => S, weak: () => require('../src/core/weaklist.js').WeakList, log: () => LOG, saveLog: () => { log.push('saveLog'); if (o.saveThrows) throw new Error('s'); }, flags: () => FS, flagged: () => [...S.flagged].filter(id => id !== 'zz'),
      save: () => log.push('save'), paintFlag: on => log.push('paintFlag ' + on) };
    const cf = [0, 1, 2, 3].map(n => chip('cf', String(n))), miss = ['gap', 'misread', 'slip'].map(k => chip('why', k));
    const writes = [], live = { set textContent(v) { writes.push(v); } };
    const els = Object.assign({ srLive: live }, o.els || {});
    const doc = { querySelectorAll: sel => (sel === '.cf-chip' ? cf : sel === '.miss-chip' ? miss : []), getElementById: id => els[id] || null };
    return { S, LOG, env, log, cf, miss, writes, doc };
  };
  const pressed = cs => cs.map(c => (c.set.has('on') ? '1' : '0') + c.at['aria-pressed']).join(' ');

  /* confidence() */
  let w = make(); W.confidence(w.doc, 2, w.env);
  ok('confidence(): before answering, the band chosen for this question, and its chip alone marked and pressed', J(w.S.answers[0]) === J({ selected: null, rated: false, cf: 2 }) && pressed(w.cf) === '0false 0false 1true 0false', pressed(w.cf));
  W.confidence(w.doc, 2, w.env);
  ok('confidence() of the band already chosen takes it back, and no chip is marked', w.S.answers[0].cf === null && pressed(w.cf) === '0false 0false 0false 0false', pressed(w.cf));
  w = make({ S: { answers: { 0: { selected: null, rated: false, cf: 1 } } } }); W.confidence(w.doc, 3, w.env);
  ok('confidence() of another band moves the mark to it', w.S.answers[0].cf === 3 && pressed(w.cf) === '0false 0false 0false 1true', pressed(w.cf));
  w = make({ S: { answered: true } }); W.confidence(w.doc, 2, w.env);
  ok('confidence() once answered: nothing chosen, nothing marked', !(0 in w.S.answers) && pressed(w.cf) === '0undefined 0undefined 0undefined 0undefined', pressed(w.cf));

  /* missReason() */
  w = make(); W.missReason(w.doc, 'misread', w.env);
  ok('missReason(): the reason set on this question\'s newest answer in the log, the older left, its chip alone marked, the log saved soon',
     w.LOG[2].why === 'misread' && w.LOG[0].why === null && pressed(w.miss) === '0false 1true 0false' && J(w.log) === J(['saveLog']), J([w.LOG.map(x => x.why), pressed(w.miss)]));
  ok('missReason(): the reason chosen is the reader\'s own, which no suggestion replaces', w.LOG[2].wa === 0, J(w.LOG[2]));
  w = make({ LOG: [{ q: 'q0', why: 'guess', wa: 1 }] }); W.missReason(w.doc, 'misread', w.env);
  ok('missReason() over a suggestion: the reader\'s choice replaces it', w.LOG[0].why === 'misread' && w.LOG[0].wa === 0, J(w.LOG[0]));
  w = make({ LOG: [{ q: 'q0', why: 'guess', wa: 1 }] }); W.missReason(w.doc, 'guess', w.env);
  ok('missReason(): tapping the suggested reason confirms it as the reader’s own', w.LOG[0].why === 'guess' && w.LOG[0].wa === 0, J(w.LOG[0]));
  w = make(); W.missReason(w.doc, 'gap', w.env);
  ok('missReason() of the reason already set takes it back', w.LOG[2].why === null && pressed(w.miss) === '0false 0false 0false', pressed(w.miss));
  w = make({ S: { qIdx: 1 }, LOG: [{ q: 'q0', why: null }] }); const rn = (() => { try { W.missReason(w.doc, 'gap', w.env); return 'ran'; } catch (err) { return 'THREW ' + err.message; } })();
  ok('missReason() with no answer of this question in the log: nothing set, marked or saved, and nothing thrown', rn === 'ran' && w.LOG[0].why === null && w.log.length === 0 && pressed(w.miss) === '0undefined 0undefined 0undefined', rn + ' ' + J(w.log));
  w = make({ saveThrows: true }); const r = (() => { try { W.missReason(w.doc, 'slip', w.env); return 'ran'; } catch (err) { return 'THREW'; } })();
  ok('missReason(): a log that cannot be saved is let go, and the reason stands', r === 'ran' && w.LOG[2].why === 'slip', r);

  /* flag() and paintFlag() */
  w = make(); W.flag(w.doc, w.env);
  ok('flag(): the question flagged, saved, painted by the page\'s paintFlag(), and a screen reader told how many are flagged now',
     w.S.flagged.has('q0') && J(w.log) === J(['save', 'paintFlag true']) && J(w.writes) === J(['', FS.said(true, 1)]), J([w.log, w.writes]));
  w = make({ S: { flagged: new Set(['q0', 'zz']) } }); W.flag(w.doc, w.env);
  ok('flag() of a flagged question unflags it, and says so', !w.S.flagged.has('q0') && J(w.log) === J(['save', 'paintFlag false']) && w.writes[1] === FS.said(false, 0), J(w.writes));
  w = make({ S: { screen: 'study' } }); W.flag(w.doc, w.env);
  ok('flag() off the quiz: nothing', w.log.length === 0 && !w.S.flagged.has('q0'), J(w.log));
  const btn = chip('x', ''), badge = { hidden: null };
  w = make({ els: { qFlag: btn, qFlagBadge: badge } }); W.paintFlag(w.doc, true, w.env); const onState = [btn.set.has('on'), btn.at['aria-pressed'], badge.hidden];
  W.paintFlag(w.doc, false, w.env);
  ok('paintFlag(): the button pressed and the badge shown, then neither', J(onState) === J([true, 'true', false]) && J([btn.set.has('on'), btn.at['aria-pressed'], badge.hidden]) === J([false, 'false', true]), J(onState));
  w = make(); const rp = (() => { try { W.paintFlag(w.doc, true, w.env); return 'ran'; } catch (err) { return 'THREW'; } })();
  ok('paintFlag() with neither on screen: nothing, and nothing thrown', rp === 'ran', rp);

  /* What the four ask of the env. */
  const names = new Set(), spyOf = x => new Proxy(x.env, { get: (t, k) => { names.add(String(k)); return t[k]; } });
  const a = make(); W.confidence(a.doc, 1, spyOf(a)); W.missReason(a.doc, 'gap', spyOf(a)); W.flag(a.doc, spyOf(a)); W.paintFlag(a.doc, true, spyOf(a));
  ok('the four ask the env for eight names and no other', J([...names].sort()) === J(['flagged', 'flags', 'log', 'paintFlag', 'save', 'saveLog', 'state', 'weak']), J([...names].sort()));

  /* The page: four one-line names over one env, the bodies gone. */
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw), count = t => page.split(t).length - 1, SLOT = '@@SLOT[src:src/app/quiz.js]@@';
  const LINES = ['function setConfidence(n){ QuizScreen.confidence(document,n,QUIZ_MARK_ENV); }', 'function setMissReason(k){ QuizScreen.missReason(document,k,QUIZ_MARK_ENV); }',
    'function toggleFlag(){ QuizScreen.flag(document,QUIZ_MARK_ENV); }', 'function paintFlag(on){ QuizScreen.paintFlag(document,on,QUIZ_MARK_ENV); }'];
  ok('the page keeps the four names, each one line over the page\'s env, below the module\'s slot', LINES.every(l => count(l) === 1 && page.indexOf(l) > page.indexOf(SLOT)), LINES.map(l => count(l)).join(' '));
  const ENV = 'const QUIZ_MARK_ENV={state:()=>S,weak:()=>WeakList,log:()=>LOG,saveLog:()=>saveLogSoon(),flags:()=>FlagSet,flagged:()=>flaggedQs(),save:()=>save(),\n  paintFlag:on=>paintFlag(on)};';
  ok('the env lends those eight, each the page\'s own, asked when used', count(ENV) === 1 && count('const QUIZ_MARK_ENV=') === 1, count(ENV) + ' env line(s)');
  const GONE = ['a.cf = (a.cf===n) ? null : n;', 'LOG[hit].why = (LOG[hit].why===k) ? null : k;', 'const on=FlagSet.toggle(S.flagged,q.id);', "g.hidden=!on;"];
  ok('and the bodies are no longer the page\'s', GONE.every(t => count(t) === 0), GONE.map(t => t.slice(0, 22) + ':' + count(t)).join(' '));
}

head('rating the answer on screen (docs/ROADMAP.md, E1)');
{
  /* The module's rate() over an env that writes down what it is asked, in order. Every answer is worked out here. */
  const W = require('../src/app/quiz.js').QuizScreen;
  const make = o => {
    o = o || {}; const log = [];
    const S = Object.assign({ questions: [{ id: 'q0' }, { id: 'q1' }], qIdx: 0, answered: true, answers: { 0: { selected: 1, rated: false, cf: null } }, srs: { q0: { due: 'old' } } }, o.S || {});
    const env = { state: () => S, observe: d => { log.push('observe ' + d); return o.observed === undefined ? { queue: 'Q' } : o.observed; }, today: () => '2026-11-30',
      progress: () => ({ creditDueReview: (queue, id) => log.push('credit ' + queue + ' ' + id) }), logReview: (q, g, ok, mode) => log.push('logReview ' + q.id + ' ' + g + ' ' + ok + ' ' + mode),
      preview: (card, g, id) => { log.push('preview ' + J(card) + ' ' + g + ' ' + id); return { due: 'new', g }; }, logRated: () => log.push('logRated'), streak: () => log.push('streak'),
      save: () => log.push('save'), next: () => log.push('next') };
    return { S, env, log };
  };
  let w = make(); W.rate(3, w.env);
  ok('rate(): today\'s queue noted and this question credited to it, the rating logged as right, the card scheduled from the one it had, marked rated, counted, saved, and the next question by its name',
     J(w.log) === J(['observe 2026-11-30', 'credit Q q0', 'logReview q0 3 true review', 'preview {"due":"old"} 3 q0', 'logRated', 'streak', 'save', 'next']) && J(w.S.srs.q0) === J({ due: 'new', g: 3 }) && w.S.answers[0].rated === true, J(w.log));
  w = make(); W.rate(1, w.env);
  ok('rate() below 2 is logged as wrong; 2 is right', w.log[2] === 'logReview q0 1 false review' && (() => { const x = make(); W.rate(2, x.env); return x.log[2] === 'logReview q0 2 true review'; })(), w.log[2]);
  w = make({ observed: null }); W.rate(3, w.env);
  ok('rate() when noting the queue gives nothing: no credit, the rest as before', J(w.log) === J(['observe 2026-11-30', 'logReview q0 3 true review', 'preview {"due":"old"} 3 q0', 'logRated', 'streak', 'save', 'next']), J(w.log));
  w = make({ S: { answers: {} } }); W.rate(3, w.env);
  ok('rate() of an answer kept nowhere: rated and moved on all the same', w.log[w.log.length - 1] === 'next' && !(0 in w.S.answers), J(w.log.slice(-2)));
  w = make({ S: { answered: false } }); W.rate(3, w.env); const notYet = w.log.length;
  w = make({ S: { answers: { 0: { selected: 1, rated: true, cf: null } } } }); W.rate(3, w.env); const twice = w.log.length;
  w = make({ S: { qIdx: 5 } }); W.rate(3, w.env);
  ok('rate() before answering, a second time, or with no question on screen: nothing', notYet === 0 && twice === 0 && w.log.length === 0, [notYet, twice, w.log.length].join(' '));
  const names = new Set(); const a = make(); W.rate(3, new Proxy(a.env, { get: (t, k) => { names.add(String(k)); return t[k]; } }));
  w = make({ S: { mode: 'due', questions: [{ id: 'q0', ci: 1 }, { id: 'q1' }], answers: { 0: { selected: 0, rated: false, cf: 3 } } } }); W.rate(4, w.env);
  ok('rate() of a review\'s miss answered Certain is Again, whatever was pressed (the voice session and the keys come here too)',
     w.log[2] === 'logReview q0 1 false review' && w.log.indexOf('preview {"due":"old"} 1 q0') > -1, J(w.log.slice(2, 4)));
  w = make({ S: { mode: 'due', questions: [{ id: 'q0', ci: 1 }, { id: 'q0', ci: 1 }], qIdx: 1, answers: { 1: { selected: 0, rated: false, cf: 3 } } } }); W.rate(1, w.env);
  ok('rate() of a retry: nothing, since its first answer was rated', w.log.length === 0, J(w.log));
  ok('rate() asks the env for ten names and no other', J([...names].sort()) === J(['logRated', 'logReview', 'next', 'observe', 'preview', 'progress', 'save', 'state', 'streak', 'today']), J([...names].sort()));
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw), count = t => page.split(t).length - 1, SLOT = '@@SLOT[src:src/app/quiz.js]@@';
  const LINE = 'function rateReview(grade){ QuizScreen.rate(grade,QUIZ_RATE_ENV); }';
  ok('the page keeps rateReview() as one line over the page\'s env, below the module\'s slot', count(LINE) === 1 && page.indexOf(LINE) > page.indexOf(SLOT) && count('function rateReview(') === 1, count(LINE) + ' line(s)');
  const ENV = 'const QUIZ_RATE_ENV={state:()=>S,observe:d=>observeReviewQueue(d),today:()=>todayISO(),progress:()=>ProgressData,\n  logReview:(q,grade,ok,mode)=>logReview(q,grade,ok,mode),preview:(card,grade,id)=>fsrsPreview(card,grade,id),logRated:()=>logRated(),\n  streak:()=>bumpStreak(),save:()=>save(),next:()=>nextQ()};';
  ok('the env lends those ten, each the page\'s own, asked when used, and moves on by nextQ()', count(ENV) === 1 && count('const QUIZ_RATE_ENV=') === 1, count(ENV) + ' env line(s)');
  const GONE = ['ProgressData.creditDueReview(observed.queue,q.id)', "logReview(q,grade,grade>=2,'review')", 'S.srs[q.id]=fsrsPreview(S.srs[q.id],grade,q.id)'];
  ok('and the body is no longer the page\'s; bumpStreak() still is', GONE.every(t => count(t) === 0) && count('function bumpStreak(){') === 1, GONE.map(t => t.slice(0, 22) + ':' + count(t)).join(' '));
}

head('the figure zoom and the keys (docs/ROADMAP.md, E1)');
{
  /* The module's zoom() over stand-in figure cards, and its keydown listener over a stand-in document, with an env that
     writes down which of the page's handlers it calls. Every answer is worked out here. */
  const W = require('../src/app/quiz.js').QuizScreen;
  const card = (_, i) => { const set = new Set(), im = { style: {} }, hint = { textContent: '' }; const c = { set, im, hint, scrolled: null, dataset: { fig: String(i) },
    classList: { toggle: (k, on) => (on ? set.add(k) : set.delete(k)) }, querySelector: q => (q === '.fig-img' ? im : q === '.fig-zoom-hint' ? hint : null), scrollIntoView: o => { c.scrolled = o; } }; return c; };
  const cards = [0, 0, 0].map(card);
  const zdoc = { querySelectorAll: q => (q === '.fig-card' ? cards : []) };
  const S1 = { zoomed: -1 };
  W.zoom(zdoc, 1, { state: () => S1 });
  ok('zoom(): the figure enlarged in place, the others not, and brought to the middle of the screen',
     S1.zoomed === 1 && J(cards.map(c => c.set.has('zoomed'))) === J([false, true, false]) && cards[1].im.style.transform === 'scale(1.8) translateY(10%)' && cards[1].im.style.cursor === 'zoom-out'
     && cards[0].im.style.transform === 'scale(1)' && cards[1].hint.textContent === 'Tap to shrink' && cards[0].hint.textContent === 'Tap to enlarge' && J(cards[1].scrolled) === J({ behavior: 'smooth', block: 'center' }), J(cards.map(c => c.im.style.transform)));
  cards.forEach(c => { c.scrolled = null; }); W.zoom(zdoc, 1, { state: () => S1 });
  ok('zoom() of the figure enlarged shrinks it, and nothing is scrolled', S1.zoomed === -1 && cards.every(c => !c.set.has('zoomed') && c.im.style.transform === 'scale(1)' && c.im.style.cursor === 'zoom-in') && cards.every(c => c.scrolled === null));
  W.zoom(zdoc, 2, { state: () => S1 }); W.zoom(zdoc, 0, { state: () => S1 });
  ok('zoom() of another figure moves the enlargement to it', S1.zoomed === 0 && J(cards.map(c => c.set.has('zoomed'))) === J([true, false, false]));
  /* A question whose first figure waits for the answer draws its second alone, and the second's place is still 1. */
  { const S2 = { zoomed: -1 }, two = [card(0, 1), card(0, 2)]; W.zoom({ querySelectorAll: () => two }, 1, { state: () => S2 });
    ok('zoom() goes by the figure\'s own place, not by how many are on the screen', S2.zoomed === 1 && J(two.map(c => c.set.has('zoomed'))) === J([true, false]) && !!two[0].scrolled && !two[1].scrolled, J(two.map(c => c.set.has('zoomed')))); }

  const keysOf = o => {
    o = o || {}; const log = [], ls = [];
    const S = Object.assign({ screen: 'quiz', answered: false, questions: [{ o: [1, 2, 3] }], qIdx: 0 }, o.S || {});
    const doc = { addEventListener: (t, f) => ls.push([t, f]), querySelector: q => (q === '.peek-open' && o.peek ? {} : null) };
    const env = { state: () => S, viewer: () => o.viewer || null, mockKey: ev => log.push('mockKey ' + ev.key), flag: () => log.push('flag'), next: () => log.push('next'), prev: () => log.push('prev'), select: i => log.push('select ' + i), rate: g => log.push('rate ' + typeof g + ' ' + g) };
    W.installKeys(doc, env);
    const press = (key, x) => { x = x || {}; let prevented = 0; const inside = x.inside || null;
      const target = { tagName: x.tag || 'DIV', isContentEditable: !!x.editable, closest: sel => (inside && sel.split(',').some(p => p.trim() === inside) ? {} : null) };
      ls[0][1](Object.assign({ key, target, ctrlKey: false, metaKey: false, altKey: false, repeat: false, preventDefault: () => prevented++ }, x.mods || {})); const out = log.slice(); log.length = 0; return [out.join(','), prevented]; };
    return { S, ls, press };
  };
  let k = keysOf();
  ok('installKeys(): one keydown listener on the document', k.ls.length === 1 && k.ls[0][0] === 'keydown', J(k.ls.map(l => l[0])));
  ok('before answering: A to C choose, as a and b do; a letter past the options and other keys do nothing',
     J(k.press('A')) === J(['select 0', 1]) && J(k.press('c')) === J(['select 2', 1]) && J(k.press('d')) === J(['', 0]) && J(k.press('x')) === J(['', 0]), J([k.press('A'), k.press('d')]));
  ok('before answering: with Meta, Ctrl or Alt held a letter is the browser\'s, to copy or select all, and answers nothing; with Shift it is still a choice',
     ['a', 'c'].every(n => ['metaKey', 'ctrlKey', 'altKey'].every(m => J(k.press(n, { mods: { [m]: true } })) === J(['', 0]))) && J(k.press('', {})) === J(['', 0]) && J(k.press('C', { mods: { shiftKey: true } })) === J(['select 2', 1]), J([k.press('c', { mods: { metaKey: true } }), k.press('a', { mods: { ctrlKey: true } })]));
  ok('before answering: the arrows move on and back', J(k.press('ArrowRight')) === J(['next', 1]) && J(k.press('ArrowLeft')) === J(['prev', 1]) && J(k.press('Enter')) === J(['', 0]));
  ok('F flags, once however long it is held; with Meta, Ctrl or Alt held it does not', J(k.press('f')) === J(['flag', 1]) && J(k.press('F', { mods: { repeat: true } })) === J(['', 1]) && ['metaKey', 'ctrlKey', 'altKey'].every(m => J(k.press('f', { mods: { [m]: true } })) === J(['', 0])), J(k.press('F', { mods: { repeat: true } })));
  k = keysOf({ S: { answered: true } });
  ok('answered: Space, Enter and the right arrow move on, the left goes back, and a letter chooses nothing',
     J(k.press(' ')) === J(['next', 1]) && J(k.press('Enter')) === J(['next', 1]) && J(k.press('ArrowRight')) === J(['next', 1]) && J(k.press('ArrowLeft')) === J(['prev', 1]) && J(k.press('a')) === J(['', 0]), J(k.press('a')));
  ok('answered, on a focused control: Enter and Space are the control\'s own, the arrows still move',
     J(k.press('Enter', { inside: 'button' })) === J(['', 0]) && J(k.press(' ', { inside: '[role="button"]' })) === J(['', 0]) && J(k.press('ArrowRight', { inside: 'button' })) === J(['next', 1]), J(k.press('Enter', { inside: 'button' })));
  const due = x => Object.assign({ answered: true, mode: 'due', questions: [{ id: 'a', o: [1, 2] }, { id: 'a', o: [1, 2] }], answers: { 0: { selected: 0, rated: false } } }, x || {});
  k = keysOf({ S: due() });
  ok('a review\'s answer not yet rated: Enter and Space do not move past it, and are left to the browser; the arrows still move',
     J(k.press('Enter')) === J(['', 0]) && J(k.press(' ')) === J(['', 0]) && J(k.press('ArrowRight')) === J(['next', 1]) && J(k.press('ArrowLeft')) === J(['prev', 1]), J([k.press('Enter'), k.press(' ')]));
  ok('and 1 to 4 rate it, once however long one is held, a focused button or not; 0, 5 and a key with Meta, Ctrl or Alt do not',
     ['1', '2', '3', '4'].every(n => J(k.press(n)) === J(['rate number ' + n, 1]) && J(k.press(n, { inside: 'button' })) === J(['rate number ' + n, 1])) && J(k.press('3', { mods: { repeat: true } })) === J(['', 1])
     && ['0', '5'].every(n => J(k.press(n)) === J(['', 0])) && ['metaKey', 'ctrlKey', 'altKey'].every(m => J(k.press('3', { mods: { [m]: true } })) === J(['', 0])), J([k.press('3'), k.press('5')]));
  { const x = keysOf({ S: due({ questions: [{ id: 'a', ci: 1, o: [1, 2] }], answers: { 0: { selected: 0, rated: false, cf: 3 } } }) });
    ok('a miss answered Certain takes 1 alone, the one rating it offers', J(x.press('1')) === J(['rate number 1', 1]) && ['2', '3', '4'].every(n => J(x.press(n)) === J(['', 1])), J(x.press('4'))); }
  ok('1 to 4 rate nothing before answering, in practice, once rated or on a retry',
     [due({ answered: false }), due({ mode: 'all' }), due({ answers: { 0: { selected: 0, rated: true } } }), due({ qIdx: 1, answers: { 1: { selected: 0, rated: false } } })].every(s => { const x = keysOf({ S: s }); return ['1', '4'].every(n => J(x.press(n)) === J(['', 0])); }));
  ok('once it is rated, and on a retry, which is not rated, Enter and Space move on',
     [due({ answers: { 0: { selected: 0, rated: true } } }), due({ qIdx: 1, answers: { 1: { selected: 0, rated: false } } })].every(s => { const x = keysOf({ S: s }); return J(x.press('Enter')) === J(['next', 1]) && J(x.press(' ')) === J(['next', 1]); }));
  k = keysOf();
  ok('nothing from a text field, an editable, the Apex conversation or its session',
     ['INPUT', 'TEXTAREA', 'SELECT'].every(tag => J(k.press('a', { tag })) === J(['', 0])) && J(k.press('a', { editable: true })) === J(['', 0]) && J(k.press('a', { inside: '#aiBody' })) === J(['', 0]) && J(k.press('ArrowRight', { inside: '#aiSession' })) === J(['', 0]));
  ok('nothing while the figure viewer or a related question is open', J(keysOf({ viewer: {} }).press('a')) === J(['', 0]) && J(keysOf({ peek: true }).press('a')) === J(['', 0]));
  ok('on the mock block, the block\'s own keys, and nothing of the quiz\'s', J(keysOf({ S: { screen: 'mock' } }).press('f')) === J(['mockKey f', 0]));
  ok('on any other screen, nothing', J(keysOf({ S: { screen: 'study' } }).press('a')) === J(['', 0]) && J(keysOf({ S: { screen: 'study' } }).press('f')) === J(['', 0]));
  ok('with no question on screen, a letter chooses nothing', J(keysOf({ S: { questions: [] } }).press('a')) === J(['', 0]));

  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw), count = t => page.split(t).length - 1;
  ok('the page keeps toggleZoom() as one line, and installs the keys once, where its listener was', count('function toggleZoom(i){ QuizScreen.zoom(document,i,QUIZ_KEYS_ENV); }') === 1 && count('QuizScreen.installKeys(document,QUIZ_KEYS_ENV);') === 1
     && page.indexOf('QuizScreen.installKeys(document,QUIZ_KEYS_ENV);') > page.indexOf('const QUIZ_KEYS_ENV={') && page.indexOf('QuizScreen.installKeys(document,QUIZ_KEYS_ENV);') < page.indexOf('let lastTap=0;') && count('let lastTap=0;') === 1);
  const ENV = 'const QUIZ_KEYS_ENV={state:()=>S,viewer:()=>figPs,mockKey:ev=>mockKey(ev),flag:()=>toggleFlag(),next:()=>nextQ(),prev:()=>prevQ(),\n  select:i=>selectOpt(i),rate:g=>rateReview(g),strike:(ev,i)=>strike(ev,i)};';
  ok('the env lends the page\'s figPs and the handlers a tap calls, by name', count(ENV) === 1, count(ENV) + ' env line(s)');
  const GONE = ["S.zoomed = (S.zoomed===i) ? -1 : i;", "if(S.screen==='mock'){ mockKey(ev); return; }", "const idx='abcde'.indexOf(ev.key.toLowerCase());"];
  ok('and the bodies are no longer the page\'s', GONE.every(t => count(t) === 0), GONE.map(t => t.slice(0, 22) + ':' + count(t)).join(' '));
}

head('starting a quiz (docs/ROADMAP.md, E1, part 4c)');
{
  /* QuizScreen.start over an env that writes down each name it is asked for, in order, with what it was handed. Every
     call is made before start() returns: the log is read straight after it, with nothing awaited. */
  const W = require('../src/app/quiz.js').QuizScreen;
  const asked = new Set();
  const make = o => {
    o = o || {}; const log = [];
    const S = { screen: 'home', chapter: 'old', questions: ['old'], qIdx: 5, selected: 3, answered: true, mode: 'due', zoomed: 2, quizCorrect: 9, quizTotal: 9, answers: { 5: 1 }, resumed: false, keep: 'kept' };
    const live = o.noLive ? null : { textContent: 'before' };
    const DENV = { tag: 'QUIZ_DECK_ENV' };
    const QD = {
      pick: (denv, ch, mode, deck) => { log.push('pick ' + (denv === DENV ? 'QUIZ_DECK_ENV' : 'another') + ' ' + ch + ' ' + mode + ' ' + J(deck)); return o.empty ? { empty: o.empty } : { qs: ['a', 'b', 'c'] }; },
      shuffles: (mode, deck) => { log.push('shuffles ' + mode + ' ' + J(deck)); return !!o.shuffles; },
    };
    const restoreQuizState = function () { log.push('restored at ' + S.qIdx + ' ' + S.screen); };
    const fns = {
      state: () => S, deckEnv: () => DENV, QuizDeck: () => QD, toast: m => log.push('toast ' + m),
      restoreDeck: (qs, key) => { log.push('restoreDeck ' + J(qs) + ' ' + key); return o.back || null; },
      resumeKey: (ch, mode) => 'key:' + ch + '/' + mode,
      restoreQuizState: () => (o.noRestore ? null : restoreQuizState),
      shuf: qs => { log.push('shuf ' + J(qs)); return qs.slice().reverse(); },
      saveResume: () => log.push('saveResume ' + J(S.questions) + ' ' + S.qIdx), render: () => log.push('render ' + S.screen + ' ' + S.qIdx), top: () => log.push('top'),
      clearAnnounce: () => log.push('clearAnnounce'), markShown: () => log.push('markShown'),
      doc: () => ({ getElementById: id => { log.push('find ' + id); return id === 'srLive' ? live : null; } }),
    };
    const env = {};
    for (const k of Object.keys(fns)) env[k] = (...a) => { asked.add(k); log.push(k); return fns[k](...a); };
    return { S, env, log, live };
  };
  const go = (w, ch, mode, deck) => run(() => W.start(ch, mode, deck, w.env));

  /* the empty deck */
  let w = make({ empty: 'Nothing is flagged yet.' });
  const e0 = go(w, 'V', 'flagged', undefined);
  ok('an empty deck: the deck picked from QUIZ_DECK_ENV, what it says toasted, and nothing else',
     e0 === 'undefined' && J(w.log) === J(['QuizDeck', 'deckEnv', 'pick QUIZ_DECK_ENV V flagged undefined', 'toast', 'toast Nothing is flagged yet.']), J(w.log));
  ok('and the state, the live region and the screen are left as they were', w.S.screen === 'home' && w.S.qIdx === 5 && w.live.textContent === 'before', J(w.S));

  /* the resumed deck */
  const back = { deck: ['b', 'c', 'a'], i: 1, at: { retry: false, i: 2, n: 3 }, correct: 1, total: 1, answers: { 0: { selected: 1 } } };
  w = make({ back });
  go(w, 'V', 'all', undefined);
  const want = { screen: 'quiz', chapter: 'V', questions: ['b', 'c', 'a'], qIdx: 1, selected: null, answered: false, mode: 'all', zoomed: -1, quizCorrect: 1, quizTotal: 1, answers: { 0: { selected: 1 } }, resumed: true };
  ok('a resumed deck: the state set to where it was left, every field, and nothing else of it touched',
     Object.keys(want).every(k => J(w.S[k]) === J(want[k])) && w.S.keep === 'kept' && w.S.answers === back.answers && w.S.questions === back.deck, J(w.S));
  ok('in the page\'s order: picked, looked up by its resume key, the state written, its answer restored there, drawn, to the top, marked shown, then the live region',
     J(w.log) === J(['QuizDeck', 'deckEnv', 'pick QUIZ_DECK_ENV V all undefined', 'resumeKey', 'restoreDeck', 'restoreDeck ["a","b","c"] key:V/all', 'state', 'restoreQuizState', 'restored at 1 quiz', 'render', 'render quiz 1', 'top', 'top', 'markShown', 'markShown', 'doc', 'find srLive']), J(w.log));
  ok('and the live region says where: "Resumed at question 2 of 3"', w.live.textContent === 'Resumed at question 2 of 3', w.live.textContent);
  { const r = make({ back: Object.assign({}, back, { at: { retry: true, i: 1, n: 2 } }) }); go(r, 'V', 'all', undefined);
    ok('or, among its misses dealt again, at which of those', r.live.textContent === 'Resumed at retry 1 of 2', r.live.textContent); }
  ok('a resumed deck is not shuffled, saved again or quieted', !w.log.some(l => /^(shuf|shuffles|saveResume|clearAnnounce)/.test(l)), J(w.log));
  w = make({ back, noRestore: true });
  const r0 = go(w, 'V', 'all', undefined);
  ok('restoreQuizState is asked for, and run only where the page has one: without it the rest goes on in order',
     r0 === 'undefined' && w.log.includes('restoreQuizState') && !w.log.some(l => l.startsWith('restored')) && J(w.log.slice(6)) === J(['state', 'restoreQuizState', 'render', 'render quiz 1', 'top', 'top', 'markShown', 'markShown', 'doc', 'find srLive']) && w.live.textContent === 'Resumed at question 2 of 3', J(w.log));
  w = make({ back, noLive: true });
  ok('with no live region, no error and nothing else changed', go(w, 'V', 'all', undefined) === 'undefined' && w.log[w.log.length - 1] === 'find srLive' && w.S.qIdx === 1, J(w.log));

  /* the fresh deck */
  w = make({ shuffles: true });
  go(w, 'V', 'all', undefined);
  const fresh = { screen: 'quiz', chapter: 'V', questions: ['c', 'b', 'a'], qIdx: 0, selected: null, answered: false, mode: 'all', zoomed: -1, quizCorrect: 0, quizTotal: 0, answers: {}, resumed: false };
  ok('a fresh deck that shuffles: shuffled, and the state set to its first question, every field',
     Object.keys(fresh).every(k => J(w.S[k]) === J(fresh[k])) && w.S.keep === 'kept' && w.log.includes('shuf ["a","b","c"]'), J(w.S));
  ok('in the page\'s order: nothing to resume, shuffled as QuizDeck says, the state written, kept for resuming as dealt, drawn, to the top, quieted, marked shown',
     J(w.log) === J(['QuizDeck', 'deckEnv', 'pick QUIZ_DECK_ENV V all undefined', 'resumeKey', 'restoreDeck', 'restoreDeck ["a","b","c"] key:V/all', 'QuizDeck', 'shuffles all undefined', 'shuf', 'shuf ["a","b","c"]', 'state', 'saveResume', 'saveResume ["c","b","a"] 0', 'render', 'render quiz 0', 'top', 'top', 'clearAnnounce', 'clearAnnounce', 'markShown', 'markShown']), J(w.log));
  w = make({ shuffles: false });
  const plan = ['p1', 'p2'];
  go(w, null, 'due', plan);
  ok('a deck that does not shuffle (a review, or one handed in) is dealt in its order, and still kept for resuming',
     J(w.S.questions) === J(['a', 'b', 'c']) && w.S.mode === 'due' && w.S.chapter === null && w.log.includes('shuffles due ["p1","p2"]') && !w.log.includes('shuf') && w.log.includes('saveResume ["a","b","c"] 0')
     && w.log.includes('pick QUIZ_DECK_ENV null due ["p1","p2"]'), J(w.log));
  ok('the fresh deck leaves the live region to clearAnnounce()', w.live.textContent === 'before' && !w.log.includes('find srLive') && w.log.filter(l => l === 'clearAnnounce').length === 2, w.live.textContent + ' ' + J(w.log.slice(-4)));

  const START = ['QuizDeck', 'clearAnnounce', 'deckEnv', 'doc', 'markShown', 'render', 'restoreDeck', 'restoreQuizState', 'resumeKey', 'saveResume', 'shuf', 'state', 'toast', 'top'];
  ok('start() asks the env for fourteen names and no other', START.length === 14 && J([...asked].sort()) === J(START), J([...asked].sort()));

  /* The page: its one line over QUIZ_START_ENV, the env read from the page's own text, and both run as they stand over
     stand-ins named as the page names them. */
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw), count = t => page.split(t).length - 1;
  const LINE = "function startQuiz(ch,mode='all',deck){ return QuizScreen.start(ch,mode,deck,QUIZ_START_ENV); }";
  ok('the page keeps startQuiz() as one line into QuizScreen.start, handed QUIZ_START_ENV, defined once', count(LINE) === 1 && count('function startQuiz(') === 1, count(LINE) + ' of that line');
  const GONE = ['const picked=QuizDeck.pick(QUIZ_DECK_ENV,ch,mode,deck);', "if(typeof restoreQuizState==='function') restoreQuizState();", "'Resumed at question '", 'if(QuizDeck.shuffles(mode,deck)) qs=shuf(qs);'];
  ok('and its body is no longer the page\'s', GONE.every(t => count(t) === 0), GONE.map(t => t.slice(0, 24) + ':' + count(t)).join(' '));
  const ENV = (page.match(/const QUIZ_START_ENV=\{[\s\S]*?\};/) || [''])[0];
  const LENDS = ['state:()=>S', 'deckEnv:()=>QUIZ_DECK_ENV', 'QuizDeck:()=>QuizDeck', 'toast:m=>toast(m)', 'restoreDeck:(qs,k)=>restoreDeck(qs,k)', 'resumeKey:(ch,mode)=>resumeKey(ch,mode)',
    "restoreQuizState:()=>(typeof restoreQuizState==='function'?restoreQuizState:null)", 'shuf:qs=>shuf(qs)', 'saveResume:()=>saveResume()', 'render:()=>render()', 'top:()=>toTop()',
    'clearAnnounce:()=>clearAnnounce()', 'markShown:()=>markShown()', 'doc:()=>document'];
  const lent = ENV.replace(/^const QUIZ_START_ENV=\{|\};$/g, '').replace(/\s*\n\s*/g, '');
  ok('QUIZ_START_ENV lends the fourteen, each an arrow into the page\'s own, and nothing else', count('const QUIZ_START_ENV={') === 1 && J(lent.split(/,(?=[A-Za-z]+:)/)) === J(LENDS), lent.slice(0, 160));
  const SLOT = '@@SLOT[src:src/app/quiz.js]@@';
  ok('the env stands above the line, and the module\'s slot below both, as the map allows: nothing reaches startQuiz() while the script loads',
     page.indexOf(ENV) >= 0 && page.indexOf(ENV) < page.indexOf(LINE) && page.indexOf(LINE) < page.indexOf(SLOT), [page.indexOf(ENV), page.indexOf(LINE), page.indexOf(SLOT)].join(' '));
  const pageRun = hasRestore => {
    const calls = [];
    const ctx = { calls, QuizScreen: W };
    vm.createContext(ctx);
    const stand = `var S={keep:1}; var QUIZ_DECK_ENV={}; var QuizDeck={ pick:(d,ch,m,deck)=>(calls.push('pick '+(d===QUIZ_DECK_ENV)),{qs:[1,2]}), shuffles:()=>true };
      function toast(m){calls.push('toast '+m);} function restoreDeck(qs,k){calls.push('restoreDeck '+k); return k==='key:R/all'?{deck:[2,1],i:1,at:{retry:false,i:2,n:2},correct:0,total:1,answers:{}}:null;}
      function resumeKey(ch,mode){return 'key:'+ch+'/'+mode;} function shuf(qs){calls.push('shuf'); return qs.slice().reverse();} function saveResume(){calls.push('saveResume');}
      function render(){calls.push('render');} function toTop(){calls.push('toTop');} function clearAnnounce(){calls.push('clearAnnounce');} function markShown(){calls.push('markShown');}
      ${hasRestore ? "function restoreQuizState(){calls.push('restoreQuizState');}" : ''}
      var document={ getElementById:id=>(calls.push('getElementById '+id),{}) };`;
    return run(() => { vm.runInContext(stand + '\n' + ENV + '\n' + LINE + "\nstartQuiz('C');\nstartQuiz('R');", ctx); return J(calls) + ' ' + J(ctx.S && Object.keys(ctx.S).length); });
  };
  const withR = pageRun(true), withoutR = pageRun(false);
  ok('the page\'s own line and env, run: a fresh deck and a resumed one reach the page\'s functions in order, restoreQuizState() where there is one',
     withR === J(['pick true', 'restoreDeck key:C/all', 'shuf', 'saveResume', 'render', 'toTop', 'clearAnnounce', 'markShown', 'pick true', 'restoreDeck key:R/all', 'restoreQuizState', 'render', 'toTop', 'markShown', 'getElementById srLive']) + ' 13', withR);
  ok('and, where the page has none, the resumed deck goes on without it', withoutR === J(['pick true', 'restoreDeck key:C/all', 'shuf', 'saveResume', 'render', 'toTop', 'clearAnnounce', 'markShown', 'pick true', 'restoreDeck key:R/all', 'render', 'toTop', 'markShown', 'getElementById srLive']) + ' 13', withoutR);
}

head('moved from the page in E1, part 7l: an answer felt, recorded, its first card made, and said aloud');
{
  /* Run in a context of their own: navigator, window and document are the browser's, here held. */
  const world = (o = {}) => {
    const log = [], live = { said: [], set textContent(v) { this.said.push(v); } };
    const c = { navigator: o.vibrate === false ? {} : { vibrate: p => log.push('vibrate ' + J(p)) },
      window: { matchMedia: q => ({ matches: !!o.reduce && q === '(prefers-reduced-motion: reduce)' }) },
      document: { getElementById: id => (id === 'srLive' && !o.noLive ? live : null) }, Date: { now: () => 77 } };
    vm.createContext(c); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'quiz.js'), 'utf8'), c);
    const S = o.S || { chStats: {}, sessionTotal: 0, sessionCorrect: 0, missed: new Set(), missedRight: {}, practice: {}, srs: {} };
    const env = { S: () => S, todayISO: () => '2026-03-08', FSRS: () => ({ firstRating: (ok, cf) => 'R' + (ok ? 1 : 0) + cf }),
      WeakList: () => ({ credit: (missed, right, id, ok, today) => log.push('credit ' + (missed === S.missed) + ' ' + (right === S.missedRight) + ' ' + id + ' ' + ok + ' ' + today) }),
      logReview: (q, g, ok, mode, extra) => log.push('logReview ' + q.id + ' ' + g + ' ' + ok + ' ' + mode + ' ' + J(extra)), logAnswer: ok => log.push('logAnswer ' + ok),
      fsrsPreview: (card, g, id) => ({ card, g, id }) };
    return { Q: c.window.QuizScreen || {}, env, S, log, live };   // the module writes itself on window, where there is one
  };
  const safe = f => { try { f(); return ''; } catch (e) { return 'THREW ' + e.message; } };
  { const a = world(), b = world(), r = world({ reduce: true }), n = world({ vibrate: false });
    const e = safe(() => { a.Q.hapticAnswer(true); b.Q.hapticAnswer(false); r.Q.hapticAnswer(true); n.Q.hapticAnswer(true); });
    ok('a right answer is one short pulse, a wrong one three; none with reduced motion, and none without a vibrator',
       !e && J(a.log) === J(['vibrate 30']) && J(b.log) === J(['vibrate [30,60,30]']) && r.log.length === 0 && n.log.length === 0, e + J([a.log, b.log, r.log])); }
  { const w = world(); const q = { id: 'q1', ch: 'Valves' };
    const e = safe(() => { w.Q.recordAnswer(q, true, 'all', { pick: 1 }, w.env); w.Q.recordAnswer(q, false, 'due', undefined, w.env); w.Q.recordAnswer(q, false, 'exam', undefined, w.env); });
    ok('an answer counts for its chapter and the session, right or wrong', !e && J(w.S.chStats) === J({ Valves: { correct: 1, total: 3 } }) && w.S.sessionTotal === 3 && w.S.sessionCorrect === 1, e + J(w.S));
    ok('the missed list is credited, the review log written as practice, review or exam, and the day counted, in that order',
       J(w.log) === J(['credit true true q1 true 2026-03-08', 'logReview q1 null true practice {"pick":1}', 'logAnswer true', 'credit true true q1 false 2026-03-08',
         'logReview q1 null false review-answer undefined', 'logAnswer false', 'credit true true q1 false 2026-03-08', 'logReview q1 null false exam undefined', 'logAnswer false']), J(w.log));
    ok('and practice is counted off the review queue only', J(w.S.practice) === J({ q1: { n: 2, c: 1, t: 77 } }), J(w.S.practice)); }
  { const w = world(); const e = safe(() => { w.Q.seedFirstCard({ id: 'q1' }, true, 2, 'all', w.env); w.Q.seedFirstCard({ id: 'q2' }, false, 1, 'study', w.env); });
    ok('a question\'s first answer makes its card, rated from the answer and how sure', !e && J(w.S.srs) === J({ q1: { card: null, g: 'R12', id: 'q1' }, q2: { card: null, g: 'R01', id: 'q2' } }), e + J(w.S.srs));
    const k = world(); k.S.srs.q1 = { old: 1 };
    const e2 = safe(() => { for (const m of ['due', 'exam', 'mockreview']) k.Q.seedFirstCard({ id: 'q9' }, true, 2, m, k.env); k.Q.seedFirstCard({ id: 'q1' }, true, 2, 'all', k.env); k.Q.seedFirstCard(null, true, 2, 'all', k.env); });
    ok('never in a review, a mock block or its review, never over a card, and not for no question', !e2 && J(k.S.srs) === J({ q1: { old: 1 } }), e2 + J(k.S.srs)); }
  { const w = world(); const n = world({ noLive: true });
    const e = safe(() => { w.Q.announceResult(true, { l: 'B', t: 'x' }); w.Q.announceResult(false, { l: 'C', t: 'The answer.' }); n.Q.announceResult(true, { l: 'A', t: '' }); });
    ok('the verdict is said in the live region, cleared first, with the right answer after a miss; no region, no error',
       !e && J(w.live.said) === J(['', 'Correct.', '', 'Incorrect. The correct answer is C. The answer.']), e + J(w.live.said)); }
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const LINES = ['function hapticAnswer(ok){ QuizScreen.hapticAnswer(ok); }', 'function recordAnswer(q,ok,mode,extra){ QuizScreen.recordAnswer(q,ok,mode,extra,QUIZ_ANSWER_ENV); }',
    'function seedFirstCard(q,ok,cf,mode){ QuizScreen.seedFirstCard(q,ok,cf,mode,QUIZ_ANSWER_ENV); }', 'function announceResult(ok,corr){ QuizScreen.announceResult(ok,corr); }'];
  ok('the page keeps the four as one line each into QuizScreen', LINES.every(l => page.split(l).length === 2), LINES.filter(l => page.split(l).length !== 2).join(' | '));
  const MOD = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'quiz.js'), 'utf8'));
  const part = MOD.slice(MOD.indexOf('function hapticAnswer('), MOD.indexOf('function startAdhocQuiz('));   // 7m's, below, are handed QUIZ_WAY_ENV
  const asked = [...new Set([...part.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const ENV = 'const QUIZ_ANSWER_ENV={S:()=>S,WeakList:()=>WeakList,todayISO:()=>todayISO(),logReview:(q,grade,ok,mode,extra)=>logReview(q,grade,ok,mode,extra),\n  logAnswer:ok=>logAnswer(ok),fsrsPreview:(card,grade,id)=>fsrsPreview(card,grade,id),FSRS:()=>FSRS};';
  ok('QUIZ_ANSWER_ENV lends the page\'s own names, and only what recordAnswer() and seedFirstCard() ask', page.split(ENV).length === 2
     && J(asked) === J(['FSRS', 'S', 'WeakList', 'fsrsPreview', 'logAnswer', 'logReview', 'todayISO']) && !page.includes("live.textContent=ok?'Correct.'") && !page.includes('WeakList.credit('), J(asked));
}

head('moved from the page in E1, part 7m: the ways into a question, and back over it');
{
  const world = (o = {}) => {
    const log = [], live = { said: [], set textContent(v) { this.said.push(v); } };
    const c = { document: { getElementById: id => (id === 'srLive' && !o.noLive ? live : null) }, Date: { now: () => 4242 } };
    c.window = c; vm.createContext(c); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'quiz.js'), 'utf8'), c);
    const S = Object.assign({ screen: 'home', answers: {}, qIdx: 0 }, o.S || {});
    const env = { S: () => S, ALL_Q: () => o.bank || [], render: () => log.push('render'), toTop: () => log.push('top'), markShown: () => log.push('markShown'),
      startAdhocQuiz: (qs, ch, picked) => log.push('adhoc ' + qs.map(q => q.id) + ' ' + ch + (picked === undefined ? '' : ' picked ' + picked)), get closePeek() { return () => log.push('closePeek'); },
      clearResume: (ch, mode) => log.push('clearResume ' + ch + ' ' + mode), startQuiz: (ch, mode) => log.push('startQuiz ' + ch + ' ' + mode + ' ' + S.resumed) };
    return { Q: c.window.QuizScreen || {}, env, S, log, live };
  };
  const safe = f => { try { f(); return ''; } catch (e) { return 'THREW ' + e.message; } };
  { const w = world({ S: { qIdx: 4, selected: 1, answered: true, zoomed: 2, answers: { 0: {} }, resumed: true, mode: 'due' } }); const qs = [{ id: 'a' }, { id: 'b' }];
    const e = safe(() => w.Q.startAdhocQuiz(qs, 'V', w.env));
    ok('a deck of the questions picked is a fresh quiz of its own, drawn, to the top, its first question timed', !e && w.S.screen === 'quiz' && w.S.chapter === 'V' && w.S.questions === qs
       && w.S.qIdx === 0 && w.S.selected === null && w.S.answered === false && w.S.zoomed === -1 && w.S.mode === 'pick' && w.S.quizCorrect === 0 && w.S.quizTotal === 0
       && J(w.S.answers) === '{}' && w.S.resumed === false && J(w.log) === J(['render', 'top', 'markShown']), e + J(w.log)); }
  { const w = world({ bank: [{ id: 'q1', ch: 'V' }, { id: 'q2', ch: 'R', bad: true }] }); const e = safe(() => { w.Q.jumpTo('q1', w.env); w.Q.jumpTo('q2', w.env); w.Q.jumpTo('zz', w.env); });
    ok('a question by id closes the peek and is asked alone, in its chapter; one quarantined or not in the bank, nothing', !e && J(w.log) === J(['closePeek', 'adhoc q1 V']), e + J(w.log)); }
  /* The question of the day (December 2026) is answered on Home; its question opened from there was asked again, and the
     answer the card had just given away was logged as a right first answer. */
  { const w = world({ bank: [{ id: 'q1', ch: 'V' }] }); const e = safe(() => w.Q.jumpTo('q1', w.env, 2));
    ok('a question answered where it was met is handed on with the option chosen', !e && J(w.log) === J(['closePeek', 'adhoc q1 V picked 2']), e + J(w.log)); }
  { const one = () => [{ id: 'a', ci: 2, o: [{}, {}, {}, {}] }], at = picked => { const w = world({ S: { mode: 'due', resumed: true } }); const e = safe(() => w.Q.startAdhocQuiz(one(), 'V', w.env, picked)); return { e, w, got: J([w.S.answered, w.S.selected, w.S.quizCorrect, w.S.quizTotal, w.S.answers, w.S.mode]) }; };
    const miss = at(1), hit = at(2);
    ok('it opens answered with that option, the deck counting it right or wrong, and nothing recorded or drawn but the question',
       !miss.e && miss.got === J([true, 1, 0, 1, { 0: { selected: 1, rated: false, cf: null } }, 'pick']) && hit.got === J([true, 2, 1, 1, { 0: { selected: 2, rated: false, cf: null } }, 'pick'])
       && J(miss.w.log) === J(['render', 'top', 'markShown']), miss.e + miss.got + ' ' + hit.got);
    const opened = [null, undefined, -1, 4, 1.5, '2', NaN].map(at);
    ok('anything that is not one of its options opens it to be answered', opened.every(x => !x.e && x.got === J([false, null, 0, 0, {}, 'pick'])), opened.map(x => x.e + x.got).join(' ')); }
  { const w = world({ S: { qIdx: 1, answers: { 1: { selected: 3 } }, zoomed: 2 } }); const n = world({ S: { qIdx: 0, answers: { 0: { selected: null } }, selected: 4, answered: true } });
    const e = safe(() => { w.Q.restoreQuizState(w.env); n.Q.restoreQuizState(n.env); });
    ok('the answer given at this place is restored, with the figure put back; a place unanswered is unanswered', !e && w.S.selected === 3 && w.S.answered === true && w.S.zoomed === -1
       && n.S.selected === null && n.S.answered === false, e + J([w.S, n.S])); }
  { const w = world(), n = world({ noLive: true }); const e = safe(() => { w.Q.clearAnnounce(); n.Q.clearAnnounce(); w.Q.markShown(w.env); });
    ok('the live region is emptied, and no region is no error; the time a question is shown is noted', !e && J(w.live.said) === J(['']) && w.S.shownAt === 4242, e + J([w.live.said, w.S.shownAt])); }
  { const w = world({ S: { chapter: 'V', mode: 'all', resumed: true } }); const e = safe(() => w.Q.restartQuiz(w.env));
    ok('starting the deck again clears its kept place first, and starts it fresh, not resumed', !e && J(w.log) === J(['clearResume V all', 'startQuiz V all false']), e + J(w.log)); }
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const LINES = ['function startAdhocQuiz(qs,ch,picked){ QuizScreen.startAdhocQuiz(qs,ch,QUIZ_WAY_ENV,picked); }', 'function jumpTo(id,picked){ QuizScreen.jumpTo(id,QUIZ_WAY_ENV,picked); }', 'function retrySession(){ QuizScreen.retrySession(QUIZ_WAY_ENV); }',
    'function restoreQuizState(){ QuizScreen.restoreQuizState(QUIZ_WAY_ENV); }', 'function clearAnnounce(){ QuizScreen.clearAnnounce(); }',
    'function markShown(){ QuizScreen.markShown(QUIZ_WAY_ENV); }', 'function restartQuiz(){ QuizScreen.restartQuiz(QUIZ_WAY_ENV); }'];
  ok('the page keeps the seven as one line each into QuizScreen', LINES.every(l => page.split(l).length === 2), LINES.filter(l => page.split(l).length !== 2).join(' | '));
  const MOD = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'quiz.js'), 'utf8'));
  const part = MOD.slice(MOD.indexOf('function startAdhocQuiz('), MOD.indexOf('root.QuizScreen ='));
  const asked = [...new Set([...part.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const ENV = "const QUIZ_WAY_ENV={S:()=>S,ALL_Q:()=>ALL_Q,render:()=>render(),toTop:()=>toTop(),markShown:()=>markShown(),startAdhocQuiz:(qs,ch,picked)=>startAdhocQuiz(qs,ch,picked),\n  get closePeek(){ return typeof closePeek==='function'?closePeek:undefined; },clearResume:(ch,mode)=>clearResume(ch,mode),startQuiz:(ch,mode)=>startQuiz(ch,mode)};";
  ok('QUIZ_WAY_ENV lends the page\'s own names, and only what the seven ask', page.split(ENV).length === 2
     && J(asked) === J(['ALL_Q', 'S', 'clearResume', 'closePeek', 'markShown', 'render', 'startAdhocQuiz', 'startQuiz', 'toTop']) && !page.includes("mode:'pick',quizCorrect:0"), J(asked));
}

head('the heart a question is about');
{
  /* The page has EchoStudy before the quiz is drawn; the module reads it from the page. */
  const own = require('../src/app/quiz.js'), had = own.EchoStudy;
  own.EchoStudy = require('../src/core/echostudy.js').EchoStudy;
  const with1 = o => { const s = state({ answered: true, selected: 1 }); s.questions = s.questions.map(q => Object.assign({}, q, { ch: 'Rhythm' }, o)); return run(() => M.screenHtml(s, [], kitOf())); };
  const tagged = with1({ topics: ['tamponade'] }), chapter = with1({ ch: 'Pericardial Disease' }), none = with1({}), said = h => (h.match(/data-action="openHeart">([\s\S]*?)<\/button>/) || ['', ''])[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  ok('answered, a question tagged with a heart offers it by name under the commentary; one with only a chapter offers the chapter\'s, and says so; any other offers nothing', said(tagged).includes('See this heart in Echo Studio') && said(tagged).includes('Cardiac tamponade') && tagged.indexOf('openHeart') > tagged.indexOf('exp-text') && said(chapter).includes('This chapter\u2019s hearts') && !said(chapter).includes('tamponade') && !none.includes('openHeart'), said(tagged) + ' | ' + said(chapter));
  const before = state({ answered: false }); before.questions = before.questions.map(q => Object.assign({}, q, { topics: ['tamponade'] }));
  ok('and nothing before it is answered, when it would give the answer away', !run(() => M.screenHtml(before, [], kitOf())).includes('openHeart'));
  own.EchoStudy = had;
  /* And the sound it is about (src/app/murmur.js), the same way: by its tags, in the commentary, and never before the answer. */
  own.Murmur = require('../src/app/murmur.js').Murmur;
  const heard = with1({ topics: ['Aortic stenosis'] }), quiet = state({ answered: false }); quiet.questions = quiet.questions.map(q => Object.assign({}, q, { topics: ['Aortic stenosis'] }));
  ok('answered, a question tagged with a murmur offers to play it under the commentary; before that, nothing says there is one', heard.includes('data-action="hearMurmur" data-sound="as"') && heard.indexOf('hearMurmur') > heard.indexOf('exp-text')
     && !run(() => M.screenHtml(quiet, [], kitOf())).includes('hearMurmur') && !with1({ ch: 'Valvular Disease' }).includes('hearMurmur'));
  delete own.Murmur;
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
