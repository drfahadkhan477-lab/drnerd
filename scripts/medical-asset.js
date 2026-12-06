'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const bundled = path.resolve(__dirname, '../assets/medical-heart/heart.glb');
const maxBytes = 5 * 1024 * 1024;
const maxTriangles = 180000;

function inspect(bytes) {
  if (bytes.length < 20 || bytes.toString('ascii', 0, 4) !== 'glTF' ||
      bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length ||
      bytes.toString('ascii', 16, 20) !== 'JSON') {
    throw new Error('SYSTOLE_HERO_GLB must name a glTF 2.0 binary model');
  }
  const doc = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  let triangles = 0;
  for (const mesh of doc.meshes) {
    for (const primitive of mesh.primitives) {
      const count = doc.accessors[primitive.indices ?? primitive.attributes.POSITION].count;
      if (primitive.mode == null || primitive.mode === 4) triangles += count / 3;
      else if (primitive.mode === 5 || primitive.mode === 6) triangles += Math.max(0, count - 2);
    }
  }
  return { triangles, fits: bytes.length <= maxBytes && triangles <= maxTriangles };
}

function loadMedicalAsset(file = bundled) {
  if (!file || (file === bundled && !fs.existsSync(file))) return null;
  const source = fs.readFileSync(file);
  const before = inspect(source);
  if (before.fits) return source;
  if (path.resolve(file) === bundled) throw new Error('Prepare the bundled medical heart from the R2 source before packaging it.');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'systole-hero-'));
  try {
    const out = path.join(dir, 'hero.glb');
    // A target count works with both the R2 master and the previously reduced GLB.
    // The error tolerance lets the simplifier retain detail around the fittings.
    const ratio = Math.min(1, 112000 / Math.max(1, before.triangles)).toFixed(3);
    const args = ['optimize', path.resolve(file), out, '--compress', 'quantize',
      '--simplify-ratio', ratio, '--simplify-error', '0.001', '--texture-compress', 'auto',
      '--texture-size', '2048', '--palette', 'false', '--instance', 'false'];
    if (process.env.SYSTOLE_GLTF_CLI) {
      execFileSync(process.execPath, [process.env.SYSTOLE_GLTF_CLI, ...args], { stdio: 'inherit' });
    } else {
      const npm = process.env.npm_execpath;
      if (!npm) throw new Error('Preparing this hero requires npm run pwa, or SYSTOLE_GLTF_CLI pointing to gltf-transform/bin/cli.js.');
      execFileSync(process.execPath, [npm, 'exec', '--yes', '--package=@gltf-transform/cli@4.4.0',
        '--', 'gltf-transform', ...args], { stdio: 'inherit' });
    }
    const web = fs.readFileSync(out);
    const after = inspect(web);
    if (!after.fits) throw new Error('The optimized hero exceeds the 5 MiB or 180,000 triangle budget.');
    console.log('Mechanical hero: ' + before.triangles + ' → ' + after.triangles +
      ' triangles, ' + source.length + ' → ' + web.length + ' bytes');
    return web;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = { loadMedicalAsset };
