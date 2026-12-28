#!/usr/bin/env node
/*
 * A licensed question bank, imported: the third road to a bank of the app's
 * own (docs/OWN-BANK.md), for a bank you hold a licence to and have as a
 * spreadsheet or JSON export.
 *
 *   node scripts/import-bank.js <bank.csv|.tsv|.txt|.json> --name "Bank Name"
 *        [--by "Publisher"] [--id bank-id] [--figures <folder>]
 *        [--chapter "…"] [--out build/<id>]
 *   npm run build -- build/<id>          then the app is built from it
 *
 * THE FILE is one row (or JSON object) per question. Its columns are found by
 * name, in any order and case, spaces and punctuation ignored:
 *
 *   id            id, qid, question id, item id      required, and kept: the
 *                 app holds what it has learned about a question by its id
 *   chapter       chapter, category, section, topic, domain, subject
 *                 (or --chapter, for a file with no such column)
 *   stem          stem, question, question text, prompt, vignette
 *   options       A … H, option A …, choice A …     at least two, from A on
 *   answer        answer, correct, correct answer, key, answer key
 *                 a letter, or a number counting from 1
 *   commentary    explanation, rationale, commentary, critique, discussion
 *   reasons       why A …, reason A …                why that option is wrong
 *   peers         p A …, percent A …, pct A …         the share of candidates
 *                 who chose it, 0–100: every option of a question, or none
 *   topics        topics, topic tags, tags            what it is about, split by
 *                 ; | or , : a heart Echo Studio draws is offered beside it
 *   figures       figures, figure, images, image     file names in the
 *                 figures folder (--figures; a "figures" folder beside the
 *                 file otherwise), split by ; | or ,
 *   number        n, item, item number, number       the number the app shows
 *                 beside the chapter; by its place in its chapter otherwise
 *
 * JSON is a list of objects with those keys (or { "questions": [ … ] }), and
 * may give options, peers and reasons as lists: "options": ["…", …] (or
 * objects with "t" and "p"), "percents": [ … ], "why": [ … ]. A bank already
 * in the content schema's shape (id, ch, s, o, ci, ex) is read as one.
 *
 * Text is read as UTF-8 (or UTF-16 with its byte-order mark, which is what a
 * spreadsheet's "Unicode text" export is); a CSV's separator is a comma, a
 * semicolon or a tab, whichever its header row uses. A field that holds HTML
 * (<p>, <br>, <b> …) is turned into the plain text the app shows: every tag
 * and comment goes, and &amp; and the like become their characters. The
 * report counts any <img> that went. A field with no HTML tag in it is text
 * and is left as it is, so "troponin <ULN" survives.
 *
 * WHAT IT REFUSES, naming the row and the id, never a word of a question:
 * a row with no id, an id used twice or one that cannot be a file name, no
 * chapter, no stem, fewer than two options or an empty one before a filled
 * one, an answer that is not one of its options, peers for some options and
 * not others or outside 0–100, a figure that is not in the folder or is not a
 * .webp, .png or .jpg; a file that is not UTF-8 or a CSV quote never closed;
 * two columns that give the same thing; ACCSAP 12's id as the bank's, since
 * that is the id ACCSAP's corrections are made for. It also refuses to read
 * from or write to the repository outside its private folders: a licensed
 * bank is read from source/ or content/ (or from outside the repository) and
 * written to build/, source/ or content/, which Git ignores and
 * scripts/leak-guard.js refuses.
 *
 * Columns no field takes are named in the report, so nothing is dropped
 * unseen. A licensed bank is shipped as its publisher wrote it: it is not
 * signed off question by question as a bank of your own is (build-bank.js),
 * and it gets none of ACCSAP's corrections (scripts/which-bank.js).
 *
 * THE BANK it writes is the content schema's (docs/CONTENT-SCHEMA.md):
 * manifest.json with the bank block and the source file's digest,
 * questions.json, and figures/. It is checked by src/core/bankpack.js, the
 * check the iPad runs, before anything is written, then written beside the
 * old bank and swapped in whole (scripts/bank-folder.js).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const { ACCSAP } = require('./which-bank.js');
const { writeBankFolder } = require('./bank-folder.js');

function bankPack() {
  const sandbox = {};
  new Function(fs.readFileSync(path.join(ROOT, 'src', 'core', 'bankpack.js'), 'utf8')).call(sandbox);
  return sandbox.BankPack;
}

/* The file's reading — columns, plain text, every refusal by row — is
   src/core/bankimport.js's, which the public app's import screen runs too. */
const BankImport = require('../src/core/bankimport.js').BankImport;
const { decode, parseDelimited, plainOf } = BankImport;

/* importBank({ input, name, by, id, figures, chapter, out, root })
   → { bank, questions, figures, chapters, unread, noCommentary, plained, images, out, format }
   Throws, listing every problem by row and id, and writes nothing. */
function importBank(opts) {
  const root = opts.root || ROOT;
  const input = path.resolve(opts.input || '');
  if (!opts.input || !fs.existsSync(input) || !fs.statSync(input).isFile()) throw new Error(`no file to import at ${opts.input || '(none given)'}`);

  /* Which bank: the name the app shows, an id from it, whose commentary. */
  const name = String(opts.name || '').trim();
  if (!name) throw new Error('say what the bank is called: --name "Bank Name"');
  const bank = { id: String(opts.id || name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40), name };
  if (opts.by && String(opts.by).trim()) bank.by = String(opts.by).trim();
  if (bank.id === ACCSAP.id) throw new Error(`${ACCSAP.id} is ACCSAP 12's id, which ACCSAP's corrections are made for; give this bank its own (--id)`);
  /* Held now to the rules the app holds a manifest's bank block to, so a
     name it would refuse stops the import before the file is read. */
  const block = bankPack().validate([
    { name: 'manifest.json', bytes: new TextEncoder().encode(JSON.stringify({ schemaVersion: bankPack().SCHEMA, bank })) },
    { name: 'questions.json', bytes: new TextEncoder().encode('[{"id":"q_1","ch":"c","o":["a","b"],"ci":0}]') }]);
  if (!block.ok) throw new Error('the app would refuse this bank\'s name: ' + block.problems.join('; ') + ' (--name ≤ 60 and --by ≤ 30 characters, no < > & " `)');
  const out = path.resolve(opts.out || path.join(root, 'build', bank.id));
  const figDir = path.resolve(opts.figures || path.join(path.dirname(input), 'figures'));
  /* The bank's folder is replaced whole: the file cannot be in it. */
  const within = (dir, p) => { const r = path.relative(dir, p); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };
  if (within(out, input)) throw new Error(`the file is inside ${out}, the folder the bank is written to, which is replaced whole: move it, or give --out another folder`);

  /* Licensed text stays where Git cannot take it. */
  const where = privateWhere(root);
  const refusedAt = [where(input, ['source', 'content'], 'the file'), opts.figures ? where(figDir, ['source', 'content'], 'the figures folder') : '',
    where(out, ['build', 'source', 'content'], 'the bank')].filter(Boolean);
  if (refusedAt.length) throw new Error(refusedAt.join('\n'));

  const bytes = fs.readFileSync(input);
  const { questions, figures, format, unread, noCommentary, plained, images } = BankImport.read({
    fileName: input, bytes, chapter: opts.chapter,
    hasFigure: f => fs.existsSync(path.join(figDir, f)), figWhere: figDir });
  const figFiles = new Map(figures.map(f => [f, path.join(figDir, f)]));

  const manifest = {
    schemaVersion: bankPack().SCHEMA, bank,
    questions: questions.length, figures: figFiles.size,
    chapters: [...new Set(questions.map(q => q.ch))].sort(),
    source: { file: path.basename(input), format, sha256: crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16) },
  };
  const files = [
    { name: 'manifest.json', bytes: Buffer.from(JSON.stringify(manifest, null, 2)) },
    { name: 'questions.json', bytes: Buffer.from(JSON.stringify(questions)) },
    ...[...figFiles].map(([f, p]) => ({ name: 'figures/' + f, bytes: fs.readFileSync(p) })),
  ];
  const verdict = bankPack().validate(files.map(f => ({ name: f.name, bytes: new Uint8Array(f.bytes) })));
  if (!verdict.ok) throw new Error(`no bank was written: the iPad would refuse it (${verdict.problemCount} problem(s)):\n  ` + verdict.problems.slice(0, 20).join('\n  '));
  writeBankFolder(out, files);
  return { bank, questions: questions.length, figures: figFiles.size, chapters: manifest.chapters.length, unread, noCommentary, plained, images, out, format };
}

/* where(p, allowed, what) → '' when p is outside the repository or under one
   of its allowed folders, else why not. Links are followed, so a link inside
   the repository to a folder outside is outside, and the other way round. */
function privateWhere(root) {
  const real = p => {
    let at = p, rest = [];
    while (!fs.existsSync(at) && path.dirname(at) !== at) { rest.unshift(path.basename(at)); at = path.dirname(at); }
    return path.join(fs.realpathSync(at), ...rest);
  };
  const repo = real(root);
  return (p, allowed, what) => {
    const rel = path.relative(repo, real(p));
    if (rel.startsWith('..') || path.isAbsolute(rel)) return '';
    const top = rel.split(path.sep)[0];
    if (allowed.includes(top)) return '';
    return `${what} is in the repository at ${rel.split(path.sep).join('/') || '.'}, outside ${allowed.map(a => a + '/').join(', ')}: a licensed bank is ${what === 'the bank' ? 'written' : 'read'} only where Git ignores it and leak-guard refuses it`;
  };
}

module.exports = { importBank, parseDelimited, plainOf, decode };

if (require.main === module) {
  const args = process.argv.slice(2);
  const opt = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };
  const VALUED = ['--name', '--by', '--id', '--figures', '--chapter', '--out'];
  const input = args.find((a, i) => !a.startsWith('--') && !VALUED.includes(args[i - 1]));
  const shown = p => { const r = path.relative(ROOT, p); return r && !r.startsWith('..') && !path.isAbsolute(r) ? r : p; };
  if (!input || args.includes('--help')) {
    console.error('usage: node scripts/import-bank.js <bank.csv|.tsv|.json> --name "Bank Name" [--by "Publisher"] [--id bank-id] [--figures <folder>] [--chapter "…"] [--out build/<id>]');
    process.exit(2);
  }
  try {
    const r = importBank({ input, name: opt('--name'), by: opt('--by'), id: opt('--id'), figures: opt('--figures'), chapter: opt('--chapter'), out: opt('--out') });
    console.log(`imported ${r.bank.name} (id ${r.bank.id}${r.bank.by ? ', by ' + r.bank.by : ''}): ${r.questions} questions in ${r.chapters} chapter(s), ${r.figures} figure(s), from ${r.format.toUpperCase()} → ${shown(r.out)}`);
    if (r.unread.length) console.log(`  not read: ${r.unread.map(c => JSON.stringify(c)).join(', ')} (no field of the bank takes them)`);
    if (r.noCommentary) console.log(`  ${r.noCommentary} question(s) have no commentary`);
    if (r.plained) console.log(`  ${r.plained} field(s) held markup or entities, turned into plain text`);
    if (r.images) console.log(`  ${r.images} <img> tag(s) in the text were dropped: an image comes through a figures column, not a stem`);
    console.log(`next: npm run build -- ${shown(r.out)}`);
  } catch (e) {
    console.error('import-bank: ' + e.message);
    process.exit(1);
  }
}
