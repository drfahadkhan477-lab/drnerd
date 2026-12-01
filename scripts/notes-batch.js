#!/usr/bin/env node
/*
 * Batch work on your own notes (roadmap A6): a contradiction audit across
 * them, and study files of questions drafted from them, for you to review
 * and sign.
 *
 *   node scripts/notes-batch.js plan <notes folder or .md files>… [--audit] [--draft [--questions 5]]
 *                               [--model claude-opus-5-5] [--out build/notes-batch]
 *   node scripts/notes-batch.js submit  <run folder>       needs ANTHROPIC_API_KEY
 *   node scripts/notes-batch.js collect <run folder> [--bank source/bank]
 *
 * plan reads the notes, refuses anything that is not yours to send, and
 * writes the run folder: the requests, and run.json with what each request
 * is for. It sends nothing. submit sends them as one Message Batch, at half
 * the list price; most finish within the hour, and a batch has a day.
 * collect asks how the batch is going and, once it has ended, writes
 *
 *   <run>/audit.md       each contradiction: the two passages, each quoted
 *                        and named by note and heading, and what conflicts.
 *                        A quote is checked against your text: one the notes
 *                        do not contain is listed apart, as not found.
 *   <bank>/notes-<note>.md   a study file per note, unsigned, in the format
 *                        scripts/build-bank.js reads (docs/OWN-BANK.md,
 *                        "Drafted by Claude"): every question cites the
 *                        sections it rests on, and one whose citations are
 *                        not sections of your notes is left out. A file that
 *                        is already there is never replaced; the draft stays
 *                        in the run folder.
 *
 * WHAT IT REFUSES TO SEND (F9: never the licensed bank). A file that is not
 * Markdown; a path or a front-matter source that names the licensed bank
 * (scripts/which-bank.js); the bank's payload markers or an embedded image;
 * a study file, whose "### Question N" blocks make it a bank, not notes.
 * Figures are never sent: an image line is dropped, its caption with it.
 *
 * WHAT IT PRINTS is counts, ids and file names, never a line of a note: the
 * run folder holds the text, under build/ (gitignored, and refused by
 * scripts/leak-guard.js) unless --out says otherwise.
 *
 * HOW the requests are made. Every request carries the whole library as its
 * system prompt, marked for the prompt cache, and the same short role line
 * before it, so the audit and the drafting share one cached prefix; the task
 * is in the user turn. Answers come back as JSON in a schema
 * (output_config.format), at high effort. The model is checked against the
 * models endpoint before the batch is sent, never assumed. Nothing here
 * imports an SDK: the repository calls the API with fetch, as
 * scripts/run-apex-eval.js does.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const API = 'https://api.anthropic.com/v1';
const VERSION = '2023-06-01';
const DEFAULT_MODEL = 'claude-opus-5-5';
const MAX_TOKENS = 32000;
/* The library rides in every request. Past this the run is refused, and the
   notes are sent in parts (a folder at a time) instead. Characters over 3.5
   is a deliberately high estimate of tokens for English prose. */
const LIBRARY_TOKEN_LIMIT = 600000;
const estimateTokens = text => Math.ceil(String(text).length / 3.5);
const CUSTOM_ID = /^[a-zA-Z0-9_-]{1,64}$/;
const LETTERS = ['A', 'B', 'C', 'D'];

/* ── reading the notes ─────────────────────────────────────────────────── */

function frontMatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (kv) meta[kv[1].toLowerCase()] = kv[2].replace(/^["']|["']$/g, '').trim();
  }
  return { meta, body: text.slice(m[0].length) };
}

const stem = file => path.basename(file).replace(/\.md$/i, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'note';

/* readNote(file, text) → { file, stem, title, source, sections: [{ id, heading, text }] }
   A section is what sits under a ## or ### heading; anything before the first
   is "Introduction". Image lines are dropped: figures are not sent. */
function readNote(file, text) {
  const { meta, body } = frontMatter(String(text).replace(/\r\n?/g, '\n'));
  const s = stem(file);
  let title = meta.title || '';
  const sections = [];
  let cur = { heading: 'Introduction', lines: [] };
  const close = () => {
    const t = cur.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (t) sections.push({ id: `${s}/${sections.length + 1}`, heading: cur.heading, text: t });
  };
  for (const line of body.split('\n')) {
    const h = /^(#{1,3})[ \t]+(.+?)[ \t#]*$/.exec(line);
    if (h && h[1].length === 1 && !title) { title = h[2]; continue; }
    if (h && h[1].length >= 2) { close(); cur = { heading: h[2], lines: [] }; continue; }
    if (/^\s*!\[[^\]]*\]\([^)]*\)\s*$/.test(line)) continue;
    cur.lines.push(line.replace(/!\[[^\]]*\]\([^)]*\)/g, ''));
  }
  close();
  return { file, stem: s, title: title || s, source: meta.source || '', sections };
}

/* refusal(file, text) → why this file may not be sent, or ''. */
function refusal(file, text, licensed = require('./which-bank.js').ACCSAP) {
  const name = path.basename(file);
  const marks = [licensed.id, licensed.name, 'accsap', 'self-assessment program'].map(x => String(x).toLowerCase());
  if (!/\.md$/i.test(name)) return `${name}: not a Markdown note`;
  if (marks.some(m => file.toLowerCase().includes(m))) return `${name}: its path names the licensed bank`;
  const { meta } = frontMatter(String(text));
  if (marks.some(m => String(meta.source || '').toLowerCase().includes(m))) return `${name}: its source is the licensed bank`;
  if (/const\s+(?:ALL_Q\s*=\s*\[|IMGS\s*=\s*\{)/.test(text)) return `${name}: it holds the bank's payload`;
  if (/data:image\/[a-z+]+;base64,/i.test(text)) return `${name}: it embeds an image`;
  if (/^#{1,6}[ \t]+q(?:uestion)?[ \t]*\d+\b/im.test(text)) return `${name}: it is a study file (numbered questions), not notes`;
  return '';
}

/* listNotes(paths) → the .md files named, or under the folders named, sorted. */
function listNotes(paths) {
  const out = [];
  const walk = p => {
    const st = fs.statSync(p);
    if (st.isDirectory()) for (const e of fs.readdirSync(p).sort()) { if (!e.startsWith('.')) walk(path.join(p, e)); }
    else out.push(p);
  };
  for (const p of paths) walk(p);
  return [...new Set(out)].sort();
}

/* ── the library and the requests ──────────────────────────────────────── */

const clean = t => String(t).replace(/<\/?(?:note|section|library)\b[^>]*>/gi, '');
const attr = t => clean(t).replace(/"/g, "'").replace(/\s+/g, ' ').trim();

function libraryText(notes) {
  return '<library>\n' + notes.map(n => `<note file="${attr(n.stem)}" title="${attr(n.title)}">\n` +
    n.sections.map(s => `<section id="${s.id}" heading="${attr(s.heading)}">\n${clean(s.text)}\n</section>`).join('\n') +
    '\n</note>').join('\n') + '\n</library>';
}

const ROLE = 'You work offline for a cardiology fellow on their own study notes, given below as a library. ' +
  'Each section has an id. Work only from what the library says: never add facts from elsewhere, and cite sections by their ids exactly as written.';

const AUDIT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['contradictions'],
  properties: { contradictions: { type: 'array', items: {
    type: 'object', additionalProperties: false,
    required: ['section', 'other_section', 'claim', 'other_claim', 'conflict', 'kind'],
    properties: {
      section: { type: 'string', description: 'id of the section in the audited note' },
      other_section: { type: 'string', description: 'id of the conflicting section, in any note' },
      claim: { type: 'string', description: 'the conflicting words of `section`, copied exactly: a clause or sentence of six words or more' },
      other_claim: { type: 'string', description: 'the conflicting words of `other_section`, copied exactly' },
      conflict: { type: 'string', description: 'one or two sentences on why both cannot be right' },
      kind: { type: 'string', enum: ['direct', 'numeric', 'conditional', 'terminology'] },
    } } } },
};

const DRAFT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['questions'],
  properties: { questions: { type: 'array', items: {
    type: 'object', additionalProperties: false,
    required: ['stem', 'options', 'correct', 'explanation', 'why_wrong', 'citations'],
    properties: {
      stem: { type: 'string' },
      options: { type: 'object', additionalProperties: false, required: LETTERS,
        properties: Object.fromEntries(LETTERS.map(l => [l, { type: 'string' }])) },
      correct: { type: 'string', enum: LETTERS },
      explanation: { type: 'string' },
      why_wrong: { type: 'object', additionalProperties: false, required: LETTERS,
        properties: Object.fromEntries(LETTERS.map(l => [l, { type: 'string', description: 'why this option is wrong; an empty string for the correct one' }])) },
      citations: { type: 'array', items: { type: 'string' }, description: 'ids of the sections every fact in the question rests on' },
    } } } },
};

const auditTask = n => `Audit the note "${n.stem}" (sections ${n.sections.map(s => s.id).join(', ')}) for contradictions: ` +
  'places where one of its sections and another section, in this note or any other note of the library, cannot both be true ' +
  '(opposite statements, different numbers or thresholds for the same thing, a rule stated with conditions in one place and without them in another, ' +
  'one term used for two different things). Differences in emphasis or detail are not contradictions. ' +
  'Report each contradiction once, with `section` in this note. Copy both claims exactly from the sections. If there are none, return an empty list.';

const draftTask = (n, k) => `Write up to ${k} board-style multiple-choice questions that test the note "${n.stem}" ` +
  `(sections ${n.sections.map(s => s.id).join(', ')}). Every fact in a stem, the key and the explanation must be stated in the library; ` +
  'cite every section a question rests on. Four options, one correct, all plausible and distinct; no "all of the above" or "none of the above". ' +
  'Give a reason for each wrong option and an empty string for the correct one. Test understanding, not wording. ' +
  `Write fewer than ${k} rather than a question the notes do not fully support.`;

function request(customId, model, notes, task, schema) {
  return { custom_id: customId, params: {
    model, max_tokens: MAX_TOKENS,
    system: [{ type: 'text', text: ROLE }, { type: 'text', text: libraryText(notes), cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: task }],
    output_config: { effort: 'high', format: { type: 'json_schema', schema } },
  } };
}

/* plan({ files: [{ file, text }], audit, draft, questions, model }) →
   { refused: [reasons], notes, requests, map, libraryTokens } or { refused } */
function plan({ files, audit = true, draft = false, questions = 5, model = DEFAULT_MODEL }) {
  const refused = files.map(f => refusal(f.file, f.text)).filter(Boolean);
  if (refused.length) return { refused };
  const notes = files.map(f => readNote(f.file, f.text)).filter(n => n.sections.length);
  if (!notes.length) return { refused: ['no note has any text to send'] };
  const stems = notes.map(n => n.stem);
  const twice = stems.filter((s, i) => stems.indexOf(s) !== i);
  if (twice.length) return { refused: [`two notes share a name: ${[...new Set(twice)].join(', ')}`] };
  const libraryTokens = estimateTokens(libraryText(notes));
  if (libraryTokens > LIBRARY_TOKEN_LIMIT) return { refused: [`the notes come to about ${libraryTokens} tokens, over ${LIBRARY_TOKEN_LIMIT}: send them a folder at a time`] };
  const k = Math.max(1, Math.min(20, parseInt(questions, 10) || 5));
  const requests = [], map = {};
  notes.forEach((n, i) => {
    if (audit) { const id = `audit-${i + 1}`; requests.push(request(id, model, notes, auditTask(n), AUDIT_SCHEMA)); map[id] = { kind: 'audit', note: n.stem }; }
    if (draft) { const id = `draft-${i + 1}`; requests.push(request(id, model, notes, draftTask(n, k), DRAFT_SCHEMA)); map[id] = { kind: 'draft', note: n.stem }; }
  });
  if (!requests.length) return { refused: ['ask for --audit, --draft or both'] };
  return { refused: [], notes, requests, map, libraryTokens };
}

/* ── reading what comes back ───────────────────────────────────────────── */

const norm = t => String(t).toLowerCase().replace(/[‘’`´]/g, "'").replace(/[“”]/g, '"').replace(/[–—−]/g, '-')
  .replace(/[*_]+/g, '').replace(/\s+/g, ' ').trim();
/* A quote counts as found only when it is long enough not to be found by chance. */
const found = (quote, text) => norm(quote).length >= 20 && norm(text).includes(norm(quote));

/* answerOf(result) → { json } or { problem }: a batch result line, read. */
function answerOf(line) {
  const r = line && line.result;
  if (!r) return { problem: 'no result' };
  if (r.type !== 'succeeded') return { problem: r.type + (r.error && r.error.error ? `: ${r.error.error.type}` : r.error && r.error.type ? `: ${r.error.type}` : '') };
  const m = r.message || {};
  if (m.stop_reason === 'refusal') return { problem: 'refused' + (m.stop_details && m.stop_details.category ? ` (${m.stop_details.category})` : '') };
  if (m.stop_reason === 'max_tokens') return { problem: 'stopped at the output limit' };
  const text = (m.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  try { return { json: JSON.parse(text) }; } catch (e) { return { problem: 'its answer was not JSON' }; }
}

/* checkAudit(items, auditedStem, sections) → { found: [...], notFound: [...], rejected: n }
   sections: Map id → { stem, heading, title, text }. */
function checkAudit(items, auditedStem, sections) {
  const out = { found: [], notFound: [], rejected: 0 };
  for (const c of Array.isArray(items) ? items : []) {
    const a = sections.get(c.section), b = sections.get(c.other_section);
    if (!a || !b || a.stem !== auditedStem || c.section === c.other_section) { out.rejected++; continue; }
    const item = Object.assign({}, c, { a, b });
    (found(c.claim, a.text) && found(c.other_claim, b.text) ? out.found : out.notFound).push(item);
  }
  return out;
}

/* The same contradiction reported from both of its notes is listed once. */
function dedupe(items) {
  const seen = new Set();
  return items.filter(c => {
    const key = [[c.section, norm(c.claim)], [c.other_section, norm(c.other_claim)]].map(x => x.join('\u0000')).sort().join('\u0001');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const where = s => `${s.title} — ${s.heading} (\`${s.id}\`)`;
function auditReport({ found: ok, notFound, problems, notes, model, batch }) {
  const L = ['# Contradictions in your notes', '',
    `Batch \`${batch}\`, ${model}, over ${notes} note(s). Every quote below was found word for word in the section it names; ` +
    'what the model said about the conflict was not checked. Decide each one from your sources.', ''];
  const item = c => [`### ${where(c.a)}  ×  ${where(c.b)}`, '', `*${c.kind}.* ${c.conflict}`, '',
    `> ${c.claim}`, '', `> ${c.other_claim}`, ''];
  if (!ok.length) L.push('No contradiction was found.', '');
  ok.forEach(c => L.push(...item(c)));
  if (notFound.length) {
    L.push('## Reported, but a quote was not found in your notes', '',
      'The model quoted words these sections do not contain (or too few to check). Treat these as unverified.', '');
    notFound.forEach(c => L.push(...item(c)));
  }
  if (problems.length) L.push('## Requests that gave no answer', '', ...problems.map(p => `- ${p}`), '');
  return L.join('\n');
}

const prefixFor = noteStem => ('notes-' + noteStem).replace(/[^A-Za-z0-9_.-]+/g, '-').slice(0, 60);

/* studyFile(questions, note, sections, meta) → { text, kept, dropped }
   The study file build-bank.js reads; a question with an option missing, or
   with no citation that is a section of the notes, is left out. */
function studyFile(questions, note, sections, { model, batch, date }) {
  const kept = [];
  let dropped = 0;
  for (const q of Array.isArray(questions) ? questions : []) {
    const cites = [...new Set((q.citations || []).filter(id => sections.has(id)))];
    const opts = LETTERS.map(l => String((q.options || {})[l] || '').trim());
    if (!cites.length || opts.some(o => !o) || !LETTERS.includes(q.correct) || !String(q.stem || '').trim()) { dropped++; continue; }
    kept.push(Object.assign({}, q, { cites, opts }));
  }
  const one = (q, n) => {
    const src = q.cites.map(id => { const s = sections.get(id); return `${s.title} — ${s.heading}`; });
    const wrong = LETTERS.filter(l => l !== q.correct).map(l => `- ${l}) ${String(q.why_wrong[l] || '').trim()}`);
    return [`### Question ${n}:`, `**Stem**: ${q.stem.trim()}`, '', '**Options**:', ...LETTERS.map((l, k) => `- ${l}) ${q.opts[k]}`), '',
      `**Correct Answer**: ${q.correct}`, '', `**Explanation**: ${String(q.explanation || '').trim()} Sources (your notes): ${src.join('; ')}.`, '',
      '**Why the distractors are wrong**:', ...wrong, '', '---', ''].join('\n');
  };
  const text = ['---', `chapter: ${note.title.replace(/[\r\n]+/g, ' ')}`, `prefix: ${prefixFor(note.stem)}`, '---', `# ${note.title}`, '',
    `<!-- Drafted by Claude (${model}, batch ${batch}, ${date}) from your note ${note.stem}. Unsigned: read every question,`,
    '     its key and each reason, against your sources; fix or delete what is wrong; then',
    '     node scripts/build-bank.js --check and --sign this file (docs/OWN-BANK.md). -->', '',
    '## Practice Questions', '', ...kept.map((q, k) => one(q, k + 1))].join('\n');
  return { text, kept: kept.length, dropped };
}

/* ── the API, through an injected fetch ────────────────────────────────── */

const headers = key => ({ 'x-api-key': key, 'anthropic-version': VERSION, 'content-type': 'application/json' });
async function call(request, url, key, init = {}) {
  const res = await request(url, Object.assign({ headers: headers(key) }, init));
  if (!res.ok) throw new Error(`${init.method || 'GET'} ${url.replace(API, '')} answered ${res.status}`);
  return res;
}

async function submit(run, { key, request = fetch, log = console.log }) {
  if (!key) throw new Error('set ANTHROPIC_API_KEY: nothing was sent');
  if (run.batch) throw new Error(`this run was already sent as ${run.batch}: collect it, or plan a new run`);
  await call(request, `${API}/models/${encodeURIComponent(run.model)}`, key);
  const res = await call(request, `${API}/messages/batches`, key, { method: 'POST', body: JSON.stringify({ requests: run.requests }) });
  const batch = await res.json();
  log(`sent ${run.requests.length} request(s) as batch ${batch.id}`);
  return batch.id;
}

/* collect(run, { key, request, bank, runDir }) → { ended, written: [...] } */
/* The reader's own day, not the UTC one toISOString() gives (AGENTS.md, "Step days by the calendar"). */
const localDay = (d = new Date()) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('-');
async function collect(run, { key, request = fetch, log = console.log, bank, runDir, date = localDay() }) {
  if (!key) throw new Error('set ANTHROPIC_API_KEY');
  if (!run.batch) throw new Error('this run has not been sent: submit it first');
  const st = await (await call(request, `${API}/messages/batches/${run.batch}`, key)).json();
  const c = st.request_counts || {};
  if (st.processing_status !== 'ended') {
    log(`batch ${run.batch}: ${st.processing_status}; ${c.processing || 0} processing, ${c.succeeded || 0} done. Collect again later.`);
    return { ended: false, written: [] };
  }
  const lines = (await (await call(request, st.results_url, key)).text()).split('\n').filter(l => l.trim()).map(l => JSON.parse(l));
  const sections = new Map();
  for (const n of run.notes) for (const s of n.sections) sections.set(s.id, Object.assign({ stem: n.stem, title: n.title }, s));
  const problems = [], audits = [], written = [];
  let rejected = 0;
  for (const line of lines) {
    const job = run.map[line.custom_id];
    if (!job) continue;
    const a = answerOf(line);
    if (a.problem) { problems.push(`${line.custom_id} (${job.kind}, ${job.note}): ${a.problem}`); continue; }
    if (job.kind === 'audit') {
      const r = checkAudit(a.json.contradictions, job.note, sections);
      audits.push(r);
      rejected += r.rejected;
    } else {
      const note = run.notes.find(n => n.stem === job.note);
      const sf = studyFile(a.json.questions, note, sections, { model: run.model, batch: run.batch, date });
      const name = prefixFor(note.stem) + '.md';
      const draftCopy = path.join(runDir, 'drafts', name);
      fs.mkdirSync(path.dirname(draftCopy), { recursive: true });
      fs.writeFileSync(draftCopy, sf.text);
      const target = path.join(bank, name);
      const placed = !fs.existsSync(target);
      if (placed) { fs.mkdirSync(bank, { recursive: true }); fs.writeFileSync(target, sf.text); }
      const check = require('./build-bank.js').readStudyFile(placed ? target : draftCopy);
      written.push(placed ? target : draftCopy);
      log(`${name}: ${sf.kept} question(s)` + (sf.dropped ? `, ${sf.dropped} left out (no citation of your notes, or incomplete)` : '') +
        (check.problems.length ? `; ${check.problems.length} problem(s) for --check` : '; ready to review') +
        (placed ? '' : `; ${target} already exists, so the draft stays in ${draftCopy}`));
    }
  }
  if (run.map && Object.values(run.map).some(j => j.kind === 'audit')) {
    const all = dedupe(audits.flatMap(r => r.found)), unverified = dedupe(audits.flatMap(r => r.notFound));
    const file = path.join(runDir, 'audit.md');
    fs.writeFileSync(file, auditReport({ found: all, notFound: unverified, problems, notes: run.notes.length, model: run.model, batch: run.batch }));
    written.push(file);
    log(`audit: ${all.length} contradiction(s) with both quotes found, ${unverified.length} unverified` +
      (rejected ? `, ${rejected} that cited no section of the audited note` : '') + ` → ${file}`);
  }
  if (problems.length) log(`${problems.length} request(s) gave no answer: ${problems.map(p => p.split(' ')[0]).join(', ')}`);
  return { ended: true, written, problems };
}

module.exports = { readNote, refusal, listNotes, libraryText, plan, answerOf, checkAudit, dedupe, studyFile, auditReport,
  submit, collect, found, localDay, AUDIT_SCHEMA, DRAFT_SCHEMA, CUSTOM_ID, LIBRARY_TOKEN_LIMIT, DEFAULT_MODEL, prefixFor };

if (require.main === module) {
  const args = process.argv.slice(2);
  const VALUED = ['--model', '--out', '--questions', '--bank'];
  const opt = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };
  const plain = args.slice(1).filter((a, i, all) => !a.startsWith('--') && !VALUED.includes(all[i - 1]));
  const die = m => { console.error('notes-batch: ' + m); process.exit(1); };
  const cmd = args[0];
  const ROOT = path.join(__dirname, '..');
  (async () => {
    if (cmd === 'plan') {
      if (!plain.length) die('name a folder of notes, or .md files');
      const files = listNotes(plain).map(file => ({ file, text: fs.readFileSync(file, 'utf8') }));
      const audit = args.includes('--audit') || !args.includes('--draft');
      const p = plan({ files, audit, draft: args.includes('--draft'), questions: opt('--questions'), model: opt('--model') || DEFAULT_MODEL });
      if (p.refused.length) die('nothing planned:\n  ' + p.refused.join('\n  '));
      const now = new Date();
      const id = localDay(now).replace(/-/g, '') + 'T' + [now.getHours(), now.getMinutes(), now.getSeconds()].map(n => String(n).padStart(2, '0')).join('') + '-' + crypto.randomBytes(3).toString('hex');
      const dir = path.join(opt('--out') || path.join(ROOT, 'build', 'notes-batch'), id);
      fs.mkdirSync(dir, { recursive: true });
      const model = opt('--model') || DEFAULT_MODEL;
      fs.writeFileSync(path.join(dir, 'run.json'), JSON.stringify({ model, notes: p.notes, map: p.map, requests: p.requests, batch: null }, null, 1));
      console.log(`planned ${p.requests.length} request(s) over ${p.notes.length} note(s), ${p.notes.reduce((a, n) => a + n.sections.length, 0)} sections, ` +
        `about ${p.libraryTokens} tokens of notes in each (cached after the first), model ${model}.\n` +
        `Nothing was sent. To send: node scripts/notes-batch.js submit ${path.relative(process.cwd(), dir)}`);
    } else if (cmd === 'submit' || cmd === 'collect') {
      const dir = plain[0];
      if (!dir || !fs.existsSync(path.join(dir, 'run.json'))) die('name a run folder that plan wrote');
      const file = path.join(dir, 'run.json');
      const run = JSON.parse(fs.readFileSync(file, 'utf8'));
      const key = process.env.ANTHROPIC_API_KEY;
      if (cmd === 'submit') {
        run.batch = await submit(run, { key });
        fs.writeFileSync(file, JSON.stringify(run, null, 1));
        console.log(`Collect with: node scripts/notes-batch.js collect ${dir}`);
      } else {
        await collect(run, { key, runDir: dir, bank: opt('--bank') || path.join(ROOT, 'source', 'bank') });
      }
    } else {
      die('usage: notes-batch.js plan <notes>… [--audit] [--draft [--questions N]] [--model id] | submit <run> | collect <run> [--bank dir]');
    }
  })().catch(e => die(e.message));
}
