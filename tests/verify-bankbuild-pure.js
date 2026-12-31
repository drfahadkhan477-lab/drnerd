#!/usr/bin/env node
/*
 * The app builds from a bank in the content schema as it builds from the export.
 *
 *   node tests/verify-bankbuild-pure.js
 *
 * Pure Node. scripts/assemble-app.js takes the export (an HTML file with a
 * `const ALL_Q=` and a `const IMGS=` line) or a bank as docs/CONTENT-SCHEMA.md
 * describes it: a folder of manifest.json, questions.json and figures/, or the
 * package tools/pack-content.js zips. This holds, on the synthetic bank
 * (scripts/synthetic-export.js) and the real shell:
 *
 *   - the bank as a folder builds the same bytes as the bank as an export;
 *   - a bank extracted from a built app (scripts/extract-content.js), whose
 *     keys are already corrected, builds the same bytes again, from the folder
 *     and from its package;
 *   - the single file carries the bank in the export's shape: no figs, options
 *     as {l, t}, and an img and an item number where the bank gives none;
 *   - a bank src/core/bankpack.js refuses is refused, naming ids and files and
 *     never a word of a question, and a figure name that climbs out of
 *     figures/ is never opened;
 *   - a bank with some keys corrected and some not is refused;
 *   - the ACCSAP corrections and flags touch ACCSAP 12's bank alone
 *     (scripts/which-bank.js): a bank that names itself otherwise is built and
 *     split as it is given, says which bank it is through extraction and the
 *     split build, and the older ACC import refuses its build, while an
 *     unnamed bank is taken for ACCSAP's and told how to name itself;
 *   - the iPad's check refuses a bank block it could not show safely;
 *   - the command line takes a folder, and exits 2 on a refused one.
 *
 * The split build runs from a copy of scripts/, src/ and the vendored library in this suite's own
 * folder, so the repository's content/ and dist/ are never written.
 *
 * Every question here is invented placeholder text.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const ROOT = path.join(__dirname, '..');
const S = p => path.join(ROOT, 'scripts', p);
const A = require(S('assemble-app.js'));
const Syn = require(S('synthetic-export.js'));
const { CORRECTIONS, ensureKeyCorrections } = require(S('answer-keys.js'));
const { FLAGS } = require(S('content-flags.js'));
const { pack } = require(path.join(ROOT, 'tools', 'pack-content.js'));
const Accsap = require(S('which-bank.js'));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bankbuild-'));
const SHELL = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
const refs = path.join(dir, 'refs'), refImgs = path.join(dir, 'refs-images');
fs.mkdirSync(refs); fs.mkdirSync(refImgs);
{
  const r = Syn.syntheticRefs(2);
  for (const [name, text] of r.files) fs.writeFileSync(path.join(refs, name), text);
  for (const [key, buf] of r.images) fs.writeFileSync(path.join(refImgs, key), buf);
}
const syn = Syn.syntheticBank(4);
const EXPORT = Syn.syntheticExport(4);
const folder = path.join(dir, 'bank');
Syn.writeBankFolder(folder, syn);

const build = async source => {
  const bank = typeof source === 'string' ? await A.readBank(source) : null;
  return A.assembleApp({ shell: SHELL, commit: 'abc123def456', resolve: A.producers({
    exportHtml: bank ? null : source.exportHtml, bank, refsDir: refs, imagesDir: refImgs }) }).unstamped;
};
const refusal = async p => { try { await A.readBank(p); return ''; } catch (e) { return e.message; } };
const copyFolder = (to, edit) => {
  fs.cpSync(folder, to, { recursive: true });
  if (edit) {
    const qs = JSON.parse(fs.readFileSync(path.join(to, 'questions.json'), 'utf8'));
    edit(qs, to);
    fs.writeFileSync(path.join(to, 'questions.json'), JSON.stringify(qs));
  }
  return to;
};

(async () => {
  head('a bank folder builds the app its export builds');
  const fromExport = await build({ exportHtml: EXPORT });
  let bank = null;
  try { bank = await A.readBank(folder); } catch (e) { ok('the synthetic bank folder is accepted', false, e.message.split('\n')[0]); }
  if (bank) ok('the synthetic bank folder is accepted, every question and figure',
    bank.questions.length === syn.bank.length && bank.figures.size === Object.values(syn.imgs).flat().length,
    `${bank.questions.length} questions, ${bank.figures.size} figures`);
  const fromFolder = await build(folder);
  ok('built from the folder, it is the same bytes as built from the export', fromFolder.equals(fromExport),
     `${fromFolder.length} and ${fromExport.length} bytes`);

  head('a bank extracted from a built app builds it again');
  {
    const built = path.join(dir, 'built.html'), extracted = path.join(dir, 'extracted');
    fs.writeFileSync(built, fromExport);
    const x = spawnSync(process.execPath, [S('extract-content.js'), built, extracted], { encoding: 'utf8' });
    ok('extract-content.js writes it from the built app', x.status === 0, (x.stderr || '').trim().split('\n').pop());
    let corrected = [];
    try { corrected = JSON.parse(fs.readFileSync(path.join(extracted, 'questions.json'), 'utf8')); } catch (_) {}
    const at = c => { const q = corrected.find(y => y.id === c.id); return q ? 'ABCDEFGH'[q.ci] : 'absent'; };
    ok(`and its ${CORRECTIONS.length} keys arrive corrected, as the build left them`,
       CORRECTIONS.every(c => at(c) === c.now), CORRECTIONS.map(c => `${c.id} ${at(c)}`).join(', '));
    let again = null;
    try { again = await build(extracted); } catch (e) { ok('built from it', false, e.message.split('\n')[0]); }
    if (again) ok('built from it, the same bytes again: nothing corrected twice, nothing lost', again.equals(fromExport));
    const zip = path.join(dir, 'bank.zip');
    let fromZip = null;
    try { pack(extracted, zip); fromZip = await build(zip); } catch (e) { ok('built from its package', false, e.message.split('\n')[0]); }
    if (fromZip) ok('and from the package tools/pack-content.js makes of it, the same bytes', fromZip.equals(fromExport));
  }

  head('the single file carries the bank in its own shape');
  {
    const qs = A.singleFileBank([
      { id: 'X_1', ch: 'One', o: ['first', 'second'], figs: ['X_1_1.png', 'X_1_2.png'] },
      { id: 'X_2', ch: 'One', n: 7, img: 1, o: [{ l: 'D', t: 'kept', p: 40 }, { t: 'no letter' }], figs: ['X_2_1.png'] },
      { id: 'X_3', ch: 'Two', o: [{ l: 'A', t: 'a' }, { l: 'B', t: 'b' }], figs: [] },
      { id: 'X_4', ch: 'One', o: ['x', 'y'] }]);
    ok('no question keeps figs: the single file\'s figures are in IMGS', qs.every(q => !('figs' in q)));
    ok('a question that names figures without img gets the number it names', qs[0].img === 2, String(qs[0].img));
    ok('and one that says how many, or names none, is left as it is', qs[1].img === 1 && !('img' in qs[2]), `${qs[1].img}, ${qs[2].img}`);
    ok('an option given as a string becomes the {l, t} the app reads',
       JSON.stringify(qs[0].o) === JSON.stringify([{ l: 'A', t: 'first' }, { l: 'B', t: 'second' }]), JSON.stringify(qs[0].o));
    ok('an option with no letter gets its place\'s, and one with a letter keeps it whole',
       JSON.stringify(qs[1].o) === JSON.stringify([{ l: 'D', t: 'kept', p: 40 }, { l: 'B', t: 'no letter' }]), JSON.stringify(qs[1].o));
    ok('a question with no item number gets its place in its chapter, and a given one stays',
       qs[0].n === 1 && qs[1].n === 7 && qs[2].n === 1 && qs[3].n === 3, qs.map(q => q.n).join(', '));
  }

  head('a bank the iPad would refuse is refused here, naming ids and files');
  {
    const noManifest = copyFolder(path.join(dir, 'no-manifest'), (qs, to) => fs.rmSync(path.join(to, 'manifest.json')));
    const why1 = await refusal(noManifest);
    ok('one with no manifest.json', /no manifest\.json/.test(why1), why1.split('\n')[1] || why1 || 'accepted');
    const target = syn.bank.find(q => !(syn.imgs[q.id] || []).length);
    const outside = copyFolder(path.join(dir, 'key-outside'), qs => { qs.find(q => q.id === target.id).ci = 9; });
    const why2 = await refusal(outside);
    ok('one whose key is outside its options, by id', why2.includes(`${target.id}: its key is outside its options`), why2.split('\n')[1] || why2 || 'accepted');
    const pictured = syn.bank.find(q => (syn.imgs[q.id] || []).length);
    const missing = copyFolder(path.join(dir, 'missing-figure'), (qs, to) => fs.rmSync(path.join(to, 'figures', `${pictured.id}_1.png`)));
    const why3 = await refusal(missing);
    ok('one that names a figure it does not carry, by file', why3.includes(`figures/${pictured.id}_1.png`), why3.split('\n')[1] || why3 || 'accepted');
    const miscount = copyFolder(path.join(dir, 'img-miscount'), qs => { qs.find(q => q.id === pictured.id).img = 3; });
    const why4 = await refusal(miscount);
    ok('one whose img disagrees with the figures it names, by id', why4.includes(`${pictured.id}: img says 3`), why4.split('\n')[1] || why4 || 'accepted');
    ok('and no refusal carries a word of a question', [why1, why2, why3, why4].every(w => w && !/Synthetic (stem|option|commentary)/.test(w)));

    /* bankpack.js refuses the name; the folder reader must not have opened it
       on the way there, so the file outside figures/ is watched. */
    const climb = copyFolder(path.join(dir, 'climb'), qs => { qs.find(q => q.id === target.id).figs = ['../outside.png']; });
    fs.writeFileSync(path.join(climb, 'outside.png'), Buffer.from('89504e470d0a1a0a' + '00'.repeat(20), 'hex'));
    const opened = [], real = fs.readFileSync;
    fs.readFileSync = function (p, ...rest) { opened.push(String(p)); return real.call(this, p, ...rest); };
    let why5;
    try { why5 = await refusal(climb); } finally { fs.readFileSync = real; }
    ok('a figure name that climbs out of figures/ is refused and never opened',
       /not safe/.test(why5) && !opened.some(p => p.endsWith('outside.png')), opened.filter(p => p.endsWith('outside.png')).join(', ') || why5.split('\n')[1] || 'accepted');
  }

  head('the corrections: applied to a raw bank, left on a corrected one, a mix refused');
  {
    const raw = JSON.parse(JSON.stringify(syn.bank));
    const applied = ensureKeyCorrections(raw);
    ok(`a raw bank gets all ${CORRECTIONS.length}`, applied.length === CORRECTIONS.length, `${applied.length}`);
    const before = JSON.stringify(raw);
    const again = ensureKeyCorrections(raw);
    ok('a corrected bank gets none, and is not changed', again.length === 0 && JSON.stringify(raw) === before, `${again.length} applied`);
    const mixed = JSON.parse(JSON.stringify(syn.bank));
    const c0 = CORRECTIONS[0];
    mixed.find(q => q.id === c0.id).ci = 'ABCDEFGH'.indexOf(c0.now);
    let why = '';
    try { ensureKeyCorrections(mixed); } catch (e) { why = e.message; }
    ok('a bank with one corrected and the rest not is refused', /now keys/.test(why), why.split('\n')[0] || 'accepted');

    /* A content folder extracted before the second round was in the list. */
    const keyAt = (qs, c) => 'ABCDEFGH'[qs.find(q => q.id === c.id).ci];
    const first = CORRECTIONS.filter(c => !c.round), later = CORRECTIONS.filter(c => c.round > 1);
    const roundBank = (list) => { const qs = JSON.parse(JSON.stringify(syn.bank)); for (const c of list) qs.find(q => q.id === c.id).ci = 'ABCDEFGH'.indexOf(c.now); return qs; };
    const older = roundBank(first);
    let got = [];
    try { got = ensureKeyCorrections(older); } catch (e) { got = [e.message.split('\n')[0]]; }
    ok('a bank an earlier build corrected gets the later round alone, and ends with every key right',
       later.length > 0 && got.length === later.length && later.every((c, i) => got[i].startsWith(c.id)) && CORRECTIONS.every(c => keyAt(older, c) === c.now),
       got.map(s => s.split(' ')[0]).join(', '));
    const refuses = qs => { try { ensureKeyCorrections(qs); return ''; } catch (e) { return e.message.split('\n')[0]; } };
    const part = refuses(roundBank([...first, later[0]]));
    ok('a later round with only some of its keys corrected is refused', /now keys/.test(part), part || 'accepted');
    const skipped = refuses(roundBank(later));
    ok('and so is a later round without the first', /now keys/.test(skipped), skipped || 'accepted');
  }

  head('the ACCSAP corrections and flags touch the ACCSAP bank alone');
  {
    const OWN = { id: 'synthetic-own', name: 'Synthetic Own Bank' };
    /* The synthetic bank keeps the ids the corrections and flags name, keyed
       as the export keys them, so a correction that reached it would show. */
    const own = path.join(dir, 'own');
    Syn.writeBankFolder(own, syn, OWN);
    let ownBank = null, fromOwn = null;
    try { ownBank = await A.readBank(own); fromOwn = A.producers({ bank: ownBank, refsDir: refs, imagesDir: refImgs }); }
    catch (e) { ok('a bank that names itself is read', false, e.message.split('\n')[0]); }
    if (fromOwn) {
      const qs = JSON.parse(fromOwn('payload', 'ALL_Q'));
      const at = id => { const q = qs.find(x => x.id === id); return q ? 'ABCDEFGH'[q.ci] : 'absent'; };
      ok(`another bank keeps every key its own: none of the ${CORRECTIONS.length} corrections moves one`,
         CORRECTIONS.every(c => at(c.id) === c.was), CORRECTIONS.map(c => `${c.id} ${at(c.id)}`).join(', '));
      ok('and no question gains a flag, a bad mark, or loses a word: it is the bank, in the export\'s shape',
         JSON.stringify(qs) === JSON.stringify(A.singleFileBank(ownBank.questions)) && !qs.some(q => q.flag || q.bad));
      ok('the build says which bank it carries', fromOwn('payload', 'BANK') === JSON.stringify({ id: OWN.id, name: OWN.name, by: '' }), fromOwn('payload', 'BANK'));
    }
    const fromExportBank = A.producers({ exportHtml: EXPORT, refsDir: refs, imagesDir: refImgs })('payload', 'BANK');
    ok('and the export\'s build says ACCSAP 12', fromExportBank === JSON.stringify(Accsap.ACCSAP), fromExportBank);

    /* Without the ids the corrections name: another bank builds; an unnamed
       one is taken for ACCSAP's, is refused, and is told how to say. */
    const figsOf = qs => new Set(qs.flatMap(q => q.figs || [])).size;
    const strip = qs => { for (let i = qs.length - 1; i >= 0; i--) if (CORRECTIONS.some(c => c.id === qs[i].id)) qs.splice(i, 1); };
    const ownNoIds = copyFolder(path.join(dir, 'own-no-ids'), (qs, to) => {
      strip(qs);
      const m = JSON.parse(fs.readFileSync(path.join(to, 'manifest.json'), 'utf8'));
      fs.writeFileSync(path.join(to, 'manifest.json'), JSON.stringify({ ...m, bank: OWN, questions: qs.length, figures: figsOf(qs) }));
    });
    let built = '';
    try { A.producers({ bank: await A.readBank(ownNoIds), refsDir: refs, imagesDir: refImgs })('payload', 'ALL_Q'); built = 'built'; } catch (e) { built = e.message.split('\n')[0]; }
    ok('another bank without ACCSAP\'s ids builds', built === 'built', built);
    const unnamed = copyFolder(path.join(dir, 'unnamed-no-ids'), (qs, to) => {
      strip(qs);
      const m = JSON.parse(fs.readFileSync(path.join(to, 'manifest.json'), 'utf8'));
      fs.writeFileSync(path.join(to, 'manifest.json'), JSON.stringify({ ...m, questions: qs.length, figures: figsOf(qs) }));
    });
    let why = '';
    try { A.producers({ bank: await A.readBank(unnamed), refsDir: refs, imagesDir: refImgs })('payload', 'ALL_Q'); } catch (e) { why = e.message; }
    ok('one that names no bank is taken for ACCSAP 12\'s, refused, and told how to name itself',
       /not in the bank/.test(why) && /names no bank/.test(why) && /"bank": \{ "id"/.test(why), why.split('\n').slice(-2).join(' ') || 'built');

    /* The split build's step, which reads the bank from content/'s manifest. */
    const raw = () => JSON.parse(JSON.stringify(syn.bank));
    let shipped = '';
    try { shipped = Accsap.shippedFixes(raw(), Accsap.ACCSAP).join(' | '); } catch (e) { shipped = e.message; }
    ok('the split build refuses an ACCSAP bank its corrections did not reach', /did not reach the split build/.test(shipped), shipped.split('\n')[0]);
    const corrected = raw(); ensureKeyCorrections(corrected);
    let lines = [];
    try { lines = Accsap.shippedFixes(corrected, Accsap.ACCSAP); } catch (e) { lines = [e.message]; }
    ok('ships one they did reach, with its flags', /key corrections present/.test(lines[0]) && corrected.some(q => q.flag), lines[0]);
    const other = raw(), before = JSON.stringify(other);
    let said = [];
    try { said = Accsap.shippedFixes(other, { id: OWN.id, name: OWN.name, by: '' }); } catch (e) { said = [e.message]; }
    ok('and leaves another bank as it is, saying so', JSON.stringify(other) === before && /is not ACCSAP 12/.test(said.join()), said.join(' | '));
  }

  head('the split build asks the bank too');
  {
    /* scripts/build-pwa.js splits into the content/ and dist/ beside its own
       folder and empties dist/ first, so it runs from a copy of scripts/ and
       src/ under this suite's folder: the repository's content/ and dist/,
       which may hold the owner's bank, are never touched. */
    const split = async (name, html, beforeSplit) => {
      const root = path.join(dir, 'split-' + name);
      fs.cpSync(path.join(ROOT, 'scripts'), path.join(root, 'scripts'), { recursive: true });
      fs.cpSync(path.join(ROOT, 'src'), path.join(root, 'src'), { recursive: true });
      /* the figure viewer's library and stylesheet, which the split build lifts out of the shell, and its licence */
      fs.cpSync(path.join(ROOT, 'app', 'vendor'), path.join(root, 'app', 'vendor'), { recursive: true });
      fs.mkdirSync(path.join(root, 'app', 'css'));
      fs.copyFileSync(path.join(ROOT, 'app', 'css', 'photoswipe.css'), path.join(root, 'app', 'css', 'photoswipe.css'));
      fs.copyFileSync(path.join(ROOT, 'app', 'css', 'figviewer.css'), path.join(root, 'app', 'css', 'figviewer.css'));
      fs.copyFileSync(path.join(ROOT, 'app', 'css', 'echo.css'), path.join(root, 'app', 'css', 'echo.css'));
      fs.copyFileSync(path.join(ROOT, 'app', 'css', 'practice.css'), path.join(root, 'app', 'css', 'practice.css'));
      fs.cpSync(path.join(ROOT, 'docs', 'vendor'), path.join(root, 'docs', 'vendor'), { recursive: true });
      /* the scanned heart, which the split build ships beside the app */
      fs.cpSync(path.join(ROOT, 'assets', 'heart-scan'), path.join(root, 'assets', 'heart-scan'), { recursive: true });
      fs.mkdirSync(path.join(root, 'build'));
      const file = path.join(root, 'build', 'systole.html');
      fs.writeFileSync(file, html);
      const x = spawnSync(process.execPath, [path.join(root, 'scripts', 'extract-content.js'), file], { encoding: 'utf8' });
      if (x.status === 0 && beforeSplit) beforeSplit(path.join(root, 'content'));
      const p = x.status === 0 ? spawnSync(process.execPath, [path.join(root, 'scripts', 'build-pwa.js'), file], { encoding: 'utf8' }) : x;
      let shipped = [];
      try { shipped = JSON.parse(fs.readFileSync(path.join(root, 'dist', 'content', 'questions.json'), 'utf8')); } catch (_) {}
      return { status: p.status, out: (p.stdout || '') + (p.stderr || ''), shipped };
    };
    const keysOf = qs => CORRECTIONS.map(c => { const q = qs.find(y => y.id === c.id); return q ? 'ABCDEFGH'[q.ci] : '-'; }).join('');
    let ownHtml = null;
    try { ownHtml = await build(path.join(dir, 'own')); } catch (e) { ok('the named bank builds', false, e.message.split('\n')[0]); }
    if (ownHtml) {
      const s = await split('own', ownHtml);
      ok('another bank splits, and the split build says no ACCSAP fix applies',
         s.status === 0 && /Synthetic Own Bank is not ACCSAP 12/.test(s.out), `exit ${s.status}: ${s.out.trim().split('\n').filter(l => /✗|Error|ACCSAP/.test(l)).slice(0, 2).join(' | ')}`);
      ok('and ships its keys as the bank gave them', keysOf(s.shipped) === CORRECTIONS.map(c => c.was).join(''), keysOf(s.shipped));
    }
    /* A flag extraction lost is put back by the split build: one is taken out
       of content/ before it runs. */
    const flagged = FLAGS.find(f => f.flag);
    const a = await split('accsap', fromExport, content => {
      const qs = JSON.parse(fs.readFileSync(path.join(content, 'questions.json'), 'utf8'));
      delete qs.find(q => q.id === flagged.id).flag;
      fs.writeFileSync(path.join(content, 'questions.json'), JSON.stringify(qs));
    });
    ok('ACCSAP\'s splits with its corrections proven present',
       a.status === 0 && a.out.includes(`${CORRECTIONS.length} key corrections present in the shipped bank`) && keysOf(a.shipped) === CORRECTIONS.map(c => c.now).join(''),
       `exit ${a.status}, keys ${keysOf(a.shipped)}`);
    const back = a.shipped.find(q => q.id === flagged.id);
    ok('and a flag extraction lost is back in what it ships', !!back && back.flag === flagged.flag, back ? String(back.flag).slice(0, 40) : 'absent');
  }

  head('extraction and the iPad keep the name');
  {
    const ownBuilt = path.join(dir, 'own.html'), ownOut = path.join(dir, 'own-extracted');
    let ok1 = false;
    try { fs.writeFileSync(ownBuilt, await build(path.join(dir, 'own'))); ok1 = true; } catch (e) { ok('the named bank builds', false, e.message.split('\n')[0]); }
    if (ok1) {
      const x = spawnSync(process.execPath, [S('extract-content.js'), ownBuilt, ownOut], { encoding: 'utf8' });
      let m = {};
      try { m = JSON.parse(fs.readFileSync(path.join(ownOut, 'manifest.json'), 'utf8')); } catch (_) {}
      ok('extract-content.js writes the bank the build carries into the manifest', x.status === 0 && m.bank && m.bank.id === 'synthetic-own', JSON.stringify(m.bank) || (x.stderr || '').trim().split('\n').pop());
      let again = null;
      try { again = await build(ownOut); } catch (e) { ok('and that folder builds', false, e.message.split('\n')[0]); }
      if (again) ok('and that folder builds the same bytes: still that bank, still uncorrected', again.equals(fs.readFileSync(ownBuilt)));
    }
    let accsapM = {};
    try { accsapM = JSON.parse(fs.readFileSync(path.join(dir, 'extracted', 'manifest.json'), 'utf8')); } catch (_) {}
    ok('and from the export\'s build, ACCSAP 12', JSON.stringify(accsapM.bank) === JSON.stringify(Accsap.ACCSAP), JSON.stringify(accsapM.bank));
    ok('a build older than the line is ACCSAP 12\'s', Accsap.bankOfBuild(EXPORT) === Accsap.ACCSAP);

    /* The block is shown in the app, so the device and the build refuse one
       that is not a short id and plain words. */
    const BP = (() => { const sb = {}; new Function(fs.readFileSync(path.join(ROOT, 'src', 'core', 'bankpack.js'), 'utf8')).call(sb); return sb.BankPack; })();
    const files = bankBlock => [
      { name: 'manifest.json', bytes: new TextEncoder().encode(JSON.stringify({ schemaVersion: 1, ...(bankBlock === undefined ? {} : { bank: bankBlock }) })) },
      { name: 'questions.json', bytes: new TextEncoder().encode(JSON.stringify([{ id: 'Q_1', ch: 'One', o: ['a', 'b'], ci: 0 }])) }];
    const says = bankBlock => { const v = BP.validate(files(bankBlock)); return v.ok ? 'ok' : v.problems.join('; '); };
    ok('the iPad\'s check accepts a bank with no block, and a good one', says(undefined) === 'ok' && says({ id: 'my-bank-2', name: 'My bank', by: 'Dr K' }) === 'ok',
       `${says(undefined)}; ${says({ id: 'my-bank-2', name: 'My bank', by: 'Dr K' })}`);
    const bad = [['a block that is not an object', 'ACCSAP', /bank is not an object/], ['an id in capitals', { id: 'ACC', name: 'x' }, /bank\.id/],
      ['no id', { name: 'x' }, /bank\.id/], ['an empty name', { id: 'x', name: '  ' }, /bank\.name/],
      ['markup in the name', { id: 'x', name: '<img src=x onerror=alert(1)>' }, /bank\.name/], ['a name too long to show', { id: 'x', name: 'n'.repeat(61) }, /bank\.name/],
      ['markup in by', { id: 'x', name: 'x', by: 'a"b' }, /bank\.by/]];
    const missed = bad.filter(([, b, re]) => !re.test(says(b))).map(([w, b]) => `${w}: ${says(b)}`);
    ok('and refuses a block that is not an object, an id that is not short lowercase, a name or by that is not short plain words',
       missed.length === 0, missed.join('; ') || bad.length + ' refused');
  }

  head('the older ACC bank merges into ACCSAP\'s alone');
  {
    const stage = path.join(dir, 'older'), target = path.join(dir, 'merge-own.html');
    fs.mkdirSync(path.join(stage, 'figures'), { recursive: true });
    fs.writeFileSync(path.join(stage, 'questions.json'), '[]');
    let built = null;
    try { built = await build(path.join(dir, 'own')); } catch (e) { ok('the named bank builds', false, e.message.split('\n')[0]); }
    if (built) {
      fs.writeFileSync(target, built);
      const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'older-acc-import.js'), '--merge', target, '--out', stage], { encoding: 'utf8' });
      ok('--merge into another bank\'s build is refused, and the build is left as it was',
         r.status === 1 && /merge into the ACCSAP bank only/.test(r.stderr) && fs.readFileSync(target).equals(built), `exit ${r.status}: ${(r.stderr || r.stdout).trim().split('\n').pop()}`);
      const accsapTarget = path.join(dir, 'merge-accsap.html');
      fs.writeFileSync(accsapTarget, fromExport);
      const r2 = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'older-acc-import.js'), '--merge', accsapTarget, '--out', stage], { encoding: 'utf8' });
      ok('and into ACCSAP\'s it goes ahead', r2.status === 0 && /merged into/.test(r2.stdout), `exit ${r2.status}: ${(r2.stderr || r2.stdout).trim().split('\n').pop()}`);
    }
  }

  head('the app names no bank by a fixed name');
  {
    /* What the app says about its bank comes from the bank's label (BANK in
       app/systole.html; tests/verify-bankname.js reads it in a browser). So
       the app's code, its comments blanked (tests/_source.js), carries no
       word of ACCSAP's or the ACC's: not the ACC/AHA of a guideline's name,
       and a \n escape, two characters in the source and a line break in the
       text it makes, is read as the space it is. */
    const { blankComments } = require('./_source.js');
    const WORDS = /ACCSAP|(?<![A-Za-z/])ACC(?![A-Za-z/])/g;
    const hits = (name, text) => {
      const b = blankComments(text.replace(/\\n/g, '  '), name);
      return [...b.matchAll(WORDS)].map(m => `${name}:${b.slice(0, m.index).split('\n').length}`);
    };
    ok('the scan sees the words in code, after a \\n and in markup, and not in a comment or ACC/AHA',
       hits('a.js', 'const a = `OFFICIAL ACC COMMENTARY`;\nconst b = "x\\nACC commentary";\nconst c = \'<b>ACCSAP 12</b>\';').length === 3 &&
       hits('b.js', '/* the ACCSAP export */ // ACC\nconst g = "ACC/AHA and AHA/ACC";').length === 0,
       hits('a.js', 'const a = `OFFICIAL ACC COMMENTARY`;\nconst b = "x\\nACC commentary";\nconst c = \'<b>ACCSAP 12</b>\';').join(', '));
    const walk = d => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })
      .flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
    const code = ['app/systole.html', ...walk('app/css'), ...walk('src').filter(f => f.endsWith('.js'))];
    const found = code.flatMap(f => hits(f, fs.readFileSync(path.join(ROOT, f), 'utf8')));
    ok(`the app's code names neither ACCSAP nor the ACC (${code.length} files)`, found.length === 0 && code.length > 20, found.join(', ') || 'none');

    /* And what the split build ships for another bank: its loader, its code,
       its web manifest and its service worker. */
    const dist = path.join(dir, 'split-own', 'dist');
    const shipped = ['index.html', 'app.js', 'manifest.webmanifest', 'sw.js'];
    const missing = shipped.filter(f => !fs.existsSync(path.join(dist, f)));
    const inDist = missing.length ? [] : shipped.flatMap(f => hits(f, fs.readFileSync(path.join(dist, f), 'utf8')));
    ok('nor does what the split build ships for another bank', missing.length === 0 && inDist.length === 0,
       missing.length ? 'not built: ' + missing.join(', ') : inDist.join(', ') || 'none');
  }

  head('a bank\'s text cannot end the element the page holds it in');
  {
    /* The questions are written into the page inside a <script> element, which
       a page ends at the first "</script" and reads differently after "<!--".
       Text a bank gives is not the app's own. */
    const Slots = require(S('app-slots.js'));
    const HOSTILE = ['x </script><script>window.__injected=1</script> y', 'a <!-- <script> b', 'c </SCRIPT >d', 'e </Script\n>f'];
    const count = (text, re) => (text.match(re) || []).length;
    const CLOSE = /<\/script/gi, OPEN_COMMENT = /<!--/g;
    const mini = (payload, kind = 'payload') => Slots.assemble('<script>const A=@@SLOT[' + kind + ':A]@@;</script>', () => payload);

    const raw = JSON.stringify({ s: HOSTILE });
    const slot = mini(raw);
    ok('a payload with "</script" or "<!--" in it is written without either, the page\'s own closer left as the one',
       count(slot, CLOSE) === 1 && count(slot, OPEN_COMMENT) === 0, `${count(slot, CLOSE)} closers, ${count(slot, OPEN_COMMENT)} comment openers`);
    let back = null;
    try { back = new Function('return ' + slot.slice('<script>const A='.length, slot.lastIndexOf(';</script>')))(); } catch (e) { back = { error: e.message }; }
    ok('and read as the page reads it, every word comes back as it went in', !!back && JSON.stringify(back.s) === JSON.stringify(HOSTILE),
       back && back.error ? back.error : JSON.stringify(back && back.s).slice(0, 80));
    const plain = JSON.stringify({ s: 'BP <90 and >60, <b>x</b>, a<b, <!x, </p>, a --> b' });
    ok('a payload with neither is written byte for byte', mini(plain) === '<script>const A=' + plain + ';</script>', mini(plain).slice(0, 60));
    const code = "var s='</script><!--';";
    ok('code and assets are written as they are, whatever they hold',
       mini(code, 'src') === '<script>const A=' + code + ';</script>' && mini(code, 'asset') === '<script>const A=' + code + ';</script>');

    const hostile = copyFolder(path.join(dir, 'hostile'), qs => {
      qs[0].s = HOSTILE[0]; qs[0].ex = HOSTILE[1] + ' ' + HOSTILE[2]; qs[0].o[0].t = HOSTILE[3]; qs[1].ch = 'Chapter ' + HOSTILE[1];
    });
    let page = null, why = '';
    try { page = (await build(hostile)).toString('utf8'); } catch (e) { why = e.message.split('\n')[0]; }
    const benign = fromFolder.toString('utf8');
    ok('built into the whole app, the page has no more script closers or comment openers than without those words',
       !!page && count(page, CLOSE) === count(benign, CLOSE) && count(page, OPEN_COMMENT) === count(benign, OPEN_COMMENT),
       page ? `${count(page, CLOSE)} and ${count(page, OPEN_COMMENT)}, against ${count(benign, CLOSE)} and ${count(benign, OPEN_COMMENT)}` : why);
    let held = null;
    try {
      const at = page.indexOf('const ALL_Q='), end = page.indexOf(';\nconst IMGS=', at);
      held = JSON.parse(page.slice(at + 'const ALL_Q='.length, end));
    } catch (e) { held = { error: e.message }; }
    ok('and the app\'s questions hold those words exactly as the bank gave them',
       Array.isArray(held) && held[0].s === HOSTILE[0] && held[0].ex === HOSTILE[1] + ' ' + HOSTILE[2] && held[0].o[0].t === HOSTILE[3] && held[1].ch === 'Chapter ' + HOSTILE[1],
       held && held.error ? held.error : Array.isArray(held) ? JSON.stringify(held[0].s) : 'not read');
  }

  head('the command line');
  {
    const out = path.join(dir, 'cli.html');
    const env = { ...process.env, SYSTOLE_REFS_DIR: refs, SYSTOLE_REF_IMAGES_DIR: refImgs };
    const r = spawnSync(process.execPath, [S('assemble-app.js'), folder, '--out', out], { encoding: 'utf8', env });
    ok('a folder builds, and says it came from a bank', r.status === 0 && /from the bank in/.test(r.stdout) && fs.existsSync(out),
       (r.stdout + r.stderr).trim().split('\n').pop());
    const bad = spawnSync(process.execPath, [S('assemble-app.js'), path.join(dir, 'key-outside'), '--out', out], { encoding: 'utf8', env });
    ok('a refused bank exits 2 and says why', bad.status === 2 && /key is outside its options/.test(bad.stderr), `exit ${bad.status}`);
  }

  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => {
  ok('the suite ran to its end', false, String(e && e.message || e).split('\n')[0]);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(1);
});
