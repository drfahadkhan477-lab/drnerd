#!/usr/bin/env node
/*
 * The app assembles from app/systole.html, the export and the repository.
 *
 *   node tests/verify-assemble-pure.js
 *
 * Pure Node. scripts/assemble-app.js is how the app is built (npm run build):
 * it fills the frozen shell's slots from the export, the reference corpus and
 * the repository, and stamps the result. This holds what can be held without
 * the export:
 *
 *   - ALL_Q is the export's bank with every answer-key correction and content
 *     flag applied, and nothing else changed, checked field by field against
 *     the tables in scripts/answer-keys.js and content-flags.js rather than by
 *     calling the functions the assembler calls;
 *   - the text fixes are made, and the owner's private file of answer panels
 *     completes its questions or is refused, whole, by id
 *     (scripts/question-fixes.js); without it the build says what is missing;
 *   - which figures wait for the answer is worked out from the numbers the text
 *     names, and any that cannot be placed stay in view (scripts/figure-timing.js);
 *   - IMGS is the export's line verbatim, HEART_MESH is heart-bake's;
 *   - a synthetic build, cut by app-slots and assembled back from the
 *     producers, is the same bytes with the same stamp;
 *   - the shell's old stamp is dropped and exactly one new one goes in (what
 *     the stamp says is verify-provenance-pure's);
 *   - --compare says which part differs, by name, never the text.
 *
 * Until the patch chain was deleted, ALL_Q was compared with keys-patch.js and
 * flags-patch.js run as separate processes. Those wrappers called the same
 * two functions, so the field-by-field check below is the stronger of the two.
 *
 * The synthetic bank is invented: question ids and answer letters from
 * answer-keys' CORRECTIONS, question-fixes' TEXT_FIXES and content-flags'
 * FLAGS, which are already in this repository, and placeholder text. No question text exists here.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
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
const Slots = require(S('app-slots.js'));
const { CORRECTIONS } = require(S('answer-keys.js'));
const { FLAGS, CME_BOILERPLATE, NO_PANELS, NO_VIDEO } = require(S('content-flags.js'));
const Fixes = require(S('question-fixes.js'));
const Timing = require(S('figure-timing.js'));
const { bake } = require(S('heart-bake.js'));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'assemble-'));
const LETTERS = 'ABCDEFGH';

/* ── a synthetic export ──────────────────────────────────────────────────── */
const byId = new Map();
const q = id => byId.get(id) || (byId.set(id, { id, s: 'Invented stem for ' + id + '.', ci: 0,
  o: [...LETTERS].map(L => ({ t: 'Invented option ' + L })), ex: '', figs: [] }), byId.get(id));
for (const c of CORRECTIONS) q(c.id).ci = LETTERS.indexOf(c.was);
for (const f of FLAGS) { const x = q(f.id); if (f.wantEx != null) x.ex = f.wantEx; if (f.until) x.imgopt = 1; if (f.wantFigs) { delete x.figs; x.img = f.wantFigs; } }
const optionOf = (x, L) => x.o[LETTERS.indexOf(L)];
for (const f of Fixes.TEXT_FIXES) {
  const x = q(f.id);
  if (f.field) x[f.field] = (x[f.field] + ` Invented teaching, given at ${f.was} a day.`).trim();
  else optionOf(x, f.option).t += ' ' + optionOf(x, f.endsWith).t;
}
for (const s of Timing.STAY) { const x = q(s.id); delete x.figs; x.img = s.figs; }
q('FIXTURE_1').ex = 'Invented teaching. ' + CME_BOILERPLATE + ' and so on.';
q('FIXTURE_2').ex = 'Invented teaching that no table names.';
const BANK = [...byId.values()];
/* Spaced as JSON.stringify never writes it, so a producer that re-serialized
   the figures instead of copying them would be caught. */
const IMGS = '{ "FIXTURE_1": [ "data:image/webp;base64,' + Buffer.alloc(30, 1).toString('base64') + '" ] }';
const EXPORT = `<!doctype html><html><head><title>fixture</title></head><body>\n<script>\nconst ALL_Q=${JSON.stringify(BANK)};\nconst IMGS=${IMGS};\nfunction render(){}\n</script></body></html>\n`;
const exportFile = path.join(dir, 'export.html');
fs.writeFileSync(exportFile, EXPORT);

/* a reference corpus: one note of 40+ words, citing one figure */
const refs = path.join(dir, 'refs'), imgs = path.join(dir, 'refs-images');
fs.mkdirSync(refs); fs.mkdirSync(path.join(imgs, 'u'), { recursive: true });
fs.writeFileSync(path.join(refs, 'fixture.md'), '---\ntitle: Fixture chapter\n---\n\n## Section one\n\n' +
  'invented words '.repeat(30) + '\n\n![a figure](refimg://u/fig.png)\n');
fs.writeFileSync(path.join(imgs, 'u', 'fig.png'), Buffer.from('89504e470d0a1a0a' + '00'.repeat(40), 'hex'));

const resolve = A.producers({ exportHtml: EXPORT, refsDir: refs, imagesDir: imgs });

head('each payload is what the app is built from');
{
  const text = resolve('payload', 'ALL_Q');
  const fixed = JSON.parse(text), was = new Map(BANK.map(x => [x.id, x]));
  ok('ALL_Q is the whole bank, in the export\'s order', fixed.map(x => x.id).join() === BANK.map(x => x.id).join(), `${fixed.length} of ${BANK.length}`);
  ok('written as JSON.stringify writes it, with nothing around it', text === JSON.stringify(fixed));
  const keyed = new Map(CORRECTIONS.map(c => [c.id, c]));
  const wrongKey = fixed.filter(x => x.ci !== (keyed.has(x.id) ? LETTERS.indexOf(keyed.get(x.id).now) : was.get(x.id).ci)).map(x => x.id);
  ok(`every one of the ${CORRECTIONS.length} answer-key corrections moved its key, and no other key moved`,
     CORRECTIONS.length > 0 && wrongKey.length === 0, wrongKey.join(', ') || 'none');
  const flagged = FLAGS.filter(f => f.flag || f.bad);
  const unflagged = flagged.filter(f => { const x = fixed.find(y => y.id === f.id); return (f.flag && x.flag !== f.flag) || (f.bad && !x.bad); }).map(f => f.id);
  ok(`every one of the ${flagged.length} content flags is set`, flagged.length > 0 && unflagged.length === 0, unflagged.join(', ') || 'none');
  const ex = fixed.find(x => x.id === 'FIXTURE_1').ex;
  ok('the CME boilerplate is gone from a commentary, and the teaching before it stays',
     !ex.includes(CME_BOILERPLATE) && ex.startsWith('Invented teaching.'), ex.slice(0, 60));
  const touched = new Set([...keyed.keys(), ...FLAGS.map(f => f.id), ...Fixes.TEXT_FIXES.map(f => f.id), 'FIXTURE_1']);
  const drifted = fixed.filter(x => !touched.has(x.id) && JSON.stringify(x) !== JSON.stringify(was.get(x.id))).map(x => x.id);
  ok('a question no table names is untouched', fixed.some(x => !touched.has(x.id)) && drifted.length === 0, drifted.join(', ') || 'none');
  ok('IMGS is the export’s line, verbatim', resolve('payload', 'IMGS') === IMGS);
  ok('HEART_MESH is heart-bake over src/core/heart3d.js',
     resolve('payload', 'HEART_MESH') === bake(fs.readFileSync(path.join(ROOT, 'src', 'core', 'heart3d.js'), 'utf8')).b64);
  const seed = JSON.parse(resolve('payload', 'REF_SEED'));
  ok('REF_SEED is the corpus as notes', seed.length === 1 && /Fixture chapter — Section one/.test(seed[0].title));
  const ri = JSON.parse(resolve('payload', 'REF_IMGS'));
  ok('REF_IMGS is the cited figure, as a data URL', Object.keys(ri).join() === 'u/fig.png' && /^data:image\/png;base64,/.test(ri['u/fig.png']));
  ok('an unknown payload has no producer', resolve('payload', 'NOPE') === undefined);
}

head('the text faults the export has are put right, once');
{
  const bank = () => JSON.parse(JSON.stringify(BANK)), at = (b, id) => b.find(x => x.id === id);
  const tries = b => { try { return Fixes.applyTextFixes(b).join(); } catch (e) { return e.message; } };
  const built = JSON.parse(resolve('payload', 'ALL_Q'));
  const ranges = Fixes.TEXT_FIXES.filter(f => f.field), range = ranges[0], tail = Fixes.TEXT_FIXES.find(f => f.option);
  const astray = ranges.filter(f => { const was = at(BANK, f.id)[f.field], all = ranges.filter(g => g.id === f.id && g.field === f.field);
    return at(built, f.id)[f.field] !== all.reduce((t, g) => t.split(g.was).join(g.now), was); });
  ok(`each of the ${ranges.length} ranges has its hyphen, and the words around it stay`, ranges.length > 9 && !astray.length, astray.map(f => f.id).join(', ') || at(built, range.id)[range.field]);
  /* The digits are the export's own, in order: a fix that adds or drops one is a new number. VAL_55's second dose is
     the one the PDF itself misprints, by one zero. 71:1130-48 is pages, the second short for 1148. */
  const digits = t => t.replace(/\D/g, ''), HIGHER = { 'plus aspirin 750100 mg': '75100' };
  const reworded = ranges.filter(f => digits(f.now) !== (HIGHER[f.was] || digits(f.was)) || f.now.replace(/[\d-]/g, '') !== f.was.replace(/[\d-]/g, ''));
  ok('a fix puts a hyphen among the digits that were there, and changes no other character', !reworded.length, reworded.map(f => `${f.id} ${f.now}`).join(', '));
  const backwards = ranges.filter(f => { const m = /([\d.]+)-([\d.]+)/.exec(f.now); return !m || !(+m[1] < +m[2]) && f.id !== 'HEA_18'; });
  ok('and every range reads low to high', !backwards.length, backwards.map(f => `${f.id} ${f.now}`).join(', '));
  ok(`${tail.id}'s option ${tail.option} is its own words, and option ${tail.endsWith} keeps its own`,
     optionOf(at(built, tail.id), tail.option).t === 'Invented option ' + tail.option && optionOf(at(built, tail.id), tail.endsWith).t === 'Invented option ' + tail.endsWith,
     optionOf(at(built, tail.id), tail.option).t);
  const once = bank(); tries(once); const after = JSON.stringify(once);
  ok('a bank that has them already is left as it is', tries(once) === '' && JSON.stringify(once) === after);
  const other = bank(); at(other, range.id)[range.field] = 'Invented teaching with another dose.';
  ok('a question with neither reading stops the build, by id and not by its words', new RegExp(`^\\[${range.id}\\]`).test(tries(other)) && !/Invented/.test(tries(other)), tries(other).split('\n')[0]);
  const inside = bank(); optionOf(at(inside, tail.id), tail.option).t += ' and more';
  ok('and so does an option that holds the other\'s text anywhere but its end', new RegExp(`^\\[${tail.id}\\]`).test(tries(inside)) && !/Invented/.test(tries(inside)), tries(inside).split('\n')[0]);
}

head('a figure the commentary alone names waits for the answer, and one that cannot be placed does not');
{
  const O = [...'ABCDE'].map(l => ({ l, t: 'Invented option ' + l }));
  const W = (s, ex, img, over) => Timing.waiting({ id: 'X_1', s, ex, img, o: O, ...over }).join();
  const cases = [
    ['the commentary alone names it', W('Invented stem.', 'Invented teaching (Figure 1).', 1), '0'],
    ['the stem names the first and the commentary the second', W('Invented tracing (Figure 1).', 'Teaching (Figure 2).', 2), '1'],
    ['both name the first', W('Tracing (Figure 1).', 'Figure 1 shows it. See Figure 2.', 2), '1'],
    ['an option names it', W('Stem.', 'Figure 1 and Figure 2.', 2, { o: [{ l: 'A', t: 'The pattern in Figure 2' }, { l: 'B', t: 'Neither' }] }), '0'],
    ['lettered parts are pictures of their own', W('Tracing (Figure 1).', 'Criteria (Figures 2a, b, c).', 4), '1,2,3'],
    ['and so are they in a list with whole numbers', W('Stem.', 'Angiography (Figures 1, 2a, and 2b).', 3), '0,1,2'],
    ['a range is every number in it', W('Stem (Figure 1).', 'Figures 2-4 compare them.', 4), '1,2,3'],
    ['a number past a gap is another article\'s', W('Stem.', 'Teaching (Figure 1). Values are presented in Figure 3 of that guideline.', 1), '0'],
    ['the options\' own pictures come last and never wait', W('Which trace?', 'Teaching (Figure 1).', 6, { imgopt: 1 }), '0'],
  ];
  const off = cases.filter(([, got, want]) => got !== want);
  ok(`each of ${cases.length} shapes waits as it should: ${cases[0][0]}, and so on`, !off.length, off.map(([l, g, w]) => `${l}: "${g}", not "${w}"`).join(' | ') || 'all');
  const shown = [
    ['no text names it', W('What does this tracing show?', 'Teaching.', 1)],
    ['the stem names it', W('Tracing (Figure 1).', 'Teaching.', 1)],
    ['the question has more figures than are named', W('What does this show?', 'See Figure 1.', 2)],
    ['the text names more than the question has', W('Stem.', 'See Figures 1 and 2.', 1)],
    ['the first is not named', W('Stem.', 'See Figure 2.', 1)],
    ['a picture for each option, and no other', W('Which?', 'Figure 1 is A.', 5, { imgopt: 1 })],
    ['it has none', W('Stem.', 'See Figure 1.', 0)],
  ].filter(([, got]) => got !== '');
  ok('and every figure stays in view where it cannot be placed', !shown.length, shown.map(([l, g]) => `${l}: ${g}`).join(' | ') || 'all');
  const bank = () => { const b = JSON.parse(JSON.stringify(BANK)); for (const s of Timing.STAY) b.find(x => x.id === s.id).ex = 'Teaching (Figure 1).'; b.push({ id: 'FIXTURE_9', s: 'Stem.', o: O, ci: 0, ex: 'Teaching (Figure 1).', img: 1 }); return b; };
  const once = bank(), said = Timing.applyFigureTiming(once), at = id => once.find(x => x.id === id);
  ok('on the bank: the figure that waits is marked by its place, the questions recorded as needing theirs are not, and it is counted',
     JSON.stringify(at('FIXTURE_9').figafter) === '[0]' && Timing.STAY.length === 2 && Timing.STAY.every(s => !('figafter' in at(s.id))) && said.questions === 1 && said.figures === 1, Timing.timingLine(said));
  const text = JSON.stringify(once); at(Timing.STAY[0].id).figafter = [0]; Timing.applyFigureTiming(once);
  ok('done twice it is the same bank, and a mark that should not be there goes', JSON.stringify(once) === text);
  const moved = bank(); moved.find(x => x.id === Timing.STAY[1].id).img = 2;
  let why = ''; try { Timing.applyFigureTiming(moved); } catch (e) { why = e.message; }
  ok('a question recorded as needing its figure that now has another stops the build, by id and not by its words', why.startsWith(`[${Timing.STAY[1].id}]`) && !/Teaching|Invented/.test(why), why.split('\n')[0]);
  const built = JSON.parse(A.producers({ exportHtml: EXPORT.replace(JSON.stringify(BANK), () => JSON.stringify(bank())), refsDir: refs, imagesDir: imgs })('payload', 'ALL_Q'));
  ok('and the build marks it', JSON.stringify((built.find(x => x.id === 'FIXTURE_9') || {}).figafter) === '[0]');
}

head('the answer panels come from the owner\'s private file, whole or not at all');
{
  /* The five questions in the shape the export has them, and a file made for
     them the way the owner's is, every word and picture invented. */
  const OLD = 'The lettered answer figures for this item are not present in the source PDF, so the panels cannot be displayed.';
  const pic = n => 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a' + ('0' + n).repeat(12), 'hex').toString('base64');
  const five = w => [...'ABCDE'].map(L => `${w} ${L}`);
  const rows = JSON.parse(JSON.stringify(BANK)), at = (b, id) => b.find(x => x.id === id);
  const shape = (id, o, more) => { const x = at(rows, id); delete x.figs; Object.assign(x, { o: o.map((t, i) => ({ l: LETTERS[i], t, p: 0 })), imgopt: 1, img: 0 }, more); };
  shape('COR_85', ['Invented A', 'Invented B', 'Invented C'], { img: 1 });
  shape('COR_89', five('Invented row'), {});
  shape('COR_108', five('Invented trace'), { flag: OLD });
  shape('COR_102', five('Invented lead'), { img: 1 });
  shape('VAL_65', five('Invented view'), { img: 2 });
  const entry = (id, f) => { const x = at(rows, id); f = { stem: null, figures: [], panels: true, ...f }; return { was: Fixes.digest(x), now: Fixes.digest(Fixes.completed(x, f)), ...f }; };
  const FILE = { kind: Fixes.KIND, version: Fixes.VERSION, questions: {
    COR_85: entry('COR_85', { options: five('Invented specimen'), figures: [pic(1)] }),
    COR_89: entry('COR_89', { stem: 'Invented stem, no table head.', options: five('Invented pattern in words'), panels: false }),
    COR_108: entry('COR_108', { options: five('Invented trace'), figures: [2, 3, 4, 5, 6].map(pic) }),
    COR_102: entry('COR_102', { options: five('Invented lead'), figures: [2, 3, 4, 5, 6].map(pic) }),
    VAL_65: entry('VAL_65', { options: five('Invented view'), figures: [2, 3, 4, 5, 6].map(pic) }) } };
  const file = path.join(dir, 'question-fixes.json'), text = JSON.stringify(FILE);
  fs.writeFileSync(file, text);
  const html = (qs, imgs) => `<html><head></head><body>\n<script>\nconst ALL_Q=${JSON.stringify(qs)};\nconst IMGS=${JSON.stringify(imgs)};\n</script></body></html>\n`;
  const pics = { COR_85: [pic(9)], FIXTURE_1: [pic(8)], COR_102: [pic(9)], VAL_65: [pic(9), pic(8)] };
  const NOTICED = ['COR_89', 'COR_108', 'COR_102', 'VAL_65'], ALL = Fixes.PANELS.map(p => p.id);
  const make = (qs, imgs, fixes) => { const r = A.producers({ exportHtml: html(qs, imgs), fixes, refsDir: refs, imagesDir: imgs }); return { qs: JSON.parse(r('payload', 'ALL_Q')), imgs: JSON.parse(r('payload', 'IMGS')) }; };
  const why = fn => { try { fn(); return ''; } catch (e) { return e.message; } };

  const bare = make(rows, pics, null);
  ok('without the file, the four that are in the quizzes each say their panels are not in the build', NOTICED.every(id => at(bare.qs, id).flag === NO_PANELS), at(bare.qs, 'COR_108').flag);
  ok('and none of the five is changed by half: options, pictures and key are the export\'s',
     ALL.length === 5 && ALL.every(id => Fixes.digest(at(bare.qs, id)) === Fixes.digest(at(rows, id))) && JSON.stringify(bare.imgs) === JSON.stringify(pics));
  ok('and the build names all five', /^NOT IN THIS BUILD/.test(Fixes.panelLines(bare.qs)[0]) && ALL.every(id => Fixes.panelLines(bare.qs)[0].includes(id + "'s ")), Fixes.panelLines(bare.qs)[0]);

  const full = make(rows, pics, Fixes.readFixes(file)), done = id => at(full.qs, id);
  ok('with it, COR_85 has five options, its own picture first and the new one after',
     done('COR_85').o.map(o => o.l + o.t).join() === five('Invented specimen').map((t, i) => LETTERS[i] + t).join() && done('COR_85').img === 2 && full.imgs.COR_85.join() === [pic(9), pic(1)].join(), `${done('COR_85').o.length} options, ${done('COR_85').img} pictures`);
  ok('it is keyed B, and still out of the quizzes', LETTERS[done('COR_85').ci] === 'B' && !!done('COR_85').bad);
  ok('COR_89 reads as words, with no panels to look for and no notice', done('COR_89').s === 'Invented stem, no table head.' && done('COR_89').o[0].t === 'Invented pattern in words A' && !('imgopt' in done('COR_89')) && !('flag' in done('COR_89')));
  ok('COR_108 has a picture for each option, in their order, and the export\'s notice is gone', done('COR_108').img === 5 && full.imgs.COR_108.join() === [2, 3, 4, 5, 6].map(pic).join() && !('flag' in done('COR_108')));
  ok('COR_102 and VAL_65 keep the commentary\'s pictures first, then one for each option, and carry no notice',
     [['COR_102', 1], ['VAL_65', 2]].every(([id, own]) => done(id).img === own + 5 && full.imgs[id].join() === [...pics[id], ...[2, 3, 4, 5, 6].map(pic)].join() && !('flag' in done(id))),
     `${done('COR_102').img} and ${done('VAL_65').img} pictures`);
  { const told = rows.map(x => ['COR_102', 'VAL_65'].includes(x.id) ? { ...x, ex: x.ex + (x.id === 'VAL_65' ? ' (Figure 1) (Figure 2)' : ' (Figure 1)') } : x), both = make(told, pics, Fixes.readFixes(file));
    ok('and of those, only the commentary\'s wait for the answer', JSON.stringify(both.qs.filter(x => x.figafter).map(x => [x.id, x.figafter]).sort()) === '[["COR_102",[0]],["VAL_65",[0,1]]]', JSON.stringify(both.qs.filter(x => x.figafter).map(x => [x.id, x.figafter]))); }
  const others = qs => JSON.stringify(qs.filter(x => !Fixes.PANELS.some(p => p.id === x.id)));
  ok('no other question or picture is touched', others(full.qs) === others(bare.qs) && full.imgs.FIXTURE_1.join() === pics.FIXTURE_1.join());
  ok('and the build says the five are complete', /complete/.test(Fixes.panelLines(full.qs).join()) && Fixes.missingPanels(full.qs).length === 0);
  const again = [Fixes.readFixes(file), null].map(f => { try { return JSON.stringify(make(full.qs, full.imgs, f)); } catch (e) { return e.message.split('\n')[0]; } });
  ok('a bank that has its panels builds the same again, with the file and without', again.every(b => b === JSON.stringify(full)), again.map(b => b.length > 200 ? 'built' : b).join(', '));

  const moved = JSON.parse(JSON.stringify(rows)); at(moved, 'COR_108').s = 'Invented stem, rewritten.';
  const w1 = why(() => make(moved, pics, Fixes.readFixes(file)));
  ok('a question that is not the one the file was made for stops the build, by id', /^\[COR_108\] is not the question/.test(w1) && !/Invented/.test(w1), w1.split('\n')[0] || 'built');
  const edited = fn => { const d = JSON.parse(text); fn(d); return JSON.stringify(d); };
  const bad = [
    ['cut short', text.slice(0, -40), /not whole JSON/],
    ['that is something else', '{"kind":"other"}', /not a Systole question-fixes file/],
    ['of a later version', edited(d => { d.version = 99; }), /version 99/],
    ['of the first version, which had three of the five', edited(d => { d.version = 1; }), /version 1, .*save the newer question-fixes\.json over it/],
    ['without one of the five', edited(d => { delete d.questions.COR_89; }), /nothing for COR_89/],
    ['naming another question', edited(d => { d.questions.VAL_1 = d.questions.COR_89; }), /names VAL_1/],
    ['with a blank option', edited(d => { d.questions.COR_85.options[4] = ' '; }), /COR_85 is not complete/],
    ['with a damaged picture', edited(d => { d.questions.COR_108.figures[2] = 'data:image/png;base64,AAAA'; }), /picture of COR_108 is damaged/],
  ].map(([what, t, re]) => { const w = why(() => Fixes.parseFixes(t)); return [what, re.test(w) && !/Invented/.test(w), w]; });
  for (const [what, held, w] of bad) ok(`a file ${what} is refused, and none of it is quoted`, held, w.slice(0, 90) || 'accepted');
  const untrue = Fixes.parseFixes(edited(d => { d.questions.COR_108.figures.pop(); }));
  ok('and one that does not make what it says it makes is refused', /^\[COR_108\] the private file does not complete it/.test(why(() => make(rows, pics, untrue))), why(() => make(rows, pics, untrue)).split('\n')[0] || 'built');

  /* npm run build and the release gate both name the file, and one that is not there is not an error. */
  const named = 'content/question-fixes.json';
  const gate = fs.readFileSync(S('release-check.js'), 'utf8').match(/'scripts\/assemble-app\.js'[^\]]*\]/)[0];
  ok('npm run build and the release gate name the same file', require(path.join(ROOT, 'package.json')).scripts.build.includes('--fixes ' + named) && gate.includes(`'--fixes', '${named}'`), gate);
  const src = path.join(dir, 'panels.html'), sh = path.join(dir, 'panels-shell.html'), out = path.join(dir, 'panels-out.html');
  fs.writeFileSync(src, html(rows, pics)); fs.writeFileSync(sh, '<html><head></head><body>\nconst ALL_Q=@@SLOT[payload:ALL_Q]@@;\n</body></html>\n');
  const cli = f => { const r = spawnSync(process.execPath, [S('assemble-app.js'), src, '--shell', sh, '--out', out, '--refs', refs, '--ref-images', imgs, '--fixes', f], { encoding: 'utf8', env: { ...process.env, SYSTOLE_HERO_GLB: '' } }); return { code: r.status, said: r.stdout + r.stderr }; };
  const has = cli(file), none = cli(path.join(dir, 'absent.json'));
  ok('the command line puts them in and says so', has.code === 0 && /answer panels: .* are complete/.test(has.said), has.said.trim().slice(0, 200));
  ok('and with no such file it builds, and says plainly what is not in the build and what to do', none.code === 0 && /NOT IN THIS BUILD/.test(none.said) && /question-fixes\.json in the content folder/.test(none.said), none.said.trim().slice(0, 200));
}

head('an export that already has the corrected keys');
{
  const corrected = JSON.parse(JSON.stringify(BANK));
  for (const c of CORRECTIONS) corrected.find(q => q.id === c.id).ci = LETTERS.indexOf(c.now);
  const source = EXPORT.replace(JSON.stringify(BANK), JSON.stringify(corrected));
  let result = null;
  try { result = JSON.parse(A.producers({ exportHtml: source, refsDir: refs, imagesDir: imgs })('payload', 'ALL_Q')); } catch (_) {}
  ok('a fully corrected export retains every corrected answer', !!result && CORRECTIONS.every(c => LETTERS[result.find(q => q.id === c.id).ci] === c.now));
  const mixed = JSON.parse(JSON.stringify(corrected));
  mixed.find(q => q.id === CORRECTIONS[0].id).ci = LETTERS.indexOf(CORRECTIONS[0].was);
  const mixedSource = EXPORT.replace(JSON.stringify(BANK), JSON.stringify(mixed));
  let rejected = false;
  try { A.producers({ exportHtml: mixedSource, refsDir: refs, imagesDir: imgs })('payload', 'ALL_Q'); } catch (_) { rejected = true; }
  ok('an export with mixed corrected and original keys is rejected', rejected);
}

head('a build, cut and assembled back, is the same bytes');
const SRC = 'src/core/fsrs.js', srcText = fs.readFileSync(path.join(ROOT, SRC), 'utf8');
const CHAIN_UNSTAMPED = [
  '<!doctype html><html><head><title>fixture</title></head><body><script>',
  `const ALL_Q=${resolve('payload', 'ALL_Q')};`,
  `const IMGS=${IMGS};`,
  `let REF=/*REF_SEED_START*/${resolve('payload', 'REF_SEED')}/*REF_SEED_END*/;`,
  `let REF_IMGS=/*REF_IMGS_START*/${resolve('payload', 'REF_IMGS')}/*REF_IMGS_END*/;`,
  srcText,
  `window.HEART3D_MESH_B64='${resolve('payload', 'HEART_MESH')}';`,
  '</script></body></html>', ''].join('\n');
const { stampBuffer } = require(S('stamp.js'));
const chainStamped = stampBuffer(Buffer.from(CHAIN_UNSTAMPED), 'abc123def456').out;
const SOURCES = { srcs: { [SRC]: srcText }, assets: {} };
const shell = Slots.cut(chainStamped.toString('utf8'), SOURCES).shell;
{
  ok('the frozen shell carries the chain’s stamp, as the real one does', (shell.match(/systole-build/g) || []).length === 1);
  const r = A.assembleApp({ shell, resolve, commit: 'abc123def456' });
  ok('assembled, unstamped, it is the chain output unstamped', r.unstamped.equals(Buffer.from(CHAIN_UNSTAMPED)));
  ok('and stamped with the same commit, the same stamped bytes', r.out.equals(chainStamped));
  ok('exactly one stamp: the shell’s old one is gone', (r.out.toString().match(/systole-build/g) || []).length === 1);
  ok('its digest is over the unstamped bytes', r.digest === crypto.createHash('sha256').update(r.unstamped).digest('hex').slice(0, 16));
  ok('a shell with two stamps is refused', (() => { try { A.assembleApp({ shell: shell.replace('</head>', '<!-- systole-build 0123456789abcdef commit abc -->\n</head>'), resolve, commit: 'x' }); return false; } catch (e) { return /2 build stamps/.test(e.message); } })());
}

head('--compare names the part that differs, never its text');
{
  const r = A.assembleApp({ shell, resolve, commit: 'abc123def456' });
  const same = A.compareToChain(chainStamped, r.unstamped, SOURCES);
  ok('the same build compares the same', same.same && same.parts.length === 0);
  const bank = JSON.parse(resolve('payload', 'ALL_Q')); bank[0].ci = (bank[0].ci + 1) % 4;
  const other = Buffer.from(chainStamped.toString('utf8').replace(resolve('payload', 'ALL_Q'), JSON.stringify(bank)));
  const diff = A.compareToChain(other, r.unstamped, SOURCES);
  const differs = diff.parts.filter(p => !p.same).map(p => p.part);
  ok('one answer key moved: ALL_Q differs, and nothing else', !diff.same && differs.join() === 'ALL_Q', differs.join());
  ok('and the report holds names only', !JSON.stringify(diff).includes('Invented'));
}

head('the command line');
{
  const shellFile = path.join(dir, 'shell.html'), outFile = path.join(dir, 'out.html'), chainFile = path.join(dir, 'chain.html');
  fs.writeFileSync(shellFile, shell); fs.writeFileSync(chainFile, chainStamped);
  const env = { ...process.env, SYSTOLE_REFS_DIR: refs, SYSTOLE_REF_IMAGES_DIR: imgs };
  const run = extra => spawnSync(process.execPath, [S('assemble-app.js'), exportFile, '--shell', shellFile, '--out', outFile, ...extra], { encoding: 'utf8', env });
  const plain = run([]);
  ok('it writes a stamped file', plain.status === 0 && fs.existsSync(outFile) && /systole-build/.test(fs.readFileSync(outFile, 'utf8')), (plain.stdout + plain.stderr).trim().slice(0, 120));
  /* Both reference scripts follow SYSTOLE_REFS_DIR. When only ref-images-patch
     did, the CLI paired content/refs with the fixture's figures: green where
     content/refs is absent, red on the machine that has it. */
  ok('and its references are the fixture corpus, not content/refs', plain.status === 0 && fs.readFileSync(outFile, 'utf8').includes('Fixture chapter'), (plain.stdout + plain.stderr).trim().slice(0, 120));
  /* The owner's first run was refused because this read a different variable
     from the one their machine was set up with. */
  const viaEnv = spawnSync(process.execPath, [S('assemble-app.js'), '--shell', shellFile, '--out', outFile], { encoding: 'utf8', env: { ...env, SYSTOLE_SRC: exportFile } });
  ok('it finds the export through SYSTOLE_SRC', viaEnv.status === 0, (viaEnv.stdout + viaEnv.stderr).trim().slice(0, 120));
  const none = spawnSync(process.execPath, [S('assemble-app.js'), path.join(dir, 'missing.html')], { encoding: 'utf8' });
  ok('an export that is not there exits 2', none.status === 2, String(none.status));
}

head('a flagged question that now ships a figure stops the build');
{
  /* content-flags.js records wantFigs: 0 for questions flagged for a missing
     figure. If the export starts shipping one, the flag is stale and the
     step must refuse. The single-file bank says how many through img, not
     figs, so that is the case that matters. */
  const { applyContentFlags } = require(S('content-flags.js'));
  const f = FLAGS.find(x => x.wantFigs === 0);
  const bank = () => JSON.parse(JSON.stringify(BANK)).map(x => { delete x.figs; return x; });
  const tries = mutate => { const b = bank(); mutate(b.find(x => x.id === f.id)); try { applyContentFlags(b); return ''; } catch (e) { return e.message; } };
  ok('a flagged question declaring a figure through img is refused', /now ships 1 figure/.test(tries(x => { x.img = 1; })),
     tries(x => { x.img = 1; }).split('\n')[0] || 'accepted');
  ok('and one with img 0 is not', tries(x => { x.img = 0; }) === '', tries(x => { x.img = 0; }).split('\n')[0]);
  ok('figs still counts where a bank carries it', /now ships 1 figure/.test(tries(x => { x.figs = ['a.webp']; })));
}

head('a question whose finding is only in a video says so');
{
  /* It has figures, unlike the ones the export flags itself, so the notice has
     to come from the table. The ids are written here, not read from FLAGS: a
     line lost from the table would otherwise be lost from the check too. */
  const { applyContentFlags } = require(S('content-flags.js'));
  const VIDEO = ['CON_2', 'COR_29', 'COR_42', 'COR_84', 'VAL_23', 'VAL_98'];
  const bank = () => JSON.parse(JSON.stringify(BANK));
  const at = (b, id) => b.find(x => x.id === id);
  const done = bank(); applyContentFlags(done);
  const said = done.filter(x => x.flag === NO_VIDEO).map(x => x.id).sort();
  ok('the six carry the video notice, and no other question does', /video/.test(NO_VIDEO) && said.join() === VIDEO.join(), said.join(', ') || 'none');
  ok('each keeps the figures it has', VIDEO.every(id => at(done, id).img > 0 && at(done, id).img === at(BANK, id).img), VIDEO.map(id => at(done, id).img).join());
  const refused = VIDEO.filter(id => { const b = bank(); at(b, id).img++; try { applyContentFlags(b); return false; } catch (e) { return e.message.includes(`[${id}] now ships`); } });
  ok('one that ships another figure, a still from the video perhaps, stops the build', refused.join() === VIDEO.join(), refused.join(', ') || 'none');
  const own = bank(); at(own, 'CON_2').flag = 'The export\'s own.'; applyContentFlags(own);
  ok('a notice the export already has is left as it is', at(own, 'CON_2').flag === 'The export\'s own.', at(own, 'CON_2').flag);
}

head('a note in a subfolder is seeded with its figures');
{
  /* ref-seed.js walks subfolders; ref-images-patch read only the top level,
     so a figure cited from a subfolder's note was never embedded. */
  const { buildRefImages } = require(S('ref-images.js'));
  const { buildRefSeed } = require(S('ref-seed.js'));
  const r2 = path.join(dir, 'refs2'), i2 = path.join(dir, 'refs2-images');
  fs.mkdirSync(path.join(r2, 'unit'), { recursive: true }); fs.mkdirSync(i2);
  fs.writeFileSync(path.join(r2, 'unit', 'deep.md'), '---\ntitle: Deep chapter\n---\n\n## Section\n\n' +
    'invented words '.repeat(30) + '\n\n![deep](refimg://deep.png)\n');
  fs.writeFileSync(path.join(i2, 'deep.png'), Buffer.from('89504e470d0a1a0a' + '00'.repeat(40), 'hex'));
  const seeded = buildRefSeed(r2).notes.length;
  let keys = [];
  try { keys = [...buildRefImages(r2, i2).keys]; } catch (e) { keys = ['threw: ' + e.message]; }
  ok('the note is seeded', seeded === 1, seeded + ' note(s)');
  ok('and its figure is embedded with it', keys.length === 1 && keys[0] === 'deep.png', keys.join(', ') || 'no figures');
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
