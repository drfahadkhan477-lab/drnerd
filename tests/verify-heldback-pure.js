/* Questions kept unseen for the last month before the exam (src/core/heldback.js, issue #973), over an invented bank of four
   chapters. Nothing here is a real question.

   WHAT WOULD MATTER IF IT BROKE. A question kept for the end and dealt in March is not new in June, and nothing can make it
   new again. So the last part runs the app's own plan, review, mock, daily question and quiz for months over the page's POOL
   and looks for one.

     node tests/verify-heldback-pure.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let passed = 0, failed = 0;
const ok = (name, cond, extra) => { cond ? passed++ : failed++; console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (extra == null ? '' : '  → ' + extra)); };
const head = t => console.log('\n── ' + t + ' ──');
const show = v => JSON.stringify(v);

const answers = [];
const ctx = { console, Date, Math, confirm: () => answers.shift() }; ctx.window = ctx; vm.createContext(ctx);
for (const m of ['core/fsrs', 'core/heldback', 'core/studyplan', 'core/reviewqueue', 'core/mockexam', 'core/quizdeck', 'core/resume', 'app/dailyq', 'app/study']) vm.runInContext(read('src/' + m + '.js'), ctx, { filename: m });
const H = ctx.HeldBack, seeded = n => () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648; };

const SIZES = { Valves: 200, Rhythm: 120, Coronary: 60, Aorta: 20 };
const bank = [].concat(...Object.keys(SIZES).map(ch => Array.from({ length: SIZES[ch] }, (_, i) => ({ id: ch[0] + i, ch, s: 'Invented?', o: ['a', 'b', 'c', 'd'], a: 0, n: i + 1 }))));
bank.push({ id: 'X1', ch: 'Valves', bad: true, s: 'x', o: ['a', 'b'] });
const byId = Object.fromEntries(bank.map(q => [q.id, q]));

head('which are chosen');
{
  const seen = new Set(['V1', 'V2', 'V3', 'A1']), ids = H.choose({ pool: bank, seen: id => seen.has(id), avoid: new Set(['R5']), rnd: seeded(3) });
  const per = ch => ids.filter(id => byId[id].ch === ch).length;
  ok('sixty, each once, none answered, none on a screen now, none quarantined', ids.length === 60 && new Set(ids).size === 60 && !ids.some(id => seen.has(id) || id === 'R5' || id === 'X1'), ids.length);
  ok('each chapter gives its share of the bank', show(['Valves', 'Rhythm', 'Coronary', 'Aorta'].map(per)) === show([30, 18, 9, 3]), ['Valves', 'Rhythm', 'Coronary', 'Aorta'].map(per).join(','));
  const done = new Set(bank.filter(q => q.ch === 'Valves' && q.id !== 'V7' && q.id !== 'V8').map(q => q.id)), late = H.choose({ pool: bank, seen: id => done.has(id), rnd: seeded(4) });
  ok('a chapter nearly finished gives no more than half of what is new in it, and the others make up the rest', late.length === 60 && late.filter(id => byId[id].ch === 'Valves').length <= 1, late.length);
  ok('never over a third of what is new', H.choose({ pool: bank.slice(0, 90), seen: () => false, rnd: seeded(5) }).length === 30);
  ok('and with too few left, none rather than a handful', H.choose({ pool: bank.slice(0, 50), seen: () => false, rnd: seeded(5) }).length === 0);
  ok('another throw of the dice is another sixty', show(H.choose({ pool: bank, seen: () => false, rnd: seeded(9) })) !== show(H.choose({ pool: bank, seen: () => false, rnd: seeded(10) })));
}

head('the record, and when it opens');
{
  const good = { ids: ['V1', 'R2'], on: '2026-03-01', opened: null };
  ok('a record this app writes is taken as it is', show(H.clean(good)) === show(good) && H.valid(good) && H.valid(null) && H.valid(undefined));
  ok('anything else is none', [7, [], {}, { ids: 'V1', on: '2026-03-01' }, { ids: ['V1'], on: '2026-02-30' }, { ids: [], on: '2026-03-01' }, { ids: ['V1'], on: '2026-03-01', opened: 'soon' }].every(x => H.clean(x) === null && !H.valid(x)));
  ok('it opens thirty days before the exam, and not without a date', H.opensOn('2026-06-15') === '2026-05-16' && H.opensOn(null) === null);
  const st = (rec, exam, today) => H.state(rec, exam, today);
  ok('off, held, ready on the day itself, still ready after it, and opened', show([st(null, '2026-06-15', '2026-05-20'), st(good, '2026-06-15', '2026-05-15'), st(good, '2026-06-15', '2026-05-16'), st(good, '2026-06-15', '2026-07-01'), st(good, null, '2026-05-16'), st({ ...good, opened: '2026-05-17' }, '2026-06-15', '2026-05-18')]) === show(['off', 'held', 'ready', 'ready', 'held', 'opened']));
}

head('a deck put down part-way keeps its place');
{
  const ids = ['V0', 'V1', 'V2', 'V3', 'V4', 'V5'], rec = { ids: ids.concat('V1'), i: 2, answers: { 0: { selected: 1 }, 1: { selected: 0 }, 4: { cf: 2 } }, correct: 1, total: 2, ts: 5 };
  const R = { 'all|Valves': JSON.parse(JSON.stringify(rec)) };
  H.trim(R, ['V0', 'V2', 'V3', 'V5']);
  const t = R['all|Valves'];
  ok('what was answered stays, so does the question it is at, and the answers stay with their questions', show(t.ids) === show(['V0', 'V1', 'V2', 'V4', 'V1']) && t.i === 2 && show(t.answers) === show({ 0: { selected: 1 }, 1: { selected: 0 }, 3: { cf: 2 } }), show(t));
  H.regrow(R, ['V3', 'V5', 'R9'], id => byId[id].ch);
  const g = R['all|Valves'];
  ok('put back, they come before the misses dealt again, and another chapter\'s do not come', show(g.ids) === show(['V0', 'V1', 'V2', 'V4', 'V3', 'V5', 'V1']) && g.i === 2, show(g.ids));
  ok('and the app takes the deck up again at the same question', (d => d && d.i === 2 && d.at.n === 6)(ctx.Resume.restore(g, ids.map(id => byId[id]))));
  const late = { 'all|Valves': { ids: ['V0', 'V1', 'V0'], i: 2, answers: {} } }; H.regrow(late, ['V3'], id => byId[id].ch);
  ok('a deck already among its misses is left as it was', late['all|Valves'].ids.length === 3);
}

/* The page's part: S with the accessor, POOL the page's own list. */
function page(over, today = '2026-03-01') {
  const pool = bank.filter(q => !q.bad), log = [], S = Object.assign({ srs: {}, practice: {}, missed: new Set(), resume: {}, mock: null, examDate: '2026-06-15', held: null }, over);
  H.watch(S, pool, bank, () => log.push('stale'));
  const env = { S: () => S, bank: () => bank, seen: id => ctx.MockExam.seen(S, id), byId: () => byId, today: () => env.day, rnd: seeded(21), save: () => log.push('save'), render: () => log.push('render'), toast: m => log.push('toast ' + m), start: ids => log.push('start ' + ids.length), firsts: () => ({}), day: today };
  return { S, pool, log, env };
}
head('the three buttons, and the one list everything deals from');
{
  const w = page(); H.set(w.env);
  ok('set aside: the record, the list without them in the bank\'s order, the search told, saved and drawn', w.S.held.ids.length === 60 && w.pool.length === 340 && !w.pool.some(q => w.S.held.ids.includes(q.id)) && show(w.pool.map(q => bank.indexOf(q))) === show(w.pool.map(q => bank.indexOf(q)).sort((a, b) => a - b)) && show(w.log.slice(0, 3)) === show(['stale', 'save', 'render']) && /^toast 60 /.test(w.log[3]), show(w.log));
  const was = w.S.held; H.set(w.env); ok('once: a second press chooses nothing new', w.S.held === was);
  answers.push(false); H.sit(w.env); ok('sat early only on a yes', w.S.held.opened === null && w.pool.length === 340);
  w.env.day = '2026-05-20'; w.S.mock = { ids: [] }; H.sit(w.env); ok('not over a block that is open', w.S.held.opened === null && /mock block open/.test(w.log[w.log.length - 1])); w.S.mock = null;
  H.sit(w.env); ok('in the last month with no question asked: a block of the sixty, and they are in the list again', w.S.held.opened === '2026-05-20' && w.pool.length === 400 && w.log[w.log.length - 1] === 'start 60' && answers.length === 0);
  const b = page(); H.set(b.env); answers.push(false); H.letIn(b.env); const kept = b.pool.length; answers.push(true); H.letIn(b.env);
  ok('put back only on a yes, and then a new set can be chosen', kept === 340 && b.S.held === null && b.pool.length === 400);
  const r = page(); H.set(r.env); Object.assign(r.S, { held: { ids: ['V1'], on: '2026-03-01', opened: null } }); const other = r.pool.length; r.S.held = undefined;
  ok('a restore, another window or a reset changes the list with the record', other === 399 && r.pool.length === 400 && r.S.held === null);
  ok('and a launch with a record starts without them', page({ held: { ids: ['V1', 'V2'], on: '2026-03-01', opened: null } }).pool.length === 398);
}

head('three months of study never meets one');
{
  const w = page({}), S = w.S, met = new Set(), rnd = seeded(77); H.set(w.env);
  const answer = (q, day) => { met.add(q.id); S.srs[q.id] = ctx.FSRS.update(S.srs[q.id] || null, rnd() < 0.65 ? 3 : 1, day); };
  let day = '2026-03-01';
  for (let d = 0; d < 76; d++, day = ctx.FSRS.addDays(day, 1)) {
    const of = ids => ids.map(id => byId[id]);
    of(ctx.StudyPlan.plan({ minutes: 20, pool: w.pool, srs: S.srs, firsts: {}, missed: S.missed, examDate: S.examDate, today: day }).items.map(x => x.id)).forEach(q => answer(q, day));
    ctx.ReviewQueue.queue(w.pool, S.srs, day, 5, S.examDate).forEach(q => answer(q, day));
    const one = ctx.DailyQ.pick(ctx.DailyQ.eligible(w.pool), day); if (one) met.add(one.id);
    if (d % 10 === 0) of(ctx.MockExam.build({ pool: w.pool, size: 40, seen: () => false, rng: rnd })).forEach(q => met.add(q.id));
    if (d % 15 === 0) ctx.QuizDeck.pick({ pool: () => w.pool }, 'Coronary', 'all').qs.forEach(q => met.add(q.id));
  }
  ok('the plan, the review, the day\'s question, a mock and a whole chapter, every day until they open', met.size === 340 && !S.held.ids.some(id => met.has(id)), met.size + ' met');
  w.env.day = H.opensOn(S.examDate); H.sit(w.env);
  ok('and on the day all sixty are still new', w.log[w.log.length - 1] === 'start 60');
}

head('the card');
{
  const kit = { e: s => String(s), icon: n => `<i>${n}</i>` }, St = ctx.StudyScreen, text = w => St.heldHtml(St.heldView(w.env), kit).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const w = page(); const off = text(w);
  H.set(w.env); const held = text(w); w.S.examDate = null; const undated = text(w); w.S.examDate = '2026-03-20'; const ready = text(w);
  ok('offers, says when they open, asks for the date it needs, and says they are ready', /Keep 60 questions unseen/.test(off) && /They open on/.test(held) && /Set your exam date/.test(undated) && /60 unseen questions are ready/.test(ready), [off, held, undated, ready].map(s => s.length).join());
  H.sit(w.env); w.env.firsts = qs => ({ Valves: { correct: 41, total: qs.length } });
  ok('then how they went, with its range', /41 of 60 right, first time/.test(text(w)) && /likely get \d+% to \d+%/.test(text(w)), text(w));
  ok('nothing is offered in the last month, or with too few left', St.heldView(page({ examDate: '2026-03-20' }).env) === null && St.heldView((p => { bank.slice(0, 360).forEach(q => { p.S.srs[q.id] = {}; }); return p; })(page()).env) === null);
  const page0 = read('app/systole.html');
  ok('each of its buttons has an action the page keeps', ['holdBack', 'sitHeld', 'letHeldIn'].every(a => read('src/app/study.js').includes(`data-action="${a}"`) && page0.includes(a + ':()=>HeldBack.')));
  ok('and the page watches S as soon as it is made', page0.includes('const S=Progress.state(boot);\nHeldBack.watch(S,POOL,ALL_Q,()=>invalidateIndex());'));
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
