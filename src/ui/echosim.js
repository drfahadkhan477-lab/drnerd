/* ═════════════════════════════════════════════
   echosim.js — Echo Studio's Simulator tab: a patient, a probe in the reader's hand, and the machine it is plugged into.

   The probe is put anywhere on the front of the chest, turned, tilted and rocked, and the machine shows the slice that
   it cuts: through a rib a shadow, through lung a haze, and through the heart whatever lies there at that moment of the
   beat. The patient's solids are src/core/echovolume.js's, the skin and ribs src/core/echobody.js's, the receiver
   src/core/echoscan.js's, and the picture of the patient src/ui/echobody3d.js's.

     html(state, icon)      the tab's markup. Strings in, strings out: state is the page's ECHO, and what the simulator
                            keeps of its own is state.sim (fresh() is what it starts as)
     mount(doc, env)        at the end of every draw of the page: the two canvases put back, or taken off and stopped
     cue(skin, axes, pose, t)   what to do next to come to a view: { score, text, done }
     next(sim)              the view to find after this one: the next in the list not yet reached for a score, or the next

   HOW A VIEW WAS REACHED. Choosing a view starts an attempt at it (src/core/echoacquire.js): the seconds from the first
   movement until it is held still, and how far the probe went against how far it had to. The best of this visit stands on
   the view's own button. Show me carries the probe there, so that attempt is not scored.
     view()                 for the suite: { state(), frames }

   WHAT MOVES THE PROBE. A finger or a mouse on the body slides it; two fingers turning turn it; the arrow keys slide it when
   the body has focus; the sliders do the rest. A drag beside the body, or with a second finger down, looks round it.

   WHEN IT DRAWS. As the live picture does: thirty times a second at the most while it runs, and less where a frame is
   slow; once for each change while it is frozen; and not at all in a hidden page, off the screen, or on another tab. With
   Reduce Motion on it starts frozen and the probe jumps where it would have glided.

   Colours on the machine are rgb(), as echoview.js's are: an ultrasound screen is black in every theme. Held by
   tests/verify-echosim.js in a browser and verify-echovolume-pure.js without one. ES2015; Safari 13.4 is the floor.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const W = 480, HT = 352, FRAME = 1000 / 30, R_WAVE = 0.225, RAD = Math.PI / 180;
const INK = 'rgba(232,240,248,.94)', DIM = 'rgba(164,182,202,.92)', FAINT = 'rgba(148,168,190,.56)', LINE = 'rgb(94,234,212)', MARK = 'rgb(125,211,252)', GROUND = 'rgb(3,6,11)';
const SANS = '"DM Sans",system-ui,-apple-system,sans-serif', MONO = '"JetBrains Mono",ui-monospace,Menlo,monospace';
const mod = (x, n) => ((x % n) + n) % n, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), ease = x => 1 - Math.pow(1 - x, 3), wrap = a => mod(a + 180, 360) - 180;

const MODES = [['2d', '2D'], ['colour', 'Colour'], ['doppler', 'Doppler'], ['motion', 'M-mode']];
const SITES = [['parasternal', 'Parasternal', 'plax'], ['apical', 'Apical', 'a4c'], ['subcostal', 'Subcostal', 'subcostal'], ['suprasternal', 'Suprasternal', null]];
const NOTCH = { x: 0, y: 61.2, rotate: 38, tilt: 0, rock: 0 };
const NAMES = { plax: 'Long axis', 'psax-av': 'Short axis: aortic valve', 'psax-mv': 'Short axis: mitral valve', 'psax-pm': 'Short axis: papillary', a4c: 'Four chamber', a5c: 'Five chamber', a2c: 'Two chamber', a3c: 'Three chamber', subcostal: 'Subcostal', ivc: 'Vena cava' };
const DIALS = [['rotate', 'Rotate', -180, 180, 1, 5], ['tilt', 'Tilt', -60, 60, 1, 2], ['rock', 'Rock', -60, 60, 1, 2], ['depth', 'Depth', 6, 24, 1, 1], ['gain', 'Gain', -18, 18, 1, 1], ['cursor', 'Cursor', -40, 40, 1, 2]];   // the last is what − and + move it by
const cuts = mode => mode === 'doppler' || mode === 'motion';        // the modes that read along the cursor
const HOLD = 78;                                                // a view is held from this score

/* What the simulator keeps between draws of the page. The first pose is near the long axis and not on it: a first
   picture with a heart in it, and something left to find. */
const fresh = () => ({ x: 3.1, y: 50.2, rotate: -24, tilt: -10, rock: -6, depth: 16, gain: 0, cursor: 0, mode: '2d', goal: 'plax', inside: false, names: true, frozen: null, run: null, best: {} });
const simOf = s => s.sim || (s.sim = fresh());
/* An unknown heart is scanned here as on Reference, with nothing on the screen that names it (src/core/echoblind.js). */
const asking = s => !!(root.EchoUI && root.EchoUI.asking(s));
const heartOf = s => asking(s) ? s.blind.id : root.EchoHeart.CASES[s.disease] ? s.disease : 'normal';

/* ── the markup ── */
const esc = x => root.EchoUI.esc(x);
const key = (what, value, on, label, cls) => '<button type="button" class="echo-key' + (cls ? ' ' + cls : '') + '" data-sim="' + what + '" data-value="' + esc(value) + '"' + (on === null ? '' : ' aria-pressed="' + !!on + '"') + '>' + label + '</button>';
function readout(k, v) {
  if (k === 'depth') return v + ' cm'; if (k === 'gain') return (v > 0 ? '+' : '') + v + ' dB'; return Math.round(v) + '°';
}
/* What Freeze does next, with the clock's own marks (EchoUI.playHtml's). */
const freezeHtml = (frozen, ic) => (typeof ic === 'function' ? ic(frozen ? 'play' : 'pause', 'icon-sm') : '') + '<span>' + (frozen ? 'Unfreeze' : 'Freeze') + '</span>';
function html(state, icon) {
  const s = simOf(state), d = root.Echo.DISEASES.find(x => x.id === heartOf(state)), ic = typeof icon === 'function' ? icon : () => '';
  const off = q => q === 'cursor' && !cuts(s.mode);
  const nudge = (q, by) => '<button type="button" class="echo-key sim-nudge" data-sim="nudge" data-value="' + q[0] + ':' + by * q[5] + '" aria-label="' + q[1] + (by < 0 ? ', less' : ', more') + '"' + (off(q[0]) ? ' disabled' : '') + '>' + (by < 0 ? '−' : '+') + '</button>';
  const dial = q => '<div class="sim-dial"><span>' + q[1] + '</span>' + nudge(q, -1) + '<input type="range" data-dial="' + q[0] + '" min="' + q[2] + '" max="' + q[3] + '" step="' + q[4] + '" value="' + Math.round(s[q[0]]) + '" aria-label="' + q[1] + '"' + (off(q[0]) ? ' disabled' : '') + '>' + nudge(q, 1) + '<output>' + readout(q[0], s[q[0]]) + '</output></div>';
  /* Two cards of one shape: a heading with what changes how it is seen, the picture, and one row of what it can show. What the
     picture asks for next is under them both, and then the hand's controls. */
  const name = asking(state) ? 'Unknown heart' : d ? d.name : 'Normal heart';
  return '<div class="echo-ref-tab sim">' + root.EchoUI.diseaseListHtml(state.disease, asking(state), state) +
    '<div class="sim-rig"><section class="sim-machine" aria-label="Ultrasound machine"><header class="sim-bar"><span class="sim-name"><b' + (name.length > 34 ? ' class="sim-long"' : '') + '>' + esc(name) + '</b><span class="sim-tag">Simulated</span></span>' + key('names', '', s.names, 'Names') + key('freeze', '', s.frozen === true, freezeHtml(s.frozen === true, ic)) + root.EchoUI.expandHtml(ic) + '</header>' +
    '<div class="sim-screen"></div><div class="sim-keys"><span class="echo-seg" role="group" aria-label="Picture">' + MODES.map(m => key('mode', m[0], s.mode === m[0], root.EchoUI.symbol(m[0]) + m[1])).join('') + '</span></div></section>' +
    '<section class="sim-patient" aria-label="Patient"><header class="sim-bar"><span class="sim-name"><b>Patient</b></span><span class="echo-seg" role="group" aria-label="Look from">' + key('look', 'front', null, 'Front') + key('look', 'side', null, 'Left side') + '</span>' + key('inside', '', s.inside, 'See inside') + '</header>' +
    '<div class="sim-room"><p class="sim-wait" role="status">Bringing in the patient…</p></div><div class="sim-keys"><span class="echo-seg sim-sites" role="group" aria-label="Put the probe at">' + SITES.map(w => key('site', w[0], false, w[1])).join('') + '</span></div></section></div>' +
    '<section class="sim-coach" aria-label="Finding the view"><div class="sim-meter"><b class="sim-score"></b><div class="sim-gauge" aria-hidden="true"><i></i></div></div>' +
    '<div class="sim-told"><span class="sim-goal">' + aim(s) + '</span><p class="sim-cue" role="status"></p><p class="sim-result" role="status">' + esc(root.EchoAcquire.say(s.run)) + '</p></div>' +
    '<div class="sim-steps">' + key('show', '', null, ic('target', 'icon-sm') + '<span>Show me</span>') + key('next', '', null, 'Next view') + '</div></section>' +
    '<section class="sim-desk" aria-label="Probe and picture controls"><div class="sim-dials">' + DIALS.map(dial).join('') + '</div></section>' +
    '<section class="sim-find"><header class="sim-head"><h2>Find a view</h2>' + key('goal', '', !s.goal, 'Scan freely') + '</header><div class="echo-views" role="group" aria-label="View to find">' + Object.keys(NAMES).map(v => key('goal', v, s.goal === v, goalLabel(s, v))).join('') + '</div>' +
    '<p class="echo-note">A score is half for time, from the first movement, and half for how direct the way was. It is this app’s own, to tell one attempt from the next, and not a clinical measure.</p></section>' +
    (asking(state) ? '<section class="sim-ask">' + root.EchoUI.askHtml(state) + '<p class="echo-note">Here a view counts as seen once it is held: choose it under Find a view and bring the probe to it. Doppler samples are counted on Reference.</p></section>' : root.EchoUI.verdictHtml(state) ? '<section class="sim-ask">' + root.EchoUI.verdictHtml(state) + '</section>' : '') +
    '<p class="echo-note sim-limits">The sizes, the wall motion, the valves and the blood speeds are the same model’s as in Reference. The solid is simpler than a real chest: smooth chambers, plain leaflets, no chords, and a heart that does not move as the patient breathes. The Doppler speed is only what lies along the cursor, so a poor angle reads low, as it does on a patient. Nobody clinical has reviewed it.</p></div>';
}

/* ── finding a view ── */
const bestHtml = (s, v) => s.best[v] === undefined ? '' : ' <span class="sim-best" aria-label="best score ' + s.best[v] + ' of 100">' + s.best[v] + '</span>', goalLabel = (s, v) => NAMES[v] + root.EchoUI.windowIcon(v) + bestHtml(s, v);
const aim = s => s.goal ? 'Find: ' + NAMES[s.goal] : 'Free scan';
function next(s) { const all = Object.keys(NAMES), i = all.indexOf(s.goal), on = all.slice(i + 1).concat(all.slice(0, Math.max(0, i))); return on.find(v => s.best[v] === undefined) || on[0]; }
/* Which way on the body a direction points, in a sonographer's words. */
function toward(d) { const a = Math.abs(d[0]), b = Math.abs(d[1]); return b >= a ? (d[1] > 0 ? 'the head' : 'the feet') : d[0] > 0 ? 'the patient’s left' : 'the patient’s right'; }
const FULL = 16, CROPS = {};
const MEANS = { LV: 'the left ventricle', RV: 'the right ventricle', LA: 'the left atrium', RA: 'the right atrium', Ao: 'the aorta', PA: 'the pulmonary artery', RVOT: 'the right ventricle’s outflow', IVC: 'the vena cava' };
function cropped(skin, axes, depth) {
  if (!(depth < FULL)) return null;
  const key = [depth].concat(axes.at, axes.beam, axes.side).map(x => x.toFixed(2)).join(); if (CROPS.key === key) return CROPS.is;
  /* The normal heart, filling: which structures a view holds does not wait on the beat or the lesion. */
  const state = root.EchoHeart.atRest('normal', () => root.EchoHeart.state('normal', 0.2)), at = d => root.EchoVolume.slice(skin, axes, state, { depth: d }).labels.map(l => l[0]);
  const want = at(FULL).filter((n, i, a) => a.indexOf(n) === i), lost = d => { const has = at(d); return want.filter(n => has.indexOf(n) < 0); }, gone = lost(depth); let to = Math.ceil(depth);
  while (to < FULL && lost(to).length) to++;
  CROPS.key = key; CROPS.is = gone.length ? { to, names: gone.map(n => MEANS[n] || n).join(gone.length === 2 ? ' and ' : ', ') } : null; return CROPS.is;
}
function cue(skin, axes, pose, t) {
  const V = root.EchoVolume, B = root.EchoBody, m = V.match(skin, axes, t), sees = root.Echo.VIEWS.find(v => v.id === t.id);
  /* The plane can be right and the picture too shallow to hold it. What the same probe shows at the depth the machine opens at is
     what the view is for, so a structure of it that is cut off now is asked for, and the view is not found until it is there. */
  if (m.score >= HOLD) { const deep = cropped(skin, axes, pose.depth); if (deep) return { score: m.score, done: false, dial: 'depth', direction: 1, text: 'The probe is right, and the picture is too shallow for ' + deep.names + '. Increase the depth to about ' + deep.to + ' cm.' }; }
  if (m.score >= HOLD) return { score: m.score, done: true, text: 'That is the view. Look for ' + sees.sees.slice(0, 4).join(', ') + '.' };
  const out = (text, dial, direction) => ({ score: m.score, done: false, text, dial, direction });
  if (!m.window || m.from > 2.6) return out('Slide the probe to the ring.');
  const v = B.vec, want = B.hold(skin, pose.x, pose.y, v.add(t.aim, axes.at, -1), t.index), turn = wrap(want.rotate - pose.rotate), tilt = want.tilt - pose.tilt, rock = want.rock - pose.rock;
  if (Math.abs(turn) > 9) return out('Turn the probe ' + (turn > 0 ? 'clockwise' : 'anticlockwise') + ' about ' + Math.round(Math.abs(turn) / 5) * 5 + '°.', 'rotate', turn);
  const step = (k, by) => { const q = Object.assign({}, pose); q[k] += by > 0 ? 8 : -8; return v.add(B.aim(skin, q).beam, axes.beam, -1); };
  if (Math.abs(tilt) > 4 && Math.abs(tilt) >= Math.abs(rock) * 0.7) return out('Tilt the beam toward ' + toward(step('tilt', tilt)) + ', about ' + Math.max(5, Math.round(Math.abs(tilt) / 5) * 5) + '°.', 'tilt', tilt);
  if (Math.abs(rock) > 6) return out('Rock the beam toward ' + toward(step('rock', rock)) + ', about ' + Math.max(5, Math.round(Math.abs(rock) / 5) * 5) + '°.', 'rock', rock);
  if (m.lost) return out('Part of the fan is behind a rib. Slide a little up or down into the space.');
  return out('Nearly there. Slide the probe a little toward the middle of the ring.');
}

/* ── the machine and the patient ── */
let page = null, rig = null, skin = null, loading = null;
function bytesOf(src, win) {
  const m = /^data:[^,]*;base64,(.*)$/.exec(src || ''); if (m) { const s = win.atob(m[1]), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return Promise.resolve(b); }
  return win.fetch(src).then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error('HTTP ' + r.status))).then(b => new Uint8Array(b));
}

function build(env) {
  const doc = page.doc, win = env.win(), H = root.EchoHeart, V = root.EchoVolume, Scan = root.EchoScan, B = root.EchoBody;
  const canvas = doc.createElement('canvas'), ctx = canvas.getContext('2d'), scan = root.EchoView.scanFilm(doc), film = scan.film;
  canvas.className = 'echo-canvas sim-canvas'; canvas.setAttribute('role', 'img');
  const second = Scan.scanner(8, 8);
  const body = root.EchoBody3D.create({ doc, win, skin, film, restored: () => wake() });
  body.canvas.tabIndex = 0; body.canvas.setAttribute('role', 'application'); body.canvas.setAttribute('aria-label', 'Patient. Arrow keys slide the probe; the sliders turn and tilt it.');
  let t = 0.1, raf = 0, last = 0, drew = 0, cost = 0, dirty = true, seen = true, host = null, room = null, box = { w: 0, h: 0, dpr: 1 }, glide = null, frames = 0, axes = null, strip = null, asked = 0, found = null, spoken = '';
  const echo = () => page.env.echo(), sim = () => simOf(echo()), at = q => host && host.closest('.sim').querySelector(q);
  const beat = () => H.beat(heartOf(echo())), span = () => { const b = beat(); return b.beats > 1 ? b.beats : 3; };

  function place(o) {
    const s = sim(); Object.assign(s, o); s.x = clamp(s.x, -13, 13); s.y = clamp(s.y, 35, 62.5); s.rotate = wrap(s.rotate); s.tilt = clamp(s.tilt, -60, 60); s.rock = clamp(s.rock, -60, 60); dirty = true; wake();
  }
  function go(pose) {                                             // glide to a pose, or be there
    if (page.env.reducedMotion()) { place(pose); return; }
    const s = sim(); glide = { k: 0, from: { x: s.x, y: s.y, rotate: s.rotate, tilt: s.tilt, rock: s.rock }, to: pose }; wake();
  }

  /* ── the picture ── */
  const put = (text, x, y, font, colour, align) => { ctx.font = font; ctx.textAlign = align || 'left'; ctx.fillStyle = colour; ctx.fillText(text, x, y); };
  function draw() {
    const from = win.performance.now(), s = sim(), id = heartOf(echo()), b = beat(), state = H.state(id, t); axes = B.aim(skin, s);
    const pose = V.slice(skin, axes, state, { depth: s.depth }), beatMs = (b.beatSec || 0.8) * 1000;
    const G = scan.draw(pose, { frame: Math.round(t * beatMs / FRAME), colour: s.mode === 'colour', still: s.frozen === true || !!glide || sliding, scanGain: s.gain });
    if (box.w) {
      const w = box.w, h = box.h, small = w < 430, pad = small ? 8 : 12, ecg = small ? 32 : 42, traced = s.mode === 'doppler' || s.mode === 'motion', low = traced ? Math.round((h - ecg) * 0.40) : 0, fh = Math.min(h - ecg - low - 4, (w - 56) * HT / W), fw = fh * W / HT, fx = (w - fw) / 2, fy = 4 + (h - ecg - low - 4 - fh) / 2, z = fw / W, X = x => fx + (G.ox + x * G.px) * z, Y = y => fy + (G.oy + y * G.px) * z;
      ctx.setTransform(box.dpr, 0, 0, box.dpr, 0, 0); ctx.fillStyle = GROUND; ctx.fillRect(0, 0, w, h); ctx.drawImage(film, fx, fy, fw, fh);
      const sn = Math.sin(Scan.HALF), cs = Math.cos(Scan.HALF); ctx.strokeStyle = FAINT; ctx.lineWidth = 1; ctx.beginPath(); for (let d = 1; d <= G.depth; d++) { const len = d % 5 ? 3 : 7; ctx.moveTo(X(sn * d) + 3, Y(cs * d)); ctx.lineTo(X(sn * d) + 3 + len, Y(cs * d)); } ctx.stroke();
      for (let d = 5; d <= G.depth; d += 5) put(String(d), X(sn * d) + 13, Y(cs * d) + 4, '500 11px ' + MONO, DIM);
      ctx.fillStyle = MARK; ctx.beginPath(); ctx.arc(X(0) + 13, Y(0) + 6, 3.4, 0, 7); ctx.fill();      // the index mark, on the side it is on
      const lost = [-0.55, -0.3, 0, 0.3, 0.55].map(a => V.stopped(skin, axes, V.ray(axes, a), a)), off = lost.filter(q => q === 2).length > 2, bone = lost.filter(q => q === 1).length;
      if (off) put('No contact', w / 2, fy + fh * 0.5, '600 14px ' + SANS, INK, 'center'); else if (bone > 2) put('Rib shadow', w / 2, fy + fh * 0.5, '600 14px ' + SANS, INK, 'center');
      if (s.names) { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.9)'; ctx.shadowBlur = 4; pose.labels.forEach(l => { const i = Math.round((Math.atan2(l[1], l[2]) / Scan.HALF + 1) * 2), blocked = lost[clamp(i, 0, 4)]; if (!blocked) put(l[0], X(l[1]), Y(l[2]) + 4, '600 ' + (small ? 11 : fw >= 1100 ? 18 : fw >= 690 ? 16 : 13) + 'px ' + SANS, INK, 'center'); }); ctx.restore(); }
      put({ '2d': '2D', colour: 'Colour Doppler', doppler: 'Continuous wave', motion: 'M-mode' }[s.mode], pad, pad + 10, '600 12px ' + SANS, INK); put(Math.round(b.hr || 75) + ' bpm', w - pad, pad + 10, '500 11px ' + MONO, DIM, 'right');
      if (s.mode === 'colour') { const x = pad + 2, y = pad + 26, tall = Math.min(90, fh * 0.28); for (let i = 0; i < tall; i++) { const c = Scan.ramp((1 - 2 * (i + 0.5) / tall) * Scan.NYQUIST * 0.999); ctx.fillStyle = 'rgb(' + c.map(Math.round).join() + ')'; ctx.fillRect(x, y + i, 8, 1.5); } put('toward', x + 13, y + 9, '500 10px ' + SANS, DIM); put('away', x + 13, y + tall, '500 10px ' + SANS, DIM); put(Math.round(Scan.NYQUIST * 100) + ' cm/s', x, y + tall + 14, '500 10px ' + MONO, DIM); }
      if (traced) { const a = s.cursor * RAD; ctx.save(); ctx.strokeStyle = MARK; ctx.lineWidth = 1.3; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(X(0), Y(0.3)); ctx.lineTo(X(Math.sin(a) * G.depth), Y(Math.cos(a) * G.depth)); ctx.stroke(); ctx.restore(); trace({ x: pad, y: h - ecg - low + 8, w: w - pad * 2 - 34, h: low - 14 }, s, id, G.depth); }
      lead({ x: pad, y: h - ecg, w: w - pad * 2 - (traced ? 34 : 0), h: ecg - 6 }, b, state);
    }
    body.show({ axes, solid: pose.solid, depth: s.depth, inside: s.inside, goal: s.goal ? goalOf(s.goal) : null }); if (room && (s.inside || dirty || glide) && !host.closest('.echo-wide')) body.draw();
    report(s); frames++; dirty = false; cost = cost * 0.8 + (win.performance.now() - from) * 0.2;
  }
  const goals = {}; function goalOf(id) { return goals[id] || (goals[id] = V.target(skin, id)); }

  function lead(e, b) {
    const n = span(), mid = e.y + e.h * 0.72, live = !!b.ch.eV, f = x => live ? 0.12 * H.read(b, 'eA', x) + 1.05 * H.read(b, 'eV', x) : H.ecg(mod(x, 1), 0), x = e.x + mod(t, n) / n * e.w;
    ctx.strokeStyle = LINE; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.beginPath(); for (let i = 0; i <= n * 100; i++) { const X = e.x + i / (n * 100) * e.w, Y = mid - f(i / 100) * e.h * 0.58; if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); } ctx.stroke();
    ctx.fillStyle = GROUND; ctx.fillRect(x + 2, e.y - 4, 12, e.h + 10); ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x, mid - f(t) * e.h * 0.58, 3.2, 0, 7); ctx.fill();
  }

  /* The Doppler or M-mode strip: a whole beat of what lies along the cursor, worked out when the probe comes to rest, or a few
     times a second while it moves. */
  function trace(d, s, id, depth) {
    const b = beat(), sig = [s.mode, id, b.rev, b.hr, depth, s.gain, s.cursor].concat(['x', 'y', 'rotate', 'tilt', 'rock'].map(k => s[k].toFixed(2))).join(), since = win.performance.now();
    if (!strip || strip.sig !== sig && since - asked > (glide || sliding ? 260 : 0)) { asked = since; strip = s.mode === 'motion' ? motion(sig, s, id, b, depth) : speeds(sig, s, id, b, depth); }
    const n = span(), X = q => d.x + mod(q, n) / n * d.w, wide = d.w * b.beats / n;
    ctx.save(); ctx.imageSmoothingEnabled = true; for (let i = 0; i < n / b.beats; i++) ctx.drawImage(strip.c, d.x + wide * i, d.y, wide, d.h);
    ctx.strokeStyle = FAINT; ctx.lineWidth = 1; ctx.beginPath();
    if (strip.mode === 'motion') for (let i = 0; i <= depth; i++) { const y = d.y + d.h * i / depth; ctx.moveTo(d.x + d.w, y); ctx.lineTo(d.x + d.w + (i % 5 ? 3 : 6), y); if (i && !(i % 5)) put(String(i), d.x + d.w + 9, y + 3, '500 10px ' + MONO, DIM); }
    else {
      const R = strip.top, y = v => d.y + d.h / 2 * (1 - v / R); ctx.moveTo(d.x, y(0)); ctx.lineTo(d.x + d.w, y(0)); [R / 2, -R / 2].forEach(v => { ctx.moveTo(d.x + d.w, y(v)); ctx.lineTo(d.x + d.w + 4, y(v)); put(String(Math.abs(v)), d.x + d.w + 7, y(v) + 4, '500 10px ' + MONO, DIM); }); put('m/s', d.x + d.w + 7, d.y + 8, '500 10px ' + SANS, DIM);
      [['toward', 1], ['away', -1]].forEach(q => { const v = strip[q[0]]; if (v < 0.25) return; const text = v.toFixed(1) + ' m/s' + (v >= 2 ? ' · ' + Math.round(root.Echo.gradient(v)) + ' mmHg' : ''); put(text, d.x + 6, q[1] > 0 ? d.y + 12 : d.y + d.h - 4, '600 12px ' + MONO, INK); });
    }
    ctx.stroke(); ctx.fillStyle = GROUND; ctx.fillRect(X(t) + 1, d.y, Math.max(0, Math.min(10, d.x + d.w - X(t) - 1)), d.h); ctx.restore();
  }
  const sheet = (w, h) => { const c = doc.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h); return { c, out: new Uint32Array(im.data.buffer), done: () => g.putImageData(im, 0, 0) }; };
  function motion(sig, s, id, b, depth) {
    const n = b.beats * 48, o = sheet(n, second.samples); for (let i = 0; i < n; i++) second.line(V.slice(skin, axes, H.state(id, i / 48), { depth }), s.cursor * RAD, { scanGain: s.gain, frame: i }, o.out, i, n);
    o.done(); return { sig, mode: 'motion', c: o.c };
  }
  function speeds(sig, s, id, b, depth) {
    const n = b.beats * 48, rows = []; let toward = 0, away = 0;
    for (let i = 0; i < n; i++) { const r = V.beam(skin, axes, V.solid(H.state(id, i / 48)), s.cursor * RAD, depth); rows.push(r); toward = Math.max(toward, r.toward); away = Math.max(away, r.away); }
    const most = Math.max(toward, away), top = [1, 2, 4, 6, 8].find(v => v >= most * 1.1) || 10, w = b.beats * 260, h = 190, o = sheet(w, h), N = Scan.noise(); o.out.fill(0xff0b0603);
    for (let x = 0; x < w; x++) { const f = x / w * n, i = Math.floor(f), k = f - i, a = rows[i % n], c = rows[(i + 1) % n], up = a.toward + (c.toward - a.toward) * k, dn = a.away + (c.away - a.away) * k;
      for (let y = 0; y < h; y++) { const v = (1 - 2 * (y + 0.5) / h) * top, m = v > 0 ? up : dn, r = Math.abs(v) / (m || 1e-6); if (m < 0.08 || r > 1 || Math.abs(v) < top * 0.012) continue; const e = clamp((0.36 + 0.5 * r * r * r) * (1 + N[(x * 0.9 & 255) * 512 + (y * 1.7 & 511)] * 0.05) * Math.min(1, (1.02 - r) * 14), 0, 1), g = Math.round(255 * e); o.out[y * w + x] = (255 << 24 | g << 16 | g << 8 | g) >>> 0; } }
    o.done(); return { sig, mode: 'doppler', c: o.c, toward, away, top };
  }

  /* The attempt under way: timed while the probe is in a hand, and written on the view's button once it is over. */
  function attempt(s, c, deck) {
    const A = root.EchoAcquire; if (!s.goal) { s.run = null; return; }
    if (!s.run || s.run.goal !== s.goal) s.run = A.begin(s.goal);
    const was = s.run.done; A.step(s.run, s, !!(c && c.done), win.performance.now());
    if (s.run.done && !was) {
      const d = s.run.done; if (d.score !== undefined && !(s.best[s.goal] >= d.score)) { s.best[s.goal] = d.score; const b = Array.from(deck.querySelectorAll('.sim-find [data-sim="goal"]')).find(x => x.getAttribute('data-value') === s.goal); 
        /* Put after the view's name, which stays: WebKit drops a tap whose text was replaced under it (tests/verify-frames.js). */
        if (b) { const old = b.querySelector('.sim-best'); if (old) old.remove(); b.insertAdjacentHTML('beforeend', bestHtml(s, s.goal)); } }
    }
    say('.sim-result', A.say(s.run));
  }
  /* A frozen picture is not drawn again until something changes; a view held still has to be, until it is known to be held. */
  const waiting = () => { const s = sim(); return !!(s.run && !s.run.done && s.run.since); };
  /* What the page says of it: the sliders, the score and the next thing to do. */
  const say = (q, text) => { const n = at(q); if (n && n.textContent !== text) n.textContent = text; };
  function report(s) {
    if (!host) return; const deck = host.closest('.sim');
    DIALS.forEach(d => { const i = deck.querySelector('[data-dial="' + d[0] + '"]'), v = String(Math.round(s[d[0]])), words = readout(d[0], s[d[0]]); if (i.value !== v) i.value = v; if (i.getAttribute('aria-valuetext') !== words) { i.setAttribute('aria-valuetext', words); i.parentNode.querySelector('output').textContent = words; } });
    const find = at('.sim-find'); let c = null;
    if (s.goal) c = cue(skin, axes, s, goalOf(s.goal)); found = c;
    /* A view held while a heart is unknown is a view seen, for the scan its answer is read beside. */
    if (c && c.done && asking(echo())) root.EchoBlind.look(echo().blind, { view: s.goal, mode: s.mode === 'colour' ? 'colour' : '2d' });
    attempt(s, c, deck); say('.sim-goal', aim(s));
    [find, at('.sim-coach')].forEach(n => { n.classList.toggle('sim-held', !!(c && c.done)); n.classList.toggle('sim-free', !c); });
    /* The window the probe is at, while it is at one. */
    let near = null, by = 3.5; SITES.forEach(w => { const g = w[2] ? goalOf(w[2]) : NOTCH, d = Math.hypot(g.x - s.x, g.y - s.y); if (d < by) { by = d; near = w[0]; } });
    deck.querySelectorAll('[data-sim="site"]').forEach(b => { const on = String(b.getAttribute('data-value') === near); if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on); });
    // Point to the exact nudge that matches the spoken adjustment.
    const hint = c && c.dial && !glide ? c.dial + (c.direction > 0 ? '+' : '-') : '';
    if (deck.dataset.hint !== hint) {
      deck.dataset.hint = hint;
      deck.querySelectorAll('.sim-nudge').forEach(button => {
        const [dial, step] = button.dataset.value.split(':');
        button.classList.toggle('sim-suggested', hint === dial + (+step > 0 ? '+' : '-'));
      });
    }
    const bar = at('.sim-gauge i'), to = 'scaleX(' + ((c ? c.score : 0) / 100).toFixed(2) + ')'; if (bar.style.transform !== to) bar.style.transform = to;
    say('.sim-score', c ? c.score + '%' : ''); if (!glide && !sliding || (c && c.done)) say('.sim-cue', c ? c.text : 'No view is set. Put the probe anywhere, and turn on See inside to watch the slice cut the heart.');
    const words = 'Simulated ultrasound, ' + (c && c.done ? NAMES[s.goal] : 'the slice under the probe') + ', ' + MODES.find(m => m[0] === s.mode)[1]; if (words !== spoken) { spoken = words; canvas.setAttribute('aria-label', words); }
  }

  /* ── the clock ── */
  const runs = () => sim().frozen !== true;
  function wake() { if (!raf && host && seen && !doc.hidden) raf = win.requestAnimationFrame(tick); }
  function tick(now) {
    raf = 0; if (!host || !host.isConnected) return;
    /* Match EchoView’s beat clock on slow frames without speeding up the probe glide. */
    const elapsed = last ? Math.max(0, now - last) : 16, dt = Math.min(100, elapsed);
    if (now - drew < Math.max(FRAME - 4, cost * 2)) { wake(); return; }
    last = now; drew = now;
    if (glide) { glide.k = Math.min(1, glide.k + dt / 900); const k = ease(glide.k), a = glide.from, b = glide.to; place({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, rotate: a.rotate + wrap(b.rotate - a.rotate) * k, tilt: a.tilt + (b.tilt - a.tilt) * k, rock: a.rock + (b.rock - a.rock) * k }); if (glide.k === 1) glide = null; }
    if (runs()) t = mod(t + Math.min(250, elapsed) / 1000 / (beat().beatSec || 0.8), 60);
    draw(); if (runs() || glide || dirty || waiting()) wake(); else last = 0;
  }
  function measure() { if (!host) return; const w = host.clientWidth, h = host.clientHeight, dpr = Math.min(win.devicePixelRatio || 1, 2); if (w && h && (w !== box.w || h !== box.h || dpr !== box.dpr)) { box = { w, h, dpr }; scan.fit(host, box); canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); } dirty = true; if (w && h) draw(); }
  /* Measured on the next frame, never inside the observer: a drawing writes the hint and the score, and what an observer's callback
     lays out again is a ResizeObserver loop, which WebKit reports as an error. */
  let due = 0; const soon = () => { if (!due) due = win.requestAnimationFrame(() => { due = 0; measure(); }); };
  const sizes = win.ResizeObserver ? new win.ResizeObserver(soon) : null, stop = () => { if (raf) win.cancelAnimationFrame(raf); raf = 0; last = 0; };
  const sight = win.IntersectionObserver ? new win.IntersectionObserver(es => { es.forEach(e => { shown[e.target === canvas ? 0 : 1] = e.isIntersecting; }); seen = shown[0] || shown[1]; if (seen) { dirty = true; wake(); } else stop(); }) : null, shown = [true, true];
  if (!sizes) win.addEventListener('resize', measure);
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) stop(); else { dirty = true; wake(); } });
  function attach(screen, bed) {
    if (sim().frozen === null) sim().frozen = !!page.env.reducedMotion();
    if (sizes) sizes.disconnect(); if (sight) sight.disconnect(); fingers.clear(); sliding = false; host = screen; room = bed; seen = shown[0] = shown[1] = true;
    screen.appendChild(canvas); bed.textContent = ''; bed.appendChild(body.canvas); if (!body.ok) { const p = doc.createElement('p'); p.className = 'sim-wait'; p.textContent = 'This device cannot draw the patient in 3D. The buttons and sliders still move the probe.'; bed.appendChild(p); }
    const f = at('[data-sim="freeze"]'); f.setAttribute('aria-pressed', String(sim().frozen)); f.innerHTML = freezeHtml(sim().frozen, page.env.icon);
    spoken = ''; measure(); if (sizes) sizes.observe(screen); if (sight) { sight.observe(canvas); sight.observe(body.canvas); } wake();
  }
  function detach() { stop(); if (sizes) sizes.disconnect(); if (sight) sight.disconnect(); if (canvas.parentNode) canvas.parentNode.removeChild(canvas); if (body.canvas.parentNode) body.canvas.parentNode.removeChild(body.canvas); host = room = null; scan.fit(null, box); box = { w: 0, h: 0, dpr: 1 }; glide = null; }   // the size goes with the large film, so the same size makes it again

  /* ── the hand ── */
  const fingers = new Map(); let sliding = false, twist = null;
  const spot = e => { const r = body.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const bearing = () => { const [a, b] = Array.from(fingers.values()); return { a: Math.atan2(b.y - a.y, b.x - a.x) / RAD, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  body.canvas.addEventListener('pointerdown', e => {
    if (e.button || fingers.size > 1) return; const q = spot(e); try { body.canvas.setPointerCapture(e.pointerId); } catch (_) { /* a pointer already gone */ }
    q.on = body.pick(q.x, q.y); fingers.set(e.pointerId, q); glide = null;
    if (fingers.size === 2) { sliding = false; twist = bearing(); return; }
    /* A touch on or beside the probe takes hold of it where it is, so it does not jump under the finger. */
    if (q.on) { const s = sim(), near = Math.hypot(q.on[0] - s.x, q.on[1] - s.y) < 4.5; q.by = near ? [s.x - q.on[0], s.y - q.on[1]] : [0, 0]; sliding = true; if (!near) place({ x: q.on[0], y: q.on[1] }); }
  });
  body.canvas.addEventListener('pointermove', e => {
    const q = fingers.get(e.pointerId); if (!q) return; const p = spot(e), dx = p.x - q.x, dy = p.y - q.y; q.x = p.x; q.y = p.y;
    if (fingers.size === 2) { const n = bearing(); place({ rotate: sim().rotate + wrap(n.a - twist.a) }); body.turn(n.x - twist.x, n.y - twist.y); twist = n; return; }
    if (q.on) { const on = body.pick(p.x, p.y); if (on) place({ x: on[0] + q.by[0], y: on[1] + q.by[1] }); } else { body.turn(dx, dy); dirty = true; wake(); }
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(k => body.canvas.addEventListener(k, e => { if (!fingers.delete(e.pointerId)) return; fingers.forEach(q => { q.on = null; }); if (!fingers.size) { sliding = false; dirty = true; wake(); } }));
  body.canvas.addEventListener('keydown', e => { const v = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!v) return; e.preventDefault(); e.stopPropagation(); glide = null; const k = e.shiftKey ? 1 : 0.3, s = sim(); place({ x: s.x + v[0] * k, y: s.y + v[1] * k }); });

  function press(what, value, b) {
    const s = sim(), deck = host.closest('.sim'), mark = q => deck.querySelectorAll('[data-sim="' + q + '"]').forEach(x => x.setAttribute('aria-pressed', String(x.getAttribute('data-value') === (s[q] || ''))));
    if (what === 'mode') { s.mode = value; mark('mode'); deck.querySelector('[data-dial="cursor"]').parentNode.querySelectorAll('input,button').forEach(x => { x.disabled = !cuts(value); }); }
    else if (what === 'freeze') { s.frozen = !s.frozen; b.setAttribute('aria-pressed', String(s.frozen)); b.innerHTML = freezeHtml(s.frozen, page.env.icon); }
    else if (what === 'names' || what === 'inside') { s[what] = !s[what]; b.setAttribute('aria-pressed', String(s[what])); }
    else if (what === 'look') body.look(value);
    else if (what === 'goal' || what === 'next') { s.goal = what === 'next' ? next(s) : value || null; s.run = null; mark('goal'); }
    else if (what === 'nudge') { const [k, by] = value.split(':'), q = DIALS.find(d => d[0] === k); dial(k, k === 'rotate' ? wrap(s[k] + Number(by)) : clamp(Math.round(s[k]) + Number(by), q[2], q[3])); }
    else if (what === 'show') { if (s.goal) { if (!s.run || s.run.done) s.run = root.EchoAcquire.begin(s.goal); root.EchoAcquire.help(s.run); go(goalOf(s.goal).pose); } }
    else if (what === 'site') { const w = SITES.find(q => q[0] === value), g = w[2] && goalOf(w[2]); go(g ? { x: g.x, y: g.y, rotate: s.rotate, tilt: 0, rock: 0 } : NOTCH); }
    dirty = true; wake();
  }
  function dial(k, v) { glide = null; if (k === 'rotate' || k === 'tilt' || k === 'rock') place({ [k]: v }); else { sim()[k] = v; dirty = true; wake(); } }
  return { refresh() { dirty = true; wake(); }, attach, detach, press, dial, state: () => ({ t, frozen: sim().frozen, running: !!raf, frames, found, axes, strip, pose: Object.assign({}, sim()), solid3d: body.ok, moving: !!glide }), canvas, body, film, get machine() { return scan.machine; } };
}

function mount(doc, env) {
  const deck = env.screen() === 'echo' ? doc.querySelector('.echo-studio .sim') : null;
  if (!deck) { if (rig) rig.detach(); return; }
  if (!page) {
    page = { doc, env };
    doc.addEventListener('click', e => { const b = e.target && e.target.closest ? e.target.closest('[data-sim]') : null; if (!b) return; if (b.getAttribute('data-sim') === 'again') { mount(doc, page.env); return; } if (rig) rig.press(b.getAttribute('data-sim'), b.getAttribute('data-value'), b); });
    doc.addEventListener('input', e => { const i = e.target; if (rig && i && i.hasAttribute && i.hasAttribute('data-dial')) rig.dial(i.getAttribute('data-dial'), Number(i.value)); });
  }
  page.env = env;
  const start = () => { const now = env.screen() === 'echo' ? doc.querySelector('.echo-studio .sim') : null; if (!now) return; if (!rig) rig = build(env); rig.attach(now.querySelector('.sim-screen'), now.querySelector('.sim-room')); };
  if (skin) { start(); return; }
  if (!loading) loading = bytesOf((root.ECHO_MEDIA || {}).torso, env.win()).then(b => { skin = root.EchoBody.torso(b); });
  loading.then(start, () => { loading = null; const w = doc.querySelector('.sim-wait'); if (w) w.innerHTML = 'The patient could not be loaded. <button type="button" class="echo-key" data-sim="again" data-value="">Try again</button>'; });
}

root.EchoSimUI = { html, mount, cue, next, fresh, NAMES, HOLD, view: () => rig };
})(typeof window !== 'undefined' ? window : module.exports);
