#!/usr/bin/env node
/**
 * The pen's tool rail and the sticky notes, src/ui/rail.js, over a rail, a card and notes written here (roadmap E1).
 *
 *   node tests/verify-rail-pure.js
 *
 * The rail put away is one pencil button, marked when the question has ink, and is not redrawn while it would draw the same
 * (a new button runs its entrance, and the pencil popped on every answer). Out, it has its buttons in order, the tool in
 * hand and Auto marked, the tool's colours and the three sizes, and a badge once the Pencil has been seen; a colour takes the
 * pen up in that colour, and a size is kept. Each button does what it says: put away and back, Auto kept, a second tap on
 * the pen in hand puts it down, the eraser, a note, undo takes the last stroke from the question's most-marked host and
 * nothing of another question's, and clear asks first and clears only this question. A tool keeps the colour it last had.
 * A note sits where it was put, keeps what is typed, is deleted with its x, and is dragged by its head within its card and
 * kept where it is dropped, but a press on its x is not a drag. A new note goes on the current question's card, in the next
 * colour, focused. A tool's palette is the highlighter's for the highlighter and the pen's for every other tool. And the page
 * keeps all six names as one line each, beside an env with every part the module asks for.
 */
'use strict';
process.on('uncaughtException', e => { console.log('  FAIL  the suite threw  → ' + e.stack); process.exit(1); });
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = JSON.stringify;

const ROOT = path.join(__dirname, '..');
const { blankComments } = require('./_source.js');
const MOD = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'rail.js'), 'utf8');

/* An element whose children are found by reading the markup written into it. */
function node(o = {}) {
  const x = Object.assign({ cls: new Set(), style: {}, listeners: {}, kids: [], writes: 0, attrs: {} }, o);
  x.focus = () => { x.focused = true; };
  let html = '';
  Object.defineProperty(x, 'innerHTML', { get: () => html, set: v => { html = v; x.writes++; x._found = {}; } });
  x.classList = { toggle: (c, on) => { on ? x.cls.add(c) : x.cls.delete(c); }, add: c => x.cls.add(c), contains: c => x.cls.has(c) };
  x.addEventListener = (t, f) => { (x.listeners[t] = x.listeners[t] || []).push(f); };
  x.fire = (t, ev) => (x.listeners[t] || []).forEach(f => f(ev));
  x.appendChild = k => { x.kids.push(k); return k; };
  const all = attr => { const key = 'all' + attr; if (x._found && x._found[key]) return x._found[key];
    const out = [...html.matchAll(new RegExp(`<(\\w+)([^>]*?)\\b${attr}="([^"]*)"([^>]*)>`, 'g'))].map(m => {
      const tag = m[2] + m[4]; return node({ tag: m[1], attrsText: tag, dataset: { a: m[3], c: m[3], sz: m[3], [attr.replace('data-', '')]: m[3] }, title: (tag.match(/title="([^"]*)"/) || [])[1] }); });
    x._found = x._found || {}; x._found[key] = out; return out; };
  x.querySelectorAll = sel => all(sel.replace(/[\[\]]/g, ''));
  x.querySelector = sel => {
    if (/^\[/.test(sel)) return all(sel.replace(/[\[\]]/g, ''))[0] || null;
    x._q = x._q || {}; if (!x._q[sel]) x._q[sel] = node({ sel, value: '', scrollHeight: 40, setPointerCapture: id => { x._q[sel].captured = id; } });
    return x._q[sel];
  };
  return x;
}
function world(over = {}) {
  const calls = [], saved = [], stored = {};
  const body = node({ tag: 'body' });
  let rail = over.noRail ? null : null;
  const card = node({ tag: 'card', getBoundingClientRect: () => ({ left: 100, top: 50, width: 400, height: 200 }) });
  if (over.layer) card.__noteLayer = true;
  const ctx = {
    document: {
      getElementById: id => id === 'rail' ? rail : null,
      createElement: () => { const n = node(); if (!rail && calls.indexOf('made') < 0) { /* the rail is the first div made by buildRail */ } return n; },
      body: { appendChild: k => { body.kids.push(k); if (k.id === 'rail') rail = k; return k; } },
      querySelector: sel => over.noCard ? null : (sel === '.q-card.ink-host' || sel === '.q-card') ? card : null,
    },
    localStorage: { setItem: (k, v) => { stored[k] = v; } },
    confirm: m => { calls.push('confirm ' + m); return over.confirm !== false; },
    setTimeout: f => f(), Date: { now: () => 1700000000000 }, Math,
  };
  vm.createContext(ctx);
  vm.runInContext(MOD, ctx);
  const T = Object.assign({ tool: 'pen', color: '#000', active: false, erase: false, sizeKey: 'M', min: false, autoMin: false }, over.T || {});
  const toolColor = { pen: '#000', hl: '#ff0' };
  const INK = over.INK || {}, NOTES = over.NOTES || {};
  const q = over.noQ ? null : { id: 'q1' };
  const rec = k => (...a) => { calls.push(a.length ? k + ' ' + J(a) : k); };
  const env = {
    T: () => T, PencilFX: () => ({ SIZE_ORDER: ['S', 'M', 'L'] }), penSeen: () => over.penSeen || 0, toolColor: () => toolColor,
    INK: () => INK, NOTES: () => NOTES, NOTE_KEY: () => 'nk', NOTE_COLORS: () => ['', 'blue', 'green', 'pink'],
    icon: (n, c) => `<i:${n}>`, currentQ: () => q, hasMarkup: id => !!over.marked, railMin: rec('railMin'),
    paletteFor: t => t === 'hl' ? ['#ff0', '#0f0'] : ['#000', '#c00', '#00c'],
    syncInkMode: rec('sync'), armAutoMinimize: rec('arm'), disarmAutoMinimize: rec('disarm'), saveInkSoon: rec('saveSoon'),
    saveInkNow: rec('saveNow'), repaintAll: rec('repaint'), saveJSON: (k, v) => saved.push([k, J(v)]),
    drawNotes: rec('drawNotes'), attachNotes: rec('attachNotes'), refreshRail: rec('refreshRail'),
  };
  const R = ctx.Rail;
  return { ctx, env, R, T, toolColor, INK, NOTES, calls, saved, stored, body, card, rail: () => rail,
    build: () => R.buildRail(env), act: a => R.railAction(a, env), btns: () => rail.querySelectorAll('[data-a]') };
}

head('the rail put away');
{
  const w = world({ T: { min: true } }); w.build();
  const r = w.rail();
  ok('the rail is made once, on the page, hidden until shown', r && r.id === 'rail' && r.cls.has('tool-rail') === false && /tool-rail hidden/.test(r.className) && w.body.kids.length === 1 && (w.build(), w.body.kids.length === 1));
  ok('put away, it is one pencil button, and says it is put away', r.cls.has('mini') && w.btns().length === 1 && w.btns()[0].dataset.a === 'expand' && !/has-ink/.test(r.innerHTML));
  const marked = world({ T: { min: true }, marked: true }); marked.build();
  ok('the pencil is marked when the question has ink', /rail-open has-ink/.test(marked.rail().innerHTML));
  const writes = r.writes; w.build(); w.build();
  ok('and is not drawn again while it would draw the same', r.writes === writes);
  (w.btns()[0].onclick || (() => {}))();
  ok('the pencil brings the tools back', w.calls.includes('railMin [false]'));
}

head('the rail out');
{
  const w = world({ T: { tool: 'hl', color: '#0f0', active: true, autoMin: true }, penSeen: 1 }); w.build();
  const r = w.rail(), html = r.innerHTML;
  ok('its buttons, in order', J(w.btns().map(b => b.dataset.a)) === J(['min', 'automin', 'pen', 'hl', 'erase', 'note', 'undo', 'clear']), J(w.btns().map(b => b.dataset.a)));
  ok('the tool in hand is marked, and Auto when it is on', /class="tool on"  data-a="hl"/.test(html) && !/class="tool on" data-a="pen"/.test(html) && /tool auto-on tool-auto/.test(html));
  const sw = r.querySelectorAll('[data-c]').map(s => s.dataset.c);
  ok('the colours are the tool\'s, the one in use marked', J(sw) === J(['#ff0', '#0f0']) && /class="sw on" data-c="#0f0"/.test(html));
  const sz = r.querySelectorAll('[data-sz]');
  ok('three sizes, named, the one in use marked', J(sz.map(s => s.dataset.sz)) === J(['S', 'M', 'L']) && J(sz.map(s => s.title)) === J(['Small', 'Medium', 'Large']) && /size-dot on" data-sz="M"/.test(html));
  ok('a badge once the Pencil has been seen, and none before', /pen-badge/.test(html) && (() => { const n = world(); n.build(); return !/pen-badge/.test(n.rail().innerHTML); })());
  ok('out, it is not marked put away, and a second draw writes it again', !r.cls.has('mini') && (() => { const n = r.writes; w.build(); return r.writes === n + 1; })());
  const back = world({ T: { min: true } }); back.build(); back.T.min = false; back.build(); back.T.min = true; back.build();
  ok('put away again after being out, the pencil is drawn again', back.btns().length === 1 && back.btns()[0].dataset.a === 'expand', J(back.btns().map(b => b.dataset.a)));
  const c = world({ T: { tool: 'pen', erase: true } }); c.build(); c.rail().querySelectorAll('[data-c]')[1].onclick();
  ok('a colour takes the pen up in that colour, and is the tool\'s now', c.T.color === '#c00' && c.toolColor.pen === '#c00' && c.T.erase === false && c.T.active === true && c.calls.includes('sync'));
  c.rail().querySelectorAll('[data-sz]')[2].onclick();
  ok('a size is kept for the next launch', c.T.sizeKey === 'L' && c.stored['accsap12.inksize'] === 'L');
  w.btns()[3].onclick();
  ok('each button does its action', w.T.active === false);
}

head('what each button does');
{
  const min = world(); min.act('min');
  ok('minimise stops the timer and puts the tools away', J(min.calls.slice(0, 2)) === J(['disarm', 'railMin [true]']) && !min.calls.includes('arm'));
  const exp = world(); exp.act('expand');
  ok('the pencil brings them back', exp.calls[0] === 'railMin [false]');
  const auto = world(); auto.act('automin');
  const on = auto.T.autoMin === true && auto.stored['accsap12.autominimize'] === '1' && auto.calls.includes('arm');
  auto.calls.length = 0; auto.act('automin');
  ok('Auto turns on and off, kept, and the timer with it', on && auto.T.autoMin === false && auto.stored['accsap12.autominimize'] === '0' && auto.calls.includes('disarm'));
  const pen = world(); pen.act('pen');
  const up = pen.T.active === true && pen.T.tool === 'pen';
  pen.act('pen');
  ok('the pen is taken up, and a second tap puts it down', up && pen.T.active === false);
  const hl = world({ T: { active: true, tool: 'pen' } }); hl.act('hl');
  ok('the other tool is taken up in its colour', hl.T.tool === 'hl' && hl.T.color === '#ff0' && hl.T.active === true);
  const er = world({ T: { active: false } }); er.act('erase');
  const erasing = er.T.erase === true && er.T.active === true;
  er.act('erase');
  ok('the eraser on, the tools active with it, and off again', erasing && er.T.erase === false);
  const note = world(); note.act('note');
  ok('a note is added', note.NOTES.q1 && note.NOTES.q1.length === 1);
  const ink = world({ INK: { 'q1:x': [1, 2, 3], 'q1:q': [1, 2], 'q2:q': [1, 2, 3, 4] } }); ink.act('undo');
  ok('undo takes the last stroke from the question\'s most-marked host, nothing of another question\'s', J(ink.INK['q1:x']) === '[1,2]' && J(ink.INK['q1:q']) === '[1,2]' && ink.INK['q2:q'].length === 4 && ink.calls.includes('saveSoon') && ink.calls.includes('repaint'));
  const last = world({ INK: { 'q1:q': [1] } }); last.act('undo');
  ok('and a host left with nothing is forgotten', !('q1:q' in last.INK));
  const noq = world({ noQ: true, INK: { 'q1:q': [1] } }); noq.act('undo'); noq.act('clear');
  ok('with no question, undo and clear do nothing, the rail not even drawn', (noq.INK['q1:q'] || []).length === 1 && !noq.calls.includes('sync'));
  const no = world({ confirm: false, INK: { 'q1:q': [1] }, NOTES: { q1: [{}] } }); no.act('clear');
  ok('clear asks first, and a no clears nothing', no.calls.some(c => /^confirm Clear all ink and notes on this question\?/.test(c)) && no.INK['q1:q'] && no.NOTES.q1 && !no.calls.includes('saveNow'));
  const yes = world({ INK: { 'q1:q': [1], 'q1:x': [2], 'q2:q': [3] }, NOTES: { q1: [{}], q2: [{}] } }); yes.act('clear');
  ok('a yes clears this question\'s ink and notes, and only those, at once', !('q1:q' in yes.INK) && !('q1:x' in yes.INK) && yes.INK['q2:q'] && !yes.NOTES.q1 && yes.NOTES.q2 && yes.calls.includes('saveNow') && yes.saved.some(s => s[0] === 'nk'));
  const after = world(); after.act('pen');
  ok('after any of them, the rail is drawn, the hosts told, and the timer armed', after.rail() && after.calls.includes('sync') && after.calls[after.calls.length - 1] === 'arm');
}

head('a tool keeps its colour');
{
  const w = world({ T: { tool: 'pen', color: '#c00' } });
  w.R.selectTool('hl', w.env);
  ok('switching keeps the colour the pen had, and gives the highlighter its own', w.toolColor.pen === '#c00' && w.T.color === '#ff0' && w.T.active === true && w.T.erase === false);
  w.T.color = '#0f0'; w.R.selectTool('pen', w.env);
  ok('and back again, each has the colour it last had', w.T.color === '#c00' && w.toolColor.hl === '#0f0');
  const fresh = world({ T: { tool: 'pen' } }); delete fresh.toolColor.hl; fresh.R.selectTool('hl', fresh.env);
  ok('a tool with none takes the first of its palette', fresh.T.color === '#ff0');
}

head('a tool\'s palette');
{
  const P = world().R, HL = ['#hl1', '#hl2'], INKS = ['#ink1', '#ink2', '#ink3'];
  ok('the highlighter offers the highlighter\'s colours, the very list handed in', P.palette('hl', HL, INKS) === HL);
  const others = ['pen', 'eraser', undefined, 'HL'];
  ok('every other tool, an unknown one or none, offers the pen\'s', others.every(t => P.palette(t, HL, INKS) === INKS), others.map(t => P.palette(t, HL, INKS) === INKS).join(' '));
}

head('a note');
{
  const w = world(), n = { id: 'a', x: 0.25, y: 0.5, text: 'hello', color: 'blue' };
  w.NOTES.q1 = [n, { id: 'b' }];
  const el = w.R.buildSticky(w.card, 'q1', n, w.env);
  ok('sits where it was put, in its colour, with its text', el.style.left === '25%' && el.style.top === '50%' && el.className === 'sticky blue' && el.querySelector('textarea').value === 'hello');
  ok('its delete button is named', /<button class="sticky-x" aria-label="Delete note">/.test(el.innerHTML));
  const ta = el.querySelector('textarea'); ta.value = 'typed'; ta.fire('input');
  ok('keeps what is typed, grows to it, and saves', n.text === 'typed' && ta.style.height === '40px' && w.saved.length === 1 && w.saved[0][0] === 'nk');
  const hd = el.querySelector('.sticky-head');
  let prevented = 0;
  hd.fire('pointerdown', { target: { closest: s => null }, pointerId: 7, clientX: 100 + 100 + 10, clientY: 50 + 100 + 5, preventDefault: () => prevented++ });
  hd.fire('pointermove', { clientX: 100 + 300 + 10, clientY: 50 + 150 + 5 });
  ok('dragged by its head, it follows', hd.captured === 7 && prevented === 1 && n.x === 0.75 && n.y === 0.75 && el.style.left === '75%');
  hd.fire('pointermove', { clientX: 9999, clientY: 9999 });
  ok('but stays within its card', n.x === 0.92 && n.y === 0.94);
  const before = w.saved.length; hd.fire('pointerup');
  ok('and is kept where it is dropped', w.saved.length === before + 1);
  const x2 = world(), m = { id: 'c', x: 0.1, y: 0.1 }; x2.NOTES.q1 = [m];
  const e2 = x2.R.buildSticky(x2.card, 'q1', m, x2.env), h2 = e2.querySelector('.sticky-head');
  h2.fire('pointerdown', { target: { closest: s => s === '.sticky-x' ? {} : null }, pointerId: 1, clientX: 0, clientY: 0, preventDefault() {} });
  h2.fire('pointermove', { clientX: 400, clientY: 200 });
  ok('a press on its x is not a drag', m.x === 0.1 && h2.captured === undefined);
  e2.querySelector('.sticky-x').fire('click');
  ok('deleted with its x: the last one takes the question\'s entry with it', !('q1' in x2.NOTES) && x2.calls.some(c => c.startsWith('drawNotes')) && x2.calls.includes('refreshRail'));
  el.querySelector('.sticky-x').fire('click');
  ok('and one of two leaves the other', J((w.NOTES.q1 || []).map(x => x.id)) === '["b"]');
}

head('a new note');
{
  const w = world({ NOTES: { q1: [{ id: 'x' }] } }); w.R.addSticky(w.env);
  const n = w.NOTES.q1[1];
  ok('goes on the current question\'s card, near its corner, in the next colour', n && n.x === 0.06 && n.y === 0.08 && n.text === '' && n.color === 'blue' && n.id === 'n' + (1700000000000).toString(36));
  ok('is saved, drawn onto a card with no notes yet, the rail told', w.saved[0][0] === 'nk' && w.calls.some(c => c.startsWith('attachNotes')) && w.calls.includes('refreshRail'));
  ok('and focused', w.card.querySelector('.note-layer .sticky:last-child textarea').focused === true);
  const l = world({ layer: true }); l.R.addSticky(l.env);
  ok('onto a card that has notes, drawn again', l.calls.some(c => c.startsWith('drawNotes')) && !l.calls.some(c => c.startsWith('attachNotes')));
  const none = world({ noQ: true }); none.R.addSticky(none.env);
  const nocard = world({ noCard: true }); nocard.R.addSticky(nocard.env);
  ok('with no question, or no card, nothing', !Object.keys(none.NOTES).length && !Object.keys(nocard.NOTES).length && !none.saved.length && !nocard.saved.length);
}

head('the page keeps the names, and hands the module every part it asks for');
{
  const app = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
  const lines = ['function buildSticky(host,qid,n){ return Rail.buildSticky(host,qid,n,RAIL_ENV); }', 'function addSticky(){ return Rail.addSticky(RAIL_ENV); }',
    'function buildRail(){ return Rail.buildRail(RAIL_ENV); }', 'function selectTool(t){ return Rail.selectTool(t,RAIL_ENV); }', 'function railAction(a){ return Rail.railAction(a,RAIL_ENV); }',
    'function paletteFor(tool){ return Rail.palette(tool,HL_COLORS,INK_COLORS); }'];
  const once = ['buildSticky', 'addSticky', 'buildRail', 'selectTool', 'railAction', 'paletteFor'].filter(f => app.split('function ' + f + '(').length !== 2);
  ok('all six are one line each into the module, each defined once, and the page keeps each tool\'s colour', lines.every(l => app.split(l).length === 2) && once.length === 0 && /\nlet toolColor=\{/.test(app),
     lines.filter(l => app.split(l).length !== 2).concat(once.map(f => f + '() not defined once')).join(' | '));
  const slot = app.indexOf('@@SLOT[src:src/ui/rail.js]@@'), env = app.indexOf('const RAIL_ENV={');
  ok('the module is slotted once, before the env and the names', app.split('@@SLOT[src:src/ui/rail.js]@@').length === 2 && slot >= 0 && slot < env && lines.every(l => env < app.indexOf(l)));
  /* RAIL_ENV's part of the module: E1 part 7i's functions, below, are handed PEN_ENV and held in their own section. */
  const asked = [...new Set([...MOD.slice(0, MOD.indexOf('/* Moved from the page in E1, part 7i')).matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...app.slice(env, app.indexOf(lines[0])).matchAll(/[{,]\s*(\w+)(?=\s*[:,}])/g)].map(m => m[1]);
  const missing = asked.filter(k => !given.includes(k));
  ok('every part the module asks of env, the page\'s env gives', asked.length >= 20 && missing.length === 0, missing.join(', ') || `${asked.length} parts`);
}

head('moved from the page in E1, part 7i: the rail minimised, sticky notes, the pen\'s mode, the rail shown');
{
  const mk = (cls = []) => { const c = new Set(cls); return { kids: [], cls: c, classList: { add: k => c.add(k), toggle: (k, on) => (on ? c.add(k) : c.delete(k)), contains: k => c.has(k) }, appendChild(k) { this.kids.push(k); return k; }, set innerHTML(v) { this.kids = []; this._h = v; } }; };
  const world = (over = {}) => {
    const log = [], stored = {}, timers = [];
    const els = over.els || {}, hosts = over.hosts || [];
    const c = { document: { getElementById: id => els[id] || null, querySelectorAll: sel => (sel === '.ink-host' ? hosts : []), createElement: () => mk() },
      localStorage: { setItem: (k, v) => { stored[k] = v; } }, clearTimeout: id => log.push('clear ' + id), setTimeout: f => f(), Date: { now: () => 1 }, Math };
    vm.createContext(c); vm.runInContext(MOD, c);
    const T = Object.assign({ active: false, erase: false, min: false, autoMin: true }, over.T || {});
    const env = { T: () => T, NOTES: () => over.NOTES || {}, S: () => over.S || { screen: 'quiz' }, PencilFX: () => ({ armAutoMinimize: (ms, f) => (log.push('arm ' + ms), over.fire && f(), 'TID') }),
      autoMinTimer: over.timer === undefined ? null : over.timer, disarmAutoMinimize: () => log.push('disarm'), railMin: v => log.push('railMin ' + v), syncInkMode: () => log.push('sync'),
      buildRail: () => log.push('buildRail'), drawNotes: (h, q) => log.push('drawNotes ' + q), buildSticky: (h, q, n) => (log.push('sticky ' + n.id), mk()),
      pencilOn: () => !!over.pencil, displaySettings: () => ({ pencil: over.pencil ? 'on' : 'off' }) };
    return { R: c.Rail || {}, env, T, log, stored };
  };
  { const w = world(); w.R.armAutoMinimize(w.env);
    ok('a still pen arms the countdown when auto-minimise is on and the rail is out, disarming first, and keeps its timer in the page\'s autoMinTimer', J(w.log) === J(['disarm', 'arm 2400']) && w.env.autoMinTimer === 'TID', J(w.log) + ' ' + w.env.autoMinTimer);
    const off = world({ T: { autoMin: false } }); off.R.armAutoMinimize(off.env); const min = world({ T: { min: true } }); min.R.armAutoMinimize(min.env);
    ok('and does not arm with auto-minimise off or the rail already in', J(off.log) === J(['disarm']) && J(min.log) === J(['disarm']), J([off.log, min.log]));
    const f = world({ fire: true }); f.R.armAutoMinimize(f.env);
    ok('when it runs out, the rail is minimised', f.log.includes('railMin true'), J(f.log)); }
  { const w = world({ timer: 'T7' }); w.R.disarmAutoMinimize(w.env); const n = world(); n.R.disarmAutoMinimize(n.env);
    ok('disarming clears the page\'s timer, and nothing without one', J(w.log) === J(['clear T7']) && w.env.autoMinTimer === null && n.log.length === 0, J(w.log)); }
  { const w = world({ T: { active: true } }); w.R.railMin(true, w.env); const up = J(w.log); const v = world({ T: { active: true } }); v.R.railMin(false, v.env);
    ok('minimising puts the pen down, syncs and redraws the rail, and is kept; opening keeps the pen and redraws', w.T.min === true && w.T.active === false && up === J(['sync', 'buildRail']) && w.stored['accsap12.railmin'] === '1'
       && v.T.active === true && J(v.log) === J(['buildRail']) && v.stored['accsap12.railmin'] === '0', up + ' ' + J(v.log)); }
  { const host = mk(); const w = world(); w.R.attachNotes(host, 'q1', w.env); const again = J(w.log); w.R.attachNotes(host, 'q1', w.env);
    ok('a host is given one note layer and its notes drawn, once', host.__notes === 'q1' && host.cls.has('ink-host') && host.kids.length === 1 && host.__noteLayer === host.kids[0] && again === J(['drawNotes q1']) && J(w.log) === again, J(w.log));
    ok('and a missing host is passed over', (() => { try { w.R.attachNotes(null, 'q', w.env); return true; } catch (_) { return false; } })()); }
  { const layer = mk(); const host = { __noteLayer: layer }; const w = world({ NOTES: { q1: [{ id: 'a' }, { id: 'b' }] } }); w.R.drawNotes(host, 'q1', w.env);
    const none = world(); none.R.drawNotes({}, 'q1', none.env);
    ok('a host\'s notes are drawn afresh, a sticky each; a host with no layer is passed over', layer.kids.length === 2 && J(w.log) === J(['sticky a', 'sticky b']) && none.log.length === 0, J(w.log)); }
  { const w = world({ els: { rail: {} } }); w.R.refreshRail(w.env); const n = world(); n.R.refreshRail(n.env);
    ok('the rail is drawn again only where it is', J(w.log) === J(['buildRail']) && n.log.length === 0); }
  { const made = []; const h1 = Object.assign(mk(), { __make: () => made.push('h1') }), h2 = mk(); const w = world({ T: { active: true }, hosts: [h1, h2] }); w.R.syncInkMode(w.env);
    const off = world({ T: { active: false }, hosts: [h1] }); off.R.syncInkMode(off.env);
    ok('with the pen in hand each host makes its canvas and is marked ink-on; with it down, none is made and the mark is taken off', J(made) === J(['h1']) && h2.cls.has('ink-on') && !h1.cls.has('ink-on'), J(made)); }
  { const on = world({ pencil: true }), off = world({ pencil: false });
    ok('the pencil\'s tools are offered only when Settings turns them on', on.R.pencilOn(on.env) === true && off.R.pencilOn(off.env) === false); }
  { const rail = mk(['rail']); const shown = (screen, pencil, T) => { const w = world({ els: { rail }, S: { screen }, pencil, T }); w.R.syncRailShown(w.env); return [rail.cls.has('hidden'), w.log, w.T]; };
    const a = shown('quiz', true, {}), b = shown('home', true, {}), c = shown('quiz', false, { active: true, erase: true });
    ok('the rail is hidden off a question and with the tools off; put away, the pen and eraser are put down, the mode synced and the rail redrawn',
       a[0] === false && a[1].length === 0 && b[0] === true && c[0] === true && c[2].active === false && c[2].erase === false && J(c[1]) === J(['sync', 'buildRail']), J([a[0], b[0], c[0], c[1]]));
    const n = world(); ok('and no rail is no error', (() => { try { n.R.syncRailShown(n.env); return true; } catch (_) { return false; } })()); }
  const app = blankComments(fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8'));
  const LINES = ['function armAutoMinimize(){ Rail.armAutoMinimize(PEN_ENV); }', 'function disarmAutoMinimize(){ Rail.disarmAutoMinimize(PEN_ENV); }', 'function railMin(v){ Rail.railMin(v,PEN_ENV); }',
    'function attachNotes(host,qid){ Rail.attachNotes(host,qid,PEN_ENV); }', 'function drawNotes(host,qid){ Rail.drawNotes(host,qid,PEN_ENV); }', 'function refreshRail(){ Rail.refreshRail(PEN_ENV); }',
    'function syncInkMode(){ Rail.syncInkMode(PEN_ENV); }', 'function pencilOn(){ return Rail.pencilOn(PEN_ENV); }', 'function syncRailShown(){ Rail.syncRailShown(PEN_ENV); }'];
  ok('the page keeps the nine as one line each into Rail over PEN_ENV, and autoMinTimer, which verify-polish reads', LINES.every(l => app.split(l).length === 2) && /\nlet autoMinTimer=null;/.test(app), LINES.filter(l => app.split(l).length !== 2).join(' | '));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
