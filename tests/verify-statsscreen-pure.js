#!/usr/bin/env node
/*
 * The Progress screen — src/app/stats.js.
 *
 *   node tests/verify-statsscreen-pure.js
 *
 * Pure Node, over invented histories. The module is given the page's state, the log, the chapters, their
 * accents and a kit, and returns markup; nothing in the first eight parts has a page. The kit there is
 * stand-ins: Calib hands back figures this file wrote, MockExam.fmtClock(ms, dir) says "CLK(ms,dir)",
 * last30() and forecast7() hand back days this file wrote, storageLine() says "STORAGE", e('x') is "E(x)",
 * so what the screen is expected to say is worked out here and never read back from the module.
 *
 * What is measured, rather than assumed:
 *   - the head, the four tiles, and the card for figures kept on this device;
 *   - the last thirty days as a line and a heat map, and a ring for each chapter;
 *   - the reader's data: the buttons, the pending backup's confirmation, the Safari tab's warning;
 *   - the first tries' percent and its range, or that there are too few; recall, said to be of what was seen, in no
 *     colour of right or wrong; and the week ahead;
 *   - calibration: the bands, the pace, where the misses come from, and when nothing is said;
 *   - the mock blocks handed in: the last eight as bars, and the last in words;
 *   - that it reads four names of the state and twenty-one of the kit, and changes nothing;
 *   - the page's line, the survey it starts after drawing, the actions and elements the markup names, with no
 *     inline handler, each action in the page's ACTIONS table over the page's function, and that line over the
 *     page's own helpers and the real Calib, FSRS, ReviewQueue and MockExam, its buttons tapped through the real
 *     src/core/actions.js;
 *   - the wiring, with a stand-in env and confirm(): go() sets the screen before drawing; survey() asks whether a
 *     download runs only where the figures can be kept, and surveys only when its timer runs; confirmBackup()
 *     takes the waiting backup's reviews off the count, never below none, saves before forgetting it; reset()
 *     asks in its words, changes nothing on a no, and on a yes clears what it clears, leaves what it leaves,
 *     and saves before going home; and the page's three one-line functions and STATS_ENV, each name lent
 *     to the page's own, read and written when used;
 *   - the figures card, over stand-ins for the cache and the network that this file settles: the count, asked
 *     twenty-four at a time and painted once; the download, a new job, what the cache has left alone, six
 *     fetched at a time past the cache, a reply that is not an image counted bad and purged, Stop letting the
 *     six in flight finish, the job read afresh; the paint in each state; and the page's four lines and
 *     OFFLINE_ENV;
 *   - export and import, over a page this file stands in for: refused while another runs; storage, the flushes,
 *     the images, the file's contents in order, its name and type, the address let go later, what waits to be
 *     confirmed and what is said; encrypted, cancelled, a wrong passphrase, a sealed file with no version; each
 *     part restored into the page's variable and storage in order, the flags made since kept only when the
 *     record has none, storage that fails, does not confirm or never answers; and the page's two lines,
 *     BACKUP_STATE and BACKUP_ENV.
 *   Those from the figures card on are async, and the tally waits for them: exiting before it is a failure.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');
const M = require('../src/app/stats.js').StatsScreen; require('../src/app/statsview.js');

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
/* docs/ROADMAP.md, E2. Attribute names, read tag by tag with each value consumed whole, so text inside a value is never
   taken for a name; and the actions the markup names, in the order drawn. */
const attrsOf = tag => [...tag.replace(/^<[a-z0-9-]+/i, '').matchAll(/([^\s=>"'\/]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g)].map(m => m[1].toLowerCase());
const inlineOf = html => [...html.matchAll(/<[a-z][^>"']*(?:("[^"]*"|'[^']*')[^>"']*)*>/gi)].flatMap(m => attrsOf(m[0])).filter(n => /^on/.test(n));
const actionsOf = html => [...html.matchAll(/data-action="([^"]*)"/g)].map(m => m[1]);

/* Thirty days, oldest first. What was answered on each walks through every heat level's edge. */
const ANSWERED = [0, 1, 4, 5, 14, 15, 29, 30, 60, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2];
const DAYS = ANSWERED.map((a, i) => ({ d: 'D' + i, a, c: Math.floor(a / 2) }));
const WEEK = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22'];
const FC = WEEK.map((d, i) => ({ d, n: [0, 7, 14, 1, 0, 3, 2][i] }));
const CAL = { rated: 7, certainButWrong: 0.25, bands: [{ label: 'Guess<b>', n: 2, accuracy: null }, { label: 'Sure', n: 9, accuracy: 0.666 }] };
const SP = { n: 4, enough: true, correctMs: 4200, wrongMs: 12000, fragile: false };
const RS = { tagged: 3, enough: true, misses: 5, counts: [{ label: 'Gap', n: 1, share: 0.245 }, { label: 'Slip<i>', n: 3, share: 0.755 }, { label: 'Never', n: 0, share: 0 }] };
/* A Brier score a week: one week with a score, one with too few rated answers to have one. */
const TR = { enough: true, weeks: [{ week: '2026-11-02', n: 30, brier: 0.184 }, { week: '2026-11-09', n: 4, brier: null }] };
const calibOf = (cal, sp, rs, tr) => ({ MIN_SAMPLES: 5, calibration: () => Object.assign({}, CAL, cal), speed: () => Object.assign({}, SP, sp), reasons: () => Object.assign({}, RS, rs),
  brierTrend: () => Object.assign({}, TR, tr) });
const CH = ['Alpha beta', 'Say "x"', 'Plain'];
const COLORS = { 'Alpha beta': '#112233', 'Say "x"': '#445566' };
const MAST = { 'Alpha beta': 0.666, 'Say "x"': 0, Plain: 1 };
const kitOf = over => Object.assign({ back: 'Brain',
  Calib: calibOf(), certainWrongQs: () => [{ id: 'cw1' }, { id: 'cw2' }], MockExam: { fmtClock: (ms, dir) => 'CLK(' + ms + (dir ? ',' + dir : '') + ')' }, TOTAL_Q: 50, CH_SHORT: { 'Alpha beta': 'Al<b>' }, pendingBackupSave: null,
  last30: () => DAYS, forecast7: () => FC, retentionSummary: () => ({ percent: 90, count: 2, today: 0 }), firstScore: () => ({ percent: 62, correct: 62, total: 100, lo: 56, hi: 68 }), startedCount: () => 12, dueQuestions: () => ['a', 'b', 'c'], masteryFor: ch => MAST[ch],
  storageOK: () => true, storageLine: () => 'STORAGE', safariTabStorage: () => false, offlineCapable: () => false,
  chIcon: ch => '[ch ' + ch + ']', e: s => 'E(' + s + ')', icon: (name, cls) => '[icon ' + name + (cls ? ' ' + cls : '') + ']',
}, over);
/* The record of every day, which is more than the thirty shown: 200 answered and 50 right, 180 of them long ago. */
const DAILY = { old1: { a: 100, c: 10 }, old2: { a: 80, c: 30 }, D29: { a: 20, c: 10 } };
const state = over => Object.assign({ daily: DAILY, reviewStreak: 12, mocks: [] }, over);
const LOG9 = Array.from({ length: 9 }, (_, k) => ({ q: 'q' + k }));
const draw = (sOver, kOver, log, chapters, colors) => run(() => M.screenHtml(state(sOver), log || LOG9, chapters || CH, colors || COLORS, kitOf(kOver)));

head('the head and the four tiles');
{
  const html = draw();
  ok('it says progress is saved on this device', html.includes('<h1 class="page-title">Your progress</h1>') && html.includes('<p class="page-sub">[icon check icon-sm] Saved locally on this device</p>'));
  ok('or that it cannot be, where the device will not save', draw({}, { storageOK: () => false }).includes('<p class="page-sub">[icon alert icon-sm] Local storage unavailable — use Export</p>'));
  ok('it opens with the way back, before its heading: by the goHome action, named for the page of Home that opens, or Home', html.indexOf('<button class="btn sb-back" type="button" data-action="goHome">[icon arrow-left icon-sm] Brain</button>') > 0 && html.indexOf('sb-back') < html.indexOf('page-head') && draw({}, { back: undefined }).includes('[icon arrow-left icon-sm] Home</button>'), html.slice(0, 160));
  const tiles = h => [...h.matchAll(/<div class="stat-tile"><div class="st-v">([^<]*)<\/div><div class="st-l">([^<]*)/g)].map(m => [m[1], m[2].trim()]);
  ok('the streak, every answer ever recorded, how many questions were right at first try, and how many are due now', J(tiles(html)) === J([['12', 'day streak [icon flame icon-sm]'], ['200', 'answered'], ['62%', 'at first try'], ['3', 'due now']]), J(tiles(html)));
  const tileAt = (h, i) => (tiles(h)[i] || [])[0];
  const few = { firstScore: () => ({ percent: null, total: 7, need: 20 }) };
  ok('too few first tries give a dash, not a percent', tileAt(draw({}, few), 2) === '—', tileAt(draw({}, few), 2));
  const none = tiles(draw({ daily: {}, reviewStreak: undefined }, { dueQuestions: () => [], firstScore: () => ({ percent: null, total: 0, need: 20 }) }));
  ok('with nothing answered: no streak, none answered, no percent, none due', J(none.map(t => t[0])) === J(['0', '0', '—', '0']), J(none));
}

head('figures kept on this device');
{
  const html = draw({}, { offlineCapable: () => true });
  ok('no card where they cannot be kept', !draw().includes('off-card') && !draw().includes('offlineButton'));
  ok('where they can, the card the page\'s survey fills in: found by its id, "checking…", an empty bar', html.includes('<div class="off-card" id="offlineCard">') && html.includes('<span class="off-val">checking…</span>') && html.includes('<div class="off-track"><span class="off-fill" style="width:0%"></span></div>'));
  ok('and its one button, by the offlineButton action', html.includes('<button class="off-btn" data-action="offlineButton">Download the rest</button>'));
}

head('the panels, in their order');
{
  const html = draw({ mocks: [{ ts: 0, n: 20, correct: 10, ms: 60000 }, { ts: 86400000, n: 20, correct: 16, ms: 60000 }] });
  const at = ['<div class="stat-grid">', 'id="firstPanel"', 'Memory of what you have seen', 'Calibration ·', 'id="mockPanel"', 'Last 30 days', 'What you remember, by chapter ·', 'Your data'].map(t => html.indexOf(t));
  ok('the tiles, the first tries, retention, calibration, the mock blocks, thirty days, mastery, the data', at.every((x, i) => x > 0 && (i === 0 || x > at[i - 1])), at.join(' '));
  ok('each panel is this history\'s: the cards, the log and the blocks the screen was given', html.includes('across 2 cards last seen before today.') && html.includes('Calibration · 7 rated') && html.includes('Mock exam blocks · 2</div>') && times(html, 'class="mk-bar') === 2, times(html, 'class="mk-bar') + ' bars');
  const bare = draw({}, { retentionSummary: () => ({ percent: null, count: 0 }), Calib: calibOf({ rated: 0 }, { n: 0 }, { tagged: 0 }) });
  ok('with no card scheduled, nothing rated and no block handed in, those three are not drawn, and the rest is', !bare.includes('Memory of what you have seen') && !bare.includes('Calibration') && !bare.includes('mockPanel') && bare.includes('Last 30 days') && bare.includes('Your data'));
}

head('weekly activity');
{
  const d={D15:{a:80,c:40},D16:{a:3,c:1},D22:{a:2,c:2},D23:{a:2,c:1,sessions:2},D29:{a:1,c:1,sessions:1}};
  const days=DAYS.map(row=>Object.assign({},row,d[row.d]||{a:0,c:0}));
  const drawWeek=(daily,rows)=>g1(draw({daily},{last30:()=>rows}), /<section class="panel" aria-labelledby="weeklyActivity">([\s\S]*?)<\/section>/);
  const active=drawWeek(d,days), empty=drawWeek({},days.map(row=>({d:row.d,a:0,c:0})));
  ok('weekly activity compares adjacent seven-day periods and distinguishes no answers or sessions recorded from a score',
     active.includes('Last 7 days</h3>\n      <p class="ref-hint">3 answered · 67% correct · 2 active days · 3 sessions completed</p>') &&
     active.includes('Previous 7 days</h3>\n      <p class="ref-hint">5 answered · 60% correct · 2 active days</p>') &&
     (empty.match(/>No answers<\/p>/g)||[]).length===2, active.trim().replace(/\s+/g,' '));
}

head('the last thirty days');
{
  const html = draw();
  const cells = [...html.matchAll(/<div class="heat-cell l(\d)" title="([^"]*)"><\/div>/g)].map(m => [+m[1], m[2]]);
  ok('a cell for each day, oldest first, saying what was answered and how many right', cells.length === 30 && cells[0][1] === 'D0: 0 answered, 0 correct' && cells[8][1] === 'D8: 60 answered, 30 correct' && cells[29][1] === 'D29: 2 answered, 1 correct', cells.length + ' · ' + cells[8]);
  ok('its shade by how many: none, under 5, under 15, under 30, more', J(cells.slice(0, 9).map(c => c[0])) === J([0, 1, 1, 2, 2, 3, 3, 4, 4]), J(cells.slice(0, 9).map(c => c[0])));
  const pts = h => (g1(h, /<polyline points="([^"]*)"/) || '').split(' ').map(p => p.split(',').map(Number));
  const p = pts(html);
  ok('a line through the thirty days, left to right across the whole width', p.length === 30 && p[0][0] === 0 && p[29][0] === 280 && p.every((q, i) => i === 0 || q[0] > p[i - 1][0]), p.length + ' points, ' + p[0] + ' … ' + p[29]);
  const y = i => (p[i] || [])[1];
  ok('as high as the day against the busiest: the busiest at the top, a day with none at the bottom, half way between', y(8) === 3 && y(0) === 51 && y(7) === 27, [y(8), y(0), y(7)].join(' '));
  const flat = pts(draw({}, { last30: () => DAYS.map(d => ({ d: d.d, a: 0, c: 0 })) }));
  ok('with nothing answered the line lies along the bottom', flat.length === 30 && flat.every(q => q[1] === 51), J(flat.slice(0, 2)));
  ok('and the key, less to more', html.includes('<div class="heat-key"><span>less</span>') && [0, 1, 2, 3, 4].every(l => html.includes('<i class="heat-cell l' + l + '"></i>')));
}

head('chapter mastery');
{
  const html = draw();
  ok('how many cards are started, of the bank', html.includes('<div class="panel-h">What you remember, by chapter · 12 of 50 seen</div>'));
  const rings = [...html.matchAll(/<button class="mast" style="--accent:([^"]*)" data-action="startChapter" data-ch="(.*?)">[\s\S]*?stroke="([^"]*)" stroke-width="5"\s+stroke-dasharray="([^"]*)" stroke-dashoffset="([^"]*)"[\s\S]*?<span class="mast-ico">([^<]*)<\/span>\s*<span class="mast-pct">([^<]*)<\/span>\s*<span class="mast-name">(.*?)<\/span>\s*<\/button>/g)].map(m => m.slice(1));
  const C = 2 * Math.PI * 26;
  ok('a ring for each chapter, in the bank\'s order, in its accent or the teal', J(rings.map(r => [r[0], r[2]])) === J([['#112233', '#112233'], ['#445566', '#445566'], ['var(--teal)', 'var(--teal)']]), J(rings.map(r => [r[0], r[2]])));
  /* The stand-in e() escapes nothing, so the second chapter's quotes stand as they are; its round trip through the page's
     own e() is held in the last part. */
  ok('each names startChapter and carries its chapter, through e()', J(rings.map(r => r[1])) === J(['E(Alpha beta)', 'E(Say "x")', 'E(Plain)']), J(rings.map(r => r[1])));
  ok('the ring is drawn as far round as the mastery: two thirds, none, all', rings.length === 3 && rings.every(r => +r[3] === C) && Math.abs(+rings[0][4] - C * (1 - 0.666)) < 1e-9 && +rings[1][4] === C && +rings[2][4] === 0, rings.map(r => (+r[4]).toFixed(2)).join(' '));
  ok('with the mastery rounded to a percentage', J(rings.map(r => r[6])) === J(['67%', '0%', '100%']), J(rings.map(r => r[6])));
  ok('the chapter\'s own icon, and its short name or its first word, through e()', J(rings.map(r => [r[5], r[7]])) === J([['[ch Alpha beta]', 'E(Al<b>)'], ['[ch Say "x"]', 'E(Say)'], ['[ch Plain]', 'E(Plain)']]), J(rings.map(r => [r[5], r[7]])));
  ok('with no chapters, no rings', draw({}, {}, LOG9, []).includes('<div class="mast-grid"></div>'));
}

head('the reader\'s data');
{
  const html = draw();
  const data = h => h.slice(h.indexOf('Your data'));
  ok('both export options, import and reset name their actions', J(actionsOf(data(html))) === J(['exportMarkup', 'exportMarkup', 'importMarkup', 'resetProgress']), J(actionsOf(data(html))));
  const pending = draw({}, { pendingBackupSave: { at: 1, reviews: 2 } });
  ok('while a backup is written and not confirmed, the button that confirms it, between export and import', J(actionsOf(data(pending))) === J(['exportMarkup', 'exportMarkup', 'confirmBackupSaved', 'importMarkup', 'resetProgress']) && pending.includes('<button class="btn sb-back" data-action="confirmBackupSaved">I saved the backup file</button>'), J(actionsOf(data(pending))));
  const tab = draw({}, { safariTabStorage: () => true });
  ok('in a Safari tab, the warning that the data has seven days, found by its id; elsewhere none', tab.includes('<div class="notice" id="safariTabNote"><span>[icon alert]</span><span><b>Add Systole to your Home Screen to keep this.</b>') && tab.includes('seven days of use without a visit here') && !html.includes('safariTabNote'));
  ok('how many reviews are logged, and what the page says of its storage', html.includes('<div class="ref-hint">9 reviews logged · STORAGE<br>') && draw({}, {}, []).includes('<div class="ref-hint">0 reviews logged · STORAGE<br>'));
  ok('and that this is for study, not for decisions at the bedside', html.includes('<p class="app-disclaim">For board preparation and education only'));
}

head('predicted retention');
{
  const R = kOver => run(() => M.retentionHtml(kitOf(kOver)));
  const html = R();
  ok('nothing before a card is scheduled', R({ retentionSummary: () => ({ percent: null, count: 0 }) }) === '');
  const num = r => g1(R({ retentionSummary: () => ({ percent: r, count: 2 }) }), /<div class="retention-num">([^<]*)</);
  ok('the figure, in the ink of text whatever it is: memory of what was seen is not right or wrong', J([90, 64, 0].map(num)) === J(['90%', '64%', '0%']) && !/style="color/.test(R()), J([90, 64, 0].map(num)));
  const F1 = o => run(() => M.firstHtml(kitOf({ firstScore: () => o })));
  ok('the first tries: the percent, over how many, and the range for a question not met', F1({ percent: 62, total: 100, lo: 56, hi: 68 }).includes('<div class="first-num">62%</div>') && F1({ percent: 62, total: 100, lo: 56, hi: 68 }).includes('over 100 questions. On one you have not met, expect 56 to 68%.'));
  ok('too few: a dash, how many there are and where it starts; none at all: no panel', F1({ percent: null, total: 1, need: 20 }).includes('1 first try so far, and it starts at 20.') && F1({ percent: null, total: 1, need: 20 }).includes('first-num">—<') && F1({ percent: null, total: 0, need: 20 }) === '');
  ok('the caption uses the count in the retention summary', html.includes('across 2 cards last seen before today. It says nothing of questions you have not met.</div>'), g1(html, /across ([^.]*)\./));
  ok('one card uses the singular', R({ retentionSummary: () => ({ percent: 90, count: 1, today: 0 }) }).includes('across 1 card last seen before today.'));
  const sub = (percent, count, today) => g1(R({ retentionSummary: () => ({ percent, count, today }) }), /<div class="retention-sub">([^<]*)<\/div>/);
  ok('cards seen today are said to be left out', /The 3 cards seen today are left out\.$/.test(sub(90, 2, 3)) && /The 1 card seen today is left out\.$/.test(sub(90, 2, 1)), sub(90, 2, 3));
  const soon = R({ retentionSummary: () => ({ percent: null, count: 0, today: 2 }) });
  ok('with every card seen today it gives no figure, says why and when, in neutral ink, and still shows the week', soon.includes('<div class="retention-num">—</div>') && !/>\d+%</.test(soon)
     && sub(null, 0, 2) === 'Too soon to say: all 2 cards were seen today, and nothing has had time to fade. It starts tomorrow.' && sub(null, 0, 1).startsWith('Too soon to say: your 1 card was seen today') && soon.split('class="fc-bar-wrap"').length === 8, sub(null, 0, 2));
  const bars = [...html.matchAll(/<div class="fc-bar-wrap" title="([^"]*)">\s*<div class="fc-bar" style="height:(\d+)px"><\/div>\s*<span class="fc-n">(\d+)<\/span><span class="fc-dow">([^<]*)<\/span>/g)].map(m => m.slice(1));
  ok('a bar for each of the next seven days, saying the day and how many come due', J(bars.map(b => [b[0], b[2]])) === J(FC.map(d => ['E(' + d.d + '): ' + d.n + ' due', String(d.n)])), J(bars.map(b => b[0])));
  ok('as high as the day against the busiest, and never nothing: 4 for none, 32 for the busiest, 18 for half', J(bars.map(b => +b[1])) === J([4, 18, 32, 6, 4, 10, 8]), J(bars.map(b => +b[1])));
  /* The weekday's letter is the platform's, so it is asked of the platform here; what is held is which day gets it. */
  const letters = WEEK.map(d => new Date(d + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' })[0]);
  ok('the first is "today", the others the first letter of their weekday, through e() (the platform gives the seven more than one letter, each a single one)',
     new Set(letters).size > 1 && letters.every(l => typeof l === 'string' && l.length === 1) && J(bars.map(b => b[3])) === J(['today'].concat(letters.slice(1).map(l => 'E(' + l + ')'))), letters.join('') + ' · ' + J(bars.map(b => b[3])));
  const quiet = [...R({ forecast7: () => FC.map(d => ({ d: d.d, n: 0 })) }).matchAll(/style="height:(\d+)px"/g)].map(m => +m[1]);
  ok('with nothing due all week every bar is the least', J(quiet) === J([4, 4, 4, 4, 4, 4, 4]), J(quiet));
}

head('calibration');
{
  const K = (cal, sp, rs, log) => run(() => M.calibHtml(log || LOG9, kitOf({ Calib: calibOf(cal, sp, rs) })));
  const html = K();
  ok('nothing while nothing is rated, timed or tagged', K({ rated: 0 }, { n: 0 }, { tagged: 0 }) === '');
  ok('drawn as soon as any one of the three is', [K({ rated: 1 }, { n: 0 }, { tagged: 0 }), K({ rated: 0 }, { n: 1 }, { tagged: 0 }), K({ rated: 0 }, { n: 0 }, { tagged: 1 })].every(h => h.startsWith('<div class="panel"><div class="panel-h">Calibration · ')));
  ok('the heading counts what was rated, not the log', html.startsWith('<div class="panel"><div class="panel-h">Calibration · 7 rated</div>'));
  ok('how often "Certain" was wrong', html.includes('<div class="cb-head">Certain, and wrong: <b>25%</b><span class="cb-sub">the gap you cannot feel from the inside</span></div>'));
  ok('or, before there is a figure, what will show it', K({ certainButWrong: null }).includes('<div class="cb-head cb-thin">Rate a few more answers and this will show how often "Certain" was wrong.</div>') && !K({ certainButWrong: null }).includes('Certain, and wrong'));
  const rows = h => [...h.matchAll(/<div class="cb-row"><span class="cb-lab">([^<]*(?:<[bi]>)?[^<]*)<\/span><span class="cb-track"><span class="cb-fill" style="width:(\d+)%"><\/span><\/span><span class="(cb-val[^"]*)">([^<]*)<\/span><\/div>/g)].map(m => m.slice(1));
  const paceAt = html.indexOf('<div class="panel-h cb-h2">Pace</div>'), missAt = html.indexOf('<div class="panel-h cb-h2">Where the misses come from</div>');
  const goAt = html.indexOf('<button class="btn cb-go"'), weekAt = html.indexOf('<div class="panel-h cb-h2">Calibration by week</div>');
  const bands = rows(html.slice(0, goAt)), weeks = rows(html.slice(weekAt, paceAt)), reasons = rows(html.slice(missAt));
  ok('a band with too few answers: its label through e(), an empty bar, and how many more it needs', J(bands[0]) === J(['E(Guess<b>)', '0', 'cb-val cb-thin', 'E(needs 3 more)']), J(bands[0]));
  ok('a measured band: a bar as wide as its accuracy, rounded', J(bands[1]) === J(['E(Sure)', '67', 'cb-val', 'E(67%)']) && bands.length === 2, J(bands[1]));
  ok('the sections in order: certain and wrong, the bands, the practice, the weeks, the pace, the misses', html.indexOf('cb-head') < html.indexOf('cb-row') && html.indexOf('cb-row') < goAt && goAt < weekAt && weekAt < paceAt && paceAt < missAt && paceAt > 0,
     [html.indexOf('cb-row'), goAt, weekAt, paceAt, missAt].join(' '));
  /* docs/ROADMAP.md, S5. */
  const go = h => g1(h, /(<button class="btn cb-go"[^>]*>[^<]*<\/button>)/);
  ok('with two answered Certain and wrong, a button that practises them, by the startCertainWrong action', go(html) === '<button class="btn cb-go" type="button" data-action="startCertainWrong">Practise the 2 answered Certain and wrong</button>', go(html));
  const KQ = qs => run(() => M.calibHtml(LOG9, kitOf({ certainWrongQs: () => qs })));
  ok('one is "the one"; with none, no button', go(KQ([{ id: 'a' }])) === '<button class="btn cb-go" type="button" data-action="startCertainWrong">Practise the one answered Certain and wrong</button>' && !KQ([]).includes('cb-go') && !KQ([]).startsWith('THREW'), go(KQ([{ id: 'a' }])));
  const day = d => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  ok('a week with a score: its Monday through e(), a bar as wide as the score, and the score to two places', J(weeks[0]) === J(['E(' + day('2026-11-02') + ')', '18', 'cb-val', 'E(0.18)']), J(weeks[0]));
  ok('a week with too few rated answers: an empty bar, and how many it has', J(weeks[1]) === J(['E(' + day('2026-11-09') + ')', '0', 'cb-val cb-thin', 'E(4 rated)']) && weeks.length === 2, J(weeks));
  ok('the weeks are introduced by what the score is, and which way is better', html.slice(weekAt, paceAt).includes('<div class="cb-sub">Brier score: the gap between how sure you said you were and how it went. Lower is better.</div>'));
  const early = run(() => M.calibHtml(LOG9, kitOf({ Calib: calibOf({}, {}, {}, { enough: false }) })));
  const earlyWeeks = early.slice(early.indexOf('Calibration by week'), early.indexOf('>Pace<'));
  ok('before two weeks have a score, what will show them, and no week', earlyWeeks.includes('<div class="cb-thin">A score a week shows here once two weeks each have 5 rated answers.</div>') && rows(earlyWeeks).length === 0, earlyWeeks.slice(0, 120));
  const timedOnly = run(() => M.calibHtml(LOG9, kitOf({ Calib: calibOf({ rated: 0 }, { n: 4 }), certainWrongQs: () => [] })));
  ok('and with nothing rated, no weeks at all', !timedOnly.includes('Calibration by week') && timedOnly.includes('>Pace<'), timedOnly.slice(0, 80));
  const pace = h => g1(h, /<div class="panel-h cb-h2">Pace<\/div>([\s\S]*?)<div class="panel-h cb-h2">/);
  ok('the pace: how long a right answer took, and a wrong one', pace(html) === '<div class="cb-row2">Correct in <b>4.2s</b> · wrong in <b>12s</b></div>', pace(html));
  ok('under ten seconds to a tenth, from ten in whole seconds, and a dash where nothing was timed', pace(K({}, { correctMs: 9940, wrongMs: 10000 })).includes('<b>9.9s</b> · wrong in <b>10s</b>') && pace(K({}, { correctMs: null, wrongMs: 59600 })).includes('<b>—</b> · wrong in <b>60s</b>'), pace(K({}, { correctMs: 9940, wrongMs: 10000 })) + ' | ' + pace(K({}, { correctMs: null, wrongMs: 59600 })));
  ok('right but slower than wrong is said, and only then', pace(K({}, { fragile: true })).includes('<span class="cb-sub">right, but slower than your wrong answers') && !pace(html).includes('cb-sub'));
  ok('before enough are timed, that there are not enough', pace(K({}, { enough: false })) === '<div class="cb-thin">Not enough timed answers yet.</div>');
  ok('the misses by reason: only reasons with a miss, the commonest first, its label through e(), a bar as wide as its share', J(reasons) === J([['E(Slip<i>)', '76', 'cb-val', '76%'], ['E(Gap)', '25', 'cb-val', '25%']]), J(reasons));
  const few = h => h.slice(h.indexOf('Where the misses come from</div>') + 32);
  ok('before enough are tagged: to tag a few where there are misses, or that there are none', few(K({}, {}, { enough: false })) === '<div class="cb-thin">Tag a few misses and the pattern shows here.</div></div>' && few(K({}, {}, { enough: false, misses: 0 })) === '<div class="cb-thin">No misses recorded.</div></div>', few(K({}, {}, { enough: false })));
  const seen = []; run(() => M.calibHtml(LOG9, kitOf({ Calib: { MIN_SAMPLES: 5, calibration: l => (seen.push(l), CAL), speed: l => (seen.push(l), SP), reasons: l => (seen.push(l), RS), brierTrend: l => (seen.push(l), TR) } })));
  ok('Calib is asked about the log it was handed, all four times', seen.length === 4 && seen.every(l => l === LOG9), seen.length + ' asked');
}

head('the mock blocks handed in');
{
  const P = mocks => run(() => M.mockHtml({ mocks }, kitOf()));
  const DAY = 86400000, T0 = new Date(2026, 9, 1, 12).getTime();
  const block = (k, n, correct, ms, limit) => Object.assign({ ts: T0 + k * DAY, n, correct, ms }, limit == null ? {} : { limit });
  /* Eleven handed in; the last eight are shown. Scores walk through the colours' edges and the least bar. */
  const ALL = [block(0, 20, 20, 1), block(1, 20, 20, 1), block(2, 20, 20, 1), block(3, 20, 16, 600000, 1800000), block(4, 20, 15, 600000), block(5, 20, 12, 600000), block(6, 20, 11, 600000),
    block(7, 3, 1, 600000), block(8, 40, 0, 600000), block(9, 200, 5, 600000), block(10, 40, 30, 2460000, 3600000)];
  const html = P(ALL);
  const date = k => new Date(T0 + k * DAY).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  ok('nothing before a block is handed in', P([]) === '');
  ok('the panel, found by its id, counts every block handed in', html.startsWith('<div class="panel" id="mockPanel"><div class="panel-h">Mock exam blocks · 11</div>'));
  const bars = [...html.matchAll(/<div class="mk-bar ([gar])" role="listitem" data-pct="(\d+)" title="([^"]*)"><b>(\d+)%<\/b>\s*<span class="mk-col"><i style="height:(\d+)%"><\/i><\/span><span class="mk-d">([^<]*)<\/span><em>(\d+) q<\/em><\/div>/g)].map(m => m.slice(1));
  ok('a bar for each of the last eight, oldest first, with its score rounded', J(bars.map(b => +b[1])) === J([80, 75, 60, 55, 33, 0, 3, 75]) && bars.every(b => b[1] === b[3]), J(bars.map(b => b[1])));
  ok('green from 80, amber from 60, red below', bars.map(b => b[0]).join('') === 'gaarrrra', bars.map(b => b[0]).join(''));
  ok('as high as its score, and never under 4, so a block with none right can still be seen', J(bars.map(b => +b[4])) === J([80, 75, 60, 55, 33, 4, 4, 75]), J(bars.map(b => +b[4])));
  ok('its day, through e(), and how many questions it had', J(bars.map(b => [b[5], +b[6]])) === J([3, 4, 5, 6, 7, 8, 9, 10].map((k, i) => ['E(' + date(k) + ')', [20, 20, 20, 20, 3, 40, 200, 40][i]])), J(bars.map(b => [b[5], b[6]])));
  ok('its title: the day, how many right of how many, the score, and the time taken of the time allowed, counted down', bars[0][2] === 'E(' + date(3) + '): 16 of 20, 80%, E(CLK(600000) of CLK(1800000,down))', bars[0][2]);
  ok('or the time taken alone, where the block had no limit', bars[1][2] === 'E(' + date(4) + '): 15 of 20, 75%, E(CLK(600000))', bars[1][2]);
  ok('and the last block in words: its score, its time through e(), and the seconds a question, rounded', html.includes('<div class="ref-hint">Last: 75%, 30 of 40 in E(CLK(2460000)), about 62 s a question. A question left blank counts as wrong, as it does in the real exam.</div></div>'), g1(html, /<div class="ref-hint">([^<]*)</));
  ok('with one block handed in, one bar', P([block(0, 20, 10, 600000)]).split('class="mk-bar').length - 1 === 1 && P([block(0, 20, 10, 600000)]).includes('Mock exam blocks · 1</div>'));
}

head('it reads what it is given and changes nothing');
const KIT_READS = new Set(), S_READS = new Set();
{
  const wrote = [];
  const watched = (o, into, name) => new Proxy(o, {
    get(t, k) { if (typeof k === 'string') into.add(k); return t[k]; },
    set(t, k) { wrote.push(name + ' set ' + String(k)); return true; },
    deleteProperty(t, k) { wrote.push(name + ' delete ' + String(k)); return true; },
    defineProperty(t, k) { wrote.push(name + ' define ' + String(k)); return true; },
  });
  const none = () => new Set();
  const MOCKS = () => [{ ts: 9, n: 20, correct: 10, ms: 600000 }, { ts: 5, n: 20, correct: 15, ms: 600000, limit: 1800000 }];
  const visits = [{}, { mocks: watched(MOCKS(), none(), 'mocks'), daily: watched(Object.assign({}, DAILY), none(), 'daily') }];
  const outs = visits.map(v => run(() => M.screenHtml(watched(state(Object.assign({ screen: 'stats', missed: {}, lastBackup: 5 }, v)), S_READS, 'S'), watched(LOG9.slice(), none(), 'LOG'), watched(CH.slice(), none(), 'CHAPTERS'), watched(Object.assign({}, COLORS), none(), 'CH_COLORS'),
    watched(kitOf({ offlineCapable: () => true, safariTabStorage: () => true, pendingBackupSave: watched({ at: 1, reviews: 2 }, none(), 'pendingBackupSave'), CH_SHORT: watched({ 'Alpha beta': 'Al' }, none(), 'CH_SHORT') }), KIT_READS, 'kit'))));
  const names = s => [...s].sort().join(' ');
  ok('of the state it reads the days, the streak and the blocks, and nothing else', !outs.some(o => o.startsWith('THREW')) && names(S_READS) === 'daily mocks reviewStreak', names(S_READS) + ' · ' + outs.map(o => o.slice(0, 30)).join(' | '));
  ok('of the kit, twenty-two names', names(KIT_READS) === 'CH_SHORT Calib MockExam TOTAL_Q back certainWrongQs chIcon dueQuestions e embedded firstScore forecast7 icon last30 masteryFor offlineCapable pendingBackupSave retentionSummary safariTabStorage startedCount storageLine storageOK', names(KIT_READS));
  ok('it sets, deletes and defines nothing on the state, the days, the cards, the blocks, the log, the chapters or the kit', wrote.length === 0, wrote.join(', ') || 'nothing');
  const deep = o => { if (o && typeof o === 'object') { Object.values(o).forEach(deep); Object.freeze(o); } return o; };
  const frozen = run(() => M.screenHtml(deep(state({ mocks: MOCKS() })), deep(LOG9.slice()), deep(CH.slice()), deep(Object.assign({}, COLORS)), deep(kitOf({ last30: () => deep(DAYS.map(d => Object.assign({}, d))), forecast7: () => deep(FC.map(d => Object.assign({}, d))), Calib: { MIN_SAMPLES: 5, calibration: () => deep(JSON.parse(J(CAL))), speed: () => deep(Object.assign({}, SP)), reasons: () => deep(JSON.parse(J(RS))), brierTrend: () => deep(JSON.parse(J(TR))) }, certainWrongQs: () => deep([{ id: 'cw1' }, { id: 'cw2' }]) }))));
  ok('given everything frozen, what Calib and the page\'s days hand back included, it draws the same screen', !frozen.startsWith('THREW') && frozen === draw({ mocks: MOCKS() }) && frozen.includes('id="mockPanel"') && frozen.includes('E(Slip<i>)'), frozen.slice(0, 60));
}

head('the page hands the module what it has, and keeps what the markup names');
{
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw);
  const count = text => page.split(text).length - 1;
  const SLOT = '@@SLOT[src:src/app/stats.js]@@';
  /* buildStats() and the five functions only it reaches are the module's (docs/ROADMAP.md, E1 part 5c): one line each. */
  const OWN = ['function buildStats(embedded=false){ return StatsScreen.build(embedded,STATS_ENV); }', 'function forecast7(){ return StatsScreen.forecast(STATS_ENV); }',
    'function last30(){ return StatsScreen.last30(STATS_ENV); }', 'function safariTabStorage(){ return StatsScreen.safariTab(STATS_ENV); }',
    'function storageOK(){ return StatsScreen.storageOK(STATS_ENV); }', 'function storageLine(){ return StatsScreen.storageNow(STATS_ENV); }'];
  ok('buildStats(), forecast7(), last30(), safariTabStorage(), storageOK() and storageLine() are one line each over STATS_ENV, each declared once',
     OWN.every(l => count(l) === 1) && ['buildStats', 'forecast7', 'last30', 'safariTabStorage', 'storageOK', 'storageLine'].every(n => count('function ' + n + '(') === 1), OWN.map(l => count(l)).join(' '));
  ok('the module is written into the page once, above buildStats()', count(SLOT) === 1 && page.indexOf(OWN[0]) > page.indexOf(SLOT));
  const handed = String(g1(page, /kit:embedded=>\(\{([^}]*)\}\)\};/)).replace(/\s+/g, '');
  ok('the kit is the twenty-two names the module was seen to ask for: each the page\'s own under its own name, embedded the one build() is handed, and back the name of the page Home opens on', KIT_READS.size === 22 && handed.split(',').map(x => x.split(':')[0]).sort().join(' ') === [...KIT_READS].sort().join(' ') && handed.split(',').filter(x => x.includes(':')).join() === 'firstScore:()=>StudyPlan.overall(firstTries()),back:homeName()', handed);
  const BODIES = ["navigator.vendor==='Apple Computer, Inc.'", "localStorage.setItem(k,'1')", 'ProgressStats.forecast(', 'ProgressStats.last30(', 'StatsScreen.screenHtml(', 'if(!embedded) StatsScreen.survey('];
  ok('and their bodies are no longer the page\'s', BODIES.every(t => count(t) === 0), BODIES.map(t => t.slice(0, 18) + ':' + count(t)).join(' '));
  const GONE = ['calibPanel', 'retentionTile', 'mockPanel', 'pct', 'secs'];
  ok('calibPanel(), retentionTile(), mockPanel(), pct() and secs() are no longer the page\'s, and nothing in it calls them', GONE.every(n => count('function ' + n + '(') === 0 && !new RegExp('[^.\\w$]' + n + '\\(').test(page)), GONE.map(n => n + ':' + count('function ' + n + '(') + '/' + new RegExp('[^.\\w$]' + n + '\\(').test(page)).join(' '));
  const KEPT = ['certainWrongQs', 'last30', 'forecast7', 'retentionSummary', 'startedCount', 'dueQuestions', 'masteryFor', 'storageOK', 'storageLine', 'safariTabStorage', 'offlineCapable', 'chIcon'];
  ok('the twelve functions it is handed are each still the page\'s, once', KEPT.every(n => count('function ' + n + '(') === 1), KEPT.map(n => n + ':' + count('function ' + n + '(')).join(' '));
  const WORDS = ['Your Progress', 'On questions new to you', 'Memory of what you have seen', 'Calibration ·', 'Certain, and wrong', 'Mock exam blocks ·', 'What you remember, by chapter', 'reviews logged', 'Last 30 days', 'day streak'];
  ok('and the screen\'s own words are no longer in the page', WORDS.every(t => count(t) === 0), WORDS.map(t => count(t)).join(' '));
  const all = draw({ mocks: [{ ts: 0, n: 20, correct: 10, ms: 60000 }] }, { offlineCapable: () => true, safariTabStorage: () => true, pendingBackupSave: { at: 1, reviews: 2 } });
  const actions = [...new Set(actionsOf(all))].sort();
  ok('its markup, with every button it can show, names eight actions and carries no inline handler',
     J(actions) === J(['confirmBackupSaved', 'exportMarkup', 'goHome', 'importMarkup', 'offlineButton', 'resetProgress', 'startCertainWrong', 'startChapter']) && inlineOf(all).length === 0, actions.join(' ') + ' · ' + (inlineOf(all).join(' ') || 'no on* attribute'));
  const TABLE = { goHome: 'goHome:()=>goHome(),', startChapter: 'startChapter:el=>startQuiz(el.dataset.ch),', offlineButton: 'offlineButton:()=>offlineJob.busy?offlineStop():offlineDownload(),', startCertainWrong: 'startCertainWrong:()=>startQuiz(null,\'certain\'),', exportMarkup: "exportMarkup:el=>el.dataset.encrypted==='true'?exportMarkup(true,el):exportMarkup(),",
    confirmBackupSaved: 'confirmBackupSaved:()=>confirmBackupSaved(),', importMarkup: 'importMarkup:el=>importMarkup(el),', resetProgress: 'resetProgress:()=>resetProgress(),' };
  const tableOf = name => (page.match(new RegExp('const ' + name + '=\\{([\\s\\S]*?)\\n\\};')) || [])[1] || '';
  const keyed = (t, n) => (tableOf(t).match(new RegExp('(^|\\s)' + n + ':', 'g')) || []).length;
  const CALLS = ['goHome', 'startQuiz', 'certainWrongQs', 'offlineStop', 'offlineDownload', 'exportMarkup', 'confirmBackupSaved', 'importMarkup', 'resetProgress'];
  ok('each is in the page\'s ACTIONS table once, as written, and in neither of the others; each calls the page\'s function, declared once, and the listener is installed',
     actions.length === 8 && actions.every(n => TABLE[n] && tableOf('ACTIONS').split(TABLE[n]).length === 2 && keyed('ACTIONS', n) === 1 && keyed('INPUT_ACTIONS', n) === 0 && keyed('CHANGE_ACTIONS', n) === 0)
     && CALLS.every(n => count('function ' + n + '(') === 1) && count('Actions.install(document,ACTIONS);') === 1,
     actions.map(n => n + ':' + keyed('ACTIONS', n) + (TABLE[n] && tableOf('ACTIONS').split(TABLE[n]).length === 2 ? '' : ' (not as written)')).join(' ') + ' · ' + CALLS.map(n => n + ':' + count('function ' + n + '(')).join(' '));
  /* The figures card's button had two owners once it named an action: the inline handler it replaced was overwritten by
     the paint's onclick, and the action was not, so one tap downloaded twice. The action alone owns it now. */
  const MOD = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'stats.js'), 'utf8'));
  const paint = (() => { const a = MOD.indexOf('function paintFigures(doc, env){'); return a < 0 ? '' : MOD.slice(a, MOD.indexOf('\n}', a)); })();
  ok('the paint, now the module\'s, writes the figures button\'s words and whether it can be tapped, and gives it no handler of its own',
     paint.includes("btn.textContent=O.job.busy?'Stop':done?'Up to date':'Download the rest';") && paint.includes('btn.disabled=') && !/\.on[a-z]+\s*=|addEventListener/.test(paint), paint ? (paint.match(/\.on[a-z]+\s*=[^;]*|addEventListener[^;]*/) || ['no handler'])[0] : 'no offlinePaint()');
  const LOOKS = ["doc.getElementById('offlineCard')", "card.querySelector('.off-fill')", "card.querySelector('.off-val')", "card.querySelector('.off-btn')"];
  const inMod = t => MOD.split(t).length - 1;
  ok('the paint fills in the card by the id and the three classes the screen draws, in the module and no longer in the page', LOOKS.every(t => inMod(t) === 1 && count(t) === 0) && ['id="offlineCard"', 'class="off-fill"', 'class="off-val"', 'class="off-btn"'].every(t => times(all, t) === 1), LOOKS.map(t => inMod(t) + '/' + count(t)).join(' '));

  /* The page's own line and helpers, its icon() and e(), and the real Calib, FSRS, ReviewQueue and MockExam, the clock
     held at one moment: four questions in two chapters, one card scheduled and certain, one kept from before the
     scheduler and reviewed once, one question practised. */
  const whole = (from, to) => { const a = page.indexOf(from); if (a < 0 || page.indexOf(from, a + 1) >= 0) return '\nthrow new Error("not in the page once: ' + from.replace(/["\\]/g, '') + '");\n'; const b = page.indexOf(to, a); return raw.slice(a, b + to.length); };
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const parts = ['calib', 'fsrs', 'reviewqueue', 'mockexam', 'progressstats'].map(m => read('src/core/' + m + '.js')).concat([whole('function icon(name, cls){', '\n'), whole('function certainWrongQs(){', '\n'), fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'textkit.js'), 'utf8'), whole('const e=s=>', '\n'), whole('function chIcon(ch,cls){', '\n'),
    whole('function isoLocal(d){', '\n'), whole('function todayISO(){', '\n'), whole('function addDays(iso,n){', '\n'), whole('function dueQuestions(){', '\n'), whole('let pendingBackupSave=null;', '\n'),
    whole('function safariTabStorage(){', '\n'), whole('function storageLine(){', '\n'), whole('function storageOK(){', '\n'), whole('function masteryFor(ch){', '\n'), whole('function retentionSummary(){', '\n'),
    whole('function forecast7(){', '\n'), whole('function startedCount(){', '\n'), whole('function last30(){', '\n'), whole('function offlineCapable(){', '\n'), whole('const OFFLINE_ENV={', '};\n'), read('src/app/stats.js'), read('src/app/statsview.js'), whole('const STATS_ENV={', '};\n'), whole('function buildStats(embedded=false){', '\n')]).join('\n');
  const NOW = new Date(2026, 10, 16, 9, 0).getTime();
  class FixedDate extends Date { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } }
  const timers = [], flags = { installed: false }; let surveys = 0;
  const ctx = { Date: FixedDate, StudyPlan: require('../src/core/studyplan.js').StudyPlan, firstTries: () => ({ Rhythm: { correct: 15, total: 24 }, 'Valves & more': { correct: 1, total: 1 } }), setTimeout: (f, ms) => { timers.push([f, ms]); }, offlineSurvey: () => { surveys++; }, offlineJob: { busy: false }, SPLIT_BUILD: true, caches: {}, IMGS: {},
    localStorage: { setItem() {}, removeItem() {} }, navigator: { vendor: 'Apple Computer, Inc.' }, document: { documentElement: { classList: { contains: c => c === 'installed' && flags.installed } } },
    CHAPTERS: ['Valves & more', 'Rhythm'], CH_COLORS: { Rhythm: '#102030' }, CH_SHORT: {}, CH_ICONS: {}, TOTAL_Q: 4, PERSISTED: true,
    POOL: [{ id: 'v1', ch: 'Valves & more' }, { id: 'v2', ch: 'Valves & more' }, { id: 'r1', ch: 'Rhythm' }, { id: 'r2', ch: 'Rhythm' }],
    /* Of the fourteen answered Certain and wrong, two are questions the bank has, and one of those is marked bad. */
    QBYID: { x3: { id: 'x3', ch: 'Rhythm' }, x5: { id: 'x5', ch: 'Rhythm', bad: true } },
    LOG: Array.from({ length: 28 }, (_, k) => ({ m: 'practice', q: 'x' + k, ok: k < 14 ? 0 : 1, cf: 3, ms: k < 14 ? 5000 : 4000, why: k < 14 ? 'misread' : null })),
    S: { srs: { v1: { stability: 1e9, difficulty: 5, last: '2026-11-12', due: '2026-11-16', reps: 3, lapses: 0 }, r2: { reps: 1, due: '2026-11-20' }, other: { stability: 1, last: '2026-01-01' } }, practice: { r1: { c: 2, a: 2 } }, daily: { '2026-11-16': { a: 10, c: 7 }, '2026-10-01': { a: 10, c: 3 } }, reviewStreak: 4,
      lastBackup: NOW - 3 * 86400000, mocks: [{ ts: NOW, n: 20, correct: 15, ms: 1200000, limit: 1800000 }] } };
  ctx.window = ctx; vm.createContext(ctx);
  const ask = code => { try { return vm.runInContext(code, ctx); } catch (err) { return 'THREW ' + err.message; } };
  const loaded = ask(parts + '\nfunction homeName(){ return "Labs"; }\n"loaded"');
  const html = String(ask('buildStats()'));
  const tiles = [...html.matchAll(/<div class="stat-tile"><div class="st-v">([^<]*)</g)].map(m => m[1]);
  ok('the page\'s own line draws the screen: a streak of 4, twenty answered over all the days, 16 of 25 first tries right, one due', loaded === 'loaded' && J(tiles) === J(['4', '20', '64%', '1']), String(loaded).slice(0, 60) + ' · ' + J(tiles));
  ok('in a split build with a cache it draws the card for the figures, sets one timer for after the paint, and the survey starts only when that runs', html.includes('id="offlineCard"') && timers.length === 1 && timers[0][1] === 0 && surveys === 0 && (timers[0][0](), surveys === 1), timers.length + ' timers, ' + surveys + ' surveys');
  ask('offlineJob.busy=true'); ask('buildStats()');
  ok('no survey is started while a download is running', timers.length === 1, timers.length + ' timers');
  ask('offlineJob.busy=false; SPLIT_BUILD=false');
  ok('and outside a split build there is no card and no survey', !String(ask('buildStats()')).includes('offlineCard') && timers.length === 1 && (ask('SPLIT_BUILD=true'), String(ask('buildStats()')).includes('id="offlineCard"')) && timers.length === 2, timers.length + ' timers');
  const cellDays = [...html.matchAll(/<div class="heat-cell l\d" title="(\d{4}-\d\d-\d\d): /g)].map(m => m[1]);
  ok('thirty cells, from twenty-nine days back to today, which is the last; the day six weeks back is not among them', cellDays.length === 30 && cellDays[0] === '2026-10-18' && cellDays[29] === '2026-11-16' && /title="2026-11-16: 10 answered, 7 correct"><\/div><\/div>/.test(html) && !html.includes('2026-10-01'), cellDays.length + ' cells, ' + cellDays[0] + ' … ' + cellDays[29]);
  ok('the real scheduler: the one scheduled card is certain to be recalled, so 100%, the legacy and other-bank cards left out; one due today, one in four days', /<div class="retention-num">100%<\/div>/.test(html) && html.includes('across 1 card last seen before today.') && /title="2026-11-16: 1 due">\s*<div class="fc-bar" style="height:32px">/.test(html) && html.includes('title="2026-11-20: 1 due"') && html.includes('title="2026-11-17: 0 due"'), g1(html, /<div class="retention-num"[^>]*>([^<]*)</));
  ok('the real Calib over the log: twenty-eight rated, and "Certain" wrong half the time', html.includes('Calibration · 28 rated') && html.includes('Certain, and wrong: <b>50%</b>'), g1(html, /Certain, and wrong: <b>([^<]*)</));
  ok('the real Calib\'s queue through the page\'s certainWrongQs(): of fourteen answered Certain and wrong, the one the bank has and has not marked bad', html.includes('data-action="startCertainWrong">Practise the one answered Certain and wrong</button>'), g1(html, /data-action="startCertainWrong">([^<]*)</));
  ok('the real Calib\'s weeks: the log has no times, so no week is scored yet, and the panel says what will show them', html.includes('Calibration by week</div><div class="cb-thin">A score a week shows here once two weeks each have 12 rated answers.</div>'));
  ok('the real MockExam\'s clock: fifteen of twenty in twenty minutes of thirty, a minute a question', /title="[^"]*: 15 of 20, 75%, 20:00 of 30:00"/.test(html) && html.includes('Last: 75%, 15 of 20 in 20:00, about 60 s a question.'), g1(html, /class="ref-hint">(Last:[^<]*)</));
  const pcts = [...html.matchAll(/<span class="mast-pct">([^<]*)<\/span>\s*<span class="mast-name">([^<]*)</g)].map(m => [m[1], m[2]]);
  ok('mastery as the page computes it: one of two cards certain is 50%; one practised twice and one reviewed once before the scheduler is 39%; three of the four started; names through the page\'s e()', J(pcts) === J([['50%', 'Valves'], ['39%', 'Rhythm']]) && html.includes('data-action="startChapter" data-ch="Valves &amp; more"') && html.includes('What you remember, by chapter · 3 of 4 seen'), J(pcts) + ' · ' + g1(html, /by chapter · ([^<]*)</));
  ok('the storage as the page says it, and the Safari tab\'s warning for a tab that is not installed', html.includes('28 reviews logged · storage granted eviction protection (not permanent — keep exporting backups) · last backup 3d ago<br>') && html.includes('id="safariTabNote"') && html.includes('Saved locally on this device'), g1(html, /class="ref-hint">(\d+ reviews[^<]*)</));
  flags.installed = true;
  ok('installed to the Home Screen, the same browser is not warned', !String(ask('buildStats()')).includes('safariTabNote'));
  ask('pendingBackupSave={at:1,reviews:2}');
  ok('and once the page holds a backup to confirm, the next drawing asks for it', !html.includes('confirmBackupSaved') && String(ask('buildStats()')).includes('data-action="confirmBackupSaved"'));

  /* A tap, as the page takes it: the real src/core/actions.js listening on a stand-in document over the page's own
     tables, with a recording stand-in for each function they call, and as the element each button the page's own line
     drew over its own e(), its attributes read back as a browser reads them. A chapter whose name tries to close its
     attribute and write a handler is among them. Every button is tapped, in the order drawn. */
  const HOSTILE = 'X" onclick="alert(1)';
  ask(`CHAPTERS.push(${J(HOSTILE)})`);
  const drawn = String(ask('buildStats()'));
  ok('over the page\'s own e(), a chapter that tries to write a handler leaves no on* attribute, and its ring carries it',
     drawn.includes('data-ch="X&quot; onclick=&quot;alert(1)"') && inlineOf(drawn).length === 0, inlineOf(drawn).join(' ') || 'no on* attribute');
  const tcalls = [];
  const tctx = { tcalls }; tctx.window = tctx; vm.createContext(tctx);
  const tables = ['ACTIONS', 'INPUT_ACTIONS', 'CHANGE_ACTIONS'].map(t => (page.match(new RegExp('const ' + t + '=\\{[\\s\\S]*?\\n\\};')) || ['const ' + t + '={};'])[0].replace(/^const /, 'var ')).join('\n');
  const called = [...new Set([...tables.matchAll(/([A-Za-z_$][\w$]*)\(/g)].map(m => m[1]))];
  vm.runInContext(read('src/core/actions.js') + '\nvar S={chapter:null}, offlineJob={busy:false};\n'
    + called.map(n => `function ${n}(){ tcalls.push(${J(n)} + (arguments.length ? " " + JSON.stringify([].slice.call(arguments)) : "")); }`).join('\n') + '\n' + tables
    + '\nvar listeners=[]; var doc={ addEventListener:(t,f)=>listeners.push([t,f]), removeEventListener(){}, contains:()=>true };\nActions.install(doc,ACTIONS);\nActions.install(doc,INPUT_ACTIONS,"input");\nActions.install(doc,CHANGE_ACTIONS,"change");', tctx);
  const unescape = v => v.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const buttons = [...drawn.matchAll(/<button\b([^>]*)>/g)].map(m => {
    const at = Object.fromEntries([...m[1].matchAll(/([a-z-]+)="([^"]*)"/g)].map(x => [x[1], unescape(x[2])]));
    const dataset = Object.fromEntries(Object.keys(at).filter(k => k.startsWith('data-')).map(k => [k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()), at[k]]));
    const el = { nodeType: 1, dataset, getAttribute: k => (k in at ? at[k] : null), closest: sel => (sel === '[data-action]' && 'data-action' in at ? el : null) };
    return el; });
  tctx.listeners.filter(l => l[0] === 'click').forEach(l => buttons.forEach(el => l[1]({ type: 'click', target: el })));
  const exportTrigger = { nodeType: 1, dataset: { action: 'exportMarkup', encrypted: 'true' } };
  const importTrigger = { nodeType: 1, dataset: { action: 'importMarkup' } };
  ok('the real actions dispatch their arguments, including the focus targets for encrypted export and import',
     J(tcalls) === J(['goHome', 'offlineDownload', 'startQuiz [null,"certain"]', 'startQuiz ["Valves & more"]', 'startQuiz ["Rhythm"]', 'startQuiz [' + J(HOSTILE) + ']', 'exportMarkup',
       'exportMarkup ' + J([true, exportTrigger]), 'confirmBackupSaved', 'importMarkup ' + J([importTrigger]), 'resetProgress']), J(tcalls));
  tcalls.length = 0; vm.runInContext('offlineJob.busy=true', tctx);
  const off = buttons.filter(el => el.getAttribute('data-action') === 'offlineButton');
  tctx.listeners.filter(l => l[0] === 'click').forEach(l => off.forEach(el => l[1]({ type: 'click', target: el })));
  ok('and while a download runs, the figures button stops it, and starts none', off.length === 1 && J(tcalls) === J(['offlineStop']), J(tcalls));
}

head('the wiring: the way in, the survey, a saved backup confirmed, and reset');
{
  /* The module run where confirm() is a stand-in this file answers, with an env that writes down each use of the page
     in order, and the state as it stands at each save. */
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'stats.js'), 'utf8');
  const asks = [];
  let answer = true;
  const wctx = { confirm: m => { asks.push(m); return answer; } };
  wctx.window = wctx; vm.createContext(wctx);
  vm.runInContext(src, wctx);
  const W = wctx.StatsScreen;
  /* Before the markup has come (src/app/statsview.js, its own file in the split build): a line in its place, then the screen. */
  {
    const before = (there, inert) => { const log = [], S = { screen: 'home' }, home = { innerHTML: '', closest: () => inert ? {} : null }, box = { innerHTML: '', parentElement: home }; let come = () => {};
      const env = { view: () => { log.push('ask'); return { then: f => { come = f; } }; }, state: () => S, render: () => log.push('render ' + S.screen), top: () => log.push('top'), capable: () => true, busy: () => false, later: () => log.push('survey'),
        doc: () => ({ querySelector: q => q === '.view-wait[data-view="stats"]' ? box : null }), log: () => [], chapters: () => [], colors: () => ({}), kit: () => ({}) };
      return { log, S, home, box, env, come: () => { if (there) W.screenHtml = () => 'PROGRESS'; come(there); delete W.screenHtml; } }; };
    let w = before(true); const line = W.build(true, w.env);
    ok('drawn before its markup is here, Progress is a line that says so, and the markup is asked for once', /class="view-wait" data-view="stats" role="status">Opening Progress/.test(line) && J(w.log) === J(['ask']), line);
    w.come(); ok('when it comes, the screen takes the line\'s place on Home, and its figures are counted', w.home.innerHTML === 'PROGRESS' && J(w.log) === J(['ask', 'survey']), w.home.innerHTML + ' ' + J(w.log));
    w = before(true, true); W.build(true, w.env); w.come();
    ok('with Brain not the page in view, it is put there and nothing is counted', w.home.innerHTML === 'PROGRESS' && J(w.log) === J(['ask']), J(w.log));
    w = before(false); W.build(true, w.env); w.come();
    ok('where it cannot be had, the line says the record is safe, and still offers a backup', /Your record is safe/.test(w.box.innerHTML) && /data-action="exportMarkup"/.test(w.box.innerHTML) && /data-action="goStats"/.test(w.box.innerHTML) && w.home.innerHTML === '', w.box.innerHTML);
    w = before(true); W.go(w.env); const stayed = w.S.screen; w.come();
    ok('the way in waits for it: the screen changes only when there is something to show', stayed === 'home' && J(w.log) === J(['ask', 'render stats', 'top']), stayed + ' ' + J(w.log));
    ok('a backup, its check and the counts are in the first download, not with the markup', ['exportBackup', 'importBackup', 'validate', 'confirmBackup', 'reset', 'forecast', 'last30', 'storageOK'].every(n => typeof W[n] === 'function') && !W.screenHtml);
  }
  W.screenHtml = () => '';   // here from now on
  const make = (S, more = {}) => {
    const log = [], saved = [], timers = [];
    let pending = more.pending == null ? null : more.pending;
    const env = {
      state: () => { log.push('state'); return S; }, render: () => log.push('render:' + S.screen), top: () => log.push('top'),
      save: () => { log.push('save'); saved.push(J(Object.assign({}, S, { missed: S.missed && typeof S.missed.size === 'number' ? [...S.missed] : S.missed }))); return !more.refuse; },
      toast: m => log.push('toast:' + m), home: () => log.push('home'),
      storage:()=>({getItem:()=>more.interrupted}),
      pending: () => { log.push('pending'); return pending; }, setPending: v => { log.push('setPending:' + J(v)); pending = v; },
      unsummarise: () => log.push('unsummarise'), clearMock: () => log.push('clearMock'), clearDaily: () => log.push('clearDaily'),
      capable: () => { log.push('capable'); return !!more.capable; }, busy: () => { log.push('busy'); return !!more.busy; },
      later: f => { log.push('later'); timers.push(f); }, survey: () => log.push('survey') };
    return { env, log, saved, timers, pending: () => pending };
  };

  /* go */
  { const S = { screen: 'home' }; const w = make(S); W.go(w.env);
    ok('go: the screen is set to stats before it is drawn, then the page goes to its top', S.screen === 'stats' && J(w.log) === J(['state', 'render:stats', 'top']), J(w.log)); }

  /* survey */
  { const w = make({}, { capable: true }); W.survey(w.env);
    ok('survey: with the figures keepable and no download running, one call for after the paint, and no survey yet', J(w.log) === J(['capable', 'busy', 'later']) && w.timers.length === 1, J(w.log));
    if (typeof w.timers[0] === 'function') w.timers[0]();
    ok('and the survey runs when that call does, once', w.timers.length === 1 && J(w.log) === J(['capable', 'busy', 'later', 'survey']), J(w.log)); }
  { const w = make({}, { capable: true, busy: true }); W.survey(w.env);
    ok('survey: while a download runs, nothing is put off and nothing surveyed', J(w.log) === J(['capable', 'busy']) && w.timers.length === 0, J(w.log)); }
  { const w = make({}, { capable: false }); W.survey(w.env);
    ok('survey: where the figures cannot be kept, it does not ask whether a download runs, and does nothing', J(w.log) === J(['capable']) && w.timers.length === 0, J(w.log)); }

  /* confirmBackup */
  {
    const S={sinceBackup:5},w=make(S,{pending:{at:3,reviews:5}});
    wctx.Store={logConflict:()=>true};
    W.confirmBackup(w.env);
    delete wctx.Store;
    ok('a later log conflict prevents confirmation of an earlier export',
       S.sinceBackup===5&&!w.pending()&&!w.saved.length&&w.log.some(l=>l.includes('Review log not saved')));
  }
  { const S={sinceBackup:5},w=make(S,{pending:{at:3,reviews:5},interrupted:'notes'});
    W.confirmBackup(w.env);
    ok('a restore started in another tab prevents stale confirmation',S.sinceBackup===5 && !w.pending() && !w.saved.length,J(w.log)); }
  { const S = { sinceBackup: 10, lastBackup: 1 }, w = make(S, { pending: { at: 9, reviews: 5 }, refuse:true });
    W.confirmBackup(w.env);
    ok('confirmation write failure retains the reminder and a retry without claiming success',
       S.sinceBackup===10 && S.lastBackup===1 && w.pending()?.reviews===5 && !w.log.includes('toast:Saved backup confirmed. Keep the file somewhere safe.'), J(w.log)); }
  { const S = { sinceBackup: 10, lastBackup: 1 }; const w = make(S); W.confirmBackup(w.env);
    ok('confirmBackup: with no backup waiting, it reads nothing else and changes nothing', J(w.log) === J(['pending']) && J(S) === J({ sinceBackup: 10, lastBackup: 1 }), J(w.log)); }
  { const S = { sinceBackup: 10, lastBackup: 1 }; const w = make(S, { pending: { at: 500, reviews: 3 } }); W.confirmBackup(w.env);
    ok('confirmBackup: ten reviews since the last backup, the waiting one held three, so seven; its time is the last backup\'s',
       S.sinceBackup === 7 && S.lastBackup === 500, J(S));
    ok('and that is saved, then the waiting backup forgotten, then the screen drawn and the reader told, in that order',
       J(w.log) === J(['pending', 'state', 'save', 'setPending:null', 'render:undefined', 'toast:Saved backup confirmed. Keep the file somewhere safe.'])
       && J(w.saved) === J([J({ sinceBackup: 7, lastBackup: 500, missed: undefined })]) && w.pending() === null, J(w.log)); }
  { const S = { sinceBackup: 2 }; const w = make(S, { pending: { at: 9, reviews: 5 } }); W.confirmBackup(w.env);
    ok('confirmBackup: a backup holding more reviews than are counted leaves none, not fewer than none', S.sinceBackup === 0 && S.lastBackup === 9, J(S)); }
  { const S = {}; const w = make(S, { pending: { at: 9, reviews: 4 } }); W.confirmBackup(w.env);
    ok('confirmBackup: with nothing counted yet, none', S.sinceBackup === 0 && S.lastBackup === 9, J(S)); }

  /* reset */
  const full = () => ({ screen: 'stats', chStats: { A: { c: 1, a: 2 } }, missed: new Set(['q1', 'q2']), sessionCorrect: 3, sessionTotal: 4, quizCorrect: 5, quizTotal: 6,
    srs: { q1: { due: '2026-11-16' } }, reviewStreak: 7, lastReviewDay: '2026-11-15', daily: { '2026-11-15': { a: 1, c: 1 } }, resume: { A: { i: 2 } }, resumed: true,
    mocks: [{ n: 20 }], mockLast: { n: 20 }, mock: { items: [] }, practice: { q3: { c: 1, a: 1 } }, hearts: { as: { due: '2026-12-01' } }, flagged: new Set(['q4']), examDate: '2027-01-01', sinceBackup: 12 });
  const MSG = 'Reset all scores, the missed-question list, your spaced-repetition schedule, the exam date, and the question of the day?';
  { answer = false; asks.length = 0; const S = full(); const before = J(Object.assign({}, S, { missed: [...S.missed], flagged: [...S.flagged] }));
    const w = make(S); W.reset(w.env);
    ok('reset: it asks once, in these words, and when the answer is no, uses nothing of the page and changes nothing',
       J(asks) === J([MSG]) && J(w.log) === J([]) && J(Object.assign({}, S, { missed: [...S.missed], flagged: [...S.flagged] })) === before, J(asks) + ' · ' + J(w.log)); }
  { answer = true; asks.length = 0; const S = full(); const oldMissed = S.missed; const w = make(S); W.reset(w.env);
    const want = { chStats: {}, sessionCorrect: 0, sessionTotal: 0, quizCorrect: 0, quizTotal: 0, srs: {}, hearts: {}, reviewStreak: 0, lastReviewDay: null, daily: {}, practice: {}, resume: {}, resumed: false, mocks: [], mockLast: null, mock: null, examDate: null };
    const got = Object.fromEntries(Object.keys(want).map(k => [k, S[k]]));
    ok('reset: when the answer is yes, the scores, the schedule, the streak, the days, the practice counts mastery reads, where each quiz was left and the mock blocks are cleared',
       J(asks) === J([MSG]) && J(got) === J(want), J(got));
    ok('and the missed list is a new empty set, not the old one emptied', S.missed instanceof vm.runInContext('Set', wctx) && S.missed.size === 0 && S.missed !== oldMissed && oldMissed.size === 2, S.missed && S.missed.size);
    ok('and the screen, the flags and the count since the last backup are left as they were',
       S.screen === 'stats' && J([...S.flagged]) === J(['q4']) && S.sinceBackup === 12, J([S.screen, [...S.flagged], S.examDate, S.sinceBackup]));
    ok('and the session is marked unsummarised, the two mock records and the question of the day removed, then it saves and goes home, in that order',
       J(w.log) === J(['state', 'unsummarise', 'clearMock', 'clearDaily', 'save', 'home']), J(w.log));
    const atSave = w.saved.length === 1 ? JSON.parse(w.saved[0]) : {};
    ok('and what it saves is the cleared record', w.saved.length === 1 && atSave.srs && J(atSave.srs) === '{}' && J(atSave.missed) === '[]' && atSave.mock === null && atSave.reviewStreak === 0, w.saved[0]); }

  /* The page's lines. */
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw);
  const count = text => page.split(text).length - 1;
  const LINES = ['function goStats(){ StatsScreen.go(STATS_ENV); }', 'function confirmBackupSaved(){ StatsScreen.confirmBackup(STATS_ENV); }',
    'function resetProgress(){ StatsScreen.reset(STATS_ENV); }'];
  ok('the page keeps goStats(), confirmBackupSaved() and resetProgress() as one line each, handing the module STATS_ENV',
     LINES.every(l => count(l) === 1) && ['goStats', 'confirmBackupSaved', 'resetProgress'].every(n => count('function ' + n + '(') === 1), LINES.map(l => count(l)).join(' '));
  const GONE = ['Saved backup confirmed', 'Reset all scores', "S.screen='stats'", 'setTimeout(function(){ offlineSurvey(); },0)'];
  ok('and their bodies are no longer in the page', GONE.every(t => count(t) === 0), GONE.map(t => count(t)).join(' '));
  const ENV = "const STATS_ENV={state:()=>S,view:()=>Lazy.pages(),render:()=>render(),top:()=>toTop(),save:()=>save(),toast:m=>toast(m),home:()=>goHome(),\n"
    + "  pending:()=>pendingBackupSave,setPending:v=>{ pendingBackupSave=v; },unsummarise:()=>{ sessionSummarised=false; },\n"
    + "  clearMock:()=>{ mockWrite(MOCK_KEY,null); mockWrite(MOCK_LAST_KEY,null); },\n"
    + "  clearDaily:()=>{ dailyRec=DailyQ.clean(null); try{ localStorage.removeItem(DAILYQ_KEY); }catch(_){} },\n"
    + "  capable:()=>typeof offlineCapable==='function'&&offlineCapable(),busy:()=>offlineJob.busy,later:f=>setTimeout(f,0),survey:()=>offlineSurvey(),\n"
    + "  log:()=>LOG,chapters:()=>CHAPTERS,colors:()=>CH_COLORS,pool:()=>POOL,today:()=>todayISO(),progressStats:()=>ProgressStats,persisted:()=>PERSISTED,\n"
    + "  now:()=>Date.now(),nav:()=>navigator,doc:()=>document,storage:()=>localStorage,\n"
    + "  kit:embedded=>({Calib,MockExam,TOTAL_Q,CH_SHORT,pendingBackupSave,last30,forecast7,retentionSummary,firstScore:()=>StudyPlan.overall(firstTries()),\n"
    + "    certainWrongQs,startedCount,dueQuestions,masteryFor,storageOK,storageLine,safariTabStorage,offlineCapable,chIcon,e,icon,embedded,back:homeName()})};";
  ok('STATS_ENV is written once, as here, after the module and before buildStats()', count(ENV) === 1 && count('const STATS_ENV=') === 1
     && page.indexOf(ENV) > page.indexOf('@@SLOT[src:src/app/stats.js]@@') && page.indexOf(ENV) < page.indexOf('function buildStats(embedded=false){'), count('const STATS_ENV='));
  /* The page's line over stand-ins of the page's names, each asked when it is used. */
  const at = page.indexOf('const STATS_ENV={');
  const envSrc = at < 0 ? 'var STATS_ENV={};' : raw.slice(at, page.indexOf('};', at) + 2).replace(/^const /, 'var ');
  const calls = [];
  const ectx = { calls, S: { a: 1 }, render: () => calls.push('render'), toTop: () => calls.push('toTop'), save: () => calls.push('save'), toast: m => calls.push('toast:' + m),
    goHome: () => calls.push('goHome'), mockWrite: (k, v) => calls.push('mockWrite:' + k + ':' + J(v)), MOCK_KEY: 'MK', MOCK_LAST_KEY: 'MLK',
    offlineSurvey: () => calls.push('offlineSurvey'), setTimeout: (f, ms) => calls.push('setTimeout:' + ms + ':' + (typeof f === 'function' ? f() : typeof f)) };
  vm.createContext(ectx);
  vm.runInContext('var pendingBackupSave={at:1}, sessionSummarised=true, offlineJob={busy:false}; var offlineCapable=()=>true;\n' + envSrc, ectx);
  const E = ectx.STATS_ENV || {};
  const r = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
  ok('state() is the page\'s S; render, top, save, toast and home are its render(), toTop(), save(), toast() and goHome()',
     r(() => E.state()) === ectx.S && (r(() => (E.render(), E.top(), E.save(), E.toast('hi'), E.home())), J(calls) === J(['render', 'toTop', 'save', 'toast:hi', 'goHome'])), J(calls));
  calls.length = 0;
  ok('pending() reads pendingBackupSave as it stands, and setPending() writes it',
     J(r(() => E.pending())) === J({ at: 1 }) && (r(() => E.setPending(null)), vm.runInContext('pendingBackupSave', ectx) === null) && r(() => E.pending()) === null, J(vm.runInContext('pendingBackupSave', ectx)));
  ok('unsummarise() sets sessionSummarised back to false', (r(() => E.unsummarise()), vm.runInContext('sessionSummarised', ectx) === false), vm.runInContext('sessionSummarised', ectx));
  ok('clearMock() removes the block in progress, then the last handed in', (r(() => E.clearMock()), J(calls) === J(['mockWrite:MK:null', 'mockWrite:MLK:null'])), J(calls));
  calls.length = 0;
  vm.runInContext('offlineJob={busy:true}', ectx);
  ok('busy() reads the download as it is now, after the page has replaced it', r(() => E.busy()) === true, r(() => E.busy()));
  ok('capable() is offlineCapable(), and false where the page has none', r(() => E.capable()) === true && (vm.runInContext('offlineCapable=undefined', ectx), r(() => E.capable()) === false)
     && (vm.runInContext('offlineCapable=()=>false', ectx), r(() => E.capable()) === false), r(() => E.capable()));
  ok('later(f) is a timer of no delay, and survey() the page\'s offlineSurvey()', (r(() => E.later(() => 'ran')), r(() => E.survey()), J(calls) === J(['setTimeout:0:ran', 'offlineSurvey'])), J(calls));
}

head('the screen\'s own functions, moved from the page (docs/ROADMAP.md, E1 part 5c)');
{
  const call = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
  /* An env that writes down each name it is asked for, over a state, a bank and a ProgressStats of this file's. */
  const spy = (raw, asked) => new Proxy(raw, { get: (t, k) => { asked.push(String(k)); return t[k]; } });
  { const asked = [], got = [];
    const S = { srs: { a: 1 }, examDate: '2027-01-02', daily: { x: 1 } }, POOL = [{ id: 'a' }];
    const PS = { forecast: (...a) => { got.push(['forecast', a]); return 'F'; }, last30: (...a) => { got.push(['last30', a]); return 'L'; } };
    const env = spy({ state: () => S, pool: () => POOL, today: () => '2026-11-16', progressStats: () => PS }, asked);
    const f = call(() => M.forecast(env)), l = call(() => M.last30(env));
    ok('forecast(): ProgressStats.forecast over the bank, the schedule, today and the exam date, as handed, and what it gives',
       f === 'F' && got[0] && got[0][0] === 'forecast' && got[0][1][0] === POOL && got[0][1][1] === S.srs && got[0][1][2] === '2026-11-16' && got[0][1][3] === '2027-01-02' && got[0][1].length === 4, J(got[0]));
    ok('last30(): ProgressStats.last30 over the days kept and today, and what it gives',
       l === 'L' && got[1] && got[1][0] === 'last30' && got[1][1][0] === S.daily && got[1][1][1] === '2026-11-16' && got[1][1].length === 2, J(got[1]));
    ok('the two ask the env for the state, the bank, today and ProgressStats, and nothing else', J([...new Set(asked)].sort()) === J(['pool', 'progressStats', 'state', 'today']), J([...new Set(asked)].sort())); }

  /* Over the real FSRS and ProgressStats: each day is stepped on the calendar here with setDate and read back with
     FSRS.localDateToISO, so a day the clocks change is one day. New York's went forward on 8 March 2026; under
     TZ=America/New_York (CI's logic job) both windows below cross it. Seen there: days stepped by 24 hours and read back
     on the local calendar lose a day thirty days back (green in UTC). Not seen, in New York or in UTC: days stepped by
     24 hours and read back as the UTC day, which a zone east of UTC would show. */
  { const FSRS = require('../src/core/fsrs.js').FSRS;
    const real = { window: null }; real.window = real; vm.createContext(real);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'fsrs.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'progressstats.js'), 'utf8'), real);
    const step = (y, m, d, n) => { const t = new Date(y, m, d); t.setDate(t.getDate() + n); return FSRS.localDateToISO(t); };
    const envAt = (today, S, POOL) => ({ state: () => S, pool: () => POOL || [], today: () => today, progressStats: () => real.ProgressStats });
    const daily = { [step(2026, 2, 20, -12)]: { a: 4, c: 3 }, [step(2026, 2, 20, -30)]: { a: 9, c: 9 } };
    const L = call(() => M.last30(envAt(step(2026, 2, 20, 0), { daily })));
    const want = Array.from({ length: 30 }, (_, i) => step(2026, 2, 20, i - 29));
    ok('the last thirty days end today and begin twenty-nine days back, one a calendar day, across the day the clocks change',
       Array.isArray(L) && J(L.map(x => x.d)) === J(want) && want.includes('2026-03-08') && want[0] === '2026-02-19', Array.isArray(L) ? L[0].d + ' … ' + L[29].d + ' (' + L.length + ')' : String(L));
    ok('and each day carries what was answered on it; a day thirty days back is not among them',
       Array.isArray(L) && J(L.find(x => x.d === step(2026, 2, 20, -12))) === J({ d: '2026-03-08', a: 4, c: 3 }) && !L.some(x => x.d === step(2026, 2, 20, -30)) && L.filter(x => x.a).length === 1, J(L && L.filter && L.filter(x => x.a)));
    const due = step(2026, 2, 5, 4);
    const F = call(() => M.forecast(envAt(step(2026, 2, 5, 0), { srs: { q1: { stability: 5, difficulty: 5, last: '2026-03-01', due, reps: 2, lapses: 0, state: 2 } }, examDate: null }, [{ id: 'q1' }])));
    ok('the next seven days start today and step a calendar day at a time, across the change; a card due on the ninth is counted on the ninth',
       Array.isArray(F) && J(F.map(x => x.d)) === J(Array.from({ length: 7 }, (_, i) => step(2026, 2, 5, i))) && due === '2026-03-09' && J(F.map(x => x.n)) === J([0, 0, 0, 0, 1, 0, 0]),
       J(F)); }

  { const browser = (vendor, installed, o = {}) => ({ nav: () => { if (o.navThrows) throw new Error('no navigator'); return { vendor }; },
      doc: () => ({ documentElement: { classList: { contains: c => { if (o.docThrows) throw new Error('no document'); return c === 'installed' && installed; } } } }) });
    const tab = (...a) => call(() => M.safariTab(browser(...a)));
    ok('safariTab(): Apple\'s WebKit, not installed, is a Safari tab; installed to the Home Screen, or another browser, is not',
       tab('Apple Computer, Inc.', false) === true && tab('Apple Computer, Inc.', true) === false && tab('Google Inc.', false) === false && tab('', false) === false,
       [tab('Apple Computer, Inc.', false), tab('Apple Computer, Inc.', true), tab('Google Inc.', false)].join(' '));
    ok('and a navigator or document that throws is no Safari tab', tab('Apple Computer, Inc.', false, { navThrows: true }) === false && tab('Apple Computer, Inc.', false, { docThrows: true }) === false); }

  { const log = [], asked = [];
    const store = o => ({ setItem: (k, v) => { log.push('set ' + k + '=' + v); if (o === 'set') throw new Error('QuotaExceededError'); }, removeItem: k => { log.push('remove ' + k); if (o === 'remove') throw new Error('no'); } });
    const works = (o, getterThrows) => call(() => M.storageOK(spy({ now: () => 1234, storage: () => { if (getterThrows) throw new Error('SecurityError'); return store(o); } }, asked)));
    ok('storageOK(): a key named by the clock written and removed, and the device can save', works() === true && J(log) === J(['set __t1234=1', 'remove __t1234']), J(log));
    ok('storage that will not take the key, will not give it back, or cannot be reached at all cannot save', works('set') === false && works('remove') === false && works(null, true) === false);
    ok('it asks the env for the clock and the storage, and nothing else', J([...new Set(asked)].sort()) === J(['now', 'storage']), J([...new Set(asked)].sort())); }

  { const asked = [], T0 = new Date(2026, 10, 16, 9, 0).getTime();
    const line = call(() => M.storageNow(spy({ storage:()=>({getItem:()=>null}), persisted: () => true, state: () => ({ lastBackup: new Date(2026, 10, 13, 9).getTime() }), now: () => T0 }, asked)));
    ok('storageNow(): storageLine() over whether storage was made persistent, the last backup and the clock', line === M.storageLine(true, new Date(2026, 10, 13, 9).getTime(), T0) && line.endsWith('last backup 3d ago'), line);
    ok('and it also checks for interrupted restores', J([...new Set(asked)].sort()) === J(['now', 'persisted', 'state', 'storage']), J([...new Set(asked)].sort())); }

  { const run2 = embedded => { const log = [], kits = [];
      const env = spy({ state: () => state({}), log: () => LOG9, chapters: () => CH, colors: () => COLORS, kit: e => { kits.push(e); log.push('kit'); return kitOf({ embedded: e }); },
        capable: () => { log.push('capable'); return true; }, busy: () => { log.push('busy'); return false; }, later: f => { log.push('later'); }, survey: () => log.push('survey') }, []);
      return { html: call(() => M.build(embedded, env)), log, kits }; };
    const alone = run2(false), inHome = run2(true);
    ok('build(): standing alone, the survey is started first (after the paint), then the kit is asked for, not embedded',
       J(alone.log) === J(['capable', 'busy', 'later', 'kit']) && J(alone.kits) === J([false]), J(alone.log));
    ok('in Home\'s pager, no survey, and the kit is asked for embedded', J(inHome.log) === J(['kit']) && J(inHome.kits) === J([true]), J(inHome.log));
    ok('and each is screenHtml() over the state, the log, the chapters, their accents and that kit',
       typeof alone.html === 'string' && alone.html === M.screenHtml(state({}), LOG9, CH, COLORS, kitOf({ embedded: false })) && inHome.html === M.screenHtml(state({}), LOG9, CH, COLORS, kitOf({ embedded: true })) && alone.html !== inHome.html,
       String(alone.html).slice(0, 60)); }

  /* STATS_ENV's new names, from the page's own line, over stand-ins of the page's names. */
  { const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'), page = blankComments(raw);
    const at = page.indexOf('const STATS_ENV={');
    const envSrc = at < 0 ? 'var STATS_ENV={};' : raw.slice(at, page.indexOf('};', at) + 2).replace(/^const /, 'var ');
    const KIT = ['Calib', 'MockExam', 'TOTAL_Q', 'CH_SHORT', 'pendingBackupSave', 'last30', 'forecast7', 'retentionSummary', 'firstScore', 'certainWrongQs', 'startedCount', 'dueQuestions', 'masteryFor', 'storageOK', 'storageLine', 'safariTabStorage', 'offlineCapable', 'chIcon', 'e', 'icon'];
    const NAMES = { LOG: ['log'], CHAPTERS: ['ch'], CH_COLORS: { c: 1 }, POOL: [{ id: 'p' }], ProgressStats: { ps: 1 }, PERSISTED: false, navigator: { nav: 1 }, document: { doc: 1 }, localStorage: { ls: 1 } };
    const ectx = Object.assign({ todayISO: () => '2026-11-16', Date: { now: () => 4321 } }, NAMES); KIT.forEach(n => { if (!(n in ectx)) ectx[n] = { kit: n }; }); ectx.homeName = () => 'Brain';
    vm.createContext(ectx); const E = (() => { try { vm.runInContext(envSrc, ectx); return ectx.STATS_ENV || {}; } catch (err) { return { err: err.message }; } })();
    const lends = [['log', 'LOG'], ['chapters', 'CHAPTERS'], ['colors', 'CH_COLORS'], ['pool', 'POOL'], ['progressStats', 'ProgressStats'], ['persisted', 'PERSISTED'], ['nav', 'navigator'], ['doc', 'document'], ['storage', 'localStorage']];
    ok('STATS_ENV lends the page\'s LOG, CHAPTERS, CH_COLORS, POOL, ProgressStats, PERSISTED, navigator, document and localStorage, each as it is when asked',
       lends.every(([k, n]) => call(() => E[k]()) === ectx[n]) && (vm.runInContext('PERSISTED=true', ectx), call(() => E.persisted()) === true), lends.filter(([k, n]) => call(() => E[k]()) !== ectx[n]).map(x => x[0]).join(' ') || 'all');
    ok('today() is the page\'s todayISO(), and now() its clock', call(() => E.today()) === '2026-11-16' && call(() => E.now()) === 4321);
    const kit = call(() => E.kit(true));
    ok('kit(embedded) is the twenty-two names the markup reads, each the page\'s own, with embedded as handed and back what homeName() says',
       kit && typeof kit === 'object' && J(Object.keys(kit).sort()) === J(KIT.concat('embedded', 'back').sort()) && KIT.every(n => n === 'firstScore' ? typeof kit[n] === 'function' : kit[n] === ectx[n]) && kit.back === 'Brain' && kit.embedded === true && call(() => E.kit(false)).embedded === false,
       kit && typeof kit === 'object' ? Object.keys(kit).length + ' names' : String(kit)); }
}

/* The figures card: the survey, the download, Stop and the paint, as the page wrote them. They wait on the cache and
   the network, so they are held here over stand-ins this file settles, and the tally waits for them. */
const figures = (async () => {
  const tick = () => new Promise(r => setImmediate(r));
  /* A job held as the page holds offlineJob, behind a getter and a setter, with each replacement written down. */
  const make = (o = {}) => {
    const log = [], fetched = [], purged = [], seen = [];
    let job = Object.assign({ have: 0, total: 0, bad: 0, busy: false, stop: false, counted: false }, o.job || {});
    const st = { get job() { return job; }, set job(v) { log.push('replace'); job = v; } };
    let inflight = 0, most = 0, fin = 0, fmost = 0;
    const held = [];
    const env = {
      offline: () => st, capable: () => { log.push('capable'); return o.capable !== false; }, figures: () => { log.push('figures'); return o.urls || []; },
      isImage: r => r === 'img',
      match: u => { log.push('match ' + u + ' total=' + job.total); inflight++; most = Math.max(most, inflight); const v = (o.cache || {})[u];
        return new Promise((res, rej) => setImmediate(() => { inflight--; v === 'throw' ? rej(new Error('x')) : res(v); })); },
      /* The worker's fetch handler stores what it fetched as an image: the stand-in does, unless the case says it did not. */
      fetch: (u, opts) => { fetched.push(u + ' ' + J(opts)); seen.push(job.have); fin++; fmost = Math.max(fmost, fin); const v = (o.net || {})[u] || 'img';
        return new Promise((res, rej) => { const go = () => { fin--; if (v === 'img' && !(o.nostore || []).includes(u)) { o.cache = o.cache || {}; o.cache[u] = 'img'; } v === 'throw' ? rej(new Error('x')) : res(v); }; o.hold ? held.push(go) : setImmediate(go); }); },
      purge: u => { purged.push(u); log.push('purge ' + u); return Promise.resolve(); },
      paint: () => log.push('paint ' + J(job)) };
    return { env, st, log, fetched, purged, seen, held, most: () => most, fmost: () => fmost, job: () => job };
  };
  const paints = log => log.filter(l => l.startsWith('paint ')).map(l => JSON.parse(l.slice(6)));

  head('the figures card: counting what is here');
  { const w = make({ capable: false, urls: ['a'] }); const before = w.job(); const got = await M.countFigures(w.env);
    ok('where the figures cannot be kept, it counts nothing, paints nothing and hands back the job as it is', got === before && J(w.log) === J(['capable']), J(w.log)); }
  { const urls = Array.from({ length: 50 }, (_, k) => 'f' + k);
    const cache = {}; urls.forEach((u, k) => { cache[u] = k % 3 === 0 ? 'img' : k % 3 === 1 ? 'html' : (k % 2 ? 'throw' : undefined); });
    const w = make({ urls, cache }); const got = await M.countFigures(w.env);
    const matches = w.log.filter(l => l.startsWith('match '));
    ok('fifty figures, seventeen of them in the cache as images: each asked for once, and seventeen counted', matches.length === 50 && new Set(matches.map(l => l.split(' ')[1])).size === 50 && w.job().have === 17, matches.length + ' asked, have ' + w.job().have);
    ok('the total is set before the cache is asked, and nothing is counted until the end', matches.every(l => l.endsWith('total=50')), matches[0]);
    ok('asked twenty-four at a time, never more', w.most() === 24, w.most());
    ok('a reply that is not an image, or a cache that throws, is not counted and does not stop the count', w.job().counted === true && w.job().total === 50, J(w.job()));
    ok('it paints once, at the end, with the count and counted set, and hands back the job', J(paints(w.log)) === J([{ have: 17, total: 50, bad: 0, busy: false, stop: false, counted: true }]) && got === w.job(), J(paints(w.log))); }

  head('the figures card: here means in the worker\'s own content cache');
  { const fig = (o = {}) => {
      const asked = [];
      const buckets = { 'accsap-content-own': { b: 'img-own' }, 'accsap-content-old': { a: 'img-old', b: 'img-old' }, 'other-app': { a: 'img-other' } };
      const caches = { open: async n => { asked.push('open ' + n); return { match: async u => (buckets[n] || {})[u] }; },
                       match: async u => { asked.push('caches.match ' + u); return 'img-anywhere'; }, keys: async () => Object.keys(buckets) };
      const worker = o.worker === null ? null : { postMessage: (m, ports) => { asked.push('ask ' + m.type); if (o.silent) return;
        ports[0].postMessage(o.reply !== undefined ? o.reply : { build: 'b', content: 'accsap-content-own' }); } };
      return { asked, env: { caches: () => caches, worker: () => worker } };
    };
    const s = (f, u) => typeof M.storedFigure === 'function' ? M.storedFigure(u, f.env) : Promise.resolve('NO storedFigure');
    const own = fig();
    ok('a figure in the controlling worker\'s content cache is here', await s(own, 'b') === 'img-own', String(await s(own, 'b')));
    ok('one only in an older build\'s cache, or another app\'s, is not', await s(own, 'a') === undefined, String(await s(own, 'a')));
    ok('the whole origin is never searched, and the worker is asked its cache once for the page', !own.asked.some(a => a.startsWith('caches.match')) && own.asked.filter(a => a.startsWith('ask')).length === 1, J(own.asked));
    const none = fig({ worker: null });
    ok('with no worker controlling the page, nothing is here', await s(none, 'b') === undefined && !none.asked.some(a => a.startsWith('caches.match')), J(none.asked));
    const mute = fig({ reply: { build: 'b' } });
    ok('a worker that names no content cache makes nothing here', await s(mute, 'b') === undefined, J(mute.asked));
    const later = fig({ worker: null }); await s(later, 'b');
    const answers = () => ({ postMessage: (m, ports) => ports[0].postMessage({ content: 'accsap-content-own' }) });
    const w2 = answers(); later.env.worker = () => w2;
    ok('no answer is not kept: a worker that controls the page later is asked then', await s(later, 'b') === 'img-own');
    /* An older worker names no cache, or never answers. A survey asks in batches, one after another. */
    const old = fig({ reply: {} });
    for (let k = 0; k < 3; k++) await Promise.all([s(old, 'a'), s(old, 'b')]);
    ok('a worker that names no cache is asked once for a survey, not once a batch', old.asked.filter(a => a.startsWith('ask')).length === 1, J(old.asked));
    const real = Date.now; const t0 = real(); Date.now = () => t0 + 6000;
    try { await s(old, 'a'); } finally { Date.now = real; }
    ok('and asked again by a survey some seconds later', old.asked.filter(a => a.startsWith('ask')).length === 2, J(old.asked));
    const swap = fig(); await s(swap, 'b');
    const w3 = { postMessage: (m, ports) => ports[0].postMessage({ content: 'accsap-content-old' }) }; swap.env.worker = () => w3;
    ok('another worker taking the page is asked its own cache', await s(swap, 'b') === 'img-old', String(await s(swap, 'b'))); }

  head('what the page says of its storage');
  { const safe = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
    const T0 = new Date(2026, 10, 16, 9, 0).getTime(), D = 86400000, line = (p, b, now) => safe(() => M.storageLine(p, b, now));
    ok('not yet answered, granted, and refused, each in its words', line(null, 0, T0) === 'checking storage · never backed up'
       && line(true, 0, T0) === 'storage granted eviction protection (not permanent — keep exporting backups) · never backed up'
       && line(false, 0, T0) === 'storage not persistent — export regularly · never backed up', line(null, 0, T0));
    ok('a backup three days ago is three days ago', line(true, T0 - 3 * D, T0).endsWith(' · last backup 3d ago'), line(true, T0 - 3 * D, T0));
    /* T0 is nine in the morning. By the calendar: earlier today is today, ten last night is yesterday, and eleven at night
       three days back is three days ago. Elapsed hours rounded said 0 for the second and 2 for the third. */
    const at = (d, h) => new Date(2026, 10, d, h, 0).getTime();
    ok('the days are counted on the calendar: earlier today is 0, ten last night is 1, eleven at night three days back is 3',
       line(true, at(16, 7), T0).endsWith('last backup 0d ago') && line(true, at(15, 22), T0).endsWith('last backup 1d ago') && line(true, at(13, 23), T0).endsWith('last backup 3d ago'),
       [line(true, at(16, 7), T0), line(true, at(15, 22), T0), line(true, at(13, 23), T0)].map(s => s.split(' · ')[1]).join(' | '));
    /* New York's clocks went forward on 8 March 2026: a backup at nine on the 7th is two days before nine on the 9th,
       though only 47 hours passed. Under TZ=America/New_York (CI's logic job) this crosses the change. */
    ok('and across a day the clocks change, still by the calendar', line(true, new Date(2026, 2, 7, 9).getTime(), new Date(2026, 2, 9, 9).getTime()).endsWith('last backup 2d ago')
       && line(true, new Date(2026, 2, 8, 23, 30).getTime(), new Date(2026, 2, 9, 0, 30).getTime()).endsWith('last backup 1d ago'),
       line(true, new Date(2026, 2, 8, 23, 30).getTime(), new Date(2026, 2, 9, 0, 30).getTime()));
    ok('a backup the clock says is still to come is 0 days ago, never fewer', line(true, T0 + 5 * D, T0).endsWith('last backup 0d ago'), line(true, T0 + 5 * D, T0));
    ok('no backup, or a time of 0, is never backed up', line(false, undefined, T0).endsWith(' · never backed up') && line(false, null, T0).endsWith(' · never backed up'));
    const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
    const L = 'function storageLine(){ return StatsScreen.storageNow(STATS_ENV); }';
    ok('the page\'s storageLine() is one line over STATS_ENV (storageNow hands over PERSISTED, the last backup and the clock), and its words are no longer the page\'s',
       page.split(L).length === 2 && page.split('function storageLine(').length === 2 && !page.includes('never backed up') && !page.includes('eviction protection'), String(page.split(L).length - 1)); }

  head('the figures card: which figures');
  { const safe = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
    const imgs = { q1: ['a.png', 'b.png'], q2: ['b.png', 'data:image/png;base64,AAAA', 'c.png'], q3: [], q4: null, q5: [7, null, 'a.png'], q6: ['d.png'] };
    const f = safe(() => M.figures(imgs));
    ok('each URL once, in the order first named', J(f) === J(['a.png', 'b.png', 'c.png', 'd.png']), J(f));
    ok('a data: URI is not fetched: the single file already has it', J(safe(() => M.figures({ q: ['data:image/jpeg;base64,/9j/', 'e.png'] }))) === J(['e.png']));
    /* Each bad value comes before a good one: the module reads them inside a try, and a bad value that threw would end
       the list there, which a list of bad values alone could not show. */
    ok('a value that is not a string is passed over, and what follows it is still listed', J(safe(() => M.figures({ a: [1, {}, null, 'x.png'] }))) === J(['x.png']),
       J(safe(() => M.figures({ a: [1, {}, null, 'x.png'] }))));
    ok('an empty list and no list are passed over, and the questions after them still read', J(safe(() => M.figures({ b: [], c: null, d: undefined, e: ['y.png'] }))) === J(['y.png']),
       J(safe(() => M.figures({ b: [], c: null, d: undefined, e: ['y.png'] }))));
    ok('no IMGS is no figures', J(safe(() => M.figures(undefined))) === J([]) && J(safe(() => M.figures(null))) === J([]));
    ok('a URL that is a name every object has, "constructor" or "__proto__", is listed like any other, once', J(safe(() => M.figures({ q: ['constructor', '__proto__', 'constructor'] }))) === J(['constructor', '__proto__']),
       J(safe(() => M.figures({ q: ['constructor', '__proto__', 'constructor'] })))); }

  head('the figures card: the download');
  { const w = make({ urls: ['a'] }), match = w.env.match;
    let finish;
    w.env.match = () => new Promise(resolve => { finish = resolve; });
    const old = M.countFigures(w.env);
    w.env.match = match;
    await M.download(w.env);
    const before = w.log.length;
    finish(undefined);
    await old;
    ok('a late survey cannot erase a completed download or repaint its card',
       w.job().have === 1 && w.log.length === before, J(w.job())); }
  { const w = make({ urls: ['a'], job: { busy: true, have: 1 } });
    await M.countFigures(w.env);
    ok('a deferred survey starting during a download leaves its count alone',
       w.job().have === 1 && !w.log.some(l => l.startsWith('match ')), J(w.log)); }
  { const w = make({ urls: ['a', 'b'], cache: { a: 'img', b: 'img' }, job: { bad: 1, unsaved: 1 } });
    await M.countFigures(w.env);
    ok('a complete recount clears earlier download warnings once all figures are present',
       w.job().have === 2 && !w.job().bad && !w.job().unsaved, J(w.job())); }
  { const urls = Array.from({ length: 51 }, (_, k) => 'q' + k);
    const w = make({ urls, cache: { q0: 'img', q24: 'img', q50: 'img' } });
    const run = M.download(w.env);
    const first = w.log.filter(l => l.startsWith('match ')).length;
    await run;
    ok('the download starts with a bounded batch of cache reads and fetches only missing figures in order',
       first === 24 && w.most() === 24 && J(w.fetched.map(f => f.split(' ')[0])) === J(urls.filter((_, i) => ![0, 24, 50].includes(i))),
       first + ' in first batch, ' + w.most() + ' peak'); }
  { const w = make({ capable: false, urls: ['a'] }); const got = await M.download(w.env);
    ok('where the figures cannot be kept, it does nothing', got === undefined && J(w.log) === J(['capable']) && w.fetched.length === 0, J(w.log)); }
  { const w = make({ urls: ['a'], job: { busy: true, have: 3 } }); await M.download(w.env);
    ok('while one runs, another does nothing', J(w.log) === J(['capable']) && w.fetched.length === 0 && w.job().have === 3, J(w.log)); }
  { const urls = Array.from({ length: 10 }, (_, k) => 'u' + k);
    const old = { have: 7, total: 9, bad: 4, busy: false, stop: true, counted: false, extra: 1 };
    const w = make({ urls, job: old, cache: { u0: 'img', u1: 'img', u2: 'html', u3: 'throw' }, net: { u3: 'html', u4: 'throw' } });
    const oldRef = w.job(); await M.download(w.env); const ps = paints(w.log);
    ok('it starts a new job: what was here carried, the new total, nothing bad, busy, not stopping, counted',
       w.job() !== oldRef && J(ps[0]) === J({ have: 7, total: 10, bad: 0, busy: true, stop: false, counted: true }) && w.log.indexOf('replace') < w.log.findIndex(l => l.startsWith('paint ')), J(ps[0]));
    const asks = w.log.filter(l => l.startsWith('match ')).map(l => l.split(' ')[1]);
    ok('it asks the cache for each figure, and fetches the eight not there as images, each once, past the cache; then asks it again for each, to count what was stored',
       J(w.fetched) === J(['u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8', 'u9'].map(u => u + ' {"cache":"no-store"}')) && new Set(asks.slice(0, 10)).size === 10 && J(asks.slice(10).sort()) === J(urls.slice().sort()), J(asks));
    ok('a reply that is not an image is counted bad and purged; one that fails is counted bad and not purged', J(w.purged) === J(['u3']) && w.job().bad === 2, J(w.purged) + ' bad ' + w.job().bad);
    ok('it paints once at the start, once a figure, and once at the end: ten', ps.length === 10, ps.length);
    ok('before the first fetch the count is what the cache had as images, two, and the workers are busy until the last', w.seen[0] === 2 && ps.slice(1, 9).every(p => p.busy), J(w.seen));
    ok('the purge comes before that figure\'s paint', w.log.indexOf('purge u3') >= 0 && w.log.indexOf('purge u3') < w.log.findIndex((l, k) => k > w.log.indexOf('purge u3') && l.startsWith('paint ')), w.log.indexOf('purge u3'));
    ok('at the end, eight here, two bad, none unsaved, not busy, not stopping, painted so', J(ps[9]) === J({ have: 8, total: 10, bad: 2, busy: false, stop: false, counted: true, unsaved: 0 }) && J(w.job()) === J(ps[9]), J(ps[9])); }
  { const urls = ['k0', 'k1', 'k2', 'k3'];
    const w = make({ urls, cache: { k0: 'img' }, nostore: ['k2', 'k3'] }); await M.download(w.env);
    const end = paints(w.log).slice(-1)[0] || {};
    ok('a figure that came back as an image but was not stored is not counted here: the end is a count of the cache',
       w.job().have === 2 && w.job().unsaved === 2 && w.job().bad === 0 && end.have === 2 && end.unsaved === 2 && w.job().busy === false, J(w.job())); }
  { const urls = Array.from({ length: 20 }, (_, k) => 'n' + k);
    const w = make({ urls }); await M.download(w.env);
    ok('twenty to fetch: six at a time, never more, and all twenty fetched', w.fmost() === 6 && w.fetched.length === 20 && w.job().have === 20, w.fmost() + ' at most, ' + w.fetched.length); }
  { const urls = Array.from({ length: 20 }, (_, k) => 's' + k);
    const w = make({ urls, hold: true }); const run = M.download(w.env);
    for (let k = 0; k < 20 && w.held.length < 6; k++) await tick();
    const started = w.held.length;
    M.stop(w.env);
    ok('Stop asks the job running now to stop', w.job().stop === true && w.job().busy === true, J(w.job()));
    /* Whatever is started after Stop is let through too, up to all twenty, so a download that ignores Stop ends
       rather than waiting for ever, and is seen to have fetched more. */
    let done = false; run.then(() => { done = true; });
    for (let k = 0; k < 200 && !done; k++) { w.held.splice(0).forEach(go => go()); await tick(); }
    ok('the six already fetching finish and are counted; no other is started; then it is not busy and not stopping',
       done && started === 6 && w.fetched.length === 6 && w.job().have === 6 && w.job().busy === false && w.job().stop === false, (done ? '' : 'never ended, ') + started + ' started, ' + w.fetched.length + ' fetched, ' + J(w.job())); }
  { const urls = Array.from({ length: 20 }, (_, k) => 'r' + k);
    const w = make({ urls, hold: true }); const run = M.download(w.env);
    for (let k = 0; k < 20 && w.held.length < 6; k++) await tick();
    /* The page's setter can hand the job a new value while a download runs; the workers answer to the one held now. */
    w.st.job = Object.assign({}, w.job(), { stop: true });
    let done = false; run.then(() => { done = true; });
    for (let k = 0; k < 200 && !done; k++) { w.held.splice(0).forEach(go => go()); await tick(); }
    ok('the workers read the job afresh: one put in its place that asks to stop stops them', done && w.fetched.length === 6 && w.job().busy === false, (done ? '' : 'never ended, ') + w.fetched.length + ' fetched'); }

  head('the figures card: the paint');
  const doc = () => {
    const at = {}; const el = n => (at[n] = { style: {}, textContent: '', disabled: null });
    const kids = { '.off-fill': el('fill'), '.off-val': el('val'), '.off-note': el('note'), '.off-btn': el('btn') };
    const cls = {};
    const card = { classList: { toggle: (c, on) => { cls[c] = on; } }, querySelector: q => kids[q] || null };
    return { d: { getElementById: id => (id === 'offlineCard' ? card : null) }, at, cls };
  };
  const paintWith = job => { const D = doc(); const st = { job: Object.assign({ have: 0, total: 0, bad: 0, busy: false, stop: false, counted: false }, job) };
    M.paintFigures(D.d, { offline: () => st }); return { w: D.at.fill.style.width, v: D.at.val.textContent, n: D.at.note.textContent, b: D.at.btn.textContent, x: D.at.btn.disabled, all: D.cls['all-here'], bad: D.cls['has-trouble'] }; };
  ok('with no card on the page, it does nothing', run(() => M.paintFigures({ getElementById: () => null }, { offline: () => ({ job: {} }) })) === 'undefined');
  ok('before the count: checking, an empty bar, the invitation, and the button to download',
     J(paintWith({})) === J({ w: '0%', v: 'checking…', n: 'Pull every figure down once and the bank works with no network at all.', b: 'Download the rest', x: false, all: false, bad: false }), J(paintWith({})));
  ok('three of eight here: 38%, "3 of 8 figures here"', J(paintWith({ counted: true, have: 3, total: 8 })) === J({ w: '38%', v: '3 of 8 figures here', n: 'Pull every figure down once and the bank works with no network at all.', b: 'Download the rest', x: false, all: false, bad: false }), J(paintWith({ counted: true, have: 3, total: 8 })));
  ok('all eight: the card says so, the bank works offline, and the button says up to date and cannot be tapped',
     J(paintWith({ counted: true, have: 8, total: 8 })) === J({ w: '100%', v: 'all 8 figures on this device', n: 'This device has the whole bank. It works with no network at all.', b: 'Up to date', x: true, all: true, bad: false }), J(paintWith({ counted: true, have: 8, total: 8 })));
  ok('every figure here but not yet counted is still checking, and the button still downloads',
     (p => p.v === 'checking…' && p.all === false && p.b === 'Download the rest' && p.x === false)(paintWith({ counted: false, have: 8, total: 8 })), J(paintWith({ counted: false, have: 8, total: 8 })));
  ok('counted with no figures at all is not "all here"', paintWith({ counted: true, have: 0, total: 0 }).all === false && paintWith({ counted: true, have: 0, total: 0 }).v === '0 of 0 figures here', J(paintWith({ counted: true, have: 0, total: 0 })));
  ok('while running with two bad: Stop, tappable, and the trouble said out loud',
     J(paintWith({ counted: true, have: 4, total: 8, bad: 2, busy: true })) === J({ w: '50%', v: '4 of 8 figures here', n: '2 did not come back as an image — if this is behind a sign-in, open it in a browser tab, sign in again, and retry.', b: 'Stop', x: false, all: false, bad: true }), J(paintWith({ counted: true, have: 4, total: 8, bad: 2, busy: true })));
  ok('figures downloaded but not saved are said out loud, apart from bad replies',
     (p => p.v === '2 of 4 figures here' && /2 downloaded but not saved for offline use/.test(p.n) && p.bad === true)(paintWith({ counted: true, have: 2, total: 4, unsaved: 2 })), J(paintWith({ counted: true, have: 2, total: 4, unsaved: 2 })));
  ok('all here while still running: the button stays Stop and tappable', (p => p.b === 'Stop' && p.x === false && p.all === true)(paintWith({ counted: true, have: 8, total: 8, busy: true })), J(paintWith({ counted: true, have: 8, total: 8, busy: true })));
  { const p = paintWith({ counted: true, have: 8, total: 8, busy: true });
    ok('received images are still being checked until the cache recount finishes',
       /checking/i.test(p.v) && !/whole bank|works with no network/i.test(p.n), J(p)); }
  ok('a card without its parts is left alone, and nothing throws', run(() => M.paintFigures({ getElementById: () => ({ classList: { toggle() {} }, querySelector: () => null }) }, { offline: () => ({ job: { counted: true, have: 1, total: 2 } }) })) === 'undefined');

  head('the figures card: the page\'s lines');
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw);
  const count = text => page.split(text).length - 1;
  const LINES = ['function offlineSurvey(){ return StatsScreen.countFigures(OFFLINE_ENV); }', 'function offlineDownload(){ return StatsScreen.download(OFFLINE_ENV); }',
    'function offlineStop(){ StatsScreen.stop(OFFLINE_ENV); }', 'function offlinePaint(){ StatsScreen.paintFigures(document,OFFLINE_ENV); }',
    'function offlineFigures(){ return StatsScreen.figures(IMGS); }'];
  ok('the page keeps the survey, the download, Stop and the paint as one line each, handing the module OFFLINE_ENV, and the list of figures handing it IMGS',
     LINES.every(l => count(l) === 1) && ['offlineSurvey', 'offlineDownload', 'offlineStop', 'offlinePaint', 'offlineFigures'].every(n => count('function ' + n + '(') === 1), LINES.map(l => count(l)).join(' '));
  const GONE = ['offlineJob.have++', 'async function worker(){', "'checking…'", 'i+=24', 'offlineJob.stop=true', "u.slice(0,5)==='data:'"];
  ok('and their bodies are no longer in the page', GONE.every(t => count(t) === 0), GONE.map(t => count(t)).join(' '));
  const STATE = 'const OFFLINE_STATE={get job(){ return offlineJob; },set job(v){ offlineJob=v; }};';
  const ENV = "const OFFLINE_ENV={offline:()=>OFFLINE_STATE,capable:()=>offlineCapable(),figures:()=>offlineFigures(),isImage:r=>offlineIsImage(r),\n"
    + "  purge:u=>offlinePurge(u),match:u=>StatsScreen.storedFigure(u,OFFLINE_ENV),fetch:(u,o)=>fetch(u,o),paint:()=>offlinePaint(),\n"
    + "  imgs:()=>typeof IMGS!=='undefined'?IMGS:undefined,caches:()=>caches,worker:()=>navigator.serviceWorker&&navigator.serviceWorker.controller};";
  ok('OFFLINE_STATE and OFFLINE_ENV are written once, as here, after offlineJob and before the four lines',
     count(STATE) === 1 && count(ENV) === 1 && page.indexOf('let offlineJob=') < page.indexOf(STATE) && page.indexOf(ENV) < page.indexOf(LINES[0]), count(STATE) + ' ' + count(ENV));
  const at = page.indexOf(STATE);
  const src = at < 0 ? '' : raw.slice(at, page.indexOf('};', page.indexOf('const OFFLINE_ENV=')) + 2).replace(/const /g, 'var ');
  const calls = [];
  const c = { calls }; vm.createContext(c);
  vm.runInContext(`var offlineJob={n:1};
    function offlineCapable(){ calls.push('capable'); return 'C'; } function offlineFigures(){ calls.push('figures'); return 'F'; }
    function offlineIsImage(r){ calls.push('isImage ' + r); return 'I'; } function offlinePurge(u){ calls.push('purge ' + u); return 'P'; }
    function offlinePaint(){ calls.push('paint'); } var caches={ match(u){ calls.push('caches.match ' + u); return 'ANY'; } };
    var StatsScreen={ storedFigure(u,env){ calls.push('stored ' + u + ' ' + (env === OFFLINE_ENV) + ' ' + arguments.length); return 'M'; } };
    var navigator={ serviceWorker: { controller: 'W' } };
    function fetch(u,o){ calls.push('fetch ' + u + ' ' + JSON.stringify(o) + ' ' + arguments.length); return 'N'; }\n` + src, c);
  const E = c.OFFLINE_ENV || {};
  const r = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
  ok('offline() is OFFLINE_STATE, whose job reads offlineJob as it stands and writes it', r(() => E.offline().job.n) === 1
     && (vm.runInContext('offlineJob={n:2}', c), r(() => E.offline().job.n) === 2) && (r(() => { E.offline().job = { n: 3 }; }), vm.runInContext('offlineJob.n', c) === 3), vm.runInContext('JSON.stringify(offlineJob)', c));
  ok('capable, figures, isImage, purge and paint are the page\'s functions of those names, their answers handed back',
     J([r(() => E.capable()), r(() => E.figures()), r(() => E.isImage('r')), r(() => E.purge('u')), r(() => E.paint())]) === J(['C', 'F', 'I', 'P', undefined]) && J(calls) === J(['capable', 'figures', 'isImage r', 'purge u', 'paint']), J(calls));
  calls.length = 0;
  ok('match(u) is the module\'s storedFigure(u, OFFLINE_ENV), never caches.match over the origin, worker() the controlling worker, and fetch(u, o) the browser\'s fetch with both',
     r(() => E.match('a')) === 'M' && r(() => E.worker()) === 'W' && r(() => E.fetch('b', { cache: 'no-store' })) === 'N'
     && J(calls) === J(['stored a true 2', 'fetch b {"cache":"no-store"} 2']), J(calls));

  /* Export and import, over a page this file stands in for: each use written down in order, the state held behind
     getters and setters as BACKUP_STATE holds the page's, and every promise settled by this file. */
  const page2 = (o = {}) => {
    let atImages;
    const marker = o.marker||{};
    const storage={getItem:k=>marker[k]||null,setItem:(k,v)=>{marker[k]=v;},removeItem:k=>{
      if(k==='accsap12.restorePending')delete marker[k];else log.push('undo '+k);
    }};
    const log = [], st = { busy: !!o.busy, pending: 'untouched', ink: { q: [1] }, notes: { q: ['n'] }, refs: [{ body: 'b1' }, { body: 'b2' }], log: [{ q: 'x' }], chats: { c: 1 }, foreign: { old: 1 } };
    const B = {}; for (const k of Object.keys(st)) Object.defineProperty(B, k, { get() { return st[k]; }, set(v) { log.push('set ' + k); st[k] = v; } });
    const S = Object.assign({ screen: 'stats', sinceBackup: 4, flagged: new Set(o.flagged || []) }, o.S || {});
    const made = [];
    const doc = { createElement: tag => { const el = { tag, click: () => { log.push('click ' + tag); if (el.onchange && o.files !== undefined) { el.files = o.files; el.onchange(); } } }; made.push(el); return el; } };
    doc.defaultView = { confirm: message => o.confirm ? o.confirm(message) : true };
    let reader = null;
    const whole = new Set(), wholes = [];
    const env = {
      backup: () => B, state: () => S, progressEnv:()=>({seen:()=>({}),storage:()=>storage}),
      passphrase: (enc, trig) => { log.push('passphrase ' + enc + ' ' + (trig && trig.id)); log.push('busy ' + st.busy); return Promise.resolve('pass' in o ? o.pass : 'secret'); },
      storeReady: () => { log.push('storeReady'); return Promise.resolve('ready' in o ? o.ready : {}); },
      toast: m => log.push('toast ' + m), render: () => log.push('render'), flushLog: () => log.push('flushLog'), flushInk: () => log.push('flushInk'),
      refAssets: () => ({ backup: bodies => { log.push('assets.backup ' + J(bodies)); return o.backupThrows ? Promise.reject(new Error('x')) : Promise.resolve({ assets: { a: 1 }, missing: o.missing || [] }); },
        hasStaged: () => !!o.staged,
        finishRestore: () => { log.push('finishImages'); return Promise.resolve(!o.finishFails); },
        restoreBackup: a => { atImages=marker['accsap12.restorePending']; log.push('assets.restore ' + J(a)); return Promise.resolve('restored' in o ? o.restored : true); } }),
      memory: () => ({ all: () => { log.push('mem.all'); return ['m']; }, replaceAll: m => { log.push('mem.replace ' + J(m)); return 'memW'; } }),
      store: () => ({ replacing: v => { whole.add(v); return v; }, flush: () => { log.push('flush'); return o.flush === 'never' ? new Promise(() => {}) : Promise.resolve('flush' in o ? o.flush : true); } }),
      crypto: () => ({ encrypt: (t, p) => { log.push('encrypt ' + p); return Promise.resolve({ sealed: t.length }); }, isEncrypted: d => !!(d && d.sealed),
        decrypt: (d, p) => { log.push('decrypt ' + p); return o.decrypt === 'reject' ? Promise.reject(new Error('x')) : Promise.resolve(o.decrypt || '{"v":6,"ink":{"z":1}}'); } }),
      load: (k, d) => { log.push('load ' + k); return k === 'accsap12.chat' ? { chat: 1 } : k === 'systole-lab-v1' ? (o.lab === undefined ? null : o.lab) : { raw: 1 }; }, usable: raw => { log.push('usable ' + J(raw)); return { usable: 1, sinceBackup: o.stale?1:S.sinceBackup }; },
      validate: d => { log.push('validate'); if (o.invalid) throw new Error('bad'); return { progress: 1 }; },
      saveInk: () => { log.push('saveInk'); return 'inkW'; }, saveJSON: (k, v) => { log.push('saveJSON ' + k + ' ' + J(v)); if (whole.delete(v)) wholes.push(k); return o.writeFails === k ? false : 'w'; },
      invalidate: () => log.push('invalidate'), applyTheme: () => log.push('applyTheme'), noteKey: () => 'NK', logKey: () => 'LK', schemaKeys: () => ['chStats', 'flagged'],
      wait: () => 15000, now: () => 777, today: () => '2026-11-30',
      later: (f, ms) => { log.push('later ' + ms); if (o.runLater) f(); else env.timers.push(f); },
      blob: (parts, opts) => { log.push('blob ' + J(opts)); return { parts }; },
      url: () => ({ createObjectURL: b => { log.push('url.create'); env.blobs.push(b); return 'blob:1'; }, revokeObjectURL: h => log.push('url.revoke ' + h) }),
      reader: () => { log.push('reader'); reader = { readAsText: f => { log.push('readAsText ' + f.name); } }; return reader; }, timers: [], blobs: [] };
    return { env, B, st, S, log, made, doc, wholes, get atImages(){return atImages;}, reader: () => reader };
  };
  const trig = { id: 'T' };

  head('export');
  {
    const w=page2(),host=require('../src/app/stats.js');
    host.Store={logConflict:()=>true};
    try { await M.exportBackup(false,trig,w.doc,w.env); }
    finally { delete host.Store; }
    ok('the local review log remains exportable without certifying the shared log',
      w.st.pending===null&&w.env.blobs.length===1&&J(JSON.parse(w.env.blobs[0].parts[0]).log)===J(w.st.log));
  }
  { const w = page2({ busy: true }); const got = await M.exportBackup(false, trig, w.doc, w.env);
    ok('while a backup is being written or restored, export does nothing and says it did not', got === false && J(w.log) === J([]) && w.st.busy === true, J(w.log)); }
  { const w = page2(); const got = await M.exportBackup(false, trig, w.doc, w.env);
    const text = w.env.blobs[0] && w.env.blobs[0].parts[0];
    ok('a plain export: storage asked, the log and ink flushed, the notes\' images gathered from every reference\'s body, then written out',
       got === true && J(w.log.slice(0, 5)) === J(['set busy', 'storeReady', 'flushLog', 'flushInk', 'assets.backup ["b1","b2"]']), J(w.log.slice(0, 6)));
    ok('the file holds version 6, the ink, the notes, the images, the references, the log, the conversations, the usable record, the question of the day and what Apex keeps, in that order',
       text === J({ v: 6, ink: { q: [1] }, notes: { q: ['n'] }, assets: { a: 1 }, refs: [{ body: 'b1' }, { body: 'b2' }], log: [{ q: 'x' }], chat: { chat: 1 }, stats: { usable: 1, sinceBackup: 4 }, daily: { raw: 1 }, mem: ['m'] }), text);
    ok('the record comes from storage through the page\'s usableStats()', w.log.includes('load accsap12.v2') && w.log.includes('usable {"raw":1}') && w.log.indexOf('load accsap12.chat') < w.log.indexOf('load accsap12.v2'), '');
    const a = w.made.find(el => el.tag === 'a') || {};
    ok('as JSON, under today\'s name, by a link clicked once, its address let go four seconds later',
       w.log.includes('blob {"type":"application/json"}') && a.href === 'blob:1' && a.download === 'accsap12-annotations-2026-11-30.json' && w.log.filter(l => l === 'click a').length === 1
       && w.log.includes('later 4000') && (w.env.timers.length === 1 && (w.env.timers[0](), w.log[w.log.length - 1] === 'url.revoke blob:1')), J([a.href, a.download]));
    ok('with every image there, the backup waits to be confirmed: when, and the four reviews since the last',
       J(w.st.pending) === J({ at: 777, reviews: 4 }), J(w.st.pending));
    ok('on Progress it draws again, says to confirm the saved file, and is no longer busy',
       w.log.includes('render') && w.log.includes('toast Download requested. After checking the saved file, confirm it in Progress → Your data.') && w.st.busy === false
       && w.log.indexOf('set pending') < w.log.indexOf('render') && w.log.indexOf('render') < w.log.indexOf('toast Download requested. After checking the saved file, confirm it in Progress → Your data.'), J(w.log.slice(-5))); }
  { const LAB = { v: 1, cards: { 'snd:as': { stability: 3 } }, recent: ['snd:as'], days: { '2026-11-30': { n: 2, c: 1 } } }, w = page2({ lab: LAB }); await M.exportBackup(false, trig, w.doc, w.env);
    const out = JSON.parse(w.env.blobs[0].parts[0]);
    ok('and the Practice Lab\'s schedule, last, where it has been used', J(out.lab) === J(LAB) && Object.keys(out).pop() === 'lab', J(out.lab));
    const odd = page2({ lab: 'x' }); await M.exportBackup(false, trig, odd.doc, odd.env);
    ok('but not something else found under its name', !('lab' in JSON.parse(odd.env.blobs[0].parts[0]))); }
  { const brain = page2({ S: { screen: 'home', sinceBackup: undefined } }); await M.exportBackup(false, trig, brain.doc, brain.env);
    const quiz = page2({ S: { screen: 'quiz' } }); await M.exportBackup(false, trig, quiz.doc, quiz.env);
    ok('Home redraws to refresh Progress, a quiz does not, and a missing review tally counts as zero',
       brain.log.includes('render') && !quiz.log.includes('render') && J(brain.st.pending) === J({ at: 777, reviews: 0 }),
       J({ brain: brain.log.slice(-4), quiz: quiz.log.slice(-4) })); }
  { const w = page2({ missing: ['x', 'y'] }); await M.exportBackup(false, trig, w.doc, w.env);
    ok('two images not on this device: nothing waits to be confirmed, and it says which', w.st.pending === null && w.log.includes('toast Backup exported without 2 images your notes cite: they are not on this device.')
       && !w.log.some(l => l.startsWith('toast Download requested')), J(w.log.filter(l => l.startsWith('toast')))); }
  { const w = page2({ missing: ['x'] }); await M.exportBackup(false, trig, w.doc, w.env);
    ok('one image: "image", "it is"', w.log.includes('toast Backup exported without 1 image your notes cite: it is not on this device.'), J(w.log.filter(l => l.startsWith('toast')))); }
  { const w = page2(); await M.exportBackup(true, trig, w.doc, w.env);
    const a = w.made.find(el => el.tag === 'a') || {};
    ok('encrypted: it asks for a new passphrase with the trigger to go back to, already busy, before storage',
       w.log[1] === 'passphrase true T' && w.log[2] === 'busy true' && w.log[3] === 'storeReady', J(w.log.slice(0, 4)));
    ok('and writes the sealed file, sealed with that passphrase, under the encrypted name', w.log.includes('encrypt secret') && w.env.blobs[0] && /^\{"sealed":\d+\}$/.test(w.env.blobs[0].parts[0])
       && a.download === 'systole-encrypted-backup-2026-11-30.json', J([w.env.blobs[0] && w.env.blobs[0].parts[0], a.download])); }
  { const w = page2({ pass: null }); const got = await M.exportBackup(true, trig, w.doc, w.env);
    ok('encrypted and cancelled: nothing written, nothing said, not busy', got === false && !w.log.includes('storeReady') && !w.log.some(l => l.startsWith('toast')) && w.st.busy === false && w.st.pending === 'untouched', J(w.log)); }
  { const w = page2({ ready: null }); const got = await M.exportBackup(false, trig, w.doc, w.env);
    ok('storage not answering: nothing flushed or written, it says so, not busy', got === false && !w.log.includes('flushLog') && w.made.length === 0
       && w.log.includes('toast Storage is not responding, so the backup was not exported. Reload and try again.') && w.st.busy === false, J(w.log)); }
  { const w = page2({ backupThrows: true }); const got = await M.exportBackup(false, trig, w.doc, w.env);
    ok('anything failing on the way: it says the backup could not be exported, nothing waits, not busy',
       got === false && w.log.includes('toast Backup could not be exported.') && w.st.pending === 'untouched' && w.st.busy === false && w.made.length === 0, J(w.log)); }

  { const w=page2({stale:true}); await M.exportBackup(false,trig,w.doc,w.env);
    ok('an emergency export with stale progress cannot be confirmed', w.st.pending===null && w.log.some(l=>l.includes('differs from this session')),J(w.log)); }
  { const w=page2({S:{examDate:'2027-01-01'}}); await M.exportBackup(false,trig,w.doc,w.env);
    ok('an exam date that storage did not keep makes the export stale', w.st.pending===null && w.log.some(l=>l.includes('differs from this session')),J(w.log)); }
  head('import');
  { const w = page2({ busy: true }); M.importBackup(trig, w.doc, w.env);
    ok('while a backup is being written or restored, import offers no file', w.made.length === 0 && J(w.log) === J([]), J(w.log)); }
  { const w = page2({ files: [] }); M.importBackup(trig, w.doc, w.env);
    const inp = w.made[0] || {};
    ok('it offers one file, JSON, and with none chosen reads nothing', w.made.length === 1 && inp.tag === 'input' && inp.type === 'file' && inp.accept === 'application/json' && J(w.log) === J(['click input']), J(w.log)); }
  const load = async (o, text, busyFirst) => {
    const w = page2(Object.assign({ files: [{ name: 'f.json' }] }, o)); M.importBackup(trig, w.doc, w.env);
    const r = w.reader();
    if (r) { r.result = text; if (busyFirst) w.st.busy = true; await r.onload(); }
    return w; };
  { const marker={'accsap12.restorePending':'stats,notes'};
    const w=await load({marker},J({notes:{}}));
    ok('partial retry retains outstanding sections',marker['accsap12.restorePending']==='stats',J(marker));
    await M.exportBackup(false,trig,w.doc,w.env);
    ok('an interrupted restore permits emergency export without confirmation',w.env.blobs.length===1 && !w.st.pending,J(w.log));
    await load({marker},J({stats:{}}));
    ok('a successful retry clears the final section',!marker['accsap12.restorePending'],J(marker)); }
  /* The notes are saved to their own database, so they are put back by saving again what the page held. */
  const refsBack = w => w.log.filter(l => l.startsWith('saveJSON accsap12.ref')).join() === 'saveJSON accsap12.ref [{"body":"r"}],saveJSON accsap12.ref [{"body":"b1"},{"body":"b2"}]';
  const FULL = { v: 6, ink: { k: [2] }, notes: { k: ['m'] }, refs: [{ body: 'r' }], log: [{ q: 'y' }], chat: { t: 1 }, stats: { chStats: {}, flagged: ['f1'], extra: 5, other: 'o' }, mem: ['mm'], assets: { u: 1 } };
  {
    const marker={};
    const w=await load({marker,staged:true,finishFails:true},J(FULL));
    ok('image finalization follows record flush and a failed commit rolls records back',
      w.log.indexOf('finishImages')>w.log.indexOf('flush')&&w.log.includes('undo accsap12.v2')&&refsBack(w)&&
      !!marker['accsap12.restorePending']&&w.S.progress===undefined);
  }
  const interrupted={};
  const firstTry=await load({marker:interrupted,restored:false},J(FULL));
  ok('an interrupted image restore marks recovery before the first image write',
    firstTry.atImages&&firstTry.atImages.includes('images')&&!!interrupted['accsap12.restorePending']);
  const reopened=page2({marker:interrupted});
  await M.exportBackup(false,trig,reopened.doc,reopened.env);
  ok('after restart an image interruption allows emergency export but no certification',
    reopened.env.blobs.length===1&&reopened.st.pending===null);
  await load({marker:interrupted},J({notes:{}}));
  ok('a partial record retry leaves image recovery pending',!!interrupted['accsap12.restorePending']?.includes('images'));
  await load({marker:interrupted},J(FULL));
  ok('the original file clears image recovery only after a successful retry',
    firstTry.atImages&&!interrupted['accsap12.restorePending']);
  for (const encrypted of [false, true]) {
    const marker = { 'accsap12.restorePending': 'notes' };
    const messages = [];
    const w = await load({ marker, decrypt: J({ ...FULL, refs: [{ body: 'private marker' }] }),
      confirm: message => { messages.push(message); return false; } }, J(encrypted ? { sealed: true } : { v: 5, notes: {} }));
    const prompt = messages[0] || '';
    const kind = encrypted ? 'encrypted' : 'plain';
    ok(kind + ' preview lists only supplied sections and counts, including empty replacements',
      messages.length === 1 && !prompt.includes('private marker') &&
      (encrypted ? ['References (1)', 'Study progress', 'Apex memories (1)', 'Ink entries (1)', 'Note entries (1)', 'Review log (1)', 'Chats (1)', 'Images (1)'].every(s => prompt.includes(s))
                 : prompt.includes('Note entries (0)') && !/References|Study progress|Images/.test(prompt)));
    ok(kind + ' cancellation makes no writes, keeps recovery and export state and leaves the screen alone',
      w.st.busy === false && w.st.pending === 'untouched' && marker['accsap12.restorePending'] === 'notes' &&
      w.log.includes('validate') && w.log.includes('storeReady') && !w.log.some(s => /^(assets.restore|flush|save|mem.replace|render|set (?!busy))/.test(s)));
  }
  { const w = await load({}, J(FULL));
    const order = w.log.filter(l => !l.startsWith('set ') && l !== 'reader' && l !== 'readAsText f.json' && l !== 'click input');
    ok('restore checks storage and images first, commits local records before managed writes and publishes after flush',
       J(order.slice(0, 15)) === J(['validate','storeReady','assets.restore {"u":1}','flushInk','flushLog',
         'saveJSON accsap12.v2 {"chStats":{},"flagged":["f1"],"extra":5,"other":"o"}',
         'mem.all','mem.replace ["mm"]','saveJSON accsap12.ref [{"body":"r"}]','saveJSON accsap12.ink {"k":[2]}','saveJSON NK {"k":["m"]}',
         'saveJSON LK [{"q":"y"}]','saveJSON accsap12.chat {"t":1}','flush','later 15000']) &&
         order.indexOf('invalidate')>order.indexOf('flush') && order.indexOf('applyTheme')>order.indexOf('flush'),J(order));
    ok('and each managed section is saved as a whole replacement, not merged with another window\'s', J(w.wholes) === J(['accsap12.ref', 'accsap12.ink', 'NK', 'LK', 'accsap12.chat']), J(w.wholes));
    ok('restore invalidates confirmation of an older export',w.st.pending===null,J(w.log));
    ok('the page\'s ink, notes, references, log and conversations are the backup\'s', J(w.st.ink) === J(FULL.ink) && J(w.st.notes) === J(FULL.notes) && J(w.st.refs) === J(FULL.refs) && J(w.st.log) === J(FULL.log) && J(w.st.chats) === J(FULL.chat), '');
    ok('the record\'s progress goes into the state, and what the schema does not know is kept aside, the old set replaced', w.S.progress === 1 && J(w.st.foreign) === J({ extra: 5, other: 'o' }), J(w.st.foreign));
    ok('it says the annotations are restored, draws again, and is no longer busy', J(w.log.slice(-3)) === J(['toast Annotations restored.', 'render', 'set busy']) && w.st.busy === false, J(w.log.slice(-3))); }
  { const w = await load({}, J(Object.assign({}, FULL, { daily: { day: '2026-11-30', id: 'q1', picked: 1, last: '2026-11-30', streak: 2 } })));
    ok('a backup that holds the question of the day writes it back', w.log.includes('saveJSON accsap12.dailyq {"day":"2026-11-30","id":"q1","picked":1,"last":"2026-11-30","streak":2}'), J(w.log.filter(l => l.includes('dailyq')))); }
  { const LAB = { v: 1, cards: { 'snd:as': { stability: 3 }, 'ecg:af': { stability: 2 } }, recent: [], days: {} }, said = [], confirm = m => { said.push(m); return true; };
    const w = await load({ confirm }, J(Object.assign({}, FULL, { lab: LAB }))), old = await load({ confirm }, J(FULL)), only = await load({ confirm }, J({ v: 5, lab: LAB }));
    ok('a backup that holds the Practice Lab\'s schedule writes it back, and says beforehand that it will', [w, only].every(x => x.log.includes('saveJSON systole-lab-v1 ' + J(LAB))) && said[0].includes('Practice Lab items (2)') && said[2].includes('Practice Lab items (2)'), said[2]);
    ok('one made before it was in a backup leaves the device\'s as it is, and does not speak of it', !old.log.some(l => /systole-lab/.test(l)) && !/Practice Lab/.test(said[1]), J(old.log.filter(l => /lab/.test(l))));
    const back = await load({ marker: {}, staged: true, finishFails: true }, J(Object.assign({}, FULL, { lab: LAB })));
    ok('and a restore that fails after it puts back what was there', back.log.includes('undo systole-lab-v1'), J(back.log.filter(l => /lab/.test(l)))); }
  { const w = await load({}, J(FULL));
    ok('a file chosen is read as text, and a reader that fails says so', w.log.includes('reader') && w.log.includes('readAsText f.json') && (w.reader().onerror(), w.log[w.log.length - 1] === 'toast That file could not be read.'), J(w.log.slice(0, 4))); }
  { const w = await load({}, J(FULL), true);
    ok('a file that arrives while another restore runs is left alone', !w.log.includes('validate') && w.st.busy === true, J(w.log)); }
  { const card = { due: '2026-12-29', v: 1 }, S = { hearts: { as: card } }, w = await load({ S }, J({ stats: { chStats: {} } })), own = await load({ S }, J({ stats: { chStats: {}, hearts: {} } }));
    ok('a record made before Echo Studio\'s hearts were scheduled is written with this device\'s, and one that has its own list, even an empty one, replaces them', w.log.includes('saveJSON accsap12.v2 ' + J({ chStats: {}, hearts: { as: card } })) && own.log.includes('saveJSON accsap12.v2 {"chStats":{},"hearts":{}}'), J([w, own].map(x => x.log.filter(l => l.includes('v2'))))); }
  { const w = await load({ flagged: ['a', 'b'] }, J({ stats: { chStats: {} } }));
    ok('a record with no flagged list keeps the flags made since', w.log.includes('saveJSON accsap12.v2 {"chStats":{},"flagged":["a","b"]}'), J(w.log.filter(l => l.includes('v2')))); }
  { const w = await load({ flagged: ['a', 'b'] }, J({ stats: { chStats: {}, flagged: ['f1'] } }));
    ok('a record with its own flagged list is kept as it is, even with flags made since', w.log.includes('saveJSON accsap12.v2 {"chStats":{},"flagged":["f1"]}'), J(w.log.filter(l => l.includes('v2')))); }
  { const w = await load({}, J({ stats: { chStats: {} } }));
    ok('with no flags made, the record is kept as it is', w.log.includes('saveJSON accsap12.v2 {"chStats":{}}'), J(w.log.filter(l => l.includes('v2')))); }
  { const w = await load({}, J({ log: { not: 'a list' }, assets: null }));
    ok('a log that is not a list is not written, and with no images nothing is restored', !w.log.some(l => l.startsWith('saveJSON LK')) && !w.log.some(l => l.startsWith('assets.restore')) && w.log.includes('toast Annotations restored.'), J(w.log)); }
  for(const opts of [{writeFails:'NK'},{flush:false},{flush:'never',runLater:true},{writeFails:'accsap12.v2'}]){
    const w=await load(opts,J(FULL));
    ok('failed restore retains the previous page and rolls back references '+J(opts),
       (opts.writeFails==='accsap12.v2'?!w.log.some(l=>l.startsWith('saveJSON accsap12.ref')):refsBack(w)) && w.st.notes.q[0]==='n' && w.st.refs[0].body==='b1' &&
       w.S.progress===undefined && w.log.some(l=>l.includes('storage did not confirm')) &&
       (!opts.runLater||w.log.includes('later 15000')),J(w.log));
  }
  { const w=await load({restored:false},J(FULL));
    ok('unconfirmed images stop the restore before record writes', !w.log.some(l=>l.startsWith('saveJSON')) &&
      w.log.some(l=>l.includes('Images could not be saved')),J(w.log)); }
  { const w = await load({}, 'not json');
    ok('a file that is not JSON: it could not be read, nothing written, not busy', w.log.includes('toast That file could not be read.') && !w.log.includes('validate') && w.st.busy === false, J(w.log)); }
  { const w = await load({ invalid: true }, J(FULL));
    ok('a backup the page\'s check refuses: it could not be read, storage not asked, nothing written', w.log.includes('toast That file could not be read.') && !w.log.includes('storeReady') && !w.log.some(l => /^set (ink|notes|refs|log|chats|foreign)/.test(l)), J(w.log)); }
  { const w = await load({ ready: null }, J(FULL));
    ok('storage not answering: it says nothing was restored, and nothing was', w.log.includes('toast Storage is not responding, so nothing was restored. Reload and try again.') && !w.log.some(l => l.startsWith('saveJSON') || l.startsWith('assets.restore')) && w.st.busy === false, J(w.log)); }
  { const w = await load({}, J({ sealed: 1 }));
    ok('an encrypted file: it asks for the passphrase with the trigger, decrypts with it, and restores what was inside',
       w.log.includes('passphrase false T') && w.log.includes('decrypt secret') && J(w.st.ink) === J({ z: 1 }) && w.log.includes('toast Annotations restored.'), J(w.log)); }
  { const w = await load({ pass: null }, J({ sealed: 1 }));
    ok('cancelled: nothing decrypted, nothing said, not busy', !w.log.some(l => l.startsWith('decrypt') || l.startsWith('toast')) && w.st.busy === false, J(w.log)); }
  { const w = await load({ decrypt: 'reject' }, J({ sealed: 1 }));
    ok('a wrong passphrase: it says so and that nothing changed, and nothing did', w.log.includes('toast Wrong passphrase or damaged encrypted backup. Your data is unchanged.') && !w.log.includes('validate') && w.st.busy === false, J(w.log)); }
  { const w = await load({ decrypt: '{"ink":{"z":1}}' }, J({ sealed: 1 }));
    ok('a sealed file whose inside has no version: it could not be read, nothing written', w.log.includes('toast That file could not be read.') && !w.log.includes('validate') && J(w.st.ink) === J({ q: [1] }), J(w.log)); }

  head('export and import: the page\'s lines');
  {
    const LINES2 = ['function exportMarkup(encrypted=false,trigger=document.activeElement){ return StatsScreen.exportBackup(encrypted,trigger,document,BACKUP_ENV); }',
      'function importMarkup(trigger=document.activeElement){ StatsScreen.importBackup(trigger,document,BACKUP_ENV); }'];
    ok('the page keeps exportMarkup() and importMarkup() as one line each, their defaults as they were, handing the module BACKUP_ENV',
       LINES2.every(l => count(l) === 1) && count('function exportMarkup(') === 1 && count('function importMarkup(') === 1, LINES2.map(l => count(l)).join(' '));
    const GONE2 = ['accsap12-annotations-', 'Annotations restored', 'Backup could not be exported', 'RefAssets.backup(', 'restoreBackup('];
    ok('and their bodies are no longer in the page', GONE2.every(t => count(t) === 0), GONE2.map(t => count(t)).join(' '));
    const MOVED = ['function requestBackupPassphrase(encrypt,trigger){ return StatsScreen.passphrase(encrypt,trigger,BACKUP_ENV); }',
      'function validateAnnotationBackup(d){ return StatsScreen.validate(d,BACKUP_ENV); }'];
    ok('the passphrase dialog and the backup\'s check are one line each into the module (E1, part 7e), handing it BACKUP_ENV, declared once',
       MOVED.every(l => count(l) === 1) && count('function requestBackupPassphrase(') === 1 && count('function validateAnnotationBackup(') === 1, MOVED.map(l => count(l)).join(' '));
    const GONE3 = ['Encrypted backups need Web Crypto', "'Unsafe backup key.'", "'Missing backup images.'", 'backupPassphraseTitle'];
    ok('and their words are no longer in the page', GONE3.every(t => count(t) === 0), GONE3.map(t => count(t)).join(' '));
    const a = page.indexOf('const BACKUP_STATE={'), b = page.indexOf('const BACKUP_ENV={');
    const src2 = a < 0 || b < 0 ? '' : raw.slice(a, page.indexOf('};', b) + 2).replace(/const /g, 'var ');
    const calls2 = [];
    const c2 = { calls2 }; vm.createContext(c2);
    const names = ['requestBackupPassphrase', 'storeReadyOrNull', 'toast', 'render', 'flushLog', 'flushInk', 'loadJSON', 'usableStats', 'validateAnnotationBackup', 'saveInkNow', 'saveJSON', 'invalidateIndex', 'applyTheme', 'todayISO', 'setTimeout', 'setInert', 'progressFromBackup'];
    vm.runInContext(names.map(n => `function ${n}(){ calls2.push('${n} ' + JSON.stringify([].slice.call(arguments))); return '${n}'; }`).join('\n')
      + `\nvar backupBusy=false, backupRestoring=false, pendingBackupSave=null, INK='I', NOTES='N', REF='R', LOG='L', CHATS='C', FOREIGN='F', S={s:1}, RefAssets='RA', Memory='ME', Store='ST', BackupCrypto='BC',
        NOTE_KEY='NK', LOG_KEY='LK', SCHEMA_KEYS=['k'], STORE_WAIT_MS=15000, URL='U', document='DOC', NoteReviews='NR', FSRS='FS'; function Blob(p,o){ this.p=p; this.o=o; } function FileReader(){ this.fr=1; } var Date={ now:()=>99 };\n` + src2, c2);
    const E = c2.BACKUP_ENV || {}, BS = c2.BACKUP_STATE || {};
    const r = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
    const v = n => vm.runInContext(n, c2);
    ok('BACKUP_STATE reads and writes the page\'s eight names', r(() => [BS.busy, BS.ink, BS.notes, BS.refs, BS.log, BS.foreign].join()) === 'false,I,N,R,L,F'
       && (vm.runInContext('backupBusy=true', c2), r(() => BS.busy) === true) && (vm.runInContext('backupBusy=false', c2), r(() => BS.busy) === false)
       && r(() => { BS.busy = true; BS.pending = 'P'; BS.ink = 'i'; BS.notes = 'n'; BS.refs = 'r'; BS.log = 'l'; BS.chats = 'c'; BS.foreign = 'f'; return 'ok'; }) === 'ok'
       && [v('backupBusy'), v('pendingBackupSave'), v('INK'), v('NOTES'), v('REF'), v('LOG'), v('CHATS'), v('FOREIGN')].join() === 'true,P,i,n,r,l,c,f',
       [v('backupBusy'), v('pendingBackupSave'), v('INK'), v('NOTES'), v('REF'), v('LOG'), v('CHATS'), v('FOREIGN')].join());
    ok('and it holds backupRestoring, so save() can see a restore in flight',
       r(() => BS.restoring) === false && (vm.runInContext('backupRestoring=true', c2), r(() => BS.restoring) === true)
       && (r(() => { BS.restoring = false; return v('backupRestoring'); }) === false),
       String(r(() => BS.restoring)));
    const restoreSrc = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'stats.js'), 'utf8'));
    const restoreFn = (() => { const a = restoreSrc.indexOf('async function restoreRecords('); return a < 0 ? '' : restoreSrc.slice(a, restoreSrc.indexOf('\nfunction restorePreview', a)); })();
    ok('restoreRecords holds backupRestoring from the first write until S has been replaced, including an early return',
       /B\.restoring=true;/.test(restoreFn) && /finally\{\s*B\.restoring=false;\s*\}/.test(restoreFn) && restoreFn.indexOf('B.restoring=true') < restoreFn.indexOf("local('accsap12.v2'"),
       restoreFn ? restoreFn.slice(0, 80) : 'no restoreRecords');
    ok('and the getters read what the page holds now', (vm.runInContext("INK='I2'; REF='R2'", c2), r(() => BS.ink + BS.refs)) === 'I2R2', r(() => BS.ink + BS.refs));
    const call = (k, ...args) => r(() => E[k](...args));
    const got = [call('passphrase', false, 'T'), call('storeReady'), call('toast', 'm'), call('render'), call('flushLog'), call('flushInk'), call('load', 'k', 'd'), call('usable', 'raw'),
      call('validate', 'd'), call('saveInk'), call('saveJSON', 'k', 'v'), call('invalidate'), call('applyTheme'), call('today'), call('later', 'f', 4000)];
    ok('fifteen of its names are the page\'s functions of those names, each handed what it was given and handing back its answer',
       J(got) === J(names.slice(0, 14).concat('setTimeout')) && J(calls2) === J(['requestBackupPassphrase [false,"T"]', 'storeReadyOrNull []', 'toast ["m"]', 'render []', 'flushLog []', 'flushInk []', 'loadJSON ["k","d"]',
         'usableStats ["raw"]', 'validateAnnotationBackup ["d"]', 'saveInkNow []', 'saveJSON ["k","v"]', 'invalidateIndex []', 'applyTheme []', 'todayISO []', 'setTimeout ["f",4000]']), J(calls2));
    ok('the rest are the page\'s objects and constants, and Date.now(), a Blob, the URL and a fresh FileReader',
       J([call('backup') === BS, call('state'), call('refAssets'), call('memory'), call('store'), call('crypto'), call('noteKey'), call('logKey'), call('schemaKeys'), call('wait'), call('now'), call('url')])
         === J([true, { s: 1 }, 'RA', 'ME', 'ST', 'BC', 'NK', 'LK', ['k'], 15000, 99, 'U'])
       && J(r(() => E.blob(['x'], { type: 't' }))) === J({ p: ['x'], o: { type: 't' } }) && r(() => E.reader().fr) === 1 && r(() => E.reader() !== E.reader()), '');
    calls2.length = 0;
    const more = [call('doc'), call('noteReviews'), call('fsrs'), call('inert', 'EL', true), call('fromBackup', 'ST')];
    ok('and what the dialog and the check moved with (E1, part 7e): the document, NoteReviews and FSRS as they are, and setInert and progressFromBackup handed what they were given',
       J(more) === J(['DOC', 'NR', 'FS', 'setInert', 'progressFromBackup']) && J(calls2) === J(['setInert ["EL",true]', 'progressFromBackup ["ST"]']), J(more) + ' ' + J(calls2));
  }

  head('moved from the page in E1, part 7e: the backup\'s check, the device asked to keep the data, and the figures card\'s two helpers');
  {
    const r = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
    const seen = [];
    const venv = { noteReviews: () => ({ valid: s => s === undefined || s === 'ok' }), fsrs: () => 'FSRS', refAssets: () => ({ validateBackup: a => seen.push('assets ' + J(a)) }),
      fromBackup: st => ({ from: st }) };
    const V = d => r(() => M.validate(d, venv));
    ok('the check refuses what is not a backup: no record, a version outside 1 to 6, a key that would reach a prototype',
       [V(null), V([]), V({ v: 0 }), V({ v: 7 }), V({ v: 2.5 }), V(JSON.parse('{"ink":{"__proto__":{"x":1}}}'))].join(' | ')
         === ['THREW Invalid backup.', 'THREW Invalid backup.', 'THREW Invalid backup.', 'THREW Invalid backup.', 'THREW Invalid backup.', 'THREW Unsafe backup key.'].join(' | '),
       [V(null), V({ v: 7 }), V(JSON.parse('{"a":{"constructor":1}}'))].join(' | '));
    ok('a part of the wrong shape is named: ink, notes, chat and stats are records, refs, log and mem are lists',
       [V({ ink: [] }), V({ stats: 'x' }), V({ refs: {} }), V({ mem: 'x' })].join(' | ') === 'THREW Invalid ink | THREW Invalid stats | THREW Invalid refs | THREW Invalid mem',
       [V({ ink: [] }), V({ refs: {} })].join(' | '));
    ok('a Practice Lab record of another shape is refused, and one whole or in part is taken',
       ['x', [], { cards: [] }, { days: 'x' }, { recent: {} }].every(lab => V({ lab }) === 'THREW Invalid Practice Lab record.') && [null, {}, { v: 1, cards: {}, recent: [], days: {} }].every(lab => V({ lab }) === null), V({ lab: { cards: [] } }));
    ok('a note with no body, or a schedule NoteReviews does not take, is not a reference',
       V({ refs: [{ body: 1 }] }) === 'THREW Invalid reference.' && V({ refs: [{ body: 'b', recallSchedule: 'bad' }] }) === 'THREW Invalid reference.' && V({ refs: [{ body: 'b', recallSchedule: 'ok' }] }) === null,
       V({ refs: [{ body: 'b', recallSchedule: 'bad' }] }));
    ok('a version 6 backup must carry its images, and images given are handed to RefAssets to check',
       V({ v: 6 }) === 'THREW Missing backup images.' && (seen.length = 0, V({ v: 6, assets: { a: 1 } })) === null && J(seen) === J(['assets {"a":1}']), J(seen));
    ok('it hands back the progress the backup holds, read through the page\'s progressFromBackup, or null', J(V({ stats: { s: 1 } })) === J({ from: { s: 1 } }) && V({ v: 5 }) === null, J(V({ stats: { s: 1 } })));

    const cenv = over => Object.assign({ imgs: () => ({}) }, over);
    const cap = (win, env) => r(() => { const was = global.window, wc = global.caches; global.window = win; if ('caches' in win) global.caches = win.caches; else delete global.caches;
      try { return M.capable(cenv(env)); } finally { global.window = was; if (wc === undefined) delete global.caches; else global.caches = wc; } });
    ok('the figures card is offered only in the split build, with a cache and the bank\'s figures',
       cap({ SPLIT_BUILD: true, caches: {} }) === true && cap({ SPLIT_BUILD: 'yes', caches: {} }) === false && cap({ SPLIT_BUILD: true }) === false && cap({ SPLIT_BUILD: true, caches: {} }, { imgs: () => undefined }) === false,
       [cap({ SPLIT_BUILD: true, caches: {} }), cap({ SPLIT_BUILD: true }), cap({ SPLIT_BUILD: true, caches: {} }, { imgs: () => undefined })].join());

    const deleted = [];
    const cachesStub = { keys: async () => ['a', 'b'], open: async n => ({ delete: async u => deleted.push(n + ' ' + u) }) };
    await M.purge('fig.png', { caches: () => cachesStub });
    const threw = await M.purge('x', { caches: () => ({ keys: async () => { throw new Error('no'); } }) }).then(() => 'settled', e => 'rejected ' + e.message);
    ok('what is not a figure is hunted out of every cache this origin has, and a cache that throws is no error', J(deleted) === J(['a fig.png', 'b fig.png']) && threw === 'settled', J(deleted) + ' ' + threw);

    const run = async (screen, homePage, granted, nav) => {
      const log = []; const env = { nav: () => nav || { storage: { persist: async () => granted } }, persisted: null, S: () => ({ screen }), homePage: () => homePage, render: () => log.push('render') };
      M.persist(env); await new Promise(res => setImmediate(res)); return [env.persisted, log.length];
    };
    const runs = [await run('stats', 0, true), await run('home', 1, false), await run('home', 0, true), await run('quiz', 1, true), await run('stats', 0, true, {})];
    ok('the device is asked to keep the data; the answer is the page\'s PERSISTED, and only the Progress screen or Home\'s second page is drawn again; no storage.persist, nothing asked',
       J(runs) === J([[true, 1], [false, 1], [true, 0], [true, 0], [null, 0]]), J(runs));
    const toasts = [];
    const none = r(() => M.passphrase(true, null, { crypto: () => ({ available: () => false }), toast: m => toasts.push(m) }));
    ok('without Web Crypto the dialog is not drawn: it says why and hands back null', none === null && J(toasts) === J(['Encrypted backups need Web Crypto. Open Systole from its HTTPS address.']), J(toasts));
  }
})().catch(err => { failed++; console.log('  FAIL  the figures card\'s checks ran to the end  → THREW ' + err.message); });

/* A promise nothing settles lets Node exit with nothing printed and status 0. The tally is printed only once the
   figures card's checks end, so an exit before it is a failure, said so. */
let tallied = false;
process.on('exit', code => { if (!tallied) { console.log('  FAIL  the figures card\'s checks ended  → the suite exited before its tally'); process.exitCode = 1; } });
figures.then(() => {
tallied = true;
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
});
