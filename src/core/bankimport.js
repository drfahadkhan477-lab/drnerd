/* ═══════════════════════════════════════════════════════════════════════════
   bankimport.js — a question bank's CSV, TSV or JSON export, read into the
   content schema's questions (docs/CONTENT-SCHEMA.md, docs/OWN-BANK.md).

   One reader for both places a bank comes in: scripts/import-bank.js on a
   computer, which writes a bank folder, and the public app's import screen
   (scripts/build-pwa.js, docs/PUBLIC-APP.md), which stores the bank on the
   device. The columns it reads, what it turns into plain text and what it
   refuses are written out at the top of scripts/import-bank.js; this file
   is that script's reading, moved, and verify-importbank-pure holds both.

     read({ fileName, bytes, chapter, hasFigure, figWhere })
       fileName   its extension decides the format: .csv, .tsv, .txt or .json
       bytes      the file, a Uint8Array (a Node Buffer is one)
       chapter    the chapter of every question, for a file without a column
       hasFigure  name → whether a figure of that name was given with the file
       figWhere   how a refusal names where figures were looked for
     → { questions, figures (names, in first use order), format, unread,
         noCommentary, plained, images }
     Throws, listing every problem by row and id, never a word of a question.

     toPackage({ fileName, bytes, figures }) and fromZip(files): the import
     screen's side, a picked file made into the files of a package, which
     BankPack.validate then checks as it checks one made on a computer.

   Pure: no file system, no DOM. ES2015 and TextDecoder, which Safari 13.4,
   the floor, has.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
'use strict';

const LETTERS = 'ABCDEFGH';
const REASONS = 'Why the other options are wrong:';
const SAFE_ID = /^[A-Za-z0-9_.-]{1,120}$/;
const SAFE_FIG = /^[A-Za-z0-9_.-]{1,160}\.(webp|png|jpg)$/;

/* ── reading the file ────────────────────────────────────────────────────── */

/* Bytes → text: UTF-8 with or without its byte-order mark, or UTF-16 with
   its mark; the decoder drops the mark. A file in an old code page is
   refused, not guessed at: its accents would turn into other letters with
   no sign. */
function decode(buf) {
  if (buf[0] === 0xFF && buf[1] === 0xFE) return new TextDecoder('utf-16le').decode(buf);
  if (buf[0] === 0xFE && buf[1] === 0xFF) return new TextDecoder('utf-16be').decode(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch (_) { throw new Error('the file is not UTF-8 text: save it as "CSV UTF-8" (or UTF-16 "Unicode text") and import that'); }
}

/* RFC 4180: fields split by sep, a field in double quotes may hold the
   separator, line breaks and "" for a quote. → rows of fields. */
function parseDelimited(text, sep) {
  const rows = [];
  let row = [], field = '', quoted = false, line = 1, opened = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; continue; }
      if (c === '\n') line++;
      field += c;
      continue;
    }
    if (c === '"' && field === '') { quoted = true; opened = line; continue; }
    if (c === sep) { row.push(field); field = ''; continue; }
    if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = ''; line++;
      continue;
    }
    field += c;
  }
  const finished = () => rows.map(r => r.map(f => f.replace(/\r\n?/g, '\n')));
  /* The rows read before the fault go with the error: the leak guard judges them (scripts/leak-guard.js). */
  if (quoted) throw Object.assign(new Error(`line ${opened}: a quoted field is never closed`), { rows: finished() });
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return finished();
}

/* The separator a CSV's header row uses most, outside quotes. */
function separatorOf(text) {
  const head = text.slice(0, text.search(/\r?\n|$/));
  const count = ch => head.replace(/"[^"]*"/g, '').split(ch).length - 1;
  return [',', ';', '\t'].reduce((best, ch) => (count(ch) > count(best) ? ch : best), ',');
}

/* JSON.parse's own message can quote the text near the fault, which is the
   bank's text: only the position is kept. */
function parseJSON(text) {
  try { return JSON.parse(text); }
  catch (e) { const at = /position (\d+)/.exec(e.message); throw new Error(`the file is not JSON${at ? ` (at character ${at[1]})` : ''}`); }
}

/* A column's name as it is matched: "Option A", "option_a" and "OPTION-A"
   are one name. */
const key = name => String(name).toLowerCase().replace(/[^a-z0-9]/g, '');

/* field → the names that give it. Options, reasons and peers are per letter. */
const NAMES = {
  id: ['id', 'qid', 'questionid', 'itemid', 'uid'],
  ch: ['chapter', 'category', 'section', 'topic', 'domain', 'subject', 'ch'],
  s: ['stem', 'question', 'questiontext', 'prompt', 'vignette', 's'],
  topics: ['topics', 'topictags', 'tags'],
  n: ['n', 'item', 'itemnumber', 'number', 'questionnumber'],
  answer: ['answer', 'correct', 'correctanswer', 'key', 'answerkey', 'correctoption'],
  ci: ['ci'],
  ex: ['explanation', 'rationale', 'commentary', 'critique', 'discussion', 'ex'],
  figs: ['figures', 'figure', 'images', 'image', 'figs'],
  options: ['options', 'choices', 'o'],
  percents: ['percents', 'peers', 'percentages'],
  whys: ['why', 'reasons'],
};
for (let k = 0; k < LETTERS.length; k++) {
  const x = LETTERS[k].toLowerCase();
  NAMES['opt' + k] = [x, 'option' + x, 'choice' + x];
  NAMES['p' + k] = ['p' + x, 'percent' + x, 'pct' + x, 'peer' + x];
  NAMES['why' + k] = ['why' + x, 'reason' + x];
}
const FIELD_OF = new Map(Object.entries(NAMES).flatMap(([f, names]) => names.map(n => [n, f])));
const fieldOf = name => FIELD_OF.get(key(name));

/* The file as records: { where, get(field) → value } and the columns it has. */
function recordsOf(file, buf) {
  const base = String(file).split(/[\\/]/).pop(), dot = base.lastIndexOf('.');
  const ext = dot > 0 ? base.slice(dot).toLowerCase() : '';
  const text = decode(buf);
  if (ext === '.json') {
    const data = parseJSON(text);
    const items = Array.isArray(data) ? data : data && Array.isArray(data.questions) ? data.questions : null;
    if (!items) throw new Error('the JSON is not a list of questions (or an object whose "questions" is one)');
    const columns = new Map();
    const records = items.map((item, i) => {
      const fields = new Map();
      if (item && typeof item === 'object' && !Array.isArray(item))
        for (const [name, value] of Object.entries(item)) { columns.set(name, true); fields.set(name, value); }
      return { where: `item ${i + 1}`, fields, object: !!item && typeof item === 'object' && !Array.isArray(item) };
    });
    return { format: 'json', columns: [...columns.keys()], records };
  }
  if (!['.csv', '.tsv', '.txt'].includes(ext)) throw new Error(`a ${ext || 'nameless'} file is not one this reads: a .csv, .tsv (.txt) or .json file`);
  const sep = ext === '.csv' ? separatorOf(text) : '\t';
  const rows = parseDelimited(text, sep);
  if (!rows.length) throw new Error('the file is empty');
  const header = rows[0].map(h => h.trim());
  const records = [];
  rows.slice(1).forEach((cells, i) => {
    if (cells.every(c => !c.trim())) return;            // a blank row a spreadsheet leaves
    const fields = new Map();
    header.forEach((h, k) => { if (h) fields.set(h, cells[k] === undefined ? '' : cells[k]); });
    const extra = cells.slice(header.length).filter(c => c.trim()).length + header.filter((h, k) => !h && (cells[k] || '').trim()).length;
    records.push({ where: `row ${i + 2}`, fields, object: true, extra });
  });
  return { format: sep === '\t' ? 'tsv' : 'csv', columns: header.filter(Boolean), records };
}

/* ── turning a record into a question ────────────────────────────────────── */

const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
  hellip: '…', deg: '°', plusmn: '±', micro: 'µ', times: '×', divide: '÷', le: '≤', ge: '≥', ne: '≠', asymp: '≈', middot: '·', bull: '•',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', kappa: 'κ', lambda: 'λ', mu: 'μ', sigma: 'σ', sup2: '²', sup3: '³',
  frac12: '½', frac14: '¼', frac34: '¾', rarr: '→', larr: '←', uarr: '↑', darr: '↓' };
/* A tag of the kind an export puts in its text marks a field as HTML. A field
   with none is plain text and is left as it is: "troponin <ULN and BNP >100"
   in it is words, not a tag. */
const TAG = /<\/?(?:p|br|b|i|u|em|strong|ul|ol|li|div|span|sup|sub|table|thead|tbody|tr|td|th|h[1-6]|a|font|blockquote|hr|img|figure|figcaption|pre|code|small|s|del|ins|mark|dl|dt|dd)\b[^<>]*>/i;
/* In a field that is HTML, "<" and a letter open a tag, as they do on the
   publisher's own page (a "<" in its words is written &lt; there), so every
   tag goes, known or not, and every comment, which ends at --> or --!>. */
/* "<!" + "--" is never written out whole: this file is inlined in the public
   app's page (scripts/build-pwa.js), where that sequence in a script changes
   how the HTML parser finds the script's end. [!] matches the same character. */
const ANY_TAG = /<[!]--[\s\S]*?--!?>|<\/?[A-Za-z][^<>]*>/g;
const ENTITY_RE = /&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,7});/gi;
/* The app escapes what it shows, so a bank's markup would be shown as
   markup: it is turned into the text it marks up. images counts the <img>
   tags that went, since an image does not come through a stem.
   → { text, changed, images } */
function plainOf(value) {
  let t = String(value).replace(/\r\n?/g, '\n'), changed = false, images = 0;
  if (TAG.test(t) || t.includes('<' + '!--')) {
    changed = true;
    images = (t.match(/<img\b/gi) || []).length;
    t = t.replace(/<br\b[^<>]*>/gi, '\n').replace(/<\/(?:p|div|li|tr|h[1-6]|blockquote)>/gi, '\n').replace(/<li\b[^<>]*>/gi, '- ');
    /* Taking one tag out can leave the ends of two side by side ("<<b>i>"),
       so until nothing more comes out. */
    for (let before = null; before !== t;) { before = t; t = t.replace(ANY_TAG, ''); }
    t = t.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
  }
  t = t.replace(ENTITY_RE, (m, e) => {
    let to = m;
    if (e[0] === '#') { const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); if (cp > 0 && cp <= 0x10FFFF) to = String.fromCodePoint(cp); }
    else if (Object.prototype.hasOwnProperty.call(ENTITY, e.toLowerCase())) to = ENTITY[e.toLowerCase()];
    if (to !== m) changed = true;
    return to;
  });
  return { text: t.trim(), changed, images };
}

/* The file, read into questions: see the head of this file. */
function read(opts) {
  const problems = [];
  const { format, columns, records } = recordsOf(opts.fileName || '', opts.bytes);

  /* Which column gives which field, and none given twice. */
  const byField = new Map(), unread = [];
  for (const c of columns) {
    const f = fieldOf(c);
    if (!f) { unread.push(c); continue; }
    if (byField.has(f)) problems.push(`the columns "${byField.get(f)}" and "${c}" give the same thing`);
    else byField.set(f, c);
  }
  if (!byField.has('id')) problems.push('no id column (id, qid, question id …): the app keeps what it has learned about a question by its id, so each needs one that stays the same from one import to the next');
  if (!byField.has('s')) problems.push('no stem column (stem, question, question text …)');
  if (!byField.has('ch') && !opts.chapter) problems.push('no chapter column (chapter, category, section …): add one, or give every question one with --chapter "…"');
  if (byField.has('ch') && opts.chapter) problems.push('the file has a chapter column; --chapter is for a file without one');
  if (byField.has('answer') && byField.has('ci')) problems.push('both an answer column and a ci column: keep one');
  if (!byField.has('answer') && !byField.has('ci')) problems.push('no answer column (answer, correct answer, key …)');
  if (byField.has('options') && byField.has('opt0')) problems.push('both an options list and option columns: keep one');
  if (problems.length) throw refusal(problems);

  const questions = [], seen = new Map(), figNames = new Set();
  let noCommentary = 0, plained = 0, images = 0;
  const clean = v => { const p = plainOf(v); if (p.changed) plained++; images += p.images; return p.text; };
  /* A field's text, '' when the record has none, or { bad } when it is not
     text at all (a list or an object in JSON). */
  const text = (rec, f) => {
    const col = byField.get(f);
    if (!col) return '';
    const v = rec.fields.get(col);
    if (v === undefined || v === null) return '';
    if (typeof v !== 'string' && typeof v !== 'number') return { bad: true };
    return clean(v);
  };
  const inChapter = new Map();
  for (const rec of records) {
    const at = rec.where;
    if (!rec.object) { problems.push(`${at}: not an object`); continue; }
    if (rec.extra) { problems.push(`${at}: ${rec.extra} cell(s) with no column heading`); continue; }
    const id = text(rec, 'id');
    const tag = typeof id === 'string' && id ? `${at} (id ${SAFE_ID.test(id) ? id : '?'})` : at;
    const bad = f => { problems.push(`${tag}: its ${f} is not text`); };
    if (typeof id !== 'string') { bad('id'); continue; }
    if (!id) { problems.push(`${at}: no id`); continue; }
    if (!SAFE_ID.test(id) || id.includes('..')) { problems.push(`${at}: its id is not letters, digits, _ . - (an id becomes a file name)`); continue; }
    if (seen.has(id)) { problems.push(`${tag}: the id is given by ${seen.get(id)} too`); continue; }
    seen.set(id, at);

    const ch = opts.chapter ? String(opts.chapter).trim() : text(rec, 'ch');
    const s = text(rec, 's'), ex = text(rec, 'ex');
    if (typeof ch !== 'string') { bad('chapter'); continue; }
    if (typeof s !== 'string') { bad('stem'); continue; }
    if (typeof ex !== 'string') { bad('commentary'); continue; }
    if (!ch) problems.push(`${tag}: no chapter`);
    if (!s) problems.push(`${tag}: no stem`);

    /* The options with what goes with each: its share of candidates, and the
       reason it is wrong. */
    const choice = optionsOf(rec, byField, text, clean, tag, problems);
    if (!choice) continue;
    const { texts, ps, whys } = choice;

    let ci = -1;
    if (byField.has('ci')) {
      const v = rec.fields.get(byField.get('ci'));
      const k = typeof v === 'number' ? v : /^\s*\d+\s*$/.test(String(v || '')) ? +v : NaN;
      if (Number.isInteger(k) && k >= 0 && k < texts.length) ci = k;
    } else {
      const a = text(rec, 'answer');
      const m = typeof a === 'string' ? /^\(?([A-Ha-h]|\d{1,2})[).:]?$/.exec(a.trim()) : null;
      if (m) ci = /\d/.test(m[1]) ? +m[1] - 1 : m[1].toUpperCase().charCodeAt(0) - 65;
      if (!(ci >= 0 && ci < texts.length)) ci = -1;
    }
    if (ci < 0) problems.push(`${tag}: its answer is not one of its ${texts.length} options (a letter, or a number from 1)`);

    const given = ps.filter(p => p !== '').length;
    let pcts = null;
    if (given && given < texts.length) problems.push(`${tag}: peers for ${given} of its ${texts.length} options; give every option's, or none`);
    else if (given) {
      pcts = ps.map(p => (typeof p === 'number' ? p : parseFloat(String(p).trim().replace(/%$/, ''))));
      const off = pcts.map((p, k) => (Number.isFinite(p) && p >= 0 && p <= 100 && /^\s*\d+(\.\d+)?\s*%?\s*$/.test(String(ps[k])) ? '' : LETTERS[k])).filter(Boolean);
      if (off.length) { problems.push(`${tag}: the peers for ${off.join(', ')} are not numbers from 0 to 100`); pcts = null; }
    }

    let n = 0;
    if (byField.has('n')) {
      const v = text(rec, 'n');
      n = typeof v === 'string' && /^\d{1,5}$/.test(v) && +v > 0 ? +v : 0;
      if (!n) problems.push(`${tag}: its number is not a whole number from 1`);
    } else if (typeof ch === 'string') n = (inChapter.get(ch) || 0) + 1;
    if (typeof ch === 'string') inChapter.set(ch, Math.max(inChapter.get(ch) || 0, n));

    const figs = figuresOf(rec, byField, tag, problems, opts.hasFigure || (() => false), opts.figWhere || 'the figures folder', figNames);

    if (!ex) noCommentary++;
    /* The reasons follow the commentary, as build-bank.js writes them, unless
       it carries them already (a bank this repository built, read back). */
    const reasons = texts.map((_, k) => k).filter(k => k !== ci && whys[k]).map(k => `${LETTERS[k]}) ${whys[k]}`);
    const withReasons = reasons.length && !ex.includes(REASONS) ? (ex ? ex + '\n\n' : '') + REASONS + '\n' + reasons.join('\n') : ex;
    const q = {
      id, ch, n, s,
      o: texts.map((t, k) => (pcts ? { l: LETTERS[k], t, p: pcts[k] } : { l: LETTERS[k], t })),
      ci, ex: withReasons,
      img: figs.length, figs,
    };
    /* What it is about, for the link to its heart in Echo Studio (src/core/echostudy.js): a list, or names split by ; | or , */
    const about = byField.has('topics') ? rec.fields.get(byField.get('topics')) : null, topics = (Array.isArray(about) ? about : typeof about === 'string' ? about.split(/[;|,]/) : []).map(t => String(t).trim()).filter(Boolean);
    if (topics.length) q.topics = topics;
    if (reasons.length) q.why = texts.map((_, k) => (k === ci ? '' : whys[k] || ''));
    questions.push(q);
  }
  if (!records.length) problems.push('no questions in the file');
  if (problems.length) throw refusal(problems);

  return { questions, figures: [...figNames], format, unread, noCommentary, plained, images };
}

const refusal = problems => new Error(`no bank was written (${problems.length} problem(s)):\n  ` + problems.slice(0, 30).join('\n  ') +
  (problems.length > 30 ? `\n  … and ${problems.length - 30} more` : ''));

/* A record's options, peers and reasons, by letter column or by list. */
function optionsOf(rec, byField, text, clean, tag, problems) {
  let texts = [], ps = [], whys = [];
  if (byField.has('options')) {
    const list = rec.fields.get(byField.get('options'));
    if (!Array.isArray(list)) { problems.push(`${tag}: its options are not a list`); return null; }
    const listOf = f => { const v = byField.has(f) ? rec.fields.get(byField.get(f)) : undefined; return Array.isArray(v) ? v : null; };
    const pl = listOf('percents'), wl = listOf('whys');
    for (let k = 0; k < list.length; k++) {
      const o = list[k];
      const t = typeof o === 'string' || typeof o === 'number' ? o : o && typeof o === 'object' ? (o.t !== undefined ? o.t : o.text) : undefined;
      if (typeof t !== 'string' && typeof t !== 'number') { problems.push(`${tag}: option ${LETTERS[k] || k + 1} is not text`); return null; }
      texts.push(clean(t));
      const p = o && typeof o === 'object' ? (o.p !== undefined ? o.p : o.percent) : pl ? pl[k] : undefined;
      ps.push(p === undefined || p === null || p === '' ? '' : p);
      const w = wl ? wl[k] : undefined;
      whys.push(typeof w === 'string' ? clean(w) : '');
    }
  } else {
    for (let k = 0; k < LETTERS.length; k++) {
      const t = text(rec, 'opt' + k), p = text(rec, 'p' + k), w = text(rec, 'why' + k);
      if ([t, p, w].some(v => typeof v !== 'string')) { problems.push(`${tag}: option ${LETTERS[k]} is not text`); return null; }
      texts.push(t); ps.push(p); whys.push(w);
    }
    let last = texts.length - 1;
    while (last >= 0 && !texts[last]) last--;
    texts = texts.slice(0, last + 1); ps = ps.slice(0, last + 1); whys = whys.slice(0, last + 1);
  }
  if (texts.length > LETTERS.length) { problems.push(`${tag}: more than ${LETTERS.length} options`); return null; }
  const gap = texts.findIndex(t => !t);
  if (gap >= 0) { problems.push(`${tag}: option ${LETTERS[gap]} is empty, and a later one is not`); return null; }
  if (texts.length < 2) { problems.push(`${tag}: fewer than two options`); return null; }
  return { texts, ps, whys };
}

/* A record's figures: file names in the figures folder, each safe to be a
   file name in the bank and there to be copied. */
function figuresOf(rec, byField, tag, problems, has, figWhere, figNames) {
  if (!byField.has('figs')) return [];
  const v = rec.fields.get(byField.get('figs'));
  const names = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[;|,\n]/) : v == null ? [] : null;
  if (!names) { problems.push(`${tag}: its figures are not a list of file names`); return []; }
  const figs = [];
  for (const raw of names) {
    const f = String(raw).trim();
    if (!f || figs.includes(f)) continue;
    if (/[\\/]/.test(f) || !SAFE_FIG.test(f) || f.includes('..')) { problems.push(`${tag}: figure ${JSON.stringify(f.slice(0, 80))} is not a .webp, .png or .jpg file name of letters, digits, _ . - (no folder)`); continue; }
    if (!has(f)) { problems.push(`${tag}: figure ${f} is not in ${figWhere}`); continue; }
    figNames.add(f);
    figs.push(f);
  }
  return figs;
}

/* ── in the app: a file a user picked, made into the package the app stores ── */

/* ACCSAP 12's bank id (scripts/which-bank.js): ACCSAP's corrections are keyed
   to it, so no bank imported on a device may take it. */
const RESERVED_IDS = ['accsap-12'];
const DATA_FILE = /\.(csv|tsv|txt|json)$/i;

/* The bank's name and id, from the file's name: what the app shows, held to
   what BankPack accepts (60 plain characters; a-z, 0-9 and -, 40 long). */
function bankOf(fileName) {
  const base = String(fileName || '').split(/[\\/]/).pop().replace(/\.[^.]*$/, '');
  let name = base.replace(/[<>&"`\u0000-\u001f\u007f]/g, ' ').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim();
  if (!name) name = 'My question bank';
  let id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  if (!id) id = 'my-bank';
  if (RESERVED_IDS.indexOf(id) >= 0) id = (id + '-own').slice(0, 40);
  return { id, name };
}

/* A zip that is not already a package: the one bank file in it, and every
   file in a figures/ folder by its own name. A package (it has a manifest)
   is not this function's: the caller checks that first. */
function fromZip(files) {
  const real = (files || []).filter(f => !/(^|\/)(__MACOSX|\.)/.test(f.name));
  const inFigures = f => /(^|\/)figures\//i.test(f.name);
  const data = real.filter(f => !inFigures(f) && DATA_FILE.test(f.name));
  if (!data.length) throw new Error('the zip holds no .csv, .tsv, .txt or .json file of questions');
  if (data.length > 1) throw new Error(`the zip holds ${data.length} files of questions (${data.map(f => f.name.split('/').pop()).slice(0, 4).join(', ')}): keep one`);
  const figures = new Map();
  for (const f of real) if (inFigures(f) && !f.name.endsWith('/')) figures.set(f.name.split('/').pop(), f.bytes);
  return { fileName: data[0].name.split('/').pop(), bytes: data[0].bytes, figures };
}

/* toPackage({ fileName, bytes, figures }) → [{ name, bytes }], the files of a
   package (manifest.json, questions.json, figures/…) for BankPack.validate,
   exactly as ZipRead.read gives a package's. figures: a Map of name → bytes,
   from fromZip, or none for a lone file. A file with no chapter column gets
   the bank's name as every question's chapter. Throws as read() does. */
function toPackage(opts) {
  const bank = bankOf(opts.fileName);
  const figures = opts.figures || new Map();
  const { columns } = recordsOf(opts.fileName || '', opts.bytes);
  const hasChapter = columns.some(c => FIELD_OF.get(key(c)) === 'ch');
  const r = read({ fileName: opts.fileName, bytes: opts.bytes, chapter: hasChapter ? undefined : bank.name,
    hasFigure: f => figures.has(f),
    figWhere: figures.size ? 'the zip\'s figures folder' : 'a figures folder (put the file and a figures/ folder in one .zip)' });
  const enc = text => new TextEncoder().encode(text);
  const manifest = { schemaVersion: 1, bank, questions: r.questions.length, figures: r.figures.length,
    chapters: [...new Set(r.questions.map(q => q.ch))].sort(), source: { file: String(opts.fileName).split(/[\\/]/).pop(), format: r.format } };
  return {
    files: [{ name: 'manifest.json', bytes: enc(JSON.stringify(manifest)) }, { name: 'questions.json', bytes: enc(JSON.stringify(r.questions)) }]
      .concat(r.figures.map(f => ({ name: 'figures/' + f, bytes: figures.get(f) }))),
    bank, report: { questions: r.questions.length, figures: r.figures.length, format: r.format, unread: r.unread, noCommentary: r.noCommentary }
  };
}

root.BankImport = { read, decode, parseDelimited, fieldOf, plainOf, LETTERS, REASONS, bankOf, fromZip, toPackage, DATA_FILE };

})(typeof window !== 'undefined' ? window : this);
