#!/usr/bin/env node
/*
 * The Study screen — src/app/study.js.
 *
 *   node tests/verify-study-pure.js
 *
 * Pure Node, over an invented bank. The module is given the page's state, two tables of chapters and a kit,
 * and returns markup; nothing in the first seven parts has a page. The kit there is stand-ins that answer
 * with what this file decides (masteryFor() says 0.25 of Rhythm, dueQuestions() gives three, ...) and helpers
 * that say what they were asked (e('x') is "E(x)"), so what the screen is expected to say is worked out here
 * and never read back from the module.
 *
 * What is measured, rather than assumed:
 *   - arc(): the fraction clamped to 0..1, as a percentage of a dash, and said as data;
 *   - examLeftText(): what the exam tile says, by the days left on the reader's calendar;
 *   - the chapter rings and tiles: one each, in order, as full as mastered, starting that chapter;
 *   - the review card in its three states, and the streak;
 *   - the plan card: the two rings, the pace, the three plans, the exam date and the days left;
 *   - the topic runs, missed, flagged and annotated cards, each only when there is something to show;
 *   - that it reads five names of the state and the names of the kit it is given, and changes nothing;
 *   - the screen's own state (docs/ROADMAP.md, E1 part 5b): runsState() fresh each time; runsNow() working the runs out
 *     with TopicRun over the questions not marked bad, what was missed and what is due, four to a run and three at most,
 *     again only when the bank, the questions missed or the questions due change, or the key is cleared, and to none when
 *     TopicRun throws; build() working them out into shown before it asks for the kit, then drawing the screen; the
 *     names they ask of the env;
 *   - the page's lines: buildStudy() and topicRunsNow() one line each, _runsKey, _runs and _runsShown views of
 *     STUDY_RUNS (a write through one lands in the state, and a replaced topicRunsNow() is the one buildStudy() asks),
 *     the runs worked out first into _runsShown, the kit, the actions its markup names (no
 *     inline handler, each in the page's table for its event as written), the page's own line over the real
 *     src/core modules and the page's own helpers on a bank made here, and every control it drew tapped and
 *     chosen from through the real src/core/actions.js;
 *   - the wiring that moved from the page (docs/ROADMAP.md, E1), over an env that writes down what it is asked, a
 *     timer and a clock held by hand: the way in, a plan, a run, the exam date and the two taps that clear the flags;
 *     the fifteen names it asks of the env, STUDY_STATE over the page's own variables, and the page's five lines.
 *     That the old bodies and these behave alike on every input was replayed when they moved, outside this suite.
 *
 * A day is built from the reader's own calendar (new Date(y, m, d)) and stepped with setDate, never by a count
 * of milliseconds; CI's logic job runs the pure suites a second time in New York.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');
const M = require('../src/app/study.js').StudyScreen;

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

/* A bank of two chapters: Rhythm has three questions (one with a figure), Valves two. */
const CHAPTERS = Object.freeze(['Rhythm', 'Valves']);
const COLORS = Object.freeze({ Rhythm: '#112233' });
const POOL = Object.freeze([{ id: 'r1', ch: 'Rhythm', img: 1 }, { id: 'r2', ch: 'Rhythm', img: 0 }, { id: 'r3', ch: 'Rhythm', img: 0 }, { id: 'v1', ch: 'Valves', img: 0 }, { id: 'v2', ch: 'Valves', img: 0 }].map(Object.freeze));
const READY = { status: 'on-track', total: 10, seen: 4, retention: 0.8, text: 'You are on track.' };
function kitOf(over, asked) {
  const say = (name, v) => (...a) => { if (asked) asked.push([name].concat(a)); return typeof v === 'function' ? v(...a) : v; };
  return Object.assign({
    back: 'Labs', CH_SHORT: { Rhythm: 'Rh' }, CH_ICONS: { Rhythm: 'zap' }, POOL, TOTAL_Q: 5, NOTES: {}, INK: {}, QBYID: {}, _flagArm: false, _runsShown: [],
    dueQuestions: say('dueQuestions', [1, 2, 3]), startedCount: say('startedCount', 4), masteryFor: say('masteryFor', ch => (ch === 'Rhythm' ? 0.25 : 0)),
    planNow: say('planNow', { text: 'Ten minutes on "what" & is due' }), recentPerDay: say('recentPerDay', 12), examDaysLeft: say('examDaysLeft', null), flaggedQs: say('flaggedQs', []),
    firstTries: say('firstTries', { Rhythm: { correct: 1, total: 3 } }), todayISO: () => '2026-11-15', FSRS: { daysBetween: (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5) },
    StudyPlan: { readiness: say('readiness', () => Object.assign({}, READY)) },
    FlagSet: { annotated: say('annotated', []), phrase: n => 'PHRASE(' + n + ')' },
    chIcon: ch => '[ch ' + ch + ']', chInk: c => 'INK(' + c + ')', e: s => 'E(' + s + ')', icon: (name, cls) => '[icon ' + name + (cls ? ' ' + cls : '') + ']',
  }, over);
}
const FLAGS = new Set(['r2']);
const state = over => Object.assign({ flagged: FLAGS, chStats: { Rhythm: { correct: 3, total: 4 } }, examDate: null, missed: new Set(), reviewStreak: 0, srs: {} }, over);
const draw = (over, sOver, asked) => run(() => M.screenHtml(state(sOver), CHAPTERS, COLORS, kitOf(over, asked)));
const card = (html, cls) => { const a = html.indexOf('feed-card ' + cls); if (a < 0) return ''; const b = html.indexOf('feed-card ', a + 10); return html.slice(a, b < 0 ? undefined : b); };
const attrsOf = tag => [...tag.replace(/^<[a-z0-9-]+/i, '').matchAll(/([^\s=>"'\/]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g)].map(m => m[1].toLowerCase());
const inlineOf = html => [...html.matchAll(/<[a-z][^>"']*(?:("[^"]*"|'[^']*')[^>"']*)*>/gi)].flatMap(m => attrsOf(m[0])).filter(n => /^on/.test(n));
const actionsOf = html => [...html.matchAll(/data-action="([^"]*)"/g)].map(m => m[1]);

head('arc(): a fraction of a circle');
{
  const frac = f => g1(M.arc('c', 60, 60, 52, f), /data-frac="([^"]*)"/), dash = f => g1(M.arc('c', 60, 60, 52, f), /stroke-dasharray="([^"]*)"/);
  ok('the fraction is a percentage of the dash, to a tenth, and said as data to four places', dash(0.4567) === '45.7 100' && frac(0.4567) === '0.4567', dash(0.4567) + ' · ' + frac(0.4567));
  ok('below nought is nought, above one is one, and what is not a number is nought', frac(-1) === '0.0000' && frac(3) === '1.0000' && frac('x') === '0.0000' && frac(undefined) === '0.0000', [frac(-1), frac(3), frac('x')].join(' '));
  ok('it is a circle of that class, centre and radius, started at the top', M.arc('pg-seen', 12, 13, 9, 0.5) === '<circle class="pg-seen" cx="12" cy="13" r="9" pathLength="100" stroke-dasharray="50.0 100" data-frac="0.5000" transform="rotate(-90 12 13)"/>', M.arc('pg-seen', 12, 13, 9, 0.5));
}

head('examLeftText(): the days to the exam, on the reader\'s calendar');
{
  const day = n => { const d = new Date(2026, 10, 15); d.setDate(d.getDate() + n); const p = x => String(x).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
  const real = { FSRS: require('../src/core/fsrs.js').FSRS || globalThis.FSRS, todayISO: () => day(0) };
  const say = date => run(() => M.examLeftText({ examDate: date }, real));
  ok('no date says nothing', say(null) === '' && say('') === '', J(say(null)));
  ok('today, tomorrow, and a number of days', say(day(0)) === 'Your exam is today' && say(day(1)) === 'Your exam is tomorrow' && say(day(2)) === '2 days to your exam' && say(day(140)) === '140 days to your exam', [say(day(0)), say(day(1)), say(day(140))].join(' · '));
  ok('a day gone says the date has passed', say(day(-1)) === 'Your exam date has passed', say(day(-1)));
  /* Across the spring change in New York, 8 March 2026: a day short of 24 hours is still a day. */
  const spring = { FSRS: real.FSRS, todayISO: () => '2026-03-07' };
  ok('a week that holds a change of the clocks is still seven days', run(() => M.examLeftText({ examDate: '2026-03-14' }, spring)) === '7 days to your exam', run(() => M.examLeftText({ examDate: '2026-03-14' }, spring)));
}

head('the chapters: a ring and a tile each');
{
  const html = draw();
  const rings = [...html.matchAll(/<button class="story" data-action="startChapter" data-ch="([^"]*)"\s+style="--accent:([^"]*)" aria-label="([^"]*)">/g)].map(m => m.slice(1));
  ok('a ring for each chapter, in order, each starting that chapter, named through e(), named with how much is mastered',
     J(rings) === J([['E(Rhythm)', '#112233', 'E(Rh): E(Rhythm), 25 percent remembered'], ['E(Valves)', 'var(--teal)', 'E(Valves), 0 percent remembered']]), J(rings));
  const C = 2 * Math.PI * 27, offs = [...html.matchAll(/stroke-dasharray="([^"]*)" stroke-dashoffset="([^"]*)"/g)].map(m => [+m[1], +m[2]]);
  ok('each ring is drawn as full as the chapter is mastered', offs.length === 2 && Math.abs(offs[0][0] - C) < 1e-9 && Math.abs(offs[0][1] - C * 0.75) < 1e-9 && Math.abs(offs[1][1] - C) < 1e-9, J(offs));
  const labels = [...html.matchAll(/<span class="story-lbl">([^<]*)<\/span>/g)].map(m => m[1]);
  const third = draw({ masteryFor: () => 1 / 3 });
  ok('the percent mastered is rounded: a third is 33', third.includes('aria-label="E(Rh): E(Rhythm), 33 percent remembered"') && third.includes('data-w="33"'), g1(third, /aria-label="(E\(Rhythm\)[^"]*)"/));
  ok('a ring is labelled by the chapter\'s short name, or its first word, through e()', J(labels) === J(['E(Rh)', 'E(Valves)']), J(labels));
  const tiles = html.split('<button class="ch-tile"').slice(1).map(t => ({ go: g1(t, /^ data-action="startChapter" data-ch="([^"]*)"/), style: g1(t, /style="([^"]*)"/), name: g1(t, /class="ct-name">([^<]*)</), meta: g1(t, /class="ct-meta">([^<]*)</), w: g1(t, /data-w="([^"]*)"/), foot: g1(t, /class="ct-foot">([\s\S]*?)<\/span>/) }));
  ok('a tile for each chapter, starting it by its name through e(), its accent the chapter\'s colour or a lighter teal, its ink chInk()\'s',
     J(tiles.map(t => [t.go, t.style])) === J([['E(Rhythm)', '--accent:#112233;--ch-ink:INK(#112233)'], ['E(Valves)', '--accent:var(--chapter-default);--ch-ink:INK(var(--chapter-default))']]), J(tiles.map(t => t.style)));
  ok('it says how many questions and figures the chapter has', (tiles[0] || {}).meta === '3 Q · 1 figures' && (tiles[1] || {}).meta === '2 Q', J(tiles.map(t => t.meta)));
  /* Three of its four answers were right, one of its three first tries: the tile says the first tries, as the plan's ranges do. */
  ok('how many were right at first try, or that it is not begun: one figure, with its words; the bar is how much is remembered', (tiles[0] || {}).foot === 'at first try<b>33%</b>' && (tiles[0] || {}).w === '25' && (tiles[1] || {}).foot === 'not started<b>–</b>', J(tiles.map(t => t.foot)));
  const oneTile = draw({ firstTries: () => ({ Rhythm: { correct: 1, total: 1 } }) }).split('<button class="ch-tile"')[1] || '';
  ok('one first try, right, is "100% at first try"', g1(oneTile, /class="ct-foot">([\s\S]*?)<\/span>/) === 'at first try<b>100%</b>', g1(oneTile, /class="ct-foot">([\s\S]*?)<\/span>/));
  const known = draw({ firstTries: () => ({}), masteryFor: () => 0 }, { chStats: { Rhythm: { correct: 1, total: 2 } } }).split('<button class="ch-tile"')[1] || '';
  ok('a chapter answered, whose first tries are not known, says how all its answers went, and that it is all of them', g1(known, /class="ct-foot">([\s\S]*?)<\/span>/) === 'of all answers<b>50%</b>', g1(known, /class="ct-foot">([\s\S]*?)<\/span>/));
  const begun = draw({ masteryFor: () => 0.1 }, { chStats: {} }).split('<button class="ch-tile"')[2] || '';
  ok('a chapter with no answers but some practised says how much is remembered', g1(begun, /class="ct-foot">([\s\S]*?)<\/span>/) === 'remembered<b>10%</b>', g1(begun, /class="ct-foot">([\s\S]*?)<\/span>/));
}

head('the review queue');
{
  const rc = over => card(draw(over), 'review-card');
  const due = rc(), done = rc({ dueQuestions: () => [] }), fresh = rc({ dueQuestions: () => [], startedCount: () => 0 });
  ok('with cards due: live, "Due now", how many, and "Review 3 due"', due.startsWith('feed-card review-card live"') && due.includes('Due now') && due.includes('3 cards ready') && due.includes('Review 3 due'), due.slice(0, 60));
  ok('one card is "1 card ready"', rc({ dueQuestions: () => [1] }).includes('1 card ready'));
  ok('none due and some seen: "All caught up", "Begin"; none seen: "Start your review queue"', done.includes('All caught up') && done.includes('Begin') && !done.includes(' live') && fresh.includes('Start your review queue'), done.slice(0, 40));
  ok('it starts the review queue, by the startDue action', draw().includes('<button class="feed-card review-card live" data-action="startDue">'));
  ok('a streak is shown in days, and none when there is none', card(draw({}, { reviewStreak: 7 }), 'review-card').includes('<span class="fc-streak">7d [icon flame icon-sm]</span>') && !due.includes('fc-streak'));
}

head('the study plan');
{
  const asked = [], html = draw({}, { examDate: '2026-12-01' }, asked), pc = card(html, 'plan-card');
  const rd = asked.filter(a => a[0] === 'readiness');
  ok('readiness is asked once, of the bank, the cards, the first tries, the misses, the pace and the exam date, and is not handed every answer', rd.length === 1 && 'missed' in rd[0][1] && rd[0][1].pool === POOL && rd[0][1].recentPerDay === 12 && rd[0][1].examDate === '2026-12-01' && 'srs' in rd[0][1] && J(rd[0][1].firsts) === J({ Rhythm: { correct: 1, total: 3 } }) && !('chStats' in rd[0][1]), J(rd.map(a => Object.keys(a[1]))));
  ok('the outer ring is how much of the bank was seen, the inner how much of it is remembered', g1(pc, /class="pg-seen"[^>]*data-frac="([^"]*)"/) === '0.4000' && g1(pc, /class="pg-recall"[^>]*data-frac="([^"]*)"/) === '0.8000');
  ok('the middle says the recall, and the gauge says both to a screen reader', g1(pc, /class="pg-mid"><b>([^<]*)<\/b><span>([^<]*)/) === '80%' && pc.includes('aria-label="Seen 40% of the bank, remembering about 80% of it today"'));
  const noRecall = card(draw({ StudyPlan: { readiness: () => Object.assign({}, READY, { retention: null }) } }), 'plan-card');
  const empty = card(draw({ StudyPlan: { readiness: () => Object.assign({}, READY, { total: 0, seen: 0, retention: null }) } }), 'plan-card');
  ok('with an empty bank nothing is seen, not all of it', g1(empty, /class="pg-seen"[^>]*data-frac="([^"]*)"/) === '0.0000' && g1(empty, /class="pg-mid"><b>([^<]*)<\/b>/) === '0%', g1(empty, /class="pg-mid"><b>([^<]*)<\/b>/));
  ok('with nothing remembered yet it says how much was seen instead', g1(noRecall, /class="pg-mid"><b>([^<]*)<\/b>/) === '40%' && noRecall.includes('<span>seen</span>') && noRecall.includes('aria-label="Seen 40% of the bank"') && !noRecall.includes('lg-recall'));
  const pace = s => g1(card(draw({ StudyPlan: { readiness: () => Object.assign({}, READY, { status: s }) } }), 'plan-card'), /(<span class="pace-pill[^>]*>[^<]*)/);
  ok('the pace: ahead, on track, behind, and none without data or an exam date', pace('ahead') === '<span class="pace-pill good" id="pacePill" data-status="ahead">Ahead' && pace('on-track').includes('ok') && pace('behind') === '<span class="pace-pill warn" id="pacePill" data-status="behind">Behind' && pace('no-data') === undefined && pace('no-exam') === undefined, [pace('ahead'), pace('behind')].join(' · '));
  ok('the plan for twenty minutes is said, through e()', g1(pc, /id="planSub">([^<]*)</) === 'E(Ten minutes on "what" & is due)' && asked.some(a => a[0] === 'planNow' && a[1] === 20));
  ok('readiness is said, through e(), and not when there is no data', g1(pc, /id="planReady">([^<]*)</) === 'E(You are on track.)' && !card(draw({ StudyPlan: { readiness: () => Object.assign({}, READY, { status: 'no-data' }) } }), 'plan-card').includes('planReady'));
  const chips = [...pc.matchAll(/data-plan="(\d+)" data-action="startPlan">[\s\S]*?data-frac="([^"]*)"[\s\S]*?<b>(\d+)<\/b><span>min<\/span>/g)].map(m => [m[1], m[3], m[2]]);
  ok('three plans, of 10, 20 and 40 minutes, each the startPlan action with its minutes in data-plan, a ring as long as its share of 40', J(chips) === J([['10', '10', '0.2500'], ['20', '20', '0.5000'], ['40', '40', '1.0000']]), J(chips));
}

head('the exam date');
{
  const tile = (days, date) => card(draw({ examDaysLeft: () => days }, { examDate: date }), 'plan-card');
  const set = tile(12, '2026-11-27'), one = tile(1, '2026-11-16'), past = tile(-2, '2026-11-13'), none = tile(null, null);
  ok('the date box holds the date and is the setExamDate action', set.includes('<input type="date" id="examDate" value="2026-11-27" data-action="setExamDate">') && none.includes('<input type="date" id="examDate" value="" data-action="setExamDate">'));
  ok('with a date, a way to clear it', set.includes('<button class="exam-x" id="examClear" data-action="clearExamDate" aria-label="Clear the exam date" title="Clear">[icon x]</button>') && !none.includes('examClear'));
  ok('days ahead: the tile is set and counts them, "day" for one', set.includes('exam-tile set"') && set.includes('<b id="examDays">12</b><span>days</span>') && one.includes('<b id="examDays">1</b><span>day</span>'));
  ok('a date passed, or none: no count, and the tile is not set', !past.includes('examDays') && !past.includes('exam-tile set') && !none.includes('examDays'), past.slice(past.indexOf('exam-tile'), past.indexOf('exam-tile') + 20));
  ok('the words under the box are examLeftText()\'s, through e()', g1(tile(12, '2026-11-27'), /id="examLeft">([^<]*)</) === 'E(12 days to your exam)' && g1(none, /id="examLeft">([^<]*)</) === 'E()', g1(set, /id="examLeft">([^<]*)</));
}

head('topic runs, missed, flagged and annotated: only when there is something');
{
  const runs = [{ ch: 'Rhythm', shared: ['amiodarone', 'qt', 'torsade', 'extra'], ids: ['r1', 'r2', 'r3'] }, { ch: 'Odd <b>', shared: [], ids: ['x', 'y', 'z', 'w'] }];
  const rc = card(draw({ _runsShown: runs }), 'run-card');
  const btns = [...rc.matchAll(/<button class="run-btn" data-run="(\d+)" data-ch="([^"]*)" style="--ch:([^"]*)" data-action="startRun">/g)].map(m => m.slice(1));
  ok('a button for each run the page worked out, in order, each the startRun action with its own number in data-run', J(btns) === J([['0', 'E(Rhythm)', '#112233'], ['1', 'E(Odd <b>)', 'var(--teal)']]), J(btns));
  ok('it names the chapter short, and three of the words they share, through e()', rc.includes('<b>E(Rh)</b><span class="run-w"> — E(amiodarone · qt · torsade)</span>') && rc.includes('<b>E(Odd <b>)</b></span>'), g1(rc, /<span class="run-t">([\s\S]*?)<\/span>\s*<span class="run-side">/));
  ok('and a pip and the count for each question', times(rc, '<i></i>') === 7 && rc.includes('<span class="run-n">3 questions</span>') && rc.includes('<span class="run-n">4 questions</span>'));
  ok('with no runs there is no card', !draw().includes('run-card'));
  const miss = card(draw({}, { missed: new Set(['a', 'b']) }), 'miss-card');
  ok('missed: how many to reclaim, drilling them; none, no card', miss.startsWith('feed-card miss-card" data-action="retryMissed">') && miss.includes('2 to reclaim') && !draw().includes('miss-card'), miss.slice(0, 60));
  const fl = card(draw({ flaggedQs: () => [1, 2] }), 'flag-card'), armed = card(draw({ flaggedQs: () => [1, 2], _flagArm: true }), 'flag-card');
  ok('flagged: FlagSet\'s phrase, through e(), going through them by startFlagged', g1(fl, /id="flagCount">([^<]*)</) === 'E(PHRASE(2))' && fl.includes('<button class="flag-go" id="flagGo" type="button" data-action="startFlagged">') && !draw().includes('flag-card'));
  ok('"Clear all flags", and once tapped, "Tap again to clear all 2"', fl.includes('<button class="flag-quiet" id="flagClear" type="button" data-action="clearFlags">Clear all flags</button>') && armed.includes('<button class="flag-quiet arm" id="flagClear" type="button" data-action="clearFlags">Tap again to clear all 2</button>'));
  const asked = [], an = card(draw({ FlagSet: { annotated: (...a) => { asked.push(a); return [1, 2, 3]; }, phrase: String } }), 'anno-card'), one = card(draw({ FlagSet: { annotated: () => [1], phrase: String } }), 'anno-card');
  ok('annotated: FlagSet is asked of the notes, the ink, the bank and the flags, as the list it opens asks; how many, in the list\'s words, opening them', an.includes('3 questions flagged or written on') && one.includes('1 question flagged or written on') && an.startsWith('feed-card anno-card" id="annoCard" type="button" data-action="goAnnotations">') && asked.length === 2 && asked[0].length === 3 && asked[1].length === 4 && asked[1][3] === FLAGS && !draw().includes('anno-card'));
  ok('with flags alone there is no card: the flagged card is theirs', !draw({ FlagSet: { annotated: (n, i, b, flags) => (flags ? [1, 2] : []), phrase: String } }).includes('anno-card'));
  const all = card(draw(), 'all-card');
  ok('shuffle the whole bank, by startAll, saying how many', all.startsWith('feed-card all-card" data-action="startAll">') && all.includes('Shuffle all 5'));
  ok('the head goes back, by the goHome action, named for the page of Home that opens, or Home; and it says how many questions and chapters', draw().includes('<button class="study-back" type="button" data-action="goHome">[icon arrow-left icon-sm] Labs</button>') && draw({ back: undefined }).includes('[icon arrow-left icon-sm] Home</button>') && draw().includes('<h1 class="page-title">Chapters</h1>') && draw().includes('<p class="page-sub">5 questions in 2 chapters. Review what is due, take a chapter, or shuffle them all.</p>'));
  const order = ['review-card', 'plan-card', 'run-card', 'miss-card', 'flag-card', 'anno-card', 'all-card'].map(c => draw({ _runsShown: runs, flaggedQs: () => [1], FlagSet: { annotated: () => [1], phrase: String } }, { missed: new Set(['a']) }).indexOf('feed-card ' + c));
  ok('the cards come in one order', order.every((x, i) => x > 0 && (i === 0 || x > order[i - 1])), J(order));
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
  const S = state({ examDate: '2026-12-01', reviewStreak: 3, missed: new Set(['a']), screen: 'study', flagged: new Set(), practice: {} });
  const kit = kitOf({ _runsShown: [{ ch: 'Rhythm', shared: ['x'], ids: ['r1', 'r2', 'r3'] }], flaggedQs: () => [1], FlagSet: { annotated: () => [1], phrase: String } });
  const html = run(() => M.screenHtml(watched(S, S_READS, 'S'), CHAPTERS, COLORS, watched(kit, KIT_READS, 'kit')));
  const names = s => [...s].sort().join(' ');
  ok('of the state it reads chStats, examDate, flagged, missed, reviewStreak and srs', !html.startsWith('THREW') && names(S_READS) === 'chStats examDate flagged missed reviewStreak srs', names(S_READS));
  ok('of the kit, the names below and nothing else', names(KIT_READS) === 'CH_ICONS CH_SHORT FSRS FlagSet INK NOTES POOL QBYID StudyPlan TOTAL_Q _flagArm _runsShown back chIcon chInk dueQuestions e examDaysLeft firstTries flaggedQs held icon masteryFor planNow recentPerDay startedCount todayISO', names(KIT_READS));
  ok('it sets, deletes and defines nothing on either', !html.startsWith('THREW') && wrote.length === 0, wrote.join(', ') || 'nothing');
  const deep = o => { if (o && typeof o === 'object' && !(o instanceof Set)) { Object.values(o).forEach(deep); Object.freeze(o); } return o; };
  /* Two runs, the longer first: a module that put them in order where they stood would move them. */
  const twoRuns = () => [{ ch: 'Rhythm', shared: ['x'], ids: ['r1', 'r2', 'r3', 'r4'] }, { ch: 'Valves', shared: ['y'], ids: ['v1', 'v2', 'v3'] }];
  const frozen = run(() => M.screenHtml(deep(state({ examDate: '2026-12-01' })), CHAPTERS, COLORS, deep(kitOf({ _runsShown: twoRuns() }))));
  const given = twoRuns(), loose = run(() => M.screenHtml(state({ examDate: '2026-12-01' }), CHAPTERS, COLORS, kitOf({ _runsShown: given })));
  ok('given the state, the bank, the runs and the kit frozen, it draws the same screen', !frozen.startsWith('THREW') && frozen === loose && frozen.includes('run-card'), frozen.slice(0, 80));
  ok('and the runs it was given are as they were, in the order given', J(given) === J(twoRuns()));
}

head('the page works the runs out, hands the module what it has, and keeps what the markup names');
{
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw);
  const count = text => page.split(text).length - 1;
  const SLOT = '@@SLOT[src:src/app/study.js]@@';
  const OWN = ['const STUDY_RUNS=StudyScreen.runsState();', "const studyRunsView=f=>({get(){ return STUDY_RUNS[f]; },set(v){ STUDY_RUNS[f]=v; },configurable:true});",
    "Object.defineProperties(window,{_runsKey:studyRunsView('key'),_runs:studyRunsView('runs'),_runsShown:studyRunsView('shown')});",
    'function topicRunsNow(){ return StudyScreen.runsNow(STUDY_RUNS,STUDY_ENV); }', 'function buildStudy(){ return StudyScreen.build(STUDY_ENV); }'];
  ok('buildStudy() and topicRunsNow() are one line each over the module, declared once; the runs\' state is the module\'s, the three old names views of it',
     OWN.every(l => count(l) === 1) && count('function buildStudy(') === 1 && count('function topicRunsNow(') === 1, OWN.map(l => count(l)).join(' '));
  ok('the module is written into the page once, above them, and the page declares none of the three names', count(SLOT) === 1 && OWN.every(l => page.indexOf(l) > page.indexOf(SLOT))
     && !/(let|var|const)\s+_runs(Key|Shown)?\b/.test(page) && count('_runsShown=') === 0, `${count(SLOT)} slot(s)`);
  const handed = String(g1(page, /kit:\(\)=>\(\{([^}]*)\}\)\};/)).replace(/\s+/g, '').replace('_runsShown:STUDY_RUNS.shown', '_runsShown');
  ok('the kit is the names the module was seen to ask for: each the page\'s own under its own name, the runs from STUDY_RUNS, and back the name of the page Home opens on', KIT_READS.size === 27 && handed.split(',').map(x => x.split(':')[0]).sort().join(' ') === [...KIT_READS].sort().join(' ') && handed.split(',').filter(x => x.includes(':')).join() === 'held:heldView(),back:homeName()', handed);
  /* What the buttons do moved into the module (docs/ROADMAP.md, E1); it reads the runs through STUDY_STATE, from _runsShown. */
  const MOD = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'study.js'), 'utf8'));
  ok('run() reads the runs from STUDY_RUNS.shown, where build() put them, through STUDY_STATE', MOD.split('const r=env.study().runs[i];').length === 2 && count('get runs(){ return STUDY_RUNS.shown; }') === 1 && MOD.split('env.runs().shown=env.runsNow();').length === 2);
  ok('arc() and examLeftText() are no longer the page\'s', count('function arc(') === 0 && count('function examLeftText(') === 0 && !/[^.\w$]arc\(/.test(page) && !/[^.\w$]examLeftText\(/.test(page));
  const WORDS = ['Spaced repetition', 'Same topic, back to back', 'to reclaim', 'Tap again to clear all', 'flagged or written on', 'Shuffle all', 'Your exam is tomorrow', 'data-frac="${f.toFixed(4)}"'];
  ok('and the screen\'s own words are no longer in the page', WORDS.every(t => count(t) === 0), WORDS.map(t => count(t)).join(' '));
  const all = draw({ _runsShown: [{ ch: 'Rhythm', shared: [], ids: ['r1', 'r2', 'r3'] }], flaggedQs: () => [1], FlagSet: { annotated: () => [1], phrase: String } }, { missed: new Set(['a']), examDate: '2026-12-01' });
  const actions = [...new Set(actionsOf(all))].sort();
  ok('its markup names twelve actions and carries no inline handler', J(actions) === J(['clearExamDate', 'clearFlags', 'goAnnotations', 'goHome', 'retryMissed', 'setExamDate', 'startAll', 'startChapter', 'startDue', 'startFlagged', 'startPlan', 'startRun']) && inlineOf(all).length === 0,
     actions.join(' ') + ' · ' + (inlineOf(all).join(' ') || 'no on* attribute'));
  /* A tap is looked up in ACTIONS and a choice made in CHANGE_ACTIONS: each action is held to the table for its event. */
  const tableOf = name => (page.match(new RegExp('const ' + name + '=\\{([\\s\\S]*?)\\n\\};')) || [])[1] || '';
  const keyed = (t, n) => (tableOf(t).match(new RegExp('(^|\\s)' + n + ':', 'g')) || []).length;
  const ENTRY = { goHome: ['ACTIONS', 'goHome:()=>goHome(),'], retryMissed: ['ACTIONS', "retryMissed:()=>startQuiz(null,'missed'),"], startChapter: ['ACTIONS', 'startChapter:el=>startQuiz(el.dataset.ch),'],
    startDue: ['ACTIONS', "startDue:()=>startQuiz(null,'due'),"], startFlagged: ['ACTIONS', "startFlagged:()=>startQuiz(null,'flagged'),"], startAll: ['ACTIONS', 'startAll:()=>startQuiz(null),'],
    startPlan: ['ACTIONS', 'startPlan:el=>startPlan(Number(el.dataset.plan)),'], startRun: ['ACTIONS', 'startRun:el=>startRun(Number(el.dataset.run)),'], clearExamDate: ['ACTIONS', "clearExamDate:()=>setExamDate(''),"],
    clearFlags: ['ACTIONS', 'clearFlags:()=>clearFlags(),'], goAnnotations: ['ACTIONS', 'goAnnotations:()=>goAnnotations(),'], setExamDate: ['CHANGE_ACTIONS', 'setExamDate:el=>setExamDate(el.value),'] };
  const TABLES = ['ACTIONS', 'INPUT_ACTIONS', 'CHANGE_ACTIONS'];
  ok('each is in the page\'s table for its event once, as written, and in no other: the taps in ACTIONS, the exam date in CHANGE_ACTIONS',
     actions.length === 12 && actions.every(n => ENTRY[n] && TABLES.every(t => keyed(t, n) === (ENTRY[n][0] === t ? 1 : 0)) && tableOf(ENTRY[n][0]).split(ENTRY[n][1]).length === 2),
     actions.map(n => n + ':' + TABLES.map(t => keyed(t, n)).join('/') + (ENTRY[n] && tableOf(ENTRY[n][0]).split(ENTRY[n][1]).length === 2 ? '' : ' (not as written)')).join(' '));
  const CALLS = ['clearFlags', 'goAnnotations', 'goHome', 'setExamDate', 'startPlan', 'startQuiz', 'startRun'];
  ok('they call seven functions the page declares, once each, and the page listens for taps and for choices on the document',
     CALLS.every(n => count('function ' + n + '(') === 1) && count('Actions.install(document,ACTIONS);') === 1 && count("Actions.install(document,CHANGE_ACTIONS,'change');") === 1, CALLS.map(n => n + ':' + count('function ' + n + '(')).join(' '));
  const ids = ['planCard', 'pacePill', 'planGauge', 'planSub', 'planReady', 'examDate', 'examClear', 'examLeft', 'examDays', 'runCard', 'flagCard', 'flagCount', 'flagGo', 'flagClear', 'annoCard'];
  const inMod = t => MOD.split(t).length - 1;
  const lookedUp = ids.filter(id => count("'#" + id + "'") + count("getElementById('" + id + "')") + inMod("'#" + id + "'") + inMod("getElementById('" + id + "')") > 0);
  ok('every id the page or its wiring looks up is drawn once', lookedUp.length > 0 && lookedUp.every(id => times(all, 'id="' + id + '"') === 1), lookedUp.map(id => id + ':' + times(all, 'id="' + id + '"')).join(' '));

  /* The page's own lines over the real src/core modules and the page's own helpers, with the clock at one moment. */
  const whole = (from, to) => { const a = page.indexOf(from); if (a < 0 || page.indexOf(from, a + 1) >= 0) return '\nthrow new Error("not in the page once: ' + from.replace(/["\\]/g, '') + '");\n'; const b = page.indexOf(to, a); return raw.slice(a, b + to.length); };
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const parts = read('src/core/textkit.js') + '\n' + read('src/app/page.js') + '\n' + [['function icon(name, cls){', '\n'], ['const e=s=>', '\n'], ['function chInk(hex){', '\n'], ['const THEME_ENV={', '};\n'], ['function chIcon(ch,cls){', '\n'], ['function isoLocal(d){', '\n'], ['function todayISO(){', '\n'],
    ['function dueQuestions(){', '\n'], ['function masteryFor(ch){', '\n'], ['function startedCount(){', '\n'], ['function planNow(minutes){', '\n}'], ['function firstTries(){', '\n'],
    ['function examDaysLeft(){', '\n'], ['function recentPerDay(){', '\n'], ['const flaggedQs=()=>', '\n']].map(([a, b]) => whole(a, b)).join('\n');
  const NOW = new Date(2026, 10, 15, 9, 0).getTime();
  class FixedDate extends Date { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } }
  /* Three Rhythm questions share two words the other two do not, so the real TopicRun makes one run of them. */
  const stem = (id, ch, s, img) => ({ id, ch, s, o: [{ t: 'x' }], ci: 0, img: img || 0 });
  const pool = [stem('a1', 'Rhythm', 'amiodarone torsade prolongation', 1), stem('a2', 'Rhythm', 'sotalol torsade prolongation'), stem('a3', 'Rhythm', 'dofetilide torsade prolongation'),
    stem('a4', 'Rhythm', 'flutter isthmus ablation'), stem('a5', 'Rhythm', 'pericarditis colchicine recurrence'), stem('v1', 'Valves & more', 'aortic stenosis')];
  const ctx = { Date: FixedDate, CHAPTERS: ['Rhythm', 'Valves & more'], CH_COLORS: { Rhythm: '#6366F1' }, CH_SHORT: { Rhythm: 'Rh' }, CH_ICONS: {}, TOTAL_Q: 6, NOTES: { v1: [{ id: 'n1', text: 'a note' }] }, INK: {}, _flagArm: false, themeIsDark: () => false,
    POOL: pool, QBYID: Object.fromEntries(pool.map(q => [q.id, q])),
    LOG: [['a4', 0], ['a5', 1], ['a4', 1, 1], ['a4', 1, 1]].map(([q, right, had], t) => ({ t, q, ch: 'Rhythm', m: 'practice', ok: right, s: had ? 4 : null, ivl: had ? 4 : 0, reps: had ? 1 : 0 })),   // a4 missed at first, right twice since
    S: { srs: { a1: { stability: 10, difficulty: 5, last: '2026-11-10', due: '2026-11-14', reps: 2, lapses: 0, state: 2 } }, practice: { a4: { n: 3, c: 2, t: 1 }, a5: { n: 1, c: 1, t: 1 } }, chStats: { Rhythm: { correct: 3, total: 4 } }, daily: {}, missed: new Set(['a2']), flagged: new Set(['a3']), examDate: '2026-11-25', reviewStreak: 0 } };
  const defaultAccent = g1(read('app/css/tokens.css'), /--chapter-default:(#[0-9A-Fa-f]{6});/);
  ctx.document = { documentElement: {} };
  ctx.getComputedStyle = root => ({
    getPropertyValue: name => root === ctx.document.documentElement && name === '--chapter-default' ? defaultAccent : '',
  });
  ctx.window = ctx; vm.createContext(ctx);
  const ask = code => { try { return vm.runInContext(code, ctx); } catch (err) { return 'THREW ' + err.message; } };
  /* The page's own buildStudy(), topicRunsNow(), runs' state, views and env, as they stand in the page, not this file's copy. */
  const own = whole('const STUDY_RUNS=StudyScreen.runsState();', 'chIcon,chInk,e,icon,back:homeName()})};') + '\nfunction homeName(){ return "Labs"; }\nfunction heldView(){ return null; }';
  const loaded = ask(['fsrs', 'calib', 'studyplan', 'reviewqueue', 'topicrun', 'flagset', 'progressstats'].map(m => read('src/core/' + m + '.js')).join('\n') + '\n' + parts + '\n' + read('src/app/study.js') + '\n' + own + '\n"loaded"');
  const html = String(ask('buildStudy()'));
  ok('the page\'s own lines draw the screen over the real modules', loaded === 'loaded' && !html.startsWith('THREW') && html.includes('study-wrap'), String(loaded).slice(0, 80) + ' · ' + html.slice(0, 60));
  ok('one card is due (a1, due yesterday), one missed, one flagged, and the list of two that the flagged and the written on make', card(html, 'review-card').includes('1 card ready') && card(html, 'miss-card').includes('1 to reclaim') && g1(html, /id="flagCount">([^<]*)</) === '1 question flagged' && card(html, 'anno-card').includes('2 questions flagged or written on'), [g1(html, /<div class="fc-title">([^<]*)</), g1(html, /id="flagCount">([^<]*)</)].join(' · '));
  ok('the exam is ten days off on the reader\'s calendar, and the tile says so', g1(html, /id="examDays">([^<]*)</) === '10' && g1(html, /id="examLeft">([^<]*)</) === '10 days to your exam', g1(html, /id="examLeft">([^<]*)</));
  ok('the chapter\'s name is escaped by the page\'s e(), and a chapter with no colour takes the lighter teal on its tile', html.includes('<span class="ct-name">Valves &amp; more</span>') && defaultAccent === '#5EEAD4' && html.includes('style="--accent:var(--chapter-default);--ch-ink:#3a8b88"'));
  ok('and of four answers, three right, the tile says the two first tries, one right', html.includes('at first try<b>50%</b>'), g1(html, /class="ct-foot">([^<]*)</));
  const drawnRuns = [...html.matchAll(/data-run="(\d+)"/g)].map(m => +m[1]);
  ok('the page worked out topic runs into _runsShown, and the screen drew those, one for each',
     ask('_runsShown.length') > 0 && J(drawnRuns) === J(ask('_runsShown.map((r,i)=>i)')) && J([...html.matchAll(/<span class="run-n">(\d+) questions/g)].map(m => +m[1])) === J(ask('_runsShown.map(r=>r.ids.length)')), J(ask('_runsShown.map(r=>r.ids)')));
  ok('the views are the state: _runsShown is STUDY_RUNS.shown, _runs its runs and _runsKey the questions they were worked out for',
     ask('_runsShown===STUDY_RUNS.shown && _runs===STUDY_RUNS.runs && _runsShown===_runs && _runsKey===STUDY_RUNS.key') === true && ask('_runsKey') === 'a1,a2,a3,a4,a5,v1|a2|a1', String(ask('_runsKey')));
  /* As verify-topicrunscreen does from inside the page: TopicRun swapped, the key cleared through the view, the page drawn again. */
  const swapped = ask('var __tr=TopicRun.runs, __n=0; TopicRun.runs=()=>{ __n++; return [{ch:"Rhythm",shared:["w"],ids:["a4","a5"]}]; }; buildStudy(); buildStudy(); var __a=__n; _runsKey=""; buildStudy(); var __b=__n; TopicRun.runs=__tr; _runsKey=""; JSON.stringify([__a,__b])');
  ok('cached: drawn twice over the same counts, TopicRun is asked nothing; the key cleared through _runsKey, it is asked once more', swapped === J([0, 1]), String(swapped));
  /* As verify-studyvisuals does: topicRunsNow() replaced from inside the page, and buildStudy() draws what the replacement gives. */
  const replaced = ask('var __real=topicRunsNow; topicRunsNow=()=>[{ch:"Rhythm",shared:["invented"],ids:["a1","a2","a3","a4","a5"]}]; var __h=buildStudy(); topicRunsNow=__real; JSON.stringify([(__h.match(/data-run=/g)||[]).length, _runsShown.length, _runsShown[0].shared[0]])');
  ok('a topicRunsNow() replaced in the page is the one buildStudy() asks, and _runsShown is what it gave', replaced === J([1, 1, 'invented']), String(replaced));

  /* A tap and a choice, as the page takes them: the real src/core/actions.js listening on a stand-in document over the
     page's three tables, with a recording stand-in for each function they call, and as the element each control the
     page's own line drew, its attributes read back as a browser reads them (so a chapter's name is the name, not its
     escaped text). Every control is tapped, typed in and chosen from, in the order drawn. The date box holds a new date. */
  const tcalls = [];
  const tctx = { tcalls }; tctx.window = tctx; vm.createContext(tctx);
  const tables = TABLES.map(t => (page.match(new RegExp('const ' + t + '=\\{[\\s\\S]*?\\n\\};')) || ['const ' + t + '={};'])[0].replace(/^const /, 'var ')).join('\n');
  const called = [...new Set([...tables.matchAll(/([A-Za-z_$][\w$]*)\(/g)].map(m => m[1]))].filter(n => n !== 'Number');
  vm.runInContext(read('src/core/actions.js') + '\nvar S={chapter:null,mock:{i:0}}, offlineJob={busy:false};\n'
    + called.map(n => `function ${n}(){ tcalls.push(${J(n)} + (arguments.length ? " " + JSON.stringify([].slice.call(arguments)) : "")); }`).join('\n') + '\n' + tables
    + '\nvar listeners=[]; var doc={ addEventListener:(t,f)=>listeners.push([t,f]), removeEventListener(){}, contains:()=>true };\nActions.install(doc,ACTIONS);\nActions.install(doc,INPUT_ACTIONS,"input");\nActions.install(doc,CHANGE_ACTIONS,"change");', tctx);
  const unescape = v => v.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const controls = h => [...h.matchAll(/<(button|select|input)\b([^>]*)>/g)].map(m => {
    const at = Object.fromEntries([...m[2].matchAll(/([a-z-]+)="([^"]*)"/g)].map(x => [x[1], unescape(x[2])]));
    const dataset = Object.fromEntries(Object.keys(at).filter(k => k.startsWith('data-')).map(k => [k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()), at[k]]));
    const el = { nodeType: 1, value: m[1] === 'input' ? '2026-12-24' : '', dataset, getAttribute: k => (k in at ? at[k] : null), closest: sel => (sel === '[data-action]' && 'data-action' in at ? el : null) };
    return el; });
  const fire = (type, h) => { tcalls.length = 0; controls(h).forEach(el => tctx.listeners.filter(l => l[0] === type).forEach(l => l[1]({ type, target: el }))); return tcalls.slice(); };
  const runs = ask('_runsShown.length');
  const taps = fire('click', html);
  ok('tapped: home, each chapter\'s ring, the review, each plan with its minutes, the exam date cleared, each run by its number, the missed, the flagged, flags cleared, the notes, every question, and each chapter\'s tile',
     runs > 0 && J(taps) === J(['goHome', 'startQuiz ["Rhythm"]', 'startQuiz ["Valves & more"]', 'startQuiz [null,"due"]', 'startPlan [10]', 'startPlan [20]', 'startPlan [40]', 'setExamDate [""]']
       .concat(Array.from({ length: runs }, (_, i) => 'startRun [' + i + ']'), ['startQuiz [null,"missed"]', 'startQuiz [null,"flagged"]', 'clearFlags', 'goAnnotations', 'startQuiz [null]', 'startQuiz ["Rhythm"]', 'startQuiz ["Valves & more"]'])), J(taps));
  const chose = fire('change', html), keyedIn = fire('input', html);
  ok('chosen: the date box sets the date it holds, and nothing else answers a choice or a key', J(chose) === J(['setExamDate ["2026-12-24"]']) && J(keyedIn) === J([]), J(chose) + ' · ' + J(keyedIn));

}

head('the screen\'s own state: the topic runs, worked out once for each count (docs/ROADMAP.md, E1 part 5b)');
{
  const R = require('../src/app/study.js').StudyScreen;
  const call = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
  const a = call(() => R.runsState()), b = call(() => R.runsState());
  ok('runsState() is { key: "", runs: [], shown: [] }, a fresh one each time', J(a) === J({ key: '', runs: [], shown: [] }) && a !== b && a.runs !== b.runs && a.shown !== b.shown, J(a));
  /* An env over a bank of its own, a TopicRun that writes down what it was handed, and every name asked written down. */
  const envOf = o => {
    o = o || {}; const log = [], asked = [];
    const S = { missed: new Set(['m1']) }, bank = { pool: [{ id: 'p1' }, { id: 'p2', bad: true }, { id: 'p3' }], due: [{ id: 'p1' }, { id: 'p3' }] };
    const TR = { runs: arg => { log.push(arg); if (o.throws) throw new Error('boom'); return [{ ch: 'X', shared: ['w'], ids: ['p1', 'p3'], n: log.length }]; } };
    const raw = { state: () => S, pool: () => bank.pool, due: () => bank.due, topicRun: () => TR };
    const env = new Proxy(raw, { get: (t, k) => { asked.push(k); return t[k]; } });
    return { S, bank, log, asked, env };
  };
  const t = envOf(), st = R.runsState();
  const first = call(() => R.runsNow(st, t.env));
  const arg = t.log[0] || {};
  ok('worked out with TopicRun over the questions not marked bad, what was missed and what is due, four to a run and three at most',
     t.log.length === 1 && J((arg.pool || []).map(q => q.id)) === J(['p1', 'p3']) && arg.missed === t.S.missed && arg.due instanceof Set && J([...arg.due]) === J(['p1', 'p3']) && arg.size === 4 && arg.max === 3
       && J(Object.keys(arg).sort()) === J(['due', 'max', 'missed', 'pool', 'size']), J(arg));
  ok('kept in the state, under the questions it was worked out for (bank|missed|due), and returned', first === st.runs && first[0].n === 1 && st.key === 'p1,p2,p3|m1|p1,p3', J([st.key, first]));
  const again = call(() => R.runsNow(st, t.env));
  ok('asked again over the same questions, TopicRun is asked nothing and the same runs come back', t.log.length === 1 && again === first, String(t.log.length));
  t.bank.due = [{ id: 'p3' }, { id: 'p1' }];
  call(() => R.runsNow(st, t.env));
  ok('the same questions due, in another order, are the same key, so nothing is worked out again', t.log.length === 1 && st.key === 'p1,p2,p3|m1|p1,p3', String(t.log.length));
  t.S.missed = new Set(['m9']);
  call(() => R.runsNow(st, t.env));
  ok('the same count missed, over another question, is worked out again', t.log.length === 2 && st.key === 'p1,p2,p3|m9|p1,p3', String(t.log.length) + ' ' + st.key);
  const steps = [['the bank', () => t.bank.pool.push({ id: 'p4' }), 'p1,p2,p3,p4|m9|p1,p3'], ['the questions missed', () => t.S.missed.add('m2'), 'p1,p2,p3,p4|m2,m9|p1,p3'], ['the questions due', () => t.bank.due.pop(), 'p1,p2,p3,p4|m2,m9|p3'], ['the key cleared', () => { st.key = ''; }, 'p1,p2,p3,p4|m2,m9|p3']];
  const moved = steps.map(([label, change, key]) => { const n = t.log.length; change(); const r = call(() => R.runsNow(st, t.env)); return [label, t.log.length - n, st.key === key, r === st.runs]; });
  ok('worked out again, once, when the bank, the questions missed or the questions due change, or the key is cleared', moved.every(m => m[1] === 1 && m[2] && m[3]), J(moved));
  const x = envOf({ throws: true }), sx = R.runsState();
  const thrown = call(() => R.runsNow(sx, x.env)), thrownAgain = call(() => R.runsNow(sx, x.env));
  ok('a TopicRun that throws gives no runs, not a broken screen, and is not asked again over the same questions', J(thrown) === '[]' && J(thrownAgain) === '[]' && x.log.length === 1 && sx.key === 'p1,p2,p3|m1|p1,p3', J([thrown, x.log.length, sx.key]));
  ok('runsNow() asks the env for the state, the bank, what is due and TopicRun, and nothing else', J([...new Set(t.asked)].sort()) === J(['due', 'pool', 'state', 'topicRun']), J([...new Set(t.asked)].sort()));
  /* build(): the runs worked out into shown first, then the kit asked for, so the kit holds them. */
  const order = [], bst = R.runsState(), RUNS = [{ ch: 'Rhythm', shared: ['x'], ids: ['r1', 'r2', 'r3'] }];
  const benv = new Proxy({ runs: () => bst, runsNow: () => { order.push('runsNow'); return RUNS; }, state: () => state({}), chapters: () => CHAPTERS, colors: () => COLORS,
    kit: () => { order.push('kit, shown ' + bst.shown.length); return kitOf({ _runsShown: bst.shown }); } }, { get: (tg, k) => { order.push('ask ' + String(k)); return tg[k]; } });
  const built = call(() => R.build(benv));
  ok('build() works the runs out into the state\'s shown first, then asks for the kit, which holds them', bst.shown === RUNS && J(order.filter(s => !s.startsWith('ask'))) === J(['runsNow', 'kit, shown 1']), J(order));
  ok('and draws the screen with them, as screenHtml() over the same state, bank, colours and kit', typeof built === 'string' && built === M.screenHtml(state({}), CHAPTERS, COLORS, kitOf({ _runsShown: RUNS })) && built.includes('run-card'), String(built).slice(0, 80));
  ok('build() asks the env for the runs\' state, the page\'s topicRunsNow(), the state, the bank\'s chapters and colours, and the kit, and nothing else',
     J([...new Set(order.filter(s => s.startsWith('ask')).map(s => s.slice(4)))].sort()) === J(['chapters', 'colors', 'kit', 'runs', 'runsNow', 'state']), J(order));
}

head('the wiring: the way in, a plan, a run, the exam date and clearing the flags (docs/ROADMAP.md, E1)');
{
  /* The module's five over an env that writes down what it is asked, in order, a state object like STUDY_STATE, a timer
     and a clock held by hand, and a stand-in document. Every answer is worked out here. */
  const W = require('../src/app/study.js').StudyScreen;
  const BANK = { a: { id: 'a' }, b: { id: 'b' }, c: { id: 'c', bad: true } };
  const realNow = Date.now, realSet = global.setTimeout; let now = 1000; const timers = [];
  const held = f => { Date.now = () => now; global.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; }; try { return f(); } finally { Date.now = realNow; global.setTimeout = realSet; } };
  const make = o => {
    o = o || {}; const log = [];
    const S = Object.assign({ screen: 'study', examDate: '2026-12-01', flagged: new Set(['a', 'b', 'gone']) }, o.S || {});
    const st = Object.assign({ runs: o.runs || [], arm: false, armAt: 0 }, o.st || {});
    const env = { state: () => S, study: () => st, dwell: () => 400, flagged: () => (o.none ? [] : [BANK.a, BANK.b]), plan: m => { log.push('plan ' + m); return { items: (o.items || ['a', 'c', 'zz', 'b']).map(id => ({ id })) }; },
      byId: () => BANK, quiz: (ch, mode, deck) => log.push('quiz ' + ch + ' ' + mode + ' ' + deck.map(q => q.id).join('')), validDate: v => /^\d{4}-\d\d-\d\d$/.test(v) && v !== '2026-02-30',
      observe: d => { log.push('observe ' + d); return o.observed; }, today: () => '2026-11-30', save: () => log.push('save'), render: () => log.push('render ' + S.screen),
      top: () => log.push('top'), focus: sel => log.push('focus ' + sel), toast: m => log.push('toast ' + m) };
    return { S, st, env, log };
  };

  /* go() */
  let w = make({ S: { screen: 'home' }, observed: { created: true } }); W.go(w.env);
  ok('go(): the review queue noted for today, kept because that made a new record, then Study, at its top', J(w.log) === J(['observe 2026-11-30', 'save', 'render study', 'top']), J(w.log));
  w = make({ S: { screen: 'home' }, observed: { created: false } }); W.go(w.env); const notNew = J(w.log);
  w = make({ S: { screen: 'home' } }); W.go(w.env);
  ok('go() when noting made nothing new, or nothing at all: nothing kept, the screen shown', notNew === J(['observe 2026-11-30', 'render study', 'top']) && J(w.log) === J(['observe 2026-11-30', 'render study', 'top']), notNew + ' ' + J(w.log));

  /* plan() and run() */
  w = make(); W.plan(20, w.env);
  ok('plan(): the plan for those minutes, the questions the bank still has, not marked bad, as a review deck in its order', J(w.log) === J(['plan 20', 'quiz null due ab']), J(w.log));
  w = make({ items: ['c', 'zz'] }); W.plan(10, w.env);
  ok('plan() with nothing left to draw: a toast says so, and no quiz', J(w.log) === J(['plan 10', 'toast Nothing to plan: there are no questions to draw from.']), J(w.log));
  w = make({ runs: [{ ids: ['b', 'a', 'c'] }, { ids: ['a', 'c', 'zz'] }] }); W.run(0, w.env);
  ok('run(): the run shown, the questions the bank still has, as a review deck in its order', J(w.log) === J(['quiz null due ba']), J(w.log));
  W.run(1, w.env); W.run(5, w.env);
  ok('run() of a run down to one question says so; of one not shown, nothing', J(w.log.slice(1)) === J(['toast That run is no longer available.']), J(w.log));

  /* examDate() */
  const dated = v => { const x = make(); W.examDate(v, x.env); return [x.S.examDate, x.log.join(',')]; };
  ok('examDate(): a calendar day kept, saved and drawn', J(dated('2027-03-04')) === J(['2027-03-04', 'save,render study']), J(dated('2027-03-04')));
  ok('examDate() with nothing, or with none: cleared, saved and drawn', J(dated('')) === J([null, 'save,render study']) && J(dated(null)) === J([null, 'save,render study']) && J(dated(undefined)) === J([null, 'save,render study']), J(dated('')));
  ok('examDate() with a day that is not one: nothing changed, saved or drawn', J(dated('2026-02-30')) === J(['2026-12-01', '']) && J(dated('soon')) === J(['2026-12-01', '']), J(dated('2026-02-30')));

  /* clearFlags() */
  const docOf = (activeId, live) => ({ activeElement: activeId ? { id: activeId } : null, getElementById: id => (id === 'srLive' ? live || null : null) });
  timers.length = 0; now = 1000; w = make(); const d0 = docOf(); held(() => W.clearFlags(d0, w.env));
  ok('clearFlags(), first tap on Study: armed at now, drawn again with the keyboard on the button, a five-second timer, nothing cleared',
     w.st.arm === true && w.st.armAt === 1000 && J(w.log) === J(['render study', 'focus #flagClear']) && J(timers.map(t => t.ms)) === J([5000]) && w.S.flagged.size === 3, J(w.log));
  w.log.length = 0; d0.activeElement = { id: 'flagClear' }; timers[0].fn();
  ok('clearFlags(): five seconds with no second tap disarms it and draws Study again; the keyboard back if it was on the button', w.st.arm === false && J(w.log) === J(['render study', 'focus #flagClear']), J(w.log));
  timers.length = 0; w = make(); held(() => W.clearFlags(docOf('other'), w.env)); w.log.length = 0; timers[0].fn();
  ok('clearFlags(): disarmed while the keyboard was elsewhere, drawn again but the keyboard left', J(w.log) === J(['render study']), J(w.log));
  timers.length = 0; w = make({ S: { screen: 'home' } }); held(() => W.clearFlags(docOf(), w.env)); const offLog = J(w.log); timers[0].fn();
  ok('clearFlags() armed off Study: nothing drawn, and the timer disarms it without drawing', offLog === '[]' && w.log.length === 0 && w.st.arm === false, offLog);
  timers.length = 0; w = make(); held(() => W.clearFlags(docOf(), w.env)); w.st.arm = false; w.log.length = 0; timers[0].fn();
  ok('clearFlags(): the timer finds it disarmed already and does nothing', w.log.length === 0, J(w.log));
  timers.length = 0; now = 1000; w = make({ st: { arm: true, armAt: 800 } }); held(() => W.clearFlags(docOf(), w.env));
  ok('clearFlags(): a second tap within the dwell of the first is its echo, and does nothing', w.st.arm === true && w.log.length === 0 && w.S.flagged.size === 3, J(w.log));
  const writes = []; const live = { set textContent(v) { writes.push(v); } };
  now = 1500; w = make({ st: { arm: true, armAt: 1000 } }); held(() => W.clearFlags(docOf(null, live), w.env));
  ok('clearFlags(), second tap after the dwell: every flag the Flagged card counts cleared, one on a lost question kept, saved, drawn, and a screen reader told',
     w.st.arm === false && J([...w.S.flagged]) === J(['gone']) && J(w.log) === J(['save', 'render study']) && J(writes) === J(['', 'All flags cleared.']), J([[...w.S.flagged], w.log, writes]));
  now = 1400; w = make({ st: { arm: true, armAt: 1000 } }); held(() => W.clearFlags(docOf(), w.env));
  ok('clearFlags() exactly at the dwell clears', w.st.arm === false && w.S.flagged.size === 1, String(w.S.flagged.size));
  timers.length = 0; w = make({ none: true }); held(() => W.clearFlags(docOf(), w.env));
  ok('clearFlags() with none flagged: nothing armed, drawn or timed', w.st.arm === false && w.log.length === 0 && timers.length === 0, J(w.log));

  /* What the five ask of the env. */
  const names = new Set(), spyOf = x => new Proxy(x.env, { get: (t, k) => { names.add(String(k)); return t[k]; } });
  const sp = make({ runs: [{ ids: ['a', 'b'] }, { ids: ['a'] }], observed: { created: true } }), spy = spyOf(sp);
  held(() => { W.go(spy); W.plan(10, spy); W.run(0, spy); W.run(1, spy); W.examDate('2027-01-01', spy); W.clearFlags(docOf('flagClear'), spy); timers[timers.length - 1].fn(); W.clearFlags(docOf(), spy); now = 9999; W.clearFlags(docOf(), spy); });
  const NAMES = ['byId', 'dwell', 'flagged', 'focus', 'observe', 'plan', 'quiz', 'render', 'save', 'state', 'study', 'toast', 'today', 'top', 'validDate'];
  ok('the five ask the env for fifteen names and no other', J([...names].sort()) === J(NAMES), J([...names].sort()));

  /* The page: five one-line names over one env, its state lent through STUDY_STATE, the bodies gone. */
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw), count = t => page.split(t).length - 1, SLOT = '@@SLOT[src:src/app/study.js]@@';
  const LINES = ['function goStudy(){ StudyScreen.go(STUDY_ENV); }', 'function startPlan(minutes){ StudyScreen.plan(minutes,STUDY_ENV); }', 'function startRun(i){ StudyScreen.run(i,STUDY_ENV); }',
    'function setExamDate(v){ StudyScreen.examDate(v,STUDY_ENV); }', 'function clearFlags(){ StudyScreen.clearFlags(document,STUDY_ENV); }'];
  ok('the page keeps the five names, each one line over the page\'s env, below the module\'s slot', LINES.every(l => count(l) === 1 && page.indexOf(l) > page.indexOf(SLOT)), LINES.map(l => count(l)).join(' '));
  const ENV = (page.match(/const STUDY_ENV=\{[\s\S]*?\};/) || [''])[0];
  const LENDS = ['state:()=>S', 'study:()=>STUDY_STATE', 'dwell:()=>FLAG_DWELL_MS', 'flagged:()=>flaggedQs()', 'plan:m=>planNow(m)', 'byId:()=>QBYID', 'quiz:(ch,mode,deck)=>startQuiz(ch,mode,deck)',
    'validDate:v=>validExamDate(v)', 'observe:d=>observeReviewQueue(d)', 'today:()=>todayISO()', 'save:()=>save()', 'render:()=>render()', 'top:()=>toTop()', 'focus:sel=>focusEl(sel)', 'toast:m=>toast(m)',
    'runs:()=>STUDY_RUNS', 'runsNow:()=>topicRunsNow()', 'due:()=>dueQuestions()', 'pool:()=>POOL', 'topicRun:()=>TopicRun', 'chapters:()=>CHAPTERS', 'colors:()=>CH_COLORS',
    'kit:()=>({CH_SHORT,CH_ICONS,POOL,TOTAL_Q,NOTES,INK,QBYID,held:heldView(),_flagArm,_runsShown:STUDY_RUNS.shown,dueQuestions,startedCount,masteryFor,planNow,recentPerDay,examDaysLeft,flaggedQs,firstTries,todayISO,StudyPlan,FlagSet,FSRS,chIcon,chInk,e,icon,back:homeName()})'];
  const lent = ENV.replace(/^const STUDY_ENV=\{|\};$/g, '').replace(/\s*\n\s*/g, '');
  ok('the env lends the twenty-three names the module asks for, each the page\'s own, asked when used', count('const STUDY_ENV={') === 1 && LENDS.every(l => lent.includes(l)) && lent.length === LENDS.join(',').length, lent.slice(0, 160));
  const STATE = (page.match(/const STUDY_STATE=\{[\s\S]*?\};/) || [''])[0];
  const decl = t => raw.slice(page.indexOf(t), page.indexOf('\n', page.indexOf(t)));
  const sctx = {}; sctx.window = sctx;
  const sres = (() => { try { return vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'study.js'), 'utf8') + '\n' + decl('const STUDY_RUNS=StudyScreen.runsState();') + '\n' + decl('const studyRunsView=')
    + '\n' + decl('Object.defineProperties(window,{_runsKey:') + '\n' + decl('let _flagArm=false, _flagArmAt=0;') + '\n' + STATE
    + '\n_runsShown=["r"]; const b=[STUDY_STATE.runs,STUDY_STATE.arm,STUDY_STATE.armAt]; STUDY_STATE.arm=true; STUDY_STATE.armAt=77; JSON.stringify([b,[_flagArm,_flagArmAt],STUDY_RUNS.shown])', vm.createContext(sctx)); } catch (err) { return 'THREW ' + err.message; } })();
  ok('STUDY_STATE reads the runs shown from STUDY_RUNS (written here through the _runsShown view), reads _flagArm and _flagArmAt, and writes the two arms', sres === J([[['r'], false, 0], [true, 77], ['r']]), sres);
  const GONE = ['Nothing to plan: there are no questions to draw from.', 'That run is no longer available.', 'else if(validExamDate(v)) S.examDate=v;', "_flagArm=true; _flagArmAt=Date.now();", 'All flags cleared.', 'if(observeReviewQueue(todayISO())?.created) save();'];
  ok('and the bodies are no longer the page\'s', GONE.every(t => count(t) === 0), GONE.map(t => t.slice(0, 22) + ':' + count(t)).join(' '));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
