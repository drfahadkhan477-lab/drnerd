/* ═════════════════════════════════════════════
   echosound.js — heart sounds timed to the Echo beat on the screen.

   S1 is placed where the mitral valve shuts, S2 where the aortic valve shuts,
   both read from the same baked or live beat the picture uses. A murmur is
   sound only in the part of the beat its valve makes it: aortic stenosis while
   that valve is open, mitral regurgitation while the mitral valve is shut,
   aortic regurgitation after the aortic valve shuts, mitral stenosis while
   the mitral valve is open. Nothing here loads Circulation.

     render(id, over)   { samples, rate, beatSec, events }
     energy(samples, rate, t0, t1)   mean square between two times in the beat

   Display gain is not an input. Pure synthesis: no DOM, no clock.
   ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const EchoHeart = root.EchoHeart || (typeof require === 'function' ? require('./echoheart.js').EchoHeart : null);
const RATE = 4000;

function openAt(id, valve, t) { return EchoHeart.read(EchoHeart.beat(id), valve, t) > 0.05; }
/* How many beats are rendered: one, or in fibrillation all that were kept, for none stands for the others. */
const spanOf = id => { const b = EchoHeart.beat(id); return b.rhythm === 'afib' ? b.beats || 1 : 1; };
function events(id) {
  const out = [], n = 512 * spanOf(id);
  for (let i = 0; i < n; i++) {
    const t0 = i / 512, t1 = (i + 1) / 512;
    if (openAt(id, 'zmv', t0) !== openAt(id, 'zmv', t1)) out.push({ id: openAt(id, 'zmv', t1) ? 'mo' : 'mc', at: t1 });
    if (openAt(id, 'zav', t0) !== openAt(id, 'zav', t1)) out.push({ id: openAt(id, 'zav', t1) ? 'ao' : 'ac', at: t1 });
  }
  return out;
}
function click(buf, rate, at, amp) {
  const i0 = Math.round(at * rate), n = Math.round(0.018 * rate);
  for (let i = 0; i < n && i0 + i < buf.length; i++) {
    const e = Math.exp(-i / (0.004 * rate));
    buf[i0 + i] += amp * e * Math.sin(2 * Math.PI * 80 * i / rate);
  }
}
function murmur(buf, rate, beatSec, on, amp, hz) {
  for (let i = 0; i < buf.length; i++) {
    const t = i / rate / beatSec;
    if (!on(t)) continue;
    buf[i] += amp * Math.sin(2 * Math.PI * hz * i / rate) * (0.55 + 0.45 * Math.sin(2 * Math.PI * 7 * i / rate));
  }
}
function render(id) {
  id = EchoHeart.CASES[id] ? id : 'normal';
  const beat = EchoHeart.beat(id), beatSec = beat.beatSec || 0.8, rate = RATE;
  const samples = new Float32Array(Math.round(beatSec * spanOf(id) * rate));
  const ev = events(id);
  ev.forEach(e => { if (e.id === 'mc') click(samples, rate, e.at * beatSec, 0.7); if (e.id === 'ac') click(samples, rate, e.at * beatSec, 0.55); });
  const u = t => EchoHeart.read(beat, 'uav', t), m = t => EchoHeart.read(beat, 'umv', t);
  const tr = t => EchoHeart.read(beat, 'utr', t), pv = t => EchoHeart.read(beat, 'upv', t);
  if (id === 'as' || id === 'lflg' || id === 'plflg' || id === 'hcm') murmur(samples, rate, beatSec, t => openAt(id, 'zav', t) && Math.abs(id === 'hcm' ? EchoHeart.state(id, t).ulvot : u(t)) > 0.4, 0.22, 180);
  if (id === 'mr' || id === 'fmr' || id === 'amr') murmur(samples, rate, beatSec, t => !openAt(id, 'zmv', t) && m(t) < -0.2, 0.2, 260);
  if (id === 'ar') murmur(samples, rate, beatSec, t => !openAt(id, 'zav', t) && u(t) < -0.2, 0.2, 320);
  if (id === 'ms' || id === 'pms') murmur(samples, rate, beatSec, t => openAt(id, 'zmv', t) && m(t) > 0.4, 0.16, 70);
  if (id === 'tr') murmur(samples, rate, beatSec, t => !openAt(id, 'ztv', t) && tr(t) > 0.8, 0.2, 240);
  if (id === 'ps') murmur(samples, rate, beatSec, t => openAt(id, 'zpv', t) && pv(t) > 1.2, 0.2, 200);
  if (id === 'pr') murmur(samples, rate, beatSec, t => !openAt(id, 'zpv', t) && pv(t) < -0.2, 0.18, 300);
  return { samples, rate, beatSec, events: ev, id };
}
function energy(samples, rate, beatSec, t0, t1) {
  const a = Math.max(0, Math.floor(t0 * beatSec * rate)), b = Math.min(samples.length, Math.ceil(t1 * beatSec * rate));
  let s = 0, n = 0;
  for (let i = a; i < b; i++) { s += samples[i] * samples[i]; n++; }
  return n ? s / n : 0;
}

root.EchoSound = { RATE, render, events, energy };
})(typeof window !== 'undefined' ? window : module.exports);
