/* ═════════════════════════════════════════════
   circuit.js — ten stations, two minutes each, a bell, and no going back (issue #974).

   The clinical exam this app prepares for shows a picture, rings a bell after two minutes and shows the next. So does this.
   Nothing is offered before the answer is given: no options, no name, no hint that a diagnosis is there at all. When the ten
   are done, each answer is set beside its mark scheme, and the one who gave it marks it.

   THE RULES:
     1. Four hearts, four ECG strips and two pressures, in an order of their own, and never two of one sign.
     2. What was seen in the last circuits is kept for later: with forty-four stations, one comes back in about four.
     3. The clock runs only while a station is on the screen. Put away, it stops, and the circuit is there to be finished.
     4. The bell moves on by itself. Done early, so may the reader. Nothing goes back until the marking.
     5. The result is never a bare score. It says which kind of thing was missed: seeing it, naming it, knowing why, or
        knowing what to do.

     deal({ rnd, recent, echo, versions }) → ten { id, version }   recent: ids, oldest first. echo false: no hearts, where
                                       Echo Studio cannot load; six strips and four pressures then
     begin(stations)        → a run: { v, phase: 'sit', i, left, stations: [{ id, version, said, ms, marks }] }
     tick(run, ms)          → '' or 'soon' (SOON left, once) or 'bell' (the next station is up) or 'done' (the marking is)
     next(run)              → 'bell' or 'done', before the clock says so
     say(run, text)           what is written at this station
     mark(run, i, k, on)      point k of station i, had or not
     finish(run, day)       → a result for the history: { day, got, of, named, roles: { seen: [got, of], … }, ids }
     read(run)              → the result as it is told: { got, of, named, roles, weakest, stations: [{ id, got, of, named }] }
     line(read)             → that in a sentence or two
     clean(raw), cleanHistory(raw)   what storage holds, if it is a run or a history this file wrote; else null and []
     clock(ms)              → '1:42'

   Pure: no DOM, no clock of its own, no randomness but what it is handed. ES2015; Safari 13.4 is the floor (README).
   Held by tests/verify-circuit-pure.js.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const ST = root.Stations || (typeof require === 'function' ? require('./stations.js').Stations : null);
const N = 10, EACH = 120000, SOON = 15000, KEEP = 20, SAID = 2000;
const MIX = [['echo', 4], ['ecg', 4], ['trc', 2]], NO_ECHO = [['ecg', 6], ['trc', 4]];
const ROLE = ['seen', 'named', 'why', 'next'];
const obj = v => (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
const whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

function shuffled(list, rnd) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.min(i, Math.floor(rnd() * (i + 1))), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

function deal(o) {
  o = obj(o);
  const rnd = o.rnd || Math.random, recent = Array.isArray(o.recent) ? o.recent : [], used = new Set(), out = [];
  /* Longest unseen first, and never seen before any of them; the order among equals is the dice's. */
  const rank = id => recent.lastIndexOf(id);
  /* The fewest to choose from go first, or the pressures could find every sign of theirs taken. */
  (o.echo === false ? NO_ECHO : MIX).slice().reverse().forEach(([kind, n]) => {
    const line = shuffled(ST.STATIONS.filter(s => s.kind === kind), rnd).sort((a, b) => rank(a.id) - rank(b.id));
    for (const s of line) { if (!n) break; if (used.has(s.sign)) continue; used.add(s.sign); out.push(s); n--; }
  });
  return shuffled(out, rnd).map(s => ({ id: s.id, version: s.kind === 'echo' && o.versions ? Math.floor(rnd() * (1 + o.versions(s.key))) : 0 }));
}

function begin(stations) {
  return { v: 1, phase: 'sit', i: 0, left: EACH, stations: stations.map(s => ({ id: s.id, version: s.version || 0, said: '', ms: 0, marks: ST.byId(s.id).points.map(() => false) })) };
}
function next(run) {
  if (run.phase !== 'sit') return '';
  run.stations[run.i].ms = EACH - Math.max(0, run.left);
  run.left = EACH;
  if (run.i + 1 < run.stations.length) { run.i++; return 'bell'; }
  run.phase = 'mark'; run.i = 0; return 'done';
}
function tick(run, ms) {
  if (run.phase !== 'sit' || !(ms > 0)) return '';
  const was = run.left; run.left = was - ms;
  if (run.left <= 0) return next(run);
  return was > SOON && run.left <= SOON ? 'soon' : '';
}
function say(run, text) { if (run.phase === 'sit') run.stations[run.i].said = String(text == null ? '' : text).slice(0, SAID); }
function mark(run, i, k, on) { const s = run.stations[i]; if (run.phase === 'mark' && s && k in s.marks) s.marks[k] = !!on; }

function read(run) {
  const roles = {}; ROLE.forEach(r => { roles[r] = [0, 0]; });
  let got = 0, of = 0, named = 0;
  const stations = run.stations.map(s => {
    const points = ST.byId(s.id).points; let g = 0, n = false;
    points.forEach((p, k) => { roles[p[0]][1]++; of++; if (s.marks[k]) { roles[p[0]][0]++; got++; g++; if (p[0] === 'named') n = true; } });
    if (n) named++;
    return { id: s.id, got: g, of: points.length, named: n };
  });
  /* The kind missed most, by its share; none to speak of where that is one in five or less. */
  const lost = ROLE.map(r => ({ r, share: 1 - roles[r][0] / roles[r][1] })).sort((a, b) => b.share - a.share)[0];
  return { got, of, named, roles, weakest: lost.share > 0.2 ? lost.r : null, stations };
}
const MISSED = { seen: 'You lost most on describing the picture before naming it.', named: 'You lost most on the diagnosis itself.', why: 'You lost most on why: the cause, the cut-off, what it is told apart by.', next: 'You lost most on what you would do next.' };
function line(r) {
  return `You named ${r.named} of ${r.stations.length}, and had ${r.got} of the ${r.of} points. ` + (r.weakest ? MISSED[r.weakest] : 'Nothing stands out as weak.');
}
function finish(run, day) {
  const r = read(run);
  return { day, got: r.got, of: r.of, named: r.named, roles: r.roles, ids: run.stations.map(s => s.id) };
}

/* A station since taken out, or whose scheme has more points or fewer, is one this copy cannot mark. */
function clean(raw) {
  const r = obj(raw); if (r.v !== 1 || (r.phase !== 'sit' && r.phase !== 'mark') || !Array.isArray(r.stations) || !r.stations.length || r.stations.length > N) return null;
  if (!whole(r.i, 0, r.stations.length - 1) || !(r.left > 0) || r.left > EACH) return null;
  const stations = [];
  for (const s of r.stations) {
    const t = ST.byId(obj(s).id);
    if (!t || !Array.isArray(s.marks) || s.marks.length !== t.points.length) return null;
    stations.push({ id: t.id, version: whole(s.version, 0, 9) ? s.version : 0, said: typeof s.said === 'string' ? s.said.slice(0, SAID) : '', ms: s.ms >= 0 && s.ms <= EACH ? s.ms : 0, marks: s.marks.map(m => m === true) });
  }
  return { v: 1, phase: r.phase, i: r.i, left: r.left, stations };
}
function cleanHistory(raw) {
  const pair = p => Array.isArray(p) && p.length === 2 && whole(p[0], 0, 99) && whole(p[1], p[0], 99);
  return (Array.isArray(raw) ? raw : []).filter(h => { h = obj(h); const r = obj(h.roles);
    return typeof h.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(h.day) && whole(h.of, 1, 199) && whole(h.got, 0, h.of) && Array.isArray(h.ids) && h.ids.length <= N && h.ids.every(x => typeof x === 'string') && whole(h.named, 0, h.ids.length) && ROLE.every(k => pair(r[k])); })
    .slice(-KEEP).map(h => ({ day: h.day, got: h.got, of: h.of, named: h.named, roles: ROLE.reduce((a, k) => { a[k] = h.roles[k].slice(); return a; }, {}), ids: h.ids.slice() }));
}
function clock(ms) { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }

root.Circuit = { N, EACH, SOON, KEEP, ROLE, deal, begin, next, tick, say, mark, read, line, finish, clean, cleanHistory, clock };
})(typeof window !== 'undefined' ? window : this);
