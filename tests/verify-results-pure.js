#!/usr/bin/env node
/*
 * The screen a finished session ends on — src/app/results.js.
 *
 *   node tests/verify-results-pure.js
 *
 * Pure Node, over invented state. The module is given the page's state, the bank's chapters, their accents
 * and four helpers, and returns markup; nothing here has a page. The helpers it is handed below are
 * stand-ins that say what they were asked (e('x') is "E(x)", semText('c') is "INK(c)"), so every expected
 * figure is worked out here from the state, never read back from the module, and a helper that was not
 * called shows as its absence.
 *
 * What is measured, rather than assumed:
 *   - the score is the quiz's when a quiz was answered and the session's when none was, rounded, and 0%
 *     with nothing answered; "session total" is added only when it is not the number already shown;
 *   - green, amber and red change at 80 and 60, with the icon and the words, and the ring is drawn to
 *     the same percent;
 *   - a row for every chapter answered at all, in the bank's order, changing colour at 70 and 50, with
 *     the chapter's accent, its name escaped and its percent in ink;
 *   - "Retry Missed" and "Explain my misses" only when something is missed, and the session's own misses before them, first and filled, when
 *     it had any; what the last button says and
 *     restarts, by mode; and that the chapter's name is never written into a button, which names actions and carries
 *     no inline handler (docs/ROADMAP.md, E2);
 *   - the seven names of the state it reads, and that it changes nothing it is given;
 *   - the page's one line hands over the page's own state and helpers, the four actions the buttons name are in the
 *     page's table over the page's own functions, a tap through the real Actions reaches them (Restart reading the
 *     chapter when tapped), and the page's own helpers, cut from it, draw what the page shows.
 *
 * Nothing here reads the clock or the time zone.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');
const R = require('../src/app/results.js').ResultsScreen;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + String(detail).replace(/\s+/g, ' ') : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);

/* Stand-ins that say what they were asked. None writes a tag, so a button's words can be read whole. */
const KIT = Object.freeze({
  e: s => 'E(' + s + ')',
  icon: (name, cls) => '[icon ' + name + (cls ? ' ' + cls : '') + ']',
  chIcon: ch => '[ch ' + ch + ']',
  semText: v => 'INK(' + v + ')',
  clip: (s, n) => 'CLIP' + n + '(' + s + ')',
  sessionName: () => 'NAME',
  comesBack: () => ({ misses: [], due: 0, next: null }),
});
const state = o => Object.assign({ quizTotal: 0, quizCorrect: 0, sessionTotal: 0, sessionCorrect: 0, missed: new Set(), mode: 'all', chapter: null }, o);
/* A module that throws says so in the markup, so the check that asked says FAIL and the run goes on. */
const draw = (S, chapters, colors, kit, mine) => { try { return String(R.screenHtml(S, colors || {}, Object.freeze(Object.assign({ sessionMisses: () => mine || [], sessionChapters: () => chapters || [] }, kit || KIT)))); } catch (err) { return 'THREW ' + err.message; } };

/* The parts of the markup a reader sees. Each returns something comparable when the part is missing. */
const g = (html, re) => (html.match(re) || []).slice(1);
const scoreOf = html => g(html, /class="score-pct" style="color:([^"]*)">([^<]*)%</);            // [colour, percent]
const subOf = html => (g(html, /<div class="score-sub">([^<]*)<\/div>/)[0] || 'NO SUB LINE');
const msgOf = html => (g(html, /<div class="score-msg">([^<]*)<\/div>/)[0] || 'NO MESSAGE');
const ariaOf = html => (g(html, /aria-label="Score ([^"]*) percent"/)[0] || 'NO LABEL');
const ringOf = html => g(html, /stroke="([^"]+)" stroke-width="10"\s+stroke-dasharray="([^"]+)" stroke-dashoffset="([^"]+)"/);   // [colour, dash, offset]
const rowsOf = html => html.split('<div class="chp-row"').slice(1).map(r => ({
  accent: g(r, /^ style="--accent:([^"]*)"/)[0],
  icon: g(r, /class="chp-icon">([^<]*)</)[0],
  name: g(r, /class="chp-name">([^<]*)</)[0],
  scale: g(r, /class="chp-fill" style="transform:scaleX\(([^)]*)\);background:([^"]*)"/)[0],
  fill: g(r, /class="chp-fill" style="transform:scaleX\(([^)]*)\);background:([^"]*)"/)[1],
  ink: g(r, /class="chp-pct" style="color:([^"]*)">([^<]*)%</)[0],
  pct: g(r, /class="chp-pct" style="color:([^"]*)">([^<]*)%</)[1],
  count: g(r, /class="chp-count">([^<]*)</)[0],
}));
/* docs/ROADMAP.md, E2: a button names an action, and Restart also says whether to use the chapter and in which mode. */
const attrOf = (tag, name) => (tag.match(new RegExp('\\s' + name + '="([^"]*)"')) || [])[1];
/* What to do next: the rows of the questions missed are buttons too, and have a section of their own below. */
const buttonsOf = html => [...html.replace(/<button class="hit"[\s\S]*?<\/button>/g, '').matchAll(/<button\b([^>]*\bdata-action="[^"]*"[^>]*)>([\s\S]*?)<\/button>/g)]
  .map(m => [[attrOf(m[1], 'data-action'), attrOf(m[1], 'data-scope'), attrOf(m[1], 'data-mode')].filter(Boolean).join(' '), m[2].trim()]);
/* Attribute names, read tag by tag with each value consumed whole, so text inside a value is never taken for a name. */
const attrsOf = tag => [...tag.replace(/^<[a-z0-9-]+/i, '').matchAll(/([^\s=>"'\/]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g)].map(m => m[1].toLowerCase());
const inlineOf = html => [...html.matchAll(/<[a-z][^>"']*(?:("[^"]*"|'[^']*')[^>"']*)*>/gi)].flatMap(m => attrsOf(m[0])).filter(n => /^on/.test(n));

head('the score is the quiz\'s when a quiz was answered, and the session\'s when none was');
{
  const quiz = draw(state({ quizTotal: 10, quizCorrect: 7, sessionTotal: 30, sessionCorrect: 12 }));
  ok('a quiz of 7 in 10 inside a session of 12 in 30 says 70%, and gives the session beside it',
     scoreOf(quiz)[1] === '70' && msgOf(quiz) === '7 of 10 right' && subOf(quiz) === '3 wrong · session total 12/30', scoreOf(quiz)[1] + '% · ' + subOf(quiz));
  const none = draw(state({ quizTotal: 0, quizCorrect: 5, sessionTotal: 8, sessionCorrect: 6 }));
  ok('with no quiz answered the session\'s 6 in 8 is the score, whatever the quiz\'s count was left at',
     scoreOf(none)[1] === '75' && msgOf(none) === '6 of 8 right', scoreOf(none)[1] + '% · ' + subOf(none));
  ok('and the session is not given a second time beside itself', subOf(none) === '2 wrong', subOf(none));
  const same = draw(state({ quizTotal: 5, quizCorrect: 4, sessionTotal: 5, sessionCorrect: 4 }));
  ok('nor when the quiz was the whole session', subOf(same) === '1 wrong', subOf(same));
  const empty = draw(state({}));
  ok('nothing answered is 0%, with nothing counted', scoreOf(empty)[1] === '0' && msgOf(empty) === '0 of 0 right' && subOf(empty) === '0 wrong', scoreOf(empty)[1] + '% · ' + subOf(empty));
  const pcts = [[2, 3], [1, 3], [1, 200], [199, 200]].map(([c, t]) => scoreOf(draw(state({ quizTotal: t, quizCorrect: c })))[1]);
  ok('the percent is rounded to the nearest whole: 2 in 3, 1 in 3, 1 in 200, 199 in 200', J(pcts) === J(['67', '33', '1', '100']), pcts.join(' '));
  ok('and the ring\'s label says the same percent', ariaOf(quiz) === '70' && ariaOf(empty) === '0', ariaOf(quiz) + ', ' + ariaOf(empty));
}

head('green, amber and red, at 80 and 60');
{
  const want = { green: 'var(--green)', amber: 'var(--amber)', red: 'var(--red)' };
  for (const [p, band] of [[80, 'green'], [79, 'amber'], [60, 'amber'], [59, 'red']]) {
    const html = draw(state({ quizTotal: 100, quizCorrect: p }));
    const colour = want[band], got = [ringOf(html)[0], scoreOf(html)[0]];
    ok(`${p}% is ${band}: the ring and the figure's ink, and nothing cheers or urges`,
       J(got) === J([colour, 'INK(' + colour + ')']) && !/Outstanding|Progress!|Studying/.test(html), got.join(' · '));
  }
}

head('the ring is drawn to the percent');
{
  const circ = 2 * Math.PI * 50, near = (a, b) => Math.abs(a - b) < 1e-9;
  const at = p => ringOf(draw(state({ quizTotal: 100, quizCorrect: p }))).slice(1).map(Number);
  const [dash70, off70] = at(70);
  ok('its dash is the circumference of a ring of radius 50', near(dash70, circ), String(dash70));
  ok('at 70% the gap left is 30% of it', near(off70, circ * 0.3), String(off70));
  const [, off0] = at(0), [, off100] = at(100);
  ok('at 0% the gap is the whole ring, and at 100% there is none', near(off0, circ) && near(off100, 0), off0 + ', ' + off100);
}

/* The session's chapters as QuizScreen.sessionChapters() hands them: in the order met, which is not the alphabet's. */
const RECORD = () => [{ ch: 'Beta', correct: 1, total: 2 }, { ch: 'Alpha', correct: 7, total: 10 }, { ch: 'Zeta', correct: 69, total: 100 }, { ch: 'Gamma', correct: 49, total: 100 }];
const COLORS = Object.freeze({ Alpha: '#111111' });

head('the heading, as every inner screen opens (roadmap D1)');
{
  const html = draw(state({ quizTotal: 4, quizCorrect: 3 }));
  ok('it opens with the shared page heading: the Results eyebrow, the session\'s name as the serif title, and one line',
     html.indexOf('<div class="results-wrap anim-fade">\n    <header class="page-head"><span class="page-eyebrow">[icon check-circle icon-sm] Results</span><h1 class="page-title">E(NAME)</h1>') === 0
     && html.includes('<p class="page-sub">What you scored, and what to do next.</p></header>'), html.slice(0, 200));
  ok('the name is the one handed in, through e(), and the heading comes before the score', html.indexOf('E(NAME)') > 0 && html.indexOf('E(NAME)') < html.indexOf('score-hero'));
  ok('one h1', (html.match(/<h1\b/g) || []).length === 1);
}

head('a row for each chapter of the session, after what to do next');
{
  const html = draw(state({ quizTotal: 10, quizCorrect: 7 }), RECORD(), COLORS);
  const rows = rowsOf(html), by = n => rows.find(r => r.name === 'E(' + n + ')') || {};
  ok('a row for each chapter handed in, in the order given, and no other', J(rows.map(r => r.name)) === J(['Beta', 'Alpha', 'Zeta', 'Gamma'].map(n => 'E(' + n + ')')), rows.map(r => r.name).join(' '));
  ok('the score, then the buttons, then the rows: what to do was under every chapter ever answered', html.indexOf('score-hero') > 0 && html.indexOf('score-hero') < html.indexOf('results-btns') && html.indexOf('results-btns') < html.indexOf('ch-perf'));
  const a = by('Alpha');
  ok('7 in 10 is 70%: a green bar seven tenths long, "70%" and "7/10"', J([a.fill, a.scale, a.pct, a.count]) === J(['var(--green)', '0.7', '70', '7/10']), J([a.fill, a.scale, a.pct, a.count]));
  ok('69% is amber', J([by('Zeta').fill, by('Zeta').pct]) === J(['var(--amber)', '69']), J([by('Zeta').fill, by('Zeta').pct]));
  ok('50% is still amber', J([by('Beta').fill, by('Beta').pct]) === J(['var(--amber)', '50']), J([by('Beta').fill, by('Beta').pct]));
  ok('49% is red', J([by('Gamma').fill, by('Gamma').pct]) === J(['var(--red)', '49']), J([by('Gamma').fill, by('Gamma').pct]));
  const third = rowsOf(draw(state(), [{ ch: 'Beta', correct: 1, total: 3 }, { ch: 'Alpha', correct: 2, total: 3 }], COLORS)).map(r => r.pct);
  ok('a row\'s percent is rounded as the score\'s is: 1 in 3 is 33%, 2 in 3 is 67%', J(third) === J(['33', '67']), third.join(' '));
  ok('a row takes its chapter\'s accent, and the teal when the chapter has none', a.accent === '#111111' && by('Beta').accent === 'var(--teal)', a.accent + ', ' + by('Beta').accent);
  ok('the chapter\'s name goes through e(), and its icon is chIcon\'s for that chapter', a.name === 'E(Alpha)' && a.icon === '[ch Alpha]', a.name + ' ' + a.icon);
  ok('every percent on the screen is written in its colour\'s ink, the score and each row',
     rows.length === 4 && [scoreOf(html)[0], ...rows.map(r => r.ink)].every((c, i) => c === 'INK(' + (i ? rows[i - 1].fill : ringOf(html)[0]) + ')'),
     [scoreOf(html)[0], ...rows.map(r => r.ink)].join(' '));
  ok('the rows stand under their heading', html.includes('<div class="section-label">This session, by chapter</div><div class="ch-perf"><div class="chp-row"'));
  const bare = [[], RECORD().slice(0, 1)].map(c => draw(state({ quizTotal: 10, quizCorrect: 7 }), c, COLORS));
  ok('with no chapter, or one, whose row would say the score again, there is no heading and no list', bare.every(h => !h.startsWith('THREW') && !h.includes('by chapter') && !h.includes('ch-perf') && rowsOf(h).length === 0));
}

head('the questions this session missed');
{
  const Q = n => ({ id: 'q' + n, ch: n % 2 ? 'Alpha' : 'Beta', n: 10 + n, s: 'Stem ' + n, ci: 0, o: [{ l: 'A', t: 'the right answer' }], ex: 'the explanation' });
  const S = n => state({ quizTotal: 9, quizCorrect: 9 - n, missed: new Set(['q1']) }), of = n => Array.from({ length: n }, (_, i) => Q(i + 1));
  const rowsIn = h => [...h.matchAll(/<button class="hit" type="button" data-action="([^"]*)" data-qid="([^"]*)">\s*<div class="hit-top"><span class="hit-ch">([^<]*)<\/span><\/div>\s*<div class="hit-stem">([^<]*)<\/div><\/button>/g)].map(m => [m[1], m[2], m[3] + ' ' + m[4]]);
  const two = draw(S(2), RECORD(), COLORS, 0, of(2)), r = rowsIn(two);
  ok('a row each, in the order asked: its chapter with its icon, its number and how it begins, which opens it', J(r) === J([['peekMiss', 'E(q1)', '[ch Alpha] E(Alpha) · E(11) E(CLIP150(Stem 1))'], ['peekMiss', 'E(q2)', '[ch Beta] E(Beta) · E(12) E(CLIP150(Stem 2))']]), J(r));
  ok('not the answer, which is about to be asked for again', r.length === 2 && !/the right answer|the explanation/.test(two));
  const at = t => two.indexOf(t);
  ok('after what to do, and before the chapters', at('results-btns') > 0 && at('results-btns') < at('Missed this session') && at('Missed this session') < at('This session, by chapter'));
  const many = draw(S(7), 0, 0, 0, of(7)), five = draw(S(5), 0, 0, 0, of(5)), shut = many.slice(many.indexOf('<details>'));
  ok('five are shown and the rest are behind "Show 2 more"; with five there is nothing behind', rowsIn(many).length === 7 && rowsIn(many.slice(0, many.indexOf('<details>'))).length === 5 && shut.includes('<summary>Show 2 more</summary>') && rowsIn(shut).length === 2 && !five.includes('<details') && rowsIn(five).length === 5, String(rowsIn(many).length));
  const none = draw(S(0));
  ok('with none missed there is no list, though the older list is not empty', !none.startsWith('THREW') && !/Missed this session|class="hit"/.test(none));
}

head('what the buttons offer');
{
  const clean = buttonsOf(draw(state({ quizTotal: 4, quizCorrect: 4 })));
  ok('"Back to Home" is first, and goes home', J(clean[0]) === J(['goHome', '[icon arrow-left icon-sm] Back to Home']), J(clean[0]));
  ok('with nothing missed there is that and the restart, and no more', clean.length === 2 && !clean.some(b => /missed|misses/i.test(b[1])), clean.map(b => b[1]).join(' | '));
  const M = ids => ids.split('').map(id => ({ id }));   // the session's own misses, as the quiz module hands them
  const three = buttonsOf(draw(state({ quizTotal: 4, quizCorrect: 2, missed: new Set(['a', 'b', 'c']) }), 0, 0, 0, M('ab')));
  ok('after a session that missed two, those two are first: "Retry 2 misses" names the retrySession action', J(three[0]) === J(['retrySession', '[icon repeat icon-sm] Retry 2 misses']), J(three[0]));
  ok('one is "Retry 1 miss"', buttonsOf(draw(state({ quizTotal: 4, quizCorrect: 3, missed: new Set(['a']) }), 0, 0, 0, M('a')))[0][1] === '[icon repeat icon-sm] Retry 1 miss');
  ok('then "Explain my misses", which names askApexMisses', J(three[1]) === J(['askApexMisses', '[icon zap icon-sm] Explain my misses']), J(three[1]));
  ok('and the whole list, "Retry all missed (3)", which names retryMissed', J(three[2]) === J(['retryMissed', '[icon repeat icon-sm] Retry all missed (3)']), J(three[2]));
  ok('five buttons then, Home fourth and the restart last', three.length === 5 && /^restartQuiz /.test((three[4] || [''])[0]) && three[3][0] === 'goHome', three.map(b => b[0]).join(' | '));
  /* The list holds every miss not yet graduated, so it alone does not say that this session had one. */
  const old = { missed: new Set(['a', 'b', 'c']) };
  const order = (o, mine) => buttonsOf(draw(state(Object.assign({}, old, o)), 0, 0, 0, mine)).map(b => b[0].split(' ')[0]).join(' ');
  ok('a session with no miss leads with Home, though the missed list is not empty; so does one of nothing answered',
     order({ quizTotal: 4, quizCorrect: 4 }) === 'goHome retryMissed askApexMisses restartQuiz' && order({}) === 'goHome retryMissed askApexMisses restartQuiz', order({ quizTotal: 4, quizCorrect: 4 }));
  const oldSays = buttonsOf(draw(state(Object.assign({ quizTotal: 4, quizCorrect: 4 }, old))))[1][1];
  ok('and there the list keeps its plain name, "Retry missed (3)"', oldSays === '[icon repeat icon-sm] Retry missed (3)', oldSays);
  ok('when the list is the session\'s misses and no more, they are offered once', order({ quizTotal: 4, quizCorrect: 1 }, M('abc')) === 'retrySession askApexMisses goHome restartQuiz', order({ quizTotal: 4, quizCorrect: 1 }, M('abc')));
  ok('when it is as long but not the same questions, both are offered', order({ quizTotal: 4, quizCorrect: 1 }, M('abz')) === 'retrySession askApexMisses retryMissed goHome restartQuiz', order({ quizTotal: 4, quizCorrect: 1 }, M('abz')));
  const filled = (o, mine) => [...draw(state(Object.assign({}, old, o)), 0, 0, 0, mine).matchAll(/<button class="btn btn-next"([^>]*)>/g)].map(m => (/ style=/.test(m[1]) ? 'styled ' : '') + attrOf(m[1], 'data-action')).join(' ');
  ok('the first button is the one filled button, either way', filled({ quizTotal: 4, quizCorrect: 1 }, M('a')) === 'retrySession' && filled({ quizTotal: 4, quizCorrect: 4 }) === 'goHome', filled({ quizTotal: 4, quizCorrect: 1 }, M('a')) + ' / ' + filled({ quizTotal: 4, quizCorrect: 4 }));

  /* [mode, chapter, what the button says, the action, whether it uses the chapter, and its mode] */
  const RESTART = [
    ['due', 'Alpha', 'Continue reviewing', 'restartQuiz none due'],
    ['flagged', 'Alpha', 'Flagged again', 'restartQuiz chapter flagged'],
    ['certain', null, 'Certain and wrong again', 'restartQuiz chapter certain'],
    ['missed', 'Alpha', 'Restart chapter', 'restartQuiz chapter missed'],
    ['missed', null, 'Restart quiz', 'restartQuiz chapter missed'],
    ['all', 'Alpha', 'Restart chapter', 'restartQuiz chapter all'],
    [undefined, null, 'Restart quiz', 'restartQuiz chapter all'],
    ['chapter', '', 'Restart quiz', 'restartQuiz chapter all'],
  ];
  for (const [mode, chapter, says, does] of RESTART) {
    const last = buttonsOf(draw(state({ quizTotal: 4, quizCorrect: 4, mode, chapter }))).pop() || [];
    ok(`mode ${J(mode)}, chapter ${J(chapter)}: "${says}", which names ${does}`, J(last) === J([does, says]), J(last));
  }
  const hostile = draw(state({ quizTotal: 4, quizCorrect: 4, mode: 'all', chapter: 'x\'),alert(1),(\'' }));
  ok('the chapter\'s name is never written into a button: Restart says only "chapter"',
     !hostile.startsWith('THREW') && (buttonsOf(hostile).pop() || [])[0] === 'restartQuiz chapter all' && ![...hostile.matchAll(/<button\b[^>]*>/g)].some(m => m[0].includes('alert(1)')), (buttonsOf(hostile).pop() || [])[0]);
  const every = ['due', 'flagged', 'missed', 'all'].map(mode => draw(state({ quizTotal: 4, quizCorrect: 1, missed: new Set(['a', 'b']), mode, chapter: 'Alpha' }), 0, 0, 0, M('a'))).join('');
  ok('and the screen carries no inline handler, with every button it can show', every.length > 400 && inlineOf(every).length === 0, inlineOf(every).join(' ') || 'none');
}

head('what happens next, in a sentence');
{
  const say = (misses, due, next, st) => (draw(state(st || { quizTotal: 4, quizCorrect: 2 }), 0, 0, Object.assign({}, KIT, { comesBack: () => ({ misses, due, next }) })).match(/results-close">([^<]*)</) || [0, ''])[1];
  ok('the misses, and that nothing else waits', say([1, 1, 1], 0, 1) === 'Your 3 misses come back tomorrow. Nothing else is due today.', say([1, 1, 1], 0, 1));
  ok('one miss; and over several days, the first and the last', say([3], 2, 1) === 'Your miss comes back in 3 days. 2 reviews are still due today.' && say([1, 2, 5], 1, 1) === 'Your 3 misses come back over the next 5 days, the first tomorrow. 1 review is still due today.', say([1, 2, 5], 1, 1));
  ok('no miss: when the next review is, or what is still due', say([], 0, 2) === 'Nothing is due today. The next review is in 2 days.' && say([], 7, 2) === '7 reviews are still due today.', say([], 0, 2));
  ok('with nothing scheduled, or nothing answered, it says nothing', say([], 0, null) === '' && say([1], 0, 1, {}) === '');
}

head('it reads the state it is given, and changes nothing');
{
  /* The state behind a proxy that notes each name asked for and each attempt to change one. */
  const read = new Set(), wrote = [];
  const watched = S => new Proxy(S, {
    get(t, k) { if (typeof k === 'string') read.add(k); return t[k]; },
    set(t, k) { wrote.push('set ' + String(k)); return true; },
    deleteProperty(t, k) { wrote.push('delete ' + String(k)); return true; },
    defineProperty(t, k) { wrote.push('define ' + String(k)); return true; },
  });
  const STATES = [
    state({ quizTotal: 10, quizCorrect: 7, sessionTotal: 30, sessionCorrect: 12, missed: new Set(['a']), mode: 'all', chapter: 'Alpha' }),
    state({ sessionTotal: 8, sessionCorrect: 6, mode: 'due' }),
    state({ quizTotal: 3, quizCorrect: 3, mode: 'flagged' }),
    state({ mode: 'missed', chapter: null }),
  ];
  const before = STATES.map(S => J([S, [...S.missed]]));
  const drawn = STATES.map(S => draw(watched(S), RECORD(), COLORS));
  const WANT = ['chapter', 'missed', 'mode', 'quizCorrect', 'quizTotal', 'sessionCorrect', 'sessionTotal'];
  ok('across a quiz, a review, the flagged and the missed it asks for seven names of the state, and no other',
     drawn.every(h => !h.startsWith('THREW')) && J([...read].sort()) === J(WANT), [...read].sort().join(' '));
  ok('it sets, deletes and defines nothing on the state', drawn.every(h => !h.startsWith('THREW')) && wrote.length === 0, wrote.join(', ') || 'nothing');
  ok('and the record, the missed set and the rest are as they were', J(STATES.map(S => J([S, [...S.missed]]))) === J(before));
  /* Frozen all the way down: in a strict module a write throws, and draw() then says THREW. */
  const deep = o => { Object.values(o).forEach(v => { if (v && typeof v === 'object' && !(v instanceof Set)) deep(v); }); return Object.freeze(o); };
  const S = state({ quizTotal: 10, quizCorrect: 7, missed: new Set(['a']) });
  const loose = draw(S, RECORD(), Object.assign({}, COLORS), Object.assign({}, KIT));
  const frozen = draw(deep(state({ quizTotal: 10, quizCorrect: 7, missed: new Set(['a']) })), deep(RECORD()), COLORS, KIT);
  ok('given the state, the chapters, the accents and the helpers frozen, it draws the same screen', !frozen.startsWith('THREW') && frozen === loose && rowsOf(frozen).length === 4, frozen.slice(0, 80));
}

head('the page hands over its own state and helpers');
{
  /* Read with its comments blanked: the page explains itself, and quotes what is looked for. Positions are
     kept, so code found in the blanked copy is taken from the real one. */
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw);
  const count = text => page.split(text).length - 1;
  const LINE = 'function buildResults(){ return ResultsScreen.screenHtml(S,CH_COLORS,{chIcon,clip,e,icon,semText,sessionName:()=>QuizScreen.sessionName(S),sessionMisses:()=>QuizScreen.sessionMisses(S),sessionChapters:()=>QuizScreen.sessionChapters(S),\n  comesBack:()=>ResultsScreen.comesBack(S,POOL,QuizScreen.sessionMisses(S),todayISO())}); }';
  ok('buildResults() hands over the state, the chapters\' accents, the five helpers, and the quiz\'s name for the session, its misses, its chapters and when they come back', count(LINE) === 1 && count('function buildResults(') === 1, `${count(LINE)} such line(s), ${count('function buildResults(')} declaration(s)`);
  const slot = page.indexOf('@@SLOT[src:src/app/results.js]@@');
  ok('the module is written into the page once, above that line', slot >= 0 && count('@@SLOT[src:src/app/results.js]@@') === 1 && page.indexOf(LINE) > slot, slot < 0 ? 'no slot' : 'slot at ' + slot);
  ok('and the screen\'s own words are no longer in the page', count('This session, by chapter') === 0 && count('Back to Home') === 0 && count('Retry missed') === 0,
     ['This session, by chapter', 'Back to Home', 'Retry missed'].map(t => count(t)).join(' '));

  /* Every action the markup can name, over every button it can show. */
  const named = new Set();
  for (const mode of ['due', 'flagged', 'missed', 'all'])
    for (const b of buttonsOf(draw(state({ quizTotal: 4, quizCorrect: 1, missed: new Set(['a', 'b']), mode, chapter: 'Alpha' }), 0, 0, 0, [{ id: 'a' }]))) named.add(b[0].split(' ')[0]);
  for (const m of draw(state({ quizTotal: 4, quizCorrect: 1, missed: new Set(['a']) }), 0, 0, 0, [{ id: 'a' }]).matchAll(/data-action="([^"]*)"/g)) named.add(m[1]);
  const handlers = [...named].sort();
  ok('its buttons name six actions', J(handlers) === J(['askApexMisses', 'goHome', 'peekMiss', 'restartQuiz', 'retryMissed', 'retrySession']), handlers.join(' '));
  const TABLE = { goHome: 'goHome:()=>goHome(),', retryMissed: 'retryMissed:()=>startQuiz(null,\'missed\'),', askApexMisses: 'askApexMisses:()=>askApexMisses(),', retrySession: 'retrySession:()=>retrySession(),', peekMiss: 'peekMiss:el=>peekQuestion(el.dataset.qid),',
    restartQuiz: 'restartQuiz:el=>startQuiz(el.dataset.scope===\'chapter\'?S.chapter:null,el.dataset.mode),' };
  const table = (page.match(/const ACTIONS=\{([\s\S]*?)\n\};/) || [])[1] || '';
  ok('each is in the page\'s ACTIONS table once, over the page\'s goHome(), startQuiz(), retrySession() and askApexMisses(), each declared once, and the listener is installed',
     handlers.length === 6 && handlers.every(n => table.split(TABLE[n]).length === 2) && ['goHome', 'startQuiz', 'retrySession', 'askApexMisses'].every(n => count('function ' + n + '(') === 1) && count('Actions.install(document,ACTIONS);') === 1,
     handlers.map(n => n + ':' + (table.split(TABLE[n] || '\u0000').length - 1)).join(' ') + ' · ' + ['goHome', 'startQuiz', 'askApexMisses'].map(n => n + ':' + count('function ' + n + '(')).join(' '));

  /* A tap, as the page takes it: the real src/core/actions.js on a stand-in document, the page's own ACTIONS table over
     stand-ins for the three functions that record their calls, and each button the module drew as the element tapped.
     The chapter is changed after the screen is drawn and before the tap: Restart's handler read S.chapter when tapped,
     and the action must too. */
  const calls = [];
  const tctx = { calls, S: { chapter: 'Beta' } }; tctx.window = tctx; vm.createContext(tctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'actions.js'), 'utf8')
    + '\nfunction goHome(){ calls.push("goHome"); }\nfunction startQuiz(ch, mode){ calls.push("startQuiz " + JSON.stringify(ch) + " " + mode); }\nfunction askApexMisses(){ calls.push("askApexMisses"); }\nfunction retrySession(){ calls.push("retrySession"); }\nfunction peekQuestion(id){ calls.push("peek " + id); }\n'
    + 'function setLab(){} function memForget(){} function memForgetAll(){}\n'
    + (page.match(/const ACTIONS=\{[\s\S]*?\n\};/) || ['const ACTIONS={};'])[0].replace(/^const /, 'var ') + '\nvar listeners=[]; var doc={ addEventListener:(t,f)=>listeners.push([t,f]), removeEventListener(){}, contains:()=>true };\nActions.install(doc,ACTIONS);', tctx);
  const tap = html => { calls.length = 0; for (const m of html.matchAll(/<button\b([^>]*)>/g)) {
    const at = Object.fromEntries([...m[1].matchAll(/([a-z-]+)="([^"]*)"/g)].map(x => [x[1], x[2]])); if (!('data-action' in at)) continue;
    const el = { nodeType: 1, getAttribute: k => (k in at ? at[k] : null), dataset: { scope: at['data-scope'], mode: at['data-mode'], qid: at['data-qid'] }, closest: sel => (sel === '[data-action]' ? el : null) };
    tctx.listeners.filter(l => l[0] === 'click').forEach(l => l[1]({ target: el })); } return calls.slice(); };
  const missedTaps = tap(draw(state({ quizTotal: 4, quizCorrect: 1, missed: new Set(['a', 'b']), mode: 'all', chapter: 'Alpha' }), 0, 0, 0, [{ id: 'a' }]));
  ok('tapped through the real Actions and the page\'s table: the session\'s misses are retried, Explain asks Apex, Retry all missed starts the missed, Back goes home, Restart starts the chapter as it stands when tapped, and a missed question opens over the screen',
     J(missedTaps) === J(['retrySession', 'askApexMisses', 'startQuiz null missed', 'goHome', 'startQuiz "Beta" all', 'peek E(a)']), J(missedTaps));
  const dueTaps = tap(draw(state({ quizTotal: 4, quizCorrect: 4, mode: 'due', chapter: 'Alpha' })));
  ok('and a review of what is due starts again with no chapter', J(dueTaps) === J(['goHome', 'startQuiz null due']), J(dueTaps));

  /* The page's own helpers and its own line, with the module where the slot stands, in a context that has
     nothing else: what the reader is shown, less the page. */
  const whole = (from, to) => { const a = page.indexOf(from); if (a < 0 || page.indexOf(from, a + 1) >= 0) return '\nthrow new Error("not in the page once: ' + from.replace(/["\\]/g, '') + '");\n'; const b = page.indexOf(to, a); return raw.slice(a, b + to.length); };
  const code = [whole('function icon(name, cls){', '\n'), whole('const CH_ICONS={', '\n'), whole('function chIcon(ch,cls){', '\n'), whole('const e=s=>', '\n'),
                fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'textkit.js'), 'utf8'), whole('function semText(v){', '\n'), whole('function clip(s,n){', '\n'), whole('function todayISO(){', '\n'), fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'fsrs.js'), 'utf8'), whole('const CH_COLORS={', '\n'), fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'quiz.js'), 'utf8'),
                fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'results.js'), 'utf8'), LINE].join('\n');
  /* Six questions over two chapters: two right of two in the first, one of three in the second, whose miss was dealt again and
     put right, which is not counted, and one left unanswered, which is not either. */
  const Q = (id, ch) => ({ id, ch, ci: 0 }), A = 'A <b> & "c"', R2 = 'Arrhythmias', miss = Q('m', R2);
  const F = require('../src/core/fsrs.js').FSRS, now = F.todayISO();
  const ctx = { POOL: [Q('a', A), miss, Q('b', A), Q('c', R2), Q('d', R2), Q('e', R2), Q('z', R2)], S: state({ srs: { m: { due: F.addDays(now, 1), last: now, stability: .4 }, d: { due: F.addDays(now, 4), last: now, stability: 3 }, z: { due: F.addDays(now, -2), last: F.addDays(now, -9), stability: 5 } }, quizTotal: 10, quizCorrect: 9, questions: [Q('a', A), miss, Q('b', A), Q('c', R2), Q('d', R2), Q('e', R2), miss], answers: { 0: { selected: 0 }, 1: { selected: 1 }, 2: { selected: 0 }, 3: { selected: 0 }, 4: { selected: 2 }, 6: { selected: 0 } } }) };
  ctx.window = ctx; vm.createContext(ctx);
  let shown; try { vm.runInContext(code, ctx); shown = String(vm.runInContext('buildResults()', ctx)); } catch (err) { shown = 'THREW ' + err.message; }
  ok('the page\'s line names the session through the real QuizScreen.sessionName(): a quiz of all chapters is "All chapters"',
     shown.includes('<h1 class="page-title">All chapters</h1>'), (shown.match(/<h1[^>]*>[^<]*<\/h1>/) || [shown.slice(0, 80)])[0]);
  ok('and, through the real scheduler, when the two misses come back and what is left today', shown.includes('<p class="results-close">Your 2 misses come back over the next 4 days, the first tomorrow. 1 review is still due today.</p>'), (shown.match(/results-close">([^<]*)/) || [])[1]);
  const rows = rowsOf(shown);
  ok('the page\'s own line draws the screen with the page\'s own helpers', !shown.startsWith('THREW') && rows.length === 2 && scoreOf(shown)[1] === '90', shown.slice(0, 90));
  ok('a row counts this session\'s first answers: not a retry put right, nor a question left unanswered', J(rows.map(r => r.count)) === J(['2/2', '1/3']), J(rows.map(r => r.count)));
  ok('a chapter\'s name is escaped by the page\'s e()', (rows[0] || {}).name === 'A &lt;b&gt; &amp; &quot;c&quot;' && !shown.includes('<b>'), (rows[0] || {}).name);
  ok('a percent is in ink through the page\'s semText(): the ring green, the figure green-ink, the red row red-ink',
     ringOf(shown)[0] === 'var(--green)' && scoreOf(shown)[0] === 'var(--green-ink)' && (rows[1] || {}).fill === 'var(--red)' && (rows[1] || {}).ink === 'var(--red-ink)',
     [ringOf(shown)[0], scoreOf(shown)[0], (rows[1] || {}).fill, (rows[1] || {}).ink].join(' '));
  const use = n => `<use href="#i-${n}"></use>`;
  ok('and the icons are the page\'s: a chapter\'s own, and the pin for one it does not know',
     /class="chp-icon"><svg class="icon" aria-hidden="true"><use href="#i-pin">/.test(shown)
     && shown.split('class="chp-icon">')[2]?.startsWith('<svg class="icon" aria-hidden="true">' + use('zap')), (shown.match(/#i-[a-z-]+/g) || []).join(' '));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
