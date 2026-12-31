/* ═════════════════════════════════════════════
   medicalterms.js — clinical query tokens the lexical tokenizer does not keep (Terms.tok stays the baseline).

   Terms.tok drops numbers, drops "not", and keeps an abbreviation apart from its full name. Ranking still needs
   those distinctions, so this module reads the original text and emits tokens tok() cannot produce. The ranker
   adds them beside tok()'s terms. Phrase pairs stay on tok()'s output.

     tokens(text)    alias, comparator, dose and negation tokens for a note or a query: [string]
     conflicts(qt, tf)  true when the query names one alias of a pair and the note names only the other
     VERSION         the alias list this file ships; a change to the list changes the number

   Unambiguous abbreviations meet their full names through one token shared by the abbreviation and the full name. So do a
   few plain words: a leaky aortic valve and aortic regurgitation, a blood thinner and an anticoagulant.
   AS, MS, MR, PE and RA are not in the list: each names more than one thing, and a blind alias would
   retrieve the wrong note. STEMI is not NSTEMI, and HFrEF is not HFpEF: "non" before the ST phrase, and the
   reduced versus preserved wording, keep those pairs apart. LBBB and RBBB share the words bundle, branch and
   block, so a query that names one side does not keep a note that names only the other. A token is counted once, so the words the fellow
   typed still decide the rest of the score.

   A dose is its number with its unit: without that, "5 mg" and "50 mg" were the same query, and which note came first was the
   order of the library. 5 mg/kg and 5 mg/dL are not 5 mg. A number after a comparator is a limit, and is that token's.

   Pure: no DOM, no clock, no storage. ES2015; Safari 13.4 is the floor (README).
   tests/verify-medicalterms-pure.js holds the tokens and the ranking they change.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const VERSION = 2;

/* abbr: whole words. phrases: normalized full names. before: a word that, immediately ahead of the phrase or
   the abbreviation, means this alias is not the one (non-STEMI is NSTEMI). needs: words of which a text has to hold one
   before its phrases are looked for. plain: words and no abbreviation, so its token is another. The ranker keeps every note that
   carries an alias the query named, however weak, and for a word as common as surgery that would keep them all. */
const ALIASES = [
  { id: 'stemi', abbr: ['stemi'], phrases: ['st elevation myocardial infarction', 'st segment elevation myocardial infarction'], before: ['non'] },
  { id: 'nstemi', abbr: ['nstemi'], phrases: ['non st elevation myocardial infarction', 'non stemi', 'non st segment elevation myocardial infarction'] },
  { id: 'hfref', abbr: ['hfref'], phrases: ['heart failure with reduced ejection fraction'] },
  { id: 'hfpef', abbr: ['hfpef'], phrases: ['heart failure with preserved ejection fraction'] },
  { id: 'hfmref', abbr: ['hfmref'], phrases: ['heart failure with mildly reduced ejection fraction'] },
  { id: 'lbbb', abbr: ['lbbb'], phrases: ['left bundle branch block'] },
  { id: 'rbbb', abbr: ['rbbb'], phrases: ['right bundle branch block'] },
  { id: 'dapt', abbr: ['dapt'], phrases: ['dual antiplatelet therapy'] },
  { id: 'ffr', abbr: ['ffr'], phrases: ['fractional flow reserve'] },
  { id: 'lvad', abbr: ['lvad'], phrases: ['left ventricular assist device'] },
  { id: 'tavr', abbr: ['tavr', 'tavi'], phrases: ['transcatheter aortic valve replacement', 'transcatheter aortic valve implantation'] },
  { id: 'gdmt', abbr: ['gdmt'], phrases: ['guideline directed medical therapy', 'guideline-directed medical therapy'] },
  { id: 'acs', abbr: ['acs'], phrases: ['acute coronary syndrome'] },
  { id: 'pci', abbr: ['pci'], phrases: ['percutaneous coronary intervention'] },
  { id: 'cabg', abbr: ['cabg'], phrases: ['coronary artery bypass grafting', 'coronary artery bypass graft'] },
  { id: 'anticoagulant', plain: true, abbr: ['anticoagulant', 'anticoagulants', 'anticoagulation'], phrases: ['blood thinner', 'blood thinners'] },
  { id: 'surgery', plain: true, abbr: ['surgery', 'surgeries', 'surgical', 'operation', 'operations'], phrases: [] }
];
/* A valve that leaks and one that is tight, as a fellow says it and as a note has it. Both can be true of one valve, so they are not in
   GROUPS. "Pulmonary insufficiency" is left out: it can be the lungs'. */
[['aortic'], ['mitral'], ['tricuspid'], ['pulmonary', 'pulmonic']].forEach(names => {
  const leak = [], narrow = [];
  names.forEach(v => {
    ['regurgitation', 'incompetence'].concat(v === 'pulmonary' ? [] : 'insufficiency').forEach(w => leak.push(v + ' ' + w));
    ['regurgitation', 'incompetence', 'insufficiency', 'leak', 'leakage'].forEach(w => leak.push(v + ' valve ' + w));
    ['leaky', 'leaking', 'incompetent', 'regurgitant'].forEach(w => leak.push(w + ' ' + v + ' valve'));
    ['stenosis', 'valve stenosis', 'valve narrowing'].forEach(w => narrow.push(v + ' ' + w));
    ['tight', 'narrow', 'narrowed', 'stenotic', 'stenosed', 'narrowing of the', 'stenosis of the'].forEach(w => narrow.push(w + ' ' + v + ' valve'));
  });
  ALIASES.push({ id: names[0] + '-leak', plain: true, abbr: [], phrases: leak, needs: names }, { id: names[0] + '-narrow', plain: true, abbr: [], phrases: narrow, needs: names });
});

const CMP = { '≥': 'ge', '>=': 'ge', '=>': 'ge', '>': 'gt', '≤': 'le', '<=': 'le', '=<': 'le', '<': 'lt', '=': 'eq' };
/* "without" is left out: the phrase fixture "without reducing thromboembolism" is a real note sentence, and
   marking the words after it changed which note won when the phrase credit was off. */
const CUE = { not: 1, never: 1, no: 1, cannot: 1, cant: 1, dont: 1, doesnt: 1, didnt: 1, nor: 1 };
/* Aliases in one group name different things. A query that names one of them does not keep a note that names only another. */
const GROUPS = [['stemi', 'nstemi'], ['hfref', 'hfpef', 'hfmref'], ['lbbb', 'rbbb']];

/* One amount, or both ends of a range, then a unit and what it is per. The character before the number is kept in the match,
   since Safari 13.4 has no lookbehind. "per day", or per 24 hours, is how a daily dose is said, so it is no part of the unit. */
const NUM = '(\\d{1,3}(?:,\\d{3}){1,3}(?:\\.\\d{1,4})?|\\d{1,8}(?:\\.\\d{1,4})?|\\.\\d{1,4})';
const UNIT = '(mg|milligrams?|mcg|[µμu]g|micrograms?|ng|nanograms?|g|grams?|ml|millilit(?:er|re)s?|mmol|meq|units?|u(?!\\.s)|iu|international units?)';
const PER = '((?:(?:\\s*\\/\\s*|\\s+per\\s+)(?:(?:\\d{1,3},\\d{3}|\\d{1,5}(?:\\.\\d{1,2})?)\\s*)?(?:kg|kilograms?|dl|decilit(?:er|re)|ml|millilit(?:er|re)|l|lit(?:er|re)|min(?:ute)?|h(?:r|our)?|m2|m²|square met(?:er|re)|week)(?![a-z0-9]))*)';
const DOSE = new RegExp('(^|[^\\w.,])(?:' + NUM + '\\s*(?:-|–|to|or)\\s*)?' + NUM + '[\\s-]*' + UNIT + '(?![a-z0-9])' + PER, 'gi');
const UNITS = [[/^(mg|milligrams?)$/, 'mg'], [/^(mcg|[µμu]g|micrograms?)$/, 'mcg'], [/^(ng|nanograms?)$/, 'ng'], [/^(g|grams?)$/, 'g'],
  [/^(ml|millilit)/, 'ml'], [/^u(nits?)?$/, 'units'], [/^(iu|international)/, 'iu']];
/* A limit is not a dose of that much, in words as in signs. */
const LIMIT = /(?:[<>≤≥=]|(?:^|[^a-z])(?:(?:less|more|greater|higher|lower|fewer) than|at least|at most|up to|above|below|over|under|exceed(?:s|ing)?))\s*$/i;
const LIMIT_AFTER = /^\s*(?:or|and) (?:more|less|greater|higher|lower|above|below|over|under)(?![a-z])/i;
const PERS = [[/kilograms?/g, 'kg'], [/decilit(?:er|re)/g, 'dl'], [/millilit(?:er|re)/g, 'ml'], [/lit(?:er|re)/g, 'l'], [/minute/g, 'min'], [/h(?:r|our)/g, 'h'], [/m²|squaremet(?:er|re)/g, 'm2']];

function doses(raw) {
  const out = [];
  let m;
  DOSE.lastIndex = 0;
  while ((m = DOSE.exec(raw))) {
    // Only what stands just before: read from the start, a long note cost its length again for every dose in it.
    const at = m.index + m[1].length, before = raw.slice(Math.max(0, at - 16), at);
    if (LIMIT.test(before) || LIMIT_AFTER.test(raw.slice(DOSE.lastIndex, DOSE.lastIndex + 16))) continue;
    const said = m[4].toLowerCase(), known = UNITS.filter(u => u[0].test(said))[0];
    const per = PERS.reduce((s, p) => s.replace(p[0], p[1]), m[5].toLowerCase().replace(/\s+per\s+/g, '/').replace(/[\s,]+/g, '')).replace(/\/24h$/, '').replace(/\/1(?=[a-z])/g, '/');
    [m[2], m[3]].forEach(n => { if (n) out.push('~dose~' + Number(n.replace(/,/g, '')) + (known ? known[1] : said) + per); });
  }
  return out;
}

function norm(s) {
  return ' ' + String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
}

function wordsOf(s) {
  const n = norm(s).trim();
  return n ? n.split(' ') : [];
}

/* Sentence ends, except a decimal point between two digits. Safari 13.4 has no lookbehind, so the neighbours are read by hand. */
function sentences(s) {
  const str = String(s || ''), out = [];
  let cur = '';
  for (let i = 0; i < str.length; i++) {
    const c = str.charAt(i);
    if (c === '\n' || c === '\r') { if (cur) out.push(cur); cur = ''; continue; }
    if (c === '.' || c === '!' || c === '?' || c === ';') {
      const prev = i ? str.charAt(i - 1) : '', next = i + 1 < str.length ? str.charAt(i + 1) : '';
      if (c === '.' && prev >= '0' && prev <= '9' && next >= '0' && next <= '9') { cur += c; continue; }
      if (cur) out.push(cur);
      cur = '';
      continue;
    }
    cur += c;
  }
  if (cur) out.push(cur);
  return out;
}

function hasPhrase(n, phrase, before) {
  const needle = ' ' + phrase + ' ';
  let from = 0;
  while (from < n.length) {
    const i = n.indexOf(needle, from);
    if (i < 0) return false;
    const prev = n.slice(0, i + 1).trim().split(' ');
    const word = prev.length ? prev[prev.length - 1] : '';
    if (!before || before.indexOf(word) < 0) return true;
    from = i + 1;
  }
  return false;
}

function hasAbbr(words, abbr, before) {
  for (let i = 0; i < words.length; i++) {
    if (words[i] !== abbr) continue;
    const prev = i ? words[i - 1] : '';
    if (before && before.indexOf(prev) >= 0) continue;
    return true;
  }
  return false;
}

function stemOf(w) {
  return root.Terms && root.Terms.stem ? root.Terms.stem(w) : w;
}

function kept(w) {
  if (!w || w.length < 3) return root.Terms && root.Terms.SHORTOK && root.Terms.SHORTOK.has(w);
  if (root.Terms && root.Terms.STOP && root.Terms.STOP.has(w)) return false;
  return true;
}

function tokens(text) {
  const out = [], seen = Object.create(null);
  function add(t) { if (t && !seen[t]) { seen[t] = 1; out.push(t); } }
  const raw = String(text || '');
  const n = norm(raw);
  const words = wordsOf(raw);
  for (let a = 0; a < ALIASES.length; a++) {
    const al = ALIASES[a];
    if (al.needs && !al.needs.some(w => n.indexOf(' ' + w + ' ') >= 0)) continue;      // most notes name no valve, so most cost one look
    let hit = false;
    for (let i = 0; i < al.abbr.length && !hit; i++) if (hasAbbr(words, al.abbr[i], al.before)) hit = true;
    for (let i = 0; i < al.phrases.length && !hit; i++) if (hasPhrase(n, al.phrases[i].replace(/-/g, ' '), al.before)) hit = true;
    if (hit) add((al.plain ? '~same~' : '~alias~') + al.id);
  }
  const cmp = /(≥|>=|=>|≤|<=|=<|<|>)\s*(\d+(?:\.\d+)?)\s*(%)?/g;
  let m;
  while ((m = cmp.exec(raw))) {
    const op = CMP[m[1]], num = m[2], pct = m[3] ? 'pct' : '';
    add('~' + op + '~' + num + pct);
    /* The label has to be the measurement this comparator belongs to. An EF named earlier in the sentence does not own the next number. */
    const lead = raw.slice(0, m.index).toLowerCase();
    if (/\b(ef|lvef)\s*:?\s*$/.test(lead)) add('~ef~' + op + '~' + num + pct);
  }
  doses(raw).forEach(add);
  /* "don't" is two tokens once the apostrophe splits, so the contraction is read as "not" first.
     Each sentence is scanned on its own: a cue does not negate the next sentence. */
  const spoken = raw.replace(/\b(can|don|doesn|didn|isn|wasn|won|couldn|shouldn)['’]t\b/gi, ' not ');
  const parts = sentences(spoken);
  for (let p = 0; p < parts.length; p++) {
    const polar = wordsOf(parts[p]);
    let neg = 0;
    for (let i = 0; i < polar.length; i++) {
      const w = polar[i];
      if (CUE[w]) { neg = 3; continue; }
      if (neg > 0 && kept(w)) { add('~neg~' + stemOf(w)); neg--; }
    }
  }
  return out;
}

function conflicts(queryTokens, docTf) {
  const q = Object.create(null), d = docTf || {};
  for (let i = 0; i < queryTokens.length; i++) q[queryTokens[i]] = 1;
  for (let g = 0; g < GROUPS.length; g++) {
    const group = GROUPS[g];
    let named = 0, want = '';
    for (let i = 0; i < group.length; i++) if (q['~alias~' + group[i]]) { named++; want = group[i]; }
    if (named !== 1 || d['~alias~' + want]) continue;
    for (let i = 0; i < group.length; i++) if (group[i] !== want && d['~alias~' + group[i]]) return true;
  }
  return false;
}

root.MedicalTerms = { VERSION: VERSION, ALIASES: ALIASES, tokens: tokens, conflicts: conflicts };

})(typeof window !== 'undefined' ? window : this);
