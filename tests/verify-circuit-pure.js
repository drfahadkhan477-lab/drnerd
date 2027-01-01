/* The Circuit: ten stations, two minutes each, a bell and no going back (src/lab/stations.js, circuit.js, circuitui.js; issue
   #974). The rules over a clock of this file's own, every mark scheme's shape, and the screens' words as they are written.
   Its use on a screen is tests/verify-lab.js's.

     node tests/verify-circuit-pure.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let passed = 0, failed = 0;
const ok = (name, cond, extra) => { cond ? passed++ : failed++; console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (extra == null ? '' : '  → ' + extra)); };
const head = t => console.log('\n── ' + t + ' ──');
const show = v => JSON.stringify(v);
const seeded = n => () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648; };

const timers = []; let clock = 0, hidden = false;
const ctx = { console, Date, Math, setInterval: f => timers.push(f), clearInterval: () => { timers.length = 0; }, performance: { now: () => clock }, addEventListener() {}, confirm: () => true,
  document: { addEventListener() {}, get hidden() { return hidden; } } };
ctx.window = ctx; vm.createContext(ctx);
for (const f of ['core/fsrs', 'core/physio', 'core/rhythms', 'core/rhythms-extra', 'core/echoheart', 'core/echo', 'core/echosigns', 'core/heartsounds', 'lab/heartsounds', 'lab/tracings', 'lab/strips', 'lab/heartmap', 'lab/drill', 'lab/stations', 'lab/circuit', 'lab/progress', 'lab/items', 'lab/circuitui'])
  if (fs.existsSync(path.join(ROOT, 'src', f + '.js'))) vm.runInContext(read('src/' + f + '.js'), ctx, { filename: f });
const C = ctx.Circuit, S = ctx.Stations, LP = ctx.LabProgress;

head('the stations and their mark schemes');
{
  const all = S.STATIONS, count = k => all.filter(s => s.kind === k).length;
  ok('enough that a circuit is not the last one again: eighteen hearts, eighteen strips, eight pressures', count('echo') === 18 && count('ecg') === 18 && count('trc') === 8 && new Set(all.map(s => s.id)).size === 44, [count('echo'), count('ecg'), count('trc')].join());
  const lost = all.filter(s => s.kind === 'echo' ? !ctx.EchoHeart.CASES[s.key] : s.kind === 'ecg' ? !ctx.Strips.byId(s.key) : !ctx.Tracings.byId(s.key)).map(s => s.id);
  ok('each is a picture the app draws', lost.length === 0, lost.join());
  const views = new Set(ctx.Echo.VIEWS.map(v => v.id)), bad = all.filter(s => s.kind === 'echo' && !(s.clips.length >= 1 && s.clips.length <= 3 && s.clips.every(k => views.has(k.view) && (k.mode === 'doppler' ? ctx.EchoSigns.TRACES[k.trace] && ctx.EchoSigns.TRACES[k.trace].view === k.view : ['2d', 'colour'].includes(k.mode) && !k.trace))));
  ok('a heart has one to three pictures, and its Doppler is taken in the view that trace is taken in', bad.length === 0, bad.map(s => s.id).join());
  const shape = all.filter(s => !(s.points.length >= 4 && s.points.length <= 6 && s.points[0][0] === 'seen' && s.points.filter(p => p[0] === 'named').length === 1 && s.points.some(p => p[0] === 'next') && s.points.every(p => C.ROLE.includes(p[0]) && p[1].length > 5 && !/\.$/.test(p[1]))));
  ok('each scheme has four to six points: what is seen first, one diagnosis, and something to do', shape.length === 0, shape.map(s => s.id).join());
  /* A stem that names the answer is a station lost. The words of the diagnosis, and not the ordinary ones in it. */
  const plain = new Set('severe acute right left heart ventricle ventricular normal with after the and low stiff primary secondary block valve long segment elevation fraction ejection second degree dilated mitral prosthesis infarction infarct syndrome'.split(' '));
  const told = all.filter(s => s.name.toLowerCase().split(/[^a-z]+/).filter(w => w.length > 3 && !plain.has(w)).some(w => s.stem.toLowerCase().includes(w))).map(s => s.id);
  ok('no patient\'s line gives the diagnosis away', told.length === 0, told.join());
  ok('they say that no clinician has reviewed them, and the sheet to sign lists every point', /NO CLINICIAN HAS REVIEWED THESE/.test(read('src/lab/stations.js')) && (d => all.every(s => s.points.every(p => d.includes('- [ ] ' + p[1]))))(read('docs/TEACHING-SIGN-OFF.md')));
}

head('which ten');
{
  let fine = true, few = true; const first = [], seen = {}; let recent = [];
  for (let n = 1; n <= 300; n++) {
    const d = C.deal({ rnd: seeded(n), recent, echo: true, versions: () => 2 }), st = d.map(x => S.byId(x.id));
    if (d.length !== 10 || new Set(st.map(s => s.sign)).size !== 10 || ['echo', 'ecg', 'trc'].map(k => st.filter(s => s.kind === k).length).join() !== '4,4,2' || d.some(x => x.version > (S.byId(x.id).kind === 'echo' ? 2 : 0))) fine = false;
    if (recent.slice(-10).filter(id => d.some(x => x.id === id)).length > 1) few = false;
    first.push(st[0].kind); d.forEach(x => { seen[x.id] = 1; }); recent = recent.concat(d.map(x => x.id)).slice(-200);
  }
  ok('always ten, four hearts, four strips, two pressures, no two of one sign', fine);
  ok('the last circuit\'s stations do not come straight back', few);
  ok('every station comes up, and any kind can come first', Object.keys(seen).length === 44 && new Set(first).size === 3, Object.keys(seen).length);
  const none = C.deal({ rnd: seeded(4), echo: false }).map(x => S.byId(x.id));
  ok('without Echo Studio it is still ten, strips and pressures', none.length === 10 && none.every(s => s.kind !== 'echo') && new Set(none.map(s => s.sign)).size === 10);
}

head('two minutes, a bell, and no going back');
{
  const run = C.begin(C.deal({ rnd: seeded(8), echo: true })), said = [];
  C.say(run, 'first'); let bells = 0, soon = 0;
  for (let t = 0; t < 120000 - 250; t += 250) { const w = C.tick(run, 250); if (w === 'soon') soon++; if (w === 'bell') bells++; }
  ok('with a moment left it is still the first station, and was warned once', run.i === 0 && bells === 0 && soon === 1 && C.clock(run.left) === '0:01', C.clock(run.left));
  ok('then the bell, a new station and two whole minutes', C.tick(run, 250) === 'bell' && run.i === 1 && C.clock(run.left) === '2:00' && run.stations[0].ms === 120000);
  C.tick(run, 30000); ok('done early, it moves on and keeps the time it took', C.next(run) === 'bell' && run.stations[1].ms === 30000);
  C.say(run, 'third'); ok('what is written goes to the station on the screen alone', run.stations[0].said === 'first' && run.stations[1].said === '' && run.stations[2].said === 'third');
  C.mark(run, 0, 0, true); ok('nothing is marked while it runs', run.stations[0].marks.every(m => !m));
  while (run.phase === 'sit') said.push(C.next(run));
  ok('after the tenth it is the marking, from the first', said[said.length - 1] === 'done' && run.i === 0 && C.tick(run, 999999) === '' && C.next(run) === '');
  C.say(run, 'late'); ok('and no answer can be changed then', run.stations[0].said === 'first');
}

head('how it went');
{
  const run = C.begin([{ id: 'echo:as' }, { id: 'ecg:vt' }, { id: 'trc:pcwp-ms' }]); run.phase = 'mark';
  run.stations.forEach((s, i) => S.byId(s.id).points.forEach((p, k) => C.mark(run, i, k, p[0] !== 'next' && !(i === 1 && p[0] === 'named'))));
  const r = C.read(run), n = k => run.stations.reduce((a, s) => a + S.byId(s.id).points.filter(p => p[0] === k).length, 0);
  ok('points by kind, and the diagnoses named', r.named === 2 && show(r.roles.next) === show([0, n('next')]) && show(r.roles.seen) === show([n('seen'), n('seen')]) && r.got === r.stations.reduce((a, s) => a + s.got, 0), show(r.roles));
  ok('told as what was missed most', r.weakest === 'next' && C.line(r) === `You named 2 of 3, and had ${r.got} of the ${r.of} points. You lost most on what you would do next.`, C.line(r));
  run.stations.forEach((s, i) => s.marks.forEach((_, k) => C.mark(run, i, k, true)));
  ok('and nothing is called weak that is not', C.read(run).weakest === null && /Nothing stands out/.test(C.line(C.read(run))));
}

head('kept, and only what can be used');
{
  const run = C.begin(C.deal({ rnd: seeded(3), echo: true })); C.say(run, 'x'.repeat(5000)); C.tick(run, 4000);
  const back = C.clean(JSON.parse(show(run)));
  ok('a circuit put away comes back as it was, its clock too', show(back) === show(run) && back.stations[0].said.length === 2000);
  const broken = [null, 7, {}, { ...run, v: 2 }, { ...run, i: 10 }, { ...run, left: 0 }, { ...run, left: 9e9 }, { ...run, phase: 'x' }, { ...run, stations: [{ id: 'echo:gone', marks: [] }] }, { ...run, stations: [{ id: 'echo:as', marks: [true] }] }];
  ok('anything else is none: another version, a station taken out, a scheme since changed', broken.every(b => C.clean(b) === null));
  run.phase = 'mark'; const h = C.finish(run, '2026-03-08');
  ok('twenty results are kept, and a bad one is dropped', C.cleanHistory(Array.from({ length: 30 }, () => h)).length === 20 && C.cleanHistory([h, { ...h, got: 999 }, { ...h, roles: {} }, 5]).length === 1);
  const rec = LP.sanitise({ ...LP.empty(), circuit: run, circuits: [h], quiet: true }), old = LP.sanitise({ v: 1, cards: {}, recent: [], days: {} });
  ok('they are in the Lab\'s record, which the backup carries, and an older record has none', rec.circuit.stations.length === 10 && rec.circuits.length === 1 && rec.quiet === true && old.circuit === null && old.circuits.length === 0 && old.quiet === false);
  ok('a drill\'s answer leaves them as they were', show(LP.record(rec, { id: 'ecg:vt', correct: true, today: '2026-03-08' }).circuit) === show(rec.circuit));
}

head('the screens');
{
  const made = () => {
    let rec = LP.empty(); const log = [], el = { '#plab-clock': { textContent: '' } };
    const lab = { root: () => ({ querySelector: s => el[s] || null }), esc: s => String(s).replace(/</g, '&lt;'), kept: { get: () => rec, set: r => { rec = LP.sanitise(r); } }, topbar: (t, r) => `<h1>${t}</h1><i>${r || ''}</i>`, banner: () => '', LIVE: '',
      drawStrip: () => log.push('strip'), drawTracing: () => log.push('tracing'), audio: () => null, say: t => log.push(t), show: () => { ui.html(); ui.paint(); }, today: () => '2026-03-08', examDate: () => null };
    const ui = ctx.CircuitUI.create(lab); return { ui, log, rec: () => rec, put: r => { rec = LP.sanitise(r); } };
  };
  const text = h => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const w = made(), door = text(w.ui.html());
  ok('the door says what it is, and that no clinician has reviewed it', /Ten stations. Twenty minutes./.test(door) && /no going back/.test(door) && /no clinician has reviewed/.test(door));
  const run = C.begin(C.deal({ rnd: seeded(12), echo: false })); run.stations[0] = { id: 'ecg:vt', version: 0, said: '', ms: 0, marks: S.byId('ecg:vt').points.map(() => false) };
  w.put({ ...LP.empty(), circuit: run }); ok('an open one is offered again, with the time it has left', /You stopped at station 1 of 10, with 2:00 left/.test(text(w.ui.html())));
  clock = 1000; w.ui.act('c-resume'); const sit = w.ui.html(), vt = S.byId('ecg:vt');
  ok('a station shows its patient and nothing of its answer', sit.includes('64, old anterior infarct') && !/tachycardia/i.test(sit) && vt.points.every(p => !sit.includes(p[1])) && /textarea/.test(sit));
  clock += 1500; w.ui.beat(); const one = w.ui.state().left; clock += 600000; w.ui.beat(); const slept = w.ui.state().left; hidden = true; clock += 1500; w.ui.beat(); hidden = false;
  ok('the clock takes what passed, not a sleep of ten minutes, nor a moment hidden', one === 118500 && slept === one && w.ui.state().left === one, [one, slept].join());
  w.ui.input({ id: 'plab-said', value: 'VT <b>' }); w.ui.leave(); ok('left, it is kept with what was written', w.rec().circuit.stations[0].said === 'VT <b>' && w.rec().circuit.left === 118500);
  w.ui.act('c-resume'); for (let i = 0; i < 10; i++) w.ui.act('c-next');
  const m = w.ui.html(); ok('the marking sets the answer, escaped, beside the scheme', m.includes('VT &lt;b>') && vt.points.every(p => m.includes(p[1])) && (m.match(/type="checkbox"/g) || []).length === vt.points.length);
  const k = vt.points.findIndex(p => p[0] === 'named'); w.ui.change({ dataset: { mark: String(k) }, checked: true });
  for (let i = 0; i < 10; i++) w.ui.act('c-on');
  const end = w.ui.html(), cards = w.rec().cards;
  ok('the end names what was named, and the record has the result and no open circuit', /You named 1 of 10/.test(end) && w.rec().circuit === null && w.rec().circuits.length === 1 && w.rec().circuits[0].named === 1);
  ok('and a strip or pressure not named is due in its drill before the one that was', Object.keys(cards).length === 10 && Object.keys(cards).every(id => id === 'ecg:vt' || cards[id].due < cards['ecg:vt'].due), show(Object.values(cards).map(x => x.due)));
  const ring = ctx.CircuitUI.ring(C.begin(C.deal({ rnd: seeded(2), echo: true })));
  ok('the ring is ten arcs and the one that drains', (ring.match(/<path/g) || []).length === 11 && /stroke-dasharray="100.00 100"/.test(ring));
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
