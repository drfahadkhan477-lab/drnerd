#!/usr/bin/env node
/*
 * An option ruled out before answering — src/app/strikeout.js, in the quiz and in a mock block.
 *
 *   node tests/verify-strikeout-pure.js
 *
 * Pure Node: the module is run on stand-in options and events with a clock of its own, and the two screens are drawn with
 * it beside them. A real finger, and the click a release sends, are verify-quiznav's.
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { blankComments } = require('./_source.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => { cond ? passed++ : failed++; console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : '')); };
const head = t => console.log('\n── ' + t + ' ──');
const J = JSON.stringify;

/* A page of options: a clock moved by hand, the listeners the module puts on the document, and what it is told. */
function world(screen, extra) {
  const c = { console, now: 1000, timers: [], WeakMap, Math, Number, Infinity };
  c.setTimeout = (f, ms) => { c.timers.push({ f, at: c.now + ms, id: c.timers.length + 1 }); return c.timers.length; };
  c.clearTimeout = id => { const t = c.timers[id - 1]; if (t) t.f = null; };
  c.Date = { now: () => c.now }; c.window = c; vm.createContext(c);
  vm.runInContext(read('src/app/strikeout.js'), c);
  const S = Object.assign(screen === 'mock' ? { screen, mock: { i: 0, sel: {} } } : { screen, qIdx: 0, answers: {}, answered: false }, extra);
  const said = { textContent: '' }, toasts = [], on = {};
  const opts = [0, 1, 2, 3].map(i => { const cls = new Set(['opt']); let note = null;
    const b = { disabled: false, isConnected: true, dataset: screen === 'mock' ? { mi: String(i) } : { idx: String(i) }, cls, classList: { toggle: (k, v) => (v ? cls.add(k) : cls.delete(k)) },
      querySelector: q => (q === '.opt-letter' ? { textContent: 'ABCD'[i], insertAdjacentHTML: (w, h) => { note = h; } } : q === '.opt-out' ? (note ? { remove: () => { note = null; } } : null) : null),
      note: () => note };
    b.closest = q => (q === '.opts .opt' ? b : null); return b; });
  const doc = { addEventListener: (t, f, cap) => { (on[t] = on[t] || []).push([f, cap]); }, getElementById: id => (id === 'srLive' ? said : null),
    querySelector: q => { const m = /data-idx="(\d)"\], \.opts \.opt\[data-mi="(\d)"/.exec(q); return m ? opts[+m[1]] || null : null; } };
  const env = { S: () => S, toast: m => toasts.push(m) };
  const X = c.StrikeOut; X.install(doc, env);
  const fire = (type, target, over) => { const ev = Object.assign({ target, isPrimary: true, button: 0, clientX: 10, clientY: 10, stopped: false, prevented: false, stopPropagation() { ev.stopped = true; }, preventDefault() { ev.prevented = true; } }, over);
    (on[type] || []).forEach(l => l[0](ev)); return ev; };
  const wait = ms => { c.now += ms; c.timers.forEach(t => { if (t.f && t.at <= c.now) { const f = t.f; t.f = null; f(); } }); };
  const out = () => [0, 1, 2, 3].filter(i => X.has(S, i)).join('');
  return { X, S, doc, env, opts, on, said, toasts, fire, wait, out };
}
const hold = (w, b, ms) => { w.fire('pointerdown', b); w.wait(ms); w.fire('pointerup', b); w.wait(10); return w.fire('click', b); };

head('held, an option is ruled out; tapped, it is answered as before');
{
  const w = world('quiz'), click = hold(w, w.opts[1], 600);
  ok('held, the option is ruled out: struck through, and said to be', w.out() === '1' && w.opts[1].cls.has('struck') && /class="sr-only opt-out">Ruled out: </.test(w.opts[1].note() || '') && w.said.textContent === 'Option B ruled out', J([w.out(), w.said.textContent]));
  ok('and the click its release sends never reaches the answer', click.stopped && click.prevented);
  const t = world('quiz'), tap = hold(t, t.opts[2], 120);
  ok('a tap is left alone, to answer', !tap.stopped && !tap.prevented && t.out() === '');
  const m = world('quiz'); m.fire('pointerdown', m.opts[0]); m.fire('pointermove', m.opts[0], { clientY: 40 }); m.wait(600);
  const s = world('quiz'); s.fire('pointerdown', s.opts[0]); s.fire('pointermove', s.opts[0], { clientY: 14 }); s.wait(600);
  const c = world('quiz'); c.fire('pointerdown', c.opts[0]); c.fire('pointercancel', c.opts[0]); c.wait(600);
  ok('a finger that moves is a scroll, and one the browser took is too; a tremble is still a hold', J([m.out(), c.out(), s.out()]) === J(['', '', '0']), J([m.out(), c.out(), s.out()]));
  const r = world('quiz'); r.fire('pointerdown', r.opts[0], { button: 2 }); r.wait(600); r.fire('pointerdown', r.opts[0], { isPrimary: false }); r.wait(600);
  ok('nor does a right button or a second finger hold', r.out() === '');
  const late = world('quiz'); late.fire('pointerdown', late.opts[0]); late.wait(600); late.fire('pointerup', late.opts[0]); late.wait(900);
  ok('where no click follows the release, a later press is not lost to it: it puts the option back', late.fire('click', late.opts[0]).stopped && late.out() === '');
}

head('ruled out, it cannot be the answer by a slip');
{
  const w = world('quiz'); hold(w, w.opts[1], 600);
  const tap = hold(w, w.opts[1], 100);
  ok('a tap on it puts it back and does not answer', tap.stopped && w.out() === '' && !w.opts[1].cls.has('struck') && w.opts[1].note() === null && w.said.textContent === 'Option B put back', w.said.textContent);
  ok('and the next tap answers', !hold(w, w.opts[1], 100).stopped);
  hold(w, w.opts[3], 600); w.S.answered = true;
  ok('once answered the mark stays and cannot be changed', !hold(w, w.opts[3], 600).stopped && w.out() === '3');
}

head('the keys');
{
  const w = world('quiz'), k = (i, over) => w.X.key(w.doc, w.S, Object.assign({ shiftKey: false, repeat: false }, over), i, w.env);
  const first = k(2); const struck = k(2, { shiftKey: true }), was = w.out(); k(2, { shiftKey: true, repeat: true });
  ok('a letter alone is the quiz\'s; with Shift it rules out, once however long it is held', first === false && struck === true && was === '2' && w.out() === '2', J([first, struck, was, w.out()]));
  ok('the letter of an option ruled out puts it back, and does not answer', k(2) === true && w.out() === '');
  ok('nor does it answer when it is held on after that', k(2, { repeat: true }) === true && w.out() === '' && k(2) === false);
}

head('how long it lasts');
{
  const w = world('quiz'); hold(w, w.opts[0], 600);
  w.S.qIdx = 4; const other = w.out(); w.S.qIdx = 0; const back = w.out(); w.S.answers = {}; const fresh = w.out();
  ok('it belongs to one question of the session: another has none, coming back finds it, a new session does not', J([other, back, fresh]) === J(['', '0', '']), J([other, back, fresh]));
  ok('nothing of it is written into the state, which is what is saved', !/struck|ruled|out/.test(J(world('quiz').S)) && J(w.S) === J({ screen: 'quiz', qIdx: 0, answers: {}, answered: false }), J(w.S));
  const n = world('quiz'), h = [n.X.hint(n.S)]; n.S.qIdx = 1; h.push(n.X.hint(n.S)); n.S.qIdx = 0; hold(n, n.opts[0], 600); h.push(n.X.hint(n.S));
  ok('how to do it is said on the first question, and not once it has been done', J(h) === J([true, false, false]), J(h));
}

head('in a mock block');
{
  const w = world('mock'); hold(w, w.opts[1], 600);
  ok('held, an option is ruled out there too', w.out() === '1' && w.opts[1].cls.has('struck'));
  w.S.mock.sel[0] = 2; hold(w, w.opts[2], 600);
  ok('but not the answer chosen, and it says how', w.out() === '1' && w.toasts.length === 1 && /That is your answer/.test(w.toasts[0]), J(w.toasts));
}

head('the two screens draw it');
{
  const SO = world('quiz').X, quiz = vm.createContext({ console }), kitE = s => String(s);
  quiz.window = quiz; quiz.StrikeOut = SO; vm.runInContext(read('src/app/quiz.js') + '\n' + read('src/app/mock.js'), quiz);
  const q = { id: 'q', ch: 'C', n: 1, s: 'stem', ex: '', ci: 1, o: ['A', 'B', 'C'].map(l => ({ l, t: 'text ' + l })) };
  const S = { screen: 'quiz', questions: [q, q], qIdx: 0, selected: null, answered: false, answers: {}, flagged: new Set(), missed: new Set(), srs: {}, mode: 'all' };
  const kit = { BANK: { name: 'B' }, RATINGS: [], IMGS: {}, Calib: { BANDS: [], REASONS: [] }, commentary: kitE, hasPeers: () => false, hasMarkup: () => false, fmtInterval: kitE, fsrsPreview: () => ({}), chIcon: () => '', e: kitE, icon: () => '', window: { innerWidth: 1024 } };
  const draw = () => { try { return quiz.QuizScreen.screenHtml(S, [], kit); } catch (err) { return 'THREW ' + err.message; } };
  const button = (h, i) => (new RegExp('<button class="([^"]*)"[^>]*data-(?:idx|mi)="' + i + '"[\\s\\S]*?</button>').exec(h) || ['', '']);
  const plain = draw();
  const doc = { querySelector: () => ({ disabled: false, dataset: {}, classList: { toggle() {} }, querySelector: () => null }), getElementById: () => null }, env = { toast() {} };
  ok('with none ruled out the options are as they were, and the way is said, to a finger and to a keyboard', !plain.startsWith('THREW') && !/struck|opt-out/.test(plain) && plain.includes('<div class="kb-hint kb-touch">Hold an option to rule it out</div>') && plain.includes('<kbd>Shift</kbd> and a letter'), plain.slice(0, 80));
  SO.toggle(doc, S, 1, env); SO.toggle(doc, S, 2, env);
  const h = draw();
  ok('one ruled out is drawn so when the question is drawn again, and said before its words', /struck/.test(button(h, 1)[1]) && /struck/.test(button(h, 2)[1]) && !/struck/.test(button(h, 0)[1]) && /Ruled out: <\/span>[\s\S]*text B/.test(button(h, 1)[0]), button(h, 1)[1]);
  S.answered = true; S.selected = 0;
  const a = draw();
  ok('answered wrong, the right option says it had been ruled out, and only that one', /Correct · You had ruled this out/.test(button(a, 1)[0]) && a.split('You had ruled this out').length === 2, (/opt-verdict">([^<]*)/.exec(button(a, 1)[0]) || [])[1]);
  const M = { screen: 'mock', mock: { i: 0, ids: ['q'], sel: {}, flag: {} }, mockView: 'q' };
  SO.toggle(doc, M, 0, env);
  const mkit = { MockExam: { states: () => ({ n: 1, answered: 0, flagged: 0, cells: [] }), pace: () => null, urgency: () => '' }, IMGS: {}, mockQ: () => q, mockClockText: () => '', mockPaceText: () => '', mockCellLabel: () => '', e: kitE, icon: () => '', window: { innerWidth: 1024 } };
  const m = (() => { try { return quiz.MockScreen.screenHtml(M, mkit); } catch (err) { return 'THREW ' + err.message; } })();
  ok('and a block draws its own', /struck/.test(button(m, 0)[1]) && !/struck/.test(button(m, 1)[1]) && /Ruled out: /.test(button(m, 0)[0]), m.slice(0, 80));
}

head('the page');
{
  const page = blankComments(read('app/systole.html')), one = t => page.split(t).length === 2;
  ok('the module is slotted once, installed once over the page\'s state and toast, and both sets of keys ask it first',
     one('@@SLOT[src:src/app/strikeout.js]@@') && one('const STRIKE_ENV={S:()=>S,toast:m=>toast(m)};') && one('StrikeOut.install(document,STRIKE_ENV);') && one('function strike(ev,i){ return StrikeOut.key(document,S,ev,i,STRIKE_ENV); }')
     && page.split('strike:(ev,i)=>strike(ev,i)').length === 3);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
