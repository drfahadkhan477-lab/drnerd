#!/usr/bin/env node
/*
 * A bank picked on the device, made into a package — src/core/bankimport.js's
 * side for the import screen (docs/PUBLIC-APP.md, step 2).
 *
 *   node tests/verify-bankimport-pure.js
 *
 * Pure Node, over files made here: a CSV, a JSON list, zips made by
 * scripts/zip.js and read back by src/core/zipread.js, and BankPack.validate,
 * the check the import screen runs after this. What is measured, rather than
 * assumed:
 *   - bankOf: the bank's name is the file's, held to what BankPack shows
 *     (60 plain characters), with an id of a-z, 0-9 and -; an empty name gets
 *     one; ACCSAP 12's id is never taken;
 *   - toPackage: a CSV and a JSON list become a package BankPack accepts, with
 *     the bank block (a manifest without one would be read as ACCSAP 12's),
 *     the right counts, the key where the answer column put it, and, with no
 *     chapter column, the bank's name as the chapter;
 *   - a file the reader refuses throws its problems by row, and nothing else;
 *     a figure named by a lone file is refused, saying to zip it with them;
 *   - fromZip: the one bank file of a zip and its figures/ folder, found in a
 *     subfolder too, with __MACOSX and dot files left out; no bank file, or
 *     two, is refused; and the zip made into a package carries its figures,
 *     byte for byte;
 *   - the module never holds the sequence "<!--" or "</script", since
 *     scripts/build-pwa.js inlines it in the page.
 *
 * The reading itself (columns, plain text, every refusal) is held by
 * verify-importbank-pure through scripts/import-bank.js, which runs the same
 * read(). verify-bankstore imports a CSV and a zip in a real browser.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const B = require('../src/core/bankimport.js').BankImport;
const load = f => { const sb = {}; new Function(fs.readFileSync(path.join(ROOT, 'src', 'core', f), 'utf8')).call(sb); return sb; };
const BankPack = load('bankpack.js').BankPack;
const ZipRead = load('zipread.js').ZipRead;
const { zipOf } = require('../scripts/zip.js');
const J = JSON.stringify;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const threw = fn => { try { fn(); return null; } catch (e) { return e.message; } };
const dec = b => JSON.parse(new TextDecoder().decode(b));
const file = (files, name) => (files.find(f => f.name === name) || {}).bytes;

const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([20, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(8, 1)]);
const CSV = 'ID,Category,Question,Option A,Option B,Option C,Correct Answer,Explanation,Figures\n' +
            'zq1,Valves,Zq stem one,Za,Zb,Zc,C,Zq why,\n' +
            'zq2,Rhythm,Zq stem two,Zd,Ze,,A,,zq2.webp\n';

(async () => {
  head('the bank\'s name and id come from the file\'s name');
  {
    ok('a plain name is kept, its id made of a-z, 0-9 and -', J(B.bankOf('Board Review 2025.csv')) === J({ id: 'board-review-2025', name: 'Board Review 2025' }), J(B.bankOf('Board Review 2025.csv')));
    ok('a folder and underscores are taken out', J(B.bankOf('dir/sub\\My_Bank.json')) === J({ id: 'my-bank', name: 'My Bank' }), J(B.bankOf('dir/sub\\My_Bank.json')));
    const odd = B.bankOf('<b>"Q&A"</b>`.csv');
    ok('characters BankPack refuses in a name are not kept', !/[<>&"`]/.test(odd.name) && /^[a-z0-9][a-z0-9-]*$/.test(odd.id), J(odd));
    const long = B.bankOf('x'.repeat(90) + '.csv');
    ok('a long name is cut to 60, its id to 40', long.name.length === 60 && long.id.length === 40, J([long.name.length, long.id.length]));
    ok('a name of nothing gets one', J(B.bankOf('.csv')) === J({ id: 'my-question-bank', name: 'My question bank' }) && J(B.bankOf('???.csv')) === J({ id: 'my-bank', name: '???' }), J([B.bankOf('.csv'), B.bankOf('???.csv')]));
    ok('ACCSAP 12\'s id is never taken: its corrections are keyed to it', B.bankOf('ACCSAP 12.csv').id === 'accsap-12-own', J(B.bankOf('ACCSAP 12.csv')));
    for (const n of ['Board Review 2025.csv', '<b>"Q&A"</b>`.csv', 'x'.repeat(90) + '.csv', '.csv', 'ACCSAP 12.csv']) {
      const v = BankPack.validate([{ name: 'manifest.json', bytes: new TextEncoder().encode(J({ schemaVersion: BankPack.SCHEMA, bank: B.bankOf(n) })) },
                                   { name: 'questions.json', bytes: new TextEncoder().encode('[{"id":"q_1","ch":"c","o":["a","b"],"ci":0}]') }]);
      ok(`and BankPack accepts the bank block made from ${J(n.slice(0, 24))}`, v.ok, v.problems.join('; '));
    }
  }

  head('a CSV or a JSON list becomes a package BankPack accepts');
  {
    const csv = B.toPackage({ fileName: 'Valve Bank.csv', bytes: Buffer.from(CSV.replace(',zq2.webp', ',')) });
    const v = BankPack.validate(csv.files);
    const m = dec(file(csv.files, 'manifest.json')), qs = dec(file(csv.files, 'questions.json'));
    ok('the CSV is a package the import screen\'s check accepts', v.ok && v.questions.length === 2, v.problems.join('; '));
    ok('its manifest names the bank, so it is never taken for ACCSAP 12\'s', J(m.bank) === J({ id: 'valve-bank', name: 'Valve Bank' }) && m.schemaVersion === BankPack.SCHEMA, J(m.bank));
    ok('and counts what it holds', m.questions === 2 && m.figures === 0 && J(m.chapters) === J(['Rhythm', 'Valves']) && m.source.format === 'csv', J(m));
    ok('the key is where the answer column put it, and the options are kept', qs[0].ci === 2 && qs[1].ci === 0 && qs[1].o.length === 2 && qs[0].ch === 'Valves', J(qs.map(q => [q.ci, q.o.length, q.ch])));
    ok('the report says what it read', csv.report.questions === 2 && csv.report.noCommentary === 1 && csv.report.format === 'csv', J(csv.report));
    let json = null; const jerr = threw(() => { json = B.toPackage({ fileName: 'mine.json', bytes: Buffer.from(J({ questions: [{ id: 'j1', stem: 'Zj', options: ['a', 'b', 'c'], answer: 'B' }] })) }); });
    const jq = json ? dec(file(json.files, 'questions.json')) : [];
    ok('a JSON list with no chapter column: every question in the bank\'s own name', !jerr && BankPack.validate(json.files).ok && jq[0].ch === 'mine' && jq[0].ci === 1, jerr || J(jq[0] && [jq[0].ch, jq[0].ci]));
  }

  head('what the reader refuses, refused here too');
  {
    const bad = threw(() => B.toPackage({ fileName: 'b.csv', bytes: Buffer.from('id,question,A,B,answer\nb1,Zs,x,y,E\nb1,Zt,x,y,A\n') }));
    ok('a key outside its options and a repeated id: each by row, and no text of the question', /row 2 \(id b1\): its answer is not one of its 2 options/.test(bad || '') && /row 3 \(id b1\): the id is given by row 2 too/.test(bad || '') && !/Zs|Zt/.test(bad || ''), bad);
    const fig = threw(() => B.toPackage({ fileName: 'f.csv', bytes: Buffer.from(CSV) }));
    ok('a figure named by a lone file is refused, saying to zip the file with its figures', /row 3 \(id zq2\): figure zq2\.webp is not in a figures folder \(put the file and a figures\/ folder in one \.zip\)/.test(fig || ''), fig);
    const kind = threw(() => B.toPackage({ fileName: 'x.xlsx', bytes: Buffer.from('PK') }));
    ok('a spreadsheet\'s own format is refused, naming what is read', /not one this reads: a \.csv, \.tsv \(\.txt\) or \.json file/.test(kind || ''), kind);
  }

  head('a zip of a bank file and its figures');
  {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'systole-bankimport-'));
    const zipFrom = (names, write) => { for (const [n, b] of Object.entries(write)) { fs.mkdirSync(path.dirname(path.join(tmp, n)), { recursive: true }); fs.writeFileSync(path.join(tmp, n), b); } return zipOf(tmp, names); };
    const z = zipFrom(['Mine/bank.csv', 'Mine/figures/zq2.webp', '__MACOSX/Mine/._bank.csv', 'Mine/.DS_Store'],
      { 'Mine/bank.csv': CSV, 'Mine/figures/zq2.webp': WEBP, '__MACOSX/Mine/._bank.csv': 'junk,csv', 'Mine/.DS_Store': 'x' });
    const read = await ZipRead.read(new Uint8Array(z).buffer);
    let found = { fileName: null, figures: new Map(), bytes: Buffer.from(CSV) }; const zerr = threw(() => { found = B.fromZip(read.files); });
    ok('its one bank file is found in a subfolder, with __MACOSX and dot files left out', !zerr && found.fileName === 'bank.csv' && J([...found.figures.keys()]) === J(['zq2.webp']), zerr || J([found.fileName, [...found.figures.keys()]]));
    let pkg = { files: [], bank: {} }; const perr = threw(() => { pkg = B.toPackage(found); });
    const v = BankPack.validate(pkg.files);
    ok('made into a package, its figure comes with it and the check accepts it', !perr && v.ok && v.figures.length === 1 && Buffer.compare(Buffer.from(v.figures[0].bytes), WEBP) === 0 && dec(file(pkg.files, 'manifest.json')).figures === 1, perr || v.problems.join('; '));
    ok('the bank is named after its bank file', pkg.bank.name === 'bank', J(pkg.bank));
    fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp);
    const none = threw(() => B.fromZip([{ name: 'figures/a.webp', bytes: WEBP }, { name: 'notes.md', bytes: Buffer.from('x') }]));
    ok('a zip with no bank file is refused', /holds no \.csv, \.tsv, \.txt or \.json file of questions/.test(none || ''), none);
    const two = threw(() => B.fromZip([{ name: 'a.csv', bytes: Buffer.from('x') }, { name: 'b/c.json', bytes: Buffer.from('[]') }]));
    ok('and one with two is refused, naming them', /holds 2 files of questions \(a\.csv, c\.json\): keep one/.test(two || ''), two);
    ok('a JSON file in a figures folder is a figure, not a second bank', B.fromZip([{ name: 'a.csv', bytes: Buffer.from('x') }, { name: 'figures/x.json', bytes: Buffer.from('[]') }]).fileName === 'a.csv');
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  head('the module can be inlined in the page');
  {
    const src = fs.readFileSync(path.join(ROOT, 'src', 'core', 'bankimport.js'), 'utf8');
    ok('it never holds "<!--" or "</script": scripts/build-pwa.js puts it inside a <script>', !src.includes('<!' + '--') && !/<\/script/i.test(src));
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(err => { console.log('  FAIL  the import checks threw before the tally  → ' + err.message); process.exit(1); });
