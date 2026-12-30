#!/usr/bin/env node
/**
 * Importing files into the reference library, src/app/refimporter.js, over a picker, files and storage written here, with the
 * real src/core/refimport.js reading the notes and finding their figures (roadmap E1).
 *
 *   node tests/verify-refimporter-pure.js
 *
 * An import that loses something says so. The picker takes notes, zips of them and figures, several at once; each text file
 * becomes the notes its sections make, each with its figures stored and linked; a zip's texts are read and its figures found
 * by path, and macOS's __MACOSX shadows are left out; a link to the web, a data: URL or a figure already stored is left as it
 * is; a figure not there, not an image, or not stored is left visible and counted; the one-line summary says what was added,
 * linked, not found, unreadable or not saved, in the singular where it is one; and "linked" means saved, so the figures are
 * flushed before it is said. And the page keeps both names as one line each, beside an env with every part the module asks
 * for. tests/verify-assets.js imports real files into the built app.
 */
'use strict';
process.on('uncaughtException', e => { console.log('  FAIL  the suite threw  → ' + e.stack); process.exit(1); });
process.on('unhandledRejection', e => { console.log('  FAIL  the suite threw  → ' + (e && e.stack || e)); process.exit(1); });
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');   // scans of this repository's own source read it through this (REVIEW-2026-12-14 finding 15)

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const ROOT = path.join(__dirname, '..');
const MOD = fs.readFileSync(path.join(ROOT, 'src', 'app', 'refimporter.js'), 'utf8');
const RI = (() => { const c = {}; vm.createContext(c); vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'core', 'refimport.js'), 'utf8'), c); return c.RefImport; })();

const bytes = s => new Uint8Array(Buffer.from(s));
const body0 = w => (w.notes[0] || {}).body;
/* A picked file: text and bytes, or a read that fails. */
const file = (name, body, o = {}) => ({ name, webkitRelativePath: o.rel || '',
  text: async () => { if (o.broken) throw new Error('unreadable'); return body; },
  arrayBuffer: async () => { if (o.broken) throw new Error('unreadable'); return bytes(body).buffer; } });

function world(over = {}) {
  const toasts = [], notes = [], stored = [], made = [], calls = [];
  const ctx = { document: { createElement: t => { const el = { tag: t, clicked: 0, click() { el.clicked++; } }; made.push(el); return el; } },
    TextDecoder, Uint8Array };
  vm.createContext(ctx);
  vm.runInContext(MOD, ctx);
  const RefAssets = over.noAssets ? undefined : {
    isImageName: n => /\.(png|jpe?g|gif|webp)$/i.test(n),
    add: (b, n) => { if (/nostore/.test(n)) return null; stored.push([n, Buffer.from(b).toString()]); return 'k' + stored.length; },
    flush: async () => { calls.push('flush'); return over.flush !== false; },
  };
  const env = {
    toast: m => toasts.push(m), render: () => calls.push('render'),
    refAdd: (t, b, g, s) => notes.push({ title: t, body: b, tags: g, source: s }), flushNotes: async () => { calls.push('notes flushed'); return over.kept !== false; },
    parseImportText: (r, n) => { if (/explode/.test(n)) throw new Error('bad'); return RI.parse(r, n); },
    refResolveAsset: (r, p, n) => RI.resolveAsset(r, p, n),
    blobBytes: f => f.arrayBuffer(), blobText: f => f.text(),
    ZipRead: () => over.zip ? { read: async () => over.zip } : undefined,
    RefAssets: () => RefAssets,
  };
  const M = ctx.RefImporter;
  return { toasts, notes, stored, made, calls, env, M,
    pick: async files => { M.pick(env); const inp = made[made.length - 1]; inp.files = files; await inp.onchange(); return inp; },
    last: () => toasts[toasts.length - 1] };
}

(async () => {
  head('the picker');
  {
    const w = world(); w.M.pick(w.env); const inp = w.made[0];
    ok('a file input, several files at once, opened at once', inp.tag === 'input' && inp.type === 'file' && inp.multiple === true && inp.clicked === 1);
    ok('it takes notes, zips of them and figures', ['.md', '.txt', '.json', '.zip', '.png', '.jpg', 'image/*', 'application/zip', 'text/markdown'].every(a => inp.accept.split(',').includes(a)), inp.accept);
    inp.files = []; await inp.onchange();
    ok('nothing picked: nothing said, nothing added', w.toasts.length === 0 && w.notes.length === 0 && !w.calls.includes('render'));
  }

  head('notes');
  {
    const w = world();
    await w.pick([file('valves.md', '---\ntitle: Valves\ntags: as\nsource: my book\n---\n# Stenosis\nNarrow.\n# Regurgitation\nLeaky.')]);
    ok('it says it is reading first', w.toasts[0] === 'Reading…');
    ok('a file becomes one note per section, with its title, tags and source', w.notes.length === 2 && w.notes[0].title === 'Valves — Stenosis' && w.notes[0].tags === 'as' && w.notes[0].source === 'my book', JSON.stringify(w.notes.map(n => n.title)));
    ok('the library is drawn again, and the summary counts the notes', w.calls.includes('render') && w.last() === 'Added 2 notes', w.last());
    const one = world(); await one.pick([file('a.txt', 'Just one note.')]);
    ok('one note is a note', one.last() === 'Added 1 note', one.last());
    ok('added means saved: the notes are on the device before it is said', w.calls.indexOf('notes flushed') >= 0 && w.calls.indexOf('notes flushed') < w.calls.indexOf('render'), w.calls.join());
    const lost = world({ kept: false }); await lost.pick([file('a.md', '# T\n\nBody')]);
    ok('and notes that could not be are said not to survive a reload', /^Added 1 note · the notes could not be saved on this device and will not survive a reload$/.test(lost.last()), lost.last());
  }

  head('figures');
  {
    const w = world();
    await w.pick([file('n.md', '# A\nSee ![the valve](img/v.png) and ![gone](nope.png).'), file('v.png', 'PNGBYTES', { rel: 'img/v.png' })]);
    const body = (w.notes[0] || {}).body || '';
    ok('a figure picked with the note is stored, and its link is now its key', body.includes('![the valve](refimg://k1)') && w.stored[0][1] === 'PNGBYTES', body);
    ok('one that is not there is left visible', body.includes('![gone](nope.png)'));
    ok('and the summary says what was linked and what was not found', w.last() === 'Added 1 note · 1 figure linked · 1 image not found (nope.png)', w.last());
    ok('linked means saved: the figures are flushed before it is said', w.calls.indexOf('flush') >= 0 && w.calls.indexOf('flush') < w.calls.indexOf('render'));
    const many = world(); await many.pick([file('n.md', '![a](a.png) ![b](b.png) ![c](c.png)')]);
    ok('more than two not found: the first two named, and the rest elided', many.last().endsWith('3 images not found (a.png, b.png…)'), many.last());
    const left = world(); await left.pick([file('n.md', '![w](https://x.org/a.png) ![d](data:image/png;base64,AA) ![s](refimg://k9)')]);
    ok('a link to the web, a data: URL or a stored figure is left as it is, and not counted', body0(left) === '![w](https://x.org/a.png) ![d](data:image/png;base64,AA) ![s](refimg://k9)' && left.last() === 'Added 1 note', left.last());
    const pdf = world(); await pdf.pick([file('n.md', '![p](paper.pdf)'), file('paper.pdf', '%PDF')]);
    ok('a file that is not an image is not stored, and counts as not found', pdf.stored.length === 0 && body0(pdf) === '![p](paper.pdf)' && /1 image not found/.test(pdf.last()), pdf.last());
    const ns = world(); await ns.pick([file('n.md', '![x](nostore.png)'), file('nostore.png', 'X')]);
    ok('one the store refuses is not found either', /1 image not found/.test(ns.last()) && body0(ns) === '![x](nostore.png)', ns.last());
    const none = world({ noAssets: true }); await none.pick([file('n.md', '![x](v.png)'), file('v.png', 'X')]);
    ok('and with no figure store at all, nothing is linked', body0(none) === '![x](v.png)' && /1 image not found/.test(none.last()), none.last());
    const lost = world({ flush: false }); await lost.pick([file('n.md', '![x](v.png)'), file('v.png', 'X')]);
    ok('figures that could not be saved are said not to survive a reload', /figures could not be saved on this device and will not survive a reload/.test(lost.last()), lost.last());
    const nolink = world(); await nolink.pick([file('n.md', 'no figures')]);
    ok('and nothing is flushed when nothing was linked', !nolink.calls.includes('flush'));
  }

  head('zips');
  {
    const zip = { files: [
      { name: 'notes/a.md', bytes: bytes('# A\n![f](fig/x.png)') },
      { name: 'notes/fig/x.png', bytes: bytes('XPNG') },
      { name: 'other/x.png', bytes: bytes('NOT THIS ONE') },
      { name: '__MACOSX/notes/._a.md', bytes: bytes('# shadow') },
      { name: 'notes/._b.md', bytes: bytes('# shadow') },
    ], skipped: ['bad1', 'bad2'] };
    const w = world({ zip }); await w.pick([file('pack.zip', 'ZIP')]);
    ok('a zip\'s notes are read, its macOS shadows left out', w.notes.length === 1 && w.notes[0].title === 'A', JSON.stringify(w.notes.map(n => n.title)));
    ok('and its figures found by their path inside it, not just their name', (body0(w) || '').includes('refimg://k1') && w.stored.length === 1 && w.stored[0][1] === 'XPNG', body0(w));
    ok('its unreadable entries are counted', w.last() === 'Added 1 note · 1 figure linked · 2 zip entries unreadable', w.last());
    const one = world({ zip: { files: [], skipped: ['x'] } }); await one.pick([file('p.zip', 'Z')]);
    ok('one unreadable entry is an entry', one.last() === 'Added 0 notes · 1 zip entry unreadable', one.last());
  }

  head('what cannot be read');
  {
    const w = world(); await w.pick([file('a.md', '# A\nok'), file('b.md', '', { broken: true }), file('explode.md', '# B')]);
    ok('a file that cannot be read, or parsed, is counted, and the rest still added', w.notes.length === 1 && w.last() === 'Added 1 note · 2 files could not be read', w.last());
    const one = world(); await one.pick([file('b.md', '', { broken: true })]);
    ok('one file is a file', one.last() === 'Added 0 notes · 1 file could not be read', one.last());
  }

  head('absorb, on its own');
  {
    const w = world(), report = { linked: 0, missing: [] };
    ok('no body is an empty one, and a body with no figures is left as it is', w.M.absorb(null, {}, {}, report, w.env) === '' && w.M.absorb('plain', {}, {}, report, w.env) === 'plain' && report.missing.length === 0);
  }

  head('the page keeps the names, and hands the module every part it asks for');
  {
    const app = blankComments(fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8'));
    const lines = ['function refAbsorbImages(body, byPath, byName, report){ return RefImporter.absorb(body,byPath,byName,report,REF_IMPORTER_ENV); }',
      'function refImportText(){ return RefImporter.pick(REF_IMPORTER_ENV); }'];
    /* blobBytes and blobText moved here in E1 part 7n, as bytes() and text(); the page keeps each name as one line. */
    ok('refImportText, refAbsorbImages, blobBytes and blobText are one line each into the module',
       lines.every(l => app.split(l).length === 2) && app.split('\nfunction blobBytes(f){ return RefImporter.bytes(f); }').length === 2 &&
       app.split('\nfunction blobText(f){ return RefImporter.text(f); }').length === 2);
    /* What they do: a Blob's own method where it has one, else FileReader, whose error rejects. */
    const R = require('../src/app/refimporter.js').RefImporter;
    const realFR = global.FileReader;
    const reads = [];
    global.FileReader = function () { const r = this; this.readAsArrayBuffer = f => { reads.push('bytes ' + f.name); setImmediate(() => { if (f.bad) { r.error = new Error('denied'); r.onerror(); } else { r.result = 'AB:' + f.name; r.onload(); } }); };
      this.readAsText = f => { reads.push('text ' + f.name); setImmediate(() => { r.result = 'T:' + f.name; r.onload(); }); }; };
    {
      try {
        const own = await R.bytes({ name: 'a', arrayBuffer: () => Promise.resolve('own-ab') }), ownT = await R.text({ name: 'a', text: () => Promise.resolve('own-t') });
        const fb = await R.bytes({ name: 'old.png' }), fbT = await R.text({ name: 'old.md' });
        let refused = null; try { await R.bytes({ name: 'x', bad: true }); } catch (err) { refused = err.message; }
        ok('bytes() and text(): the Blob\'s own method where it has one, FileReader where it has not (Safari below 14), and an unreadable file rejects',
           own === 'own-ab' && ownT === 'own-t' && fb === 'AB:old.png' && fbT === 'T:old.md' && refused === 'denied' && JSON.stringify(reads) === JSON.stringify(['bytes old.png', 'text old.md', 'bytes x']),
           JSON.stringify([own, ownT, fb, fbT, refused, reads]));
      } finally { global.FileReader = realFR; }
    }
    const slot = app.indexOf('@@SLOT[src:src/app/refimporter.js]@@'), env = app.indexOf('const REF_IMPORTER_ENV={');
    ok('the module is slotted once, before the env and the names', app.split('@@SLOT[src:src/app/refimporter.js]@@').length === 2 && slot >= 0 && slot < env && env < app.indexOf(lines[1]));
    const asked = [...new Set([...blankComments(MOD).matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
    const given = [...app.slice(env, app.indexOf(lines[1])).matchAll(/[{,]\s*(\w+):/g)].map(m => m[1]);
    const missing = asked.filter(k => !given.includes(k));
    ok('every part the module asks of env, the page\'s env gives', asked.length >= 9 && missing.length === 0, missing.join(', ') || `${asked.length} parts`);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
