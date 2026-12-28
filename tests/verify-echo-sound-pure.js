#!/usr/bin/env node
/*
 * Echo Studio heart sounds, timed to the same beat the picture reads.
 *
 *   node tests/verify-echo-sound-pure.js
 *
 * Circulation is not loaded. Display gain is not an input.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const ROOT = path.join(__dirname, '..');
const shim = {}; shim.window = shim; vm.createContext(shim);
for (const rel of ['core/echo', 'core/echobeats', 'core/echoheart', 'core/echosigns', 'core/echosound'])
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', rel + '.js'), 'utf8'), shim, { filename: rel });
const S = shim.EchoSound, H = shim.EchoHeart;

head('sounds follow the picture beat');
ok('EchoSound loaded without Circulation', !!S && typeof shim.Circulation === 'undefined');
const src = require('./_source.js').blankComments(fs.readFileSync(path.join(ROOT, 'src/core/echosound.js'), 'utf8'));
ok('the sound module does not name Circulation or display gain', !/Circulation/.test(src) && !/\bgain\b/.test(src));

const normal = S.render('normal');
ok('a normal beat has a mitral close and an aortic close',
   normal.events.some(e => e.id === 'mc') && normal.events.some(e => e.id === 'ac'),
   normal.events.map(e => e.id + '@' + e.at.toFixed(2)).join(' '));
const mc = normal.events.find(e => e.id === 'mc').at, ac = normal.events.find(e => e.id === 'ac').at;
ok('S1 is louder at mitral closure than in mid-diastole',
   S.energy(normal.samples, normal.rate, normal.beatSec, mc, mc + 0.03) > 4 * S.energy(normal.samples, normal.rate, normal.beatSec, 0.90, 0.96),
   S.energy(normal.samples, normal.rate, normal.beatSec, mc, mc + 0.03).toFixed(4));

head('murmurs sit in the valve window');
{
  const as = S.render('as'), ar = S.render('ar'), mr = S.render('mr');
  const asSys = S.energy(as.samples, as.rate, as.beatSec, 0.32, 0.55);
  const asDia = S.energy(as.samples, as.rate, as.beatSec, 0.78, 0.92);
  ok('aortic stenosis is louder in systole than in diastole', asSys > asDia * 2, asSys.toFixed(4) + ' vs ' + asDia.toFixed(4));
  const arDia = S.energy(ar.samples, ar.rate, ar.beatSec, 0.70, 0.92);
  const arSys = S.energy(ar.samples, ar.rate, ar.beatSec, 0.34, 0.52);
  ok('aortic regurgitation is louder in diastole than in mid-systole', arDia > arSys * 1.5, arDia.toFixed(4) + ' vs ' + arSys.toFixed(4));
  const mrSys = S.energy(mr.samples, mr.rate, mr.beatSec, 0.32, 0.55);
  const nSys = S.energy(normal.samples, normal.rate, normal.beatSec, 0.32, 0.55);
  ok('mitral regurgitation is louder in systole than the normal heart', mrSys > nSys * 2, mrSys.toFixed(4) + ' vs ' + nSys.toFixed(4));
  ok('the same heart renders the same samples', S.render('as').samples[100] === as.samples[100]);
  ok('changing the heart changes the samples', S.render('ar').samples[200] !== as.samples[200]);
  const tr = S.render('tr'), ps = S.render('ps'), pr = S.render('pr');
  ok('tricuspid regurgitation is louder in systole than in diastole',
     S.energy(tr.samples, tr.rate, tr.beatSec, 0.32, 0.55) > 2 * S.energy(tr.samples, tr.rate, tr.beatSec, 0.78, 0.92));
  ok('pulmonic stenosis is louder in systole than in diastole',
     S.energy(ps.samples, ps.rate, ps.beatSec, 0.32, 0.55) > 2 * S.energy(ps.samples, ps.rate, ps.beatSec, 0.78, 0.92));
  ok('pulmonary regurgitation is louder in diastole than in mid-systole',
     S.energy(pr.samples, pr.rate, pr.beatSec, 0.70, 0.92) > 1.5 * S.energy(pr.samples, pr.rate, pr.beatSec, 0.34, 0.52));
  const plflg = S.render('plflg'), fmr = S.render('fmr');
  ok('paradoxical low-flow stenosis is louder in systole than in diastole',
     S.energy(plflg.samples, plflg.rate, plflg.beatSec, 0.32, 0.55) > 2 * S.energy(plflg.samples, plflg.rate, plflg.beatSec, 0.78, 0.92));
  ok('functional mitral regurgitation is louder in systole than the normal heart',
     S.energy(fmr.samples, fmr.rate, fmr.beatSec, 0.32, 0.55) > 2 * S.energy(normal.samples, normal.rate, normal.beatSec, 0.32, 0.55));
  const amr = S.render('amr');
  const amrMc = amr.events.find(e => e.id === 'mc').at, amrAc = amr.events.find(e => e.id === 'ac').at;
  const amrMid = (amrMc + amrAc) / 2;
  const amrSys = S.energy(amr.samples, amr.rate, amr.beatSec, amrMid, amrMid + 0.06);
  const nMid = S.energy(normal.samples, normal.rate, normal.beatSec, amrMid, amrMid + 0.06);
  ok('acute mitral regurgitation is louder between its clicks than the normal heart is in that same stretch',
     amrAc > amrMc + 0.08 && amrSys > 2 * nMid && amrSys > 2 * S.energy(amr.samples, amr.rate, amr.beatSec, 0.78, 0.92),
     amrSys.toFixed(4) + ' vs normal ' + nMid.toFixed(4) + ', clicks ' + amrMc.toFixed(2) + '–' + amrAc.toFixed(2));
  const pms = S.render('pms');
  ok('prosthetic mitral stenosis is louder in diastole than in mid-systole',
     S.energy(pms.samples, pms.rate, pms.beatSec, 0.70, 0.92) > 1.5 * S.energy(pms.samples, pms.rate, pms.beatSec, 0.34, 0.52));
}
{
  /* One nominal beat stood for them all, and was heard over a picture of five. */
  const H = shim.EchoHeart, own = H.beat('normal'), n = own.n / own.beats, ch = {}; Object.keys(own.ch).forEach(k => { const a = new Float32Array(3 * n); for (let i = 0; i < a.length; i++) a[i] = own.ch[k].a[i % n]; ch[k] = { a, lo: own.ch[k].lo, hi: own.ch[k].hi }; });
  const single = S.render('normal'); H.useBeat('normal', { n: 3 * n, beats: 3, beatSec: 0.8, hr: 75, rhythm: 'afib', ch }); const all = S.render('normal'); H.useBeat('normal', null);
  ok('in fibrillation every beat that was kept is heard', all.samples.length === 3 * single.samples.length && all.events.length === 3 * single.events.length, all.events.length + ' clicks for ' + single.events.length);
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
