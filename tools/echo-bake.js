#!/usr/bin/env node
'use strict';
/*
 * Runs the circulation engine once for each heart Echo Studio draws, and writes src/core/echobeats.js.
 *
 *   node tools/echo-bake.js            write it
 *   node tools/echo-bake.js --check    say whether it is what the engine gives now (status 1 when it is not)
 *
 * The recipes are EchoHeart.CASES (src/core/echoheart.js): a preset of the engine's own or none, and the changes on it.
 * Each is run to a steady state and one beat kept, or, for the two diagnoses that breathing explains, one breath of five.
 * Twelve channels, 64 samples to a beat, each written as one character for one of 64 levels between the channel's lowest
 * and highest, which are kept as numbers: a peak read from them is the engine's own.
 *
 * A velocity is what continuous-wave Doppler would read: forward, the flow over the area that is open; backward through
 * a leaking valve, and across the tricuspid valve, Bernoulli's from the pressure across it.
 *
 * Run it again after a change to the engine or to a recipe. tests/verify-echoheart-pure.js calls bake() and compares.
 */
const fs = require('fs');
const path = require('path');
const { Circulation } = require('../src/core/circulation.js');
const { EchoHeart } = require('../src/core/echoheart.js');

const FILE = path.join(__dirname, '..', 'src', 'core', 'echobeats.js');
const N = 64, SECONDS = 40;
const CHANNELS = ['vlv', 'vrv', 'vla', 'vra', 'zmv', 'zav', 'ztv', 'zpv', 'umv', 'uav', 'utr', 'upv'];
const round = x => +x.toPrecision(5);

function deep(a, b) {
  const o = Object.assign({}, a);
  for (const k of Object.keys(b || {})) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? deep(a[k] || {}, b[k]) : b[k];
  return o;
}
/* Every heart, and every version of one (EchoHeart.VERSIONS), under the name its beat is kept by: 'as', 'as~1'. */
const names = () => [].concat(...Object.keys(EchoHeart.CASES).map(id => [id].concat((EchoHeart.VERSIONS[id] || []).map((_, i) => id + '~' + (i + 1)))));
/* The engine's settings for a recipe: BASE, then the preset it starts from, then its own changes. */
function recipe(name) {
  const [id, k] = name.split('~'); EchoHeart.useVersion(id, Number(k) || 0);
  const c = EchoHeart.CASES[id]; EchoHeart.useVersion(id, 0); const p = deep(deep(EchoHeart.BASE, c.from ? Circulation.PRESETS[c.from] : {}), c.engine);
  return c.beats ? p : deep(p, { resp: { depth: 0 } });
}
function run(id) {
  const beats = EchoHeart.CASES[id.split('~')[0]].beats || 1, dt = 0.0005, r = Circulation.simulate(recipe(id), { seconds: SECONDS, dt, keep: beats * 0.8, every: Math.round(0.8 / N / dt) });
  if (Math.abs(r.beat - 0.8) > 1e-9 || r.t.length < beats * N) throw new Error(id + ': the engine gave ' + r.t.length + ' samples of a ' + r.beat + ' s beat');
  const V = r.p.valves, through = (q, area, z) => q > 0 ? q / (area * Math.max(0.3, z)) / 100 : 0, across = (up, down) => Math.sqrt(Math.max(0, up - down) / 4);
  const ch = {}; CHANNELS.forEach(c => { ch[c] = []; });
  for (let i = 0; i < beats * N; i++) {
    ch.vlv.push(r.v.lv[i]); ch.vrv.push(r.v.rv[i]); ch.vla.push(r.v.la[i]); ch.vra.push(r.v.ra[i]);
    ch.zmv.push(r.zmv[i]); ch.zav.push(r.zav[i]); ch.ztv.push(r.ztv[i]); ch.zpv.push(r.zpv[i]);
    ch.umv.push(r.qmv[i] > 0 ? through(r.qmv[i], V.mitral[0], r.zmv[i]) : V.mitral[1] ? -across(r.plv[i], r.pla[i]) : 0);
    ch.uav.push(r.qav[i] > 0 ? through(r.qav[i], V.aortic[0], r.zav[i]) : V.aortic[1] && r.zav[i] < 0.05 ? -across(r.pao[i], r.plv[i]) : 0); ch.utr.push(across(r.prv[i], r.pra[i])); ch.upv.push(r.qpv[i] > 0 ? through(r.qpv[i], V.pulmonic[0], r.zpv[i]) : V.pulmonic[1] && r.zpv[i] < 0.05 ? -across(r.ppa[i], r.prv[i]) : 0);
  }
  return { beats, ch, params: r.p, raw: r };
}
function bake() {
  const data = {};
  for (const id of names()) {
    const r = run(id), lo = [], hi = []; let s = '';
    for (const c of CHANNELS) {
      const a = r.ch[c], l = Math.min(...a), h = Math.max(...a); lo.push(round(l)); hi.push(round(h));
      for (const x of a) s += EchoHeart.LEVELS[h > l ? Math.round((x - l) / (h - l) * 63) : 0];
    }
    data[id] = { beats: r.beats, lo, hi, s };
  }
  return { n: N, channels: CHANNELS, data };
}
function text(b) {
  const rows = Object.keys(b.data).map(id => { const d = b.data[id], lines = d.s.match(/.{1,128}/g).map(l => `    '${l}'`).join(' +\n');
    return `  '${id}': { beats: ${d.beats}, lo: ${JSON.stringify(d.lo)}, hi: ${JSON.stringify(d.hi)}, s:\n${lines} },`; });
  return `/* echobeats.js — the beats Echo Studio's live picture is drawn from. Written by tools/echo-bake.js, which runs
   src/core/circulation.js for each recipe in src/core/echoheart.js; not by hand. tests/verify-echoheart-pure.js runs the
   engine again and compares. The channels, for each case in this order: ${b.channels.slice(0, 8).join(' ')}
   ${b.channels.slice(8).join(' ')}: chamber volumes in mL, how far each valve is open, velocities in m/s. */
(function (root) {
'use strict';
root.EchoBeats = { n: ${b.n}, channels: ${JSON.stringify(b.channels).replace(/"/g, "'").replace(/,/g, ', ')}, data: {
${rows.join('\n')}
} };
})(typeof window !== 'undefined' ? window : module.exports);
`;
}
module.exports = { bake, run, recipe, names, text, FILE, CHANNELS };

if (require.main === module) {
  const now = text(bake()), was = fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8') : '';
  if (process.argv.includes('--check')) {
    console.log(now === was ? 'echobeats.js is what the engine gives.' : 'echobeats.js is not what the engine gives now: run node tools/echo-bake.js');
    process.exit(now === was ? 0 : 1);
  }
  fs.writeFileSync(FILE, now);
  console.log(`wrote src/core/echobeats.js (${(now.length / 1024).toFixed(1)} KB, ${names().length} hearts and versions)`);
}
