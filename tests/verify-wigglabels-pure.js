/* The cardiac-cycle diagram's names, clear of its curves. The diagram is drawn into a context that writes down every line
   and every word, at an iPad's size and a phone's, for the normal beat and for lesions whose axes stretch. Then no name may
   lie on a pressure or volume curve, and no two words on each other. The review of 2 January 2027 found "LV" written
   through the aortic pressure, "LV volume" through the filling curve and "mmHg" over "140".

     node tests/verify-wigglabels-pure.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { cond ? pass++ : fail++; console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (extra ? '  [' + extra + ']' : '')); };

const win = { requestAnimationFrame: () => 0, cancelAnimationFrame: () => {}, devicePixelRatio: 1, console, Math };
win.window = win;
const c = vm.createContext(win);
for (const f of ['src/core/physio.js', 'src/core/circulation.js', 'src/ui/wiggers.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), c, { filename: f });

/* System type at a given size, generously: the width of a word as this diagram sets it. */
const wide = (s, px, mono) => s.length * px * (mono ? .61 : .58);
function draw(w, h, cycle) {
  const words = [], lines = []; let line = [], font = '', align = 'left', stroke = '', turned = 0; const kept = [];
  const ctx = new Proxy({}, {
    get: (o, k) => k === 'measureText' ? s => ({ width: wide(s, parseFloat(font.split(' ')[1]) || 10, false) })
      : k === 'beginPath' ? () => { line = []; }
      : k === 'moveTo' || k === 'lineTo' ? (x, y) => { line.push([x, y]); }
      : k === 'stroke' ? () => { if (line.length > 100) lines.push({ stroke, points: line }); }
      : k === 'save' ? () => { kept.push(turned); } : k === 'restore' ? () => { turned = kept.pop() || 0; }
      : k === 'rotate' ? () => { turned = 1; }
      : k === 'fillText' ? (s, x, y) => {
        const px = parseFloat(font.split(' ')[1]), W = wide(s, px, /mono/i.test(font)), left = align === 'right' ? x - W : align === 'center' ? x - W / 2 : x;
        if (!turned) words.push({ s, x0: left, x1: left + W, y0: y - px * .42, y1: y + px * .42 }); }
      : k in o ? o[k] : () => ({ addColorStop() {} }),
    set: (o, k, v) => { if (k === 'font') font = v; else if (k === 'textAlign') align = v; else if (k === 'strokeStyle') stroke = v; o[k] = v; return true; },
  });
  const canvas = { width: 0, height: 0, style: {}, getContext: () => ctx, getBoundingClientRect: () => ({ width: w, height: h, left: 0, top: 0 }), addEventListener() {}, removeEventListener() {}, setAttribute() {} };
  const api = win.Wiggers.mount(canvas, { view: 'wiggers', playing: false });
  words.length = lines.length = 0;
  api.setCycle(cycle || null);
  return { words, lines };
}
const NAMES = ['Aorta', 'LV', 'LA', 'LV volume'];
const struck = (word, lines) => lines.some(l => l.points.some(([x, y]) => x > word.x0 && x < word.x1 && y > word.y0 && y < word.y1));
const BEATS = [['the normal beat', null]].concat(['as', 'ar', 'ms', 'mr', 'mrchronic', 'hfref', 'hfpef', 'tamponade'].map(id => [id, win.Circulation.cycle(id)]).filter(b => b[1]));
for (const [size, w, h] of [['an iPad', 760, 560], ['a phone', 350, 430]]) {
  for (const [beat, cycle] of BEATS) {
    const d = draw(w, h, cycle), names = NAMES.map(n => d.words.find(x => x.s === n));
    ok(`${size}, ${beat}: the four curves and their names are drawn`, d.lines.length >= 4 && names.every(Boolean), `${d.lines.length} lines`);
    const on = names.filter(n => n && struck(n, d.lines)).map(n => n.s);
    ok(`${size}, ${beat}: no name lies on a curve`, on.length === 0, on.join(', '));
    const met = names.filter((a, i) => a && names.slice(i + 1).some(b => b && a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1)).map(n => n.s);
    ok(`${size}, ${beat}: and none on another name`, met.length === 0, met.join(', '));
    const left = d.words.filter(x => x.x1 < 41), over = [];
    left.forEach((a, i) => left.slice(i + 1).forEach(b => { if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) over.push(a.s + ' on ' + b.s); }));
    ok(`${size}, ${beat}: no axis number lies on another or on its unit`, over.length === 0, over.join(', '));
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
