#!/usr/bin/env node
/* ═════════════════════════════════════════════
   echo-torso.js — bakes assets/echo/torso.bin, the patient of Echo Studio's simulator, from MakeHuman's base mesh.

     node tools/echo-torso.js <base.obj> <caucasian-male-young.target> <universal-male-young-maxmuscle-averageweight.target>

   The three inputs are MakeHuman's own files (makehuman/data/3dobjs and makehuman/data/targets/macrodetails), each
   released CC0 in September 2020; assets/echo/ATTRIBUTION.md has where they came from. They are not kept here.

   What it keeps is the trunk, the neck and the tops of the arms, as the cage of four-sided faces the model is made of;
   src/core/echobody.js smooths it when it is read. Little-endian:
     'ECT1', uint32 vertices, uint32 faces, 6 float32 (the least and the greatest corner, cm), then
     vertices x 3 uint16 between those corners, then faces x 4 uint16.
   Centimetres: x to the patient's left, y to the head, z to the front.
   ═════════════════════════════════════════════ */
'use strict';
const fs = require('fs'), path = require('path');

const MUSCLE = 0.35, LOW = 8, HIGH = 76, WIDE = 47;
const [obj, male, muscle] = process.argv.slice(2);
if (!muscle) { console.error('usage: node tools/echo-torso.js <base.obj> <male.target> <muscle.target>'); process.exit(1); }

const V = [], F = []; let group = '';
for (const line of fs.readFileSync(obj, 'utf8').split('\n')) {
  const p = line.trim().split(/\s+/);
  if (p[0] === 'v') V.push(p.slice(1, 4).map(Number));
  else if (p[0] === 'g') group = p[1];
  else if (p[0] === 'f' && group === 'body') F.push(p.slice(1).map(x => parseInt(x, 10) - 1));
}
for (const [file, weight] of [[male, 1], [muscle, MUSCLE]]) for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
  if (!line || line[0] === '#') continue;
  const p = line.trim().split(/\s+/).map(Number); if (p.length < 4) continue;
  for (let k = 0; k < 3; k++) V[p[0]][k] += weight * p[k + 1];
}
V.forEach(v => { for (let k = 0; k < 3; k++) v[k] *= 10; });       // the model is in decimetres

const keep = F.filter(f => f.every(i => V[i][1] > LOW && V[i][1] < HIGH && Math.abs(V[i][0]) < WIDE)).map(f => f.length === 4 ? f : [f[0], f[1], f[2], f[2]]);
const at = new Map(), P = [];
const faces = keep.map(f => f.map(i => { if (!at.has(i)) { at.set(i, P.length); P.push(V[i]); } return at.get(i); }));
const lo = [0, 1, 2].map(k => Math.min(...P.map(p => p[k]))), hi = [0, 1, 2].map(k => Math.max(...P.map(p => p[k])));
const out = Buffer.alloc(36 + P.length * 6 + faces.length * 8);
out.write('ECT1', 0, 'latin1'); out.writeUInt32LE(P.length, 4); out.writeUInt32LE(faces.length, 8);
lo.concat(hi).forEach((v, i) => out.writeFloatLE(v, 12 + i * 4));
P.forEach((p, i) => p.forEach((v, k) => out.writeUInt16LE(Math.round((v - lo[k]) / (hi[k] - lo[k]) * 65535), 36 + (i * 3 + k) * 2)));
faces.forEach((f, i) => f.forEach((v, k) => out.writeUInt16LE(v, 36 + P.length * 6 + (i * 4 + k) * 2)));
const to = path.join(__dirname, '..', 'assets', 'echo', 'torso.bin');
fs.writeFileSync(to, out);
console.log(P.length + ' vertices, ' + faces.length + ' faces, ' + out.length + ' bytes: ' + path.relative(process.cwd(), to));
