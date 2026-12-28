#!/usr/bin/env node
/*
 * The unknown heart, and what Doppler can be pointed at: src/core/echoblind.js, and their side of src/ui/echo.js and
 * src/core/echosigns.js.
 *
 *   node tests/verify-echoblind-pure.js
 *
 * Pure Node. Held here: a question is fair (its heart is in its five names, is not one just asked, and is on the screen with
 * nothing that names it), its answer stands, what is said to settle it is true of the heart the engine drives, and each
 * Doppler sample reads every heart, the outflow tract's giving back the valve area the engine was given.
 *
 * What it does not hold: that five names are the ones a cardiologist would weigh. Those are written, and not reviewed.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = JSON.stringify;

const ctx = {}; ctx.window = ctx; vm.createContext(ctx);
for (const f of ['core/echo', 'core/echobeats', 'core/echoheart', 'core/echoscan', 'core/echosigns', 'core/echoblind', 'ui/echo']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', f + '.js'), 'utf8'), ctx, { filename: f });
const E = ctx.Echo, H = ctx.EchoHeart, G = ctx.EchoSigns, S = ctx.EchoSigns, B = ctx.EchoBlind, U = ctx.EchoUI, IDS = Object.keys(B.POOL);
/* Chance that can be had again: a small generator, seeded. */
const chance = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const name = id => (E.DISEASES.find(d => d.id === id) || { name: 'Normal heart' }).name;

head('a fair question');
{
  const rnd = chance(5), asked = [], bad = [], places = new Set();
  for (let i = 0; i < 400; i++) { const q = B.start(asked.map(x => x.id), rnd); if (new Set(q.options).size !== 5 || !q.options.includes(q.id) || q.done) bad.push(i); if (asked.slice(-6).some(x => x.id === q.id)) bad.push(i + ' again'); places.add(q.options.indexOf(q.id)); asked.push(q); }
  ok('four hundred questions: five different names each time, the heart among them in every place, and none asked again within six', bad.length === 0 && places.size === 5, bad.slice(0, 4).join(' ') || [...places].sort().join(' '));
  ok('and every heart of the pool comes up', new Set(asked.map(q => q.id)).size === IDS.length, new Set(asked.map(q => q.id)).size + ' of ' + IDS.length);
  const loose = IDS.filter(id => !H.CASES[id] || B.POOL[id].with.length !== 4 || B.POOL[id].with.includes(id) || B.POOL[id].with.some(x => !B.POOL[x]));
  ok('each is a heart that is drawn, beside four others that have a tell of their own', loose.length === 0, loose.join(' '));
  const q = B.start([], () => 0), wrong = q.options.find(x => x !== q.id); B.answer(q, 'no-such-heart'); const open = !q.done; B.answer(q, wrong); B.answer(q, q.id); const v = B.verdict(q);
  ok('a name not offered is no answer, and the first answer stands', open && q.picked === wrong && !v.right && v.truth === q.id && v.instead === B.POOL[wrong].tell && J(B.tally([q])) === J({ right: 0, asked: 1 }), J(v).slice(0, 90));
}

head('the version it is asked in');
{
  const more = { versions: id => H.VERSIONS[id].length }, rnd = chance(11), asked = [], again = [], seen = {};
  for (let i = 0; i < 900; i++) { const q = B.start(asked, rnd, more), was = asked.filter(x => x.id === q.id).pop(); if (was && was.version === q.version || q.version < 0 || q.version > H.VERSIONS[q.id].length) again.push(i); (seen[q.id] = seen[q.id] || new Set()).add(q.version); asked.push(q); }
  ok('a heart asked again is never in the version it was last asked in, and every version comes up', again.length === 0 && IDS.every(id => seen[id] && seen[id].size === H.VERSIONS[id].length + 1), again.length + ' again');
  ok('nor in the one the study record says it was last asked in', IDS.every(id => [0, 1, 2].every(was => [0, 0.5, 0.99].every(x => { const q = B.start([], () => x, Object.assign({ due: [id], was: () => was }, more)); return q.id === id && q.version !== was; }))));
  const due = B.start(IDS.slice(0, 6), chance(2), { due: ['no-such-heart', IDS[2], IDS[9]] });
  ok('a heart that is due is asked before any other, though it was asked a moment ago, and the question says so', due.id === IDS[2] && due.due === true && B.start([], chance(2)).due === false, due.id);
  /* What is on the screen is that version: the trace, the calculator and the area, and after it the heart's own recipe again. */
  const s = { tab: 'reference', fields: {}, review: { due: ['as'], was: { as: 0 } } }, own = G.read('as', 'aortic', E, true).note, engine = H.CASES.as; U.step(s, 'blind', () => 0); const v = s.blind.version;
  U.step(s, 'trace', 'aortic'); const held = U.captionOf(s); U.step(s, 'name', 'as'); const after = U.captionOf(s), area = H.narrowed('as').aortic; U.step(s, 'disease', 'as'); const left = G.read('as', 'aortic', E, true).note;
  ok('the heart on the screen is that version until the question is left, and its own recipe afterwards', v > 0 && held !== own && after === held && area === H.VERSIONS.as[v - 1].engine.valves.aortic[0] && left === own && H.CASES.as === engine && H.version('as') === 0, [own, held, left].join(' | '));
  const p = { tab: 'reference', fields: {}, review: { due: ['as'], was: {} } }; U.step(p, 'blind', () => 0); const said = U.screenHtml(p); U.step(p, 'name', p.blind.options.find(x => x !== 'as')); p.blind.back = 'tomorrow'; const wrong = U.screenHtml(p); U.step(p, 'disease', '');
  ok('due for review is said over the question and counted on its button, and named wrongly it says when it is back', said.includes('Due for review') && said.includes('1 due</span>') && wrong.includes('It comes back for review tomorrow') && !U.screenHtml({ tab: 'reference', fields: {} }).includes('echo-due'));
}

head('nothing on the screen names it');
{
  const told = [];
  for (const id of IDS) {
    const s = { tab: 'reference', disease: 'as', fields: {}, sign: 1, ghost: true, hr: 100 }; U.step(s, 'blind', () => 0); s.blind = { id, options: [id].concat(B.POOL[id].with), done: false, picked: null };
    const seen = [U.captionOf(s), U.look(s).title, J(U.look(s).sign)];
    for (const t of U.SAMPLES) { U.step(s, 'trace', t); seen.push(U.captionOf(s)); }
    /* All of the screen but the list of diagnoses, which names every one, and the five names it asks between. */
    const html = U.screenHtml(s).replace(/<div class="echo-list"[\s\S]*?<\/div>/, '').replace(/<div class="echo-options">[\s\S]*?<\/div>/, '').replace(/<option[\s\S]*?<\/option>/g, '').replace(/<details class="echo-guidance">[\s\S]*?<\/details>/, '').replace(/<div class="echo-measured">[\s\S]*?<\/div><\/td>[\s\S]*?<\/table><\/div>/, '');
    const text = (html + seen.join(' ')).toLowerCase(), word = name(id).toLowerCase();
    if (id !== 'normal' && text.includes(word)) told.push(id + ' by name'); if (/\bsevere|very severe|moderate by|normal outline|curve is drawn/.test(seen.join(' ').toLowerCase()) || html.includes('data-echo-do="ghost"') || html.includes('data-echo-do="sign"') || html.includes('data-echo-do="measure"')) told.push(id + ' by a control or a grade');
    U.step(s, 'mode', '2d'); if (H.POSES.some(v => { U.step(s, 'view', v); return U.look(s).view !== v; })) told.push(id + ' will not show a view that is offered');
    s.trace = null; U.step(s, 'mode', 'doppler'); if (U.look(s).trace !== 'inflow') told.push(id + ' by the trace its Doppler opens on');
    if (U.look(s).id !== id || (U.screenHtml(s).match(/data-echo-do="view"/g) || []).length !== H.POSES.length) told.push(id + ' views');
  }
  ok('not its name, a grade, its signs, its numbers or its outline; and all ten views are offered, so they do not tell it either', told.length === 0, told.slice(0, 5).join(', '));
  const s = { tab: 'reference', disease: 'as', fields: {}, hr: 100 }; U.step(s, 'blind', chance(3)); const id = s.blind.id, rest = U.physioOf(s).hr; U.step(s, 'mode', 'doppler'); const first = U.look(s).trace;
  U.step(s, 'name', id); const after = U.screenHtml(s);
  ok('it begins at rest and its Doppler on the mitral inflow; named, its own page opens, with what settles it over it', rest === 75 && first === 'inflow' && U.look(s).title === name(id) && after.includes('Right: ') && after.includes(U.esc(B.POOL[id].tell)) && after.includes('Another unknown heart') && !U.look(s).plain, U.look(s).title);
  const w = { tab: 'reference', fields: {} }; U.step(w, 'blind', chance(9)); const miss = w.blind.options.find(x => x !== w.blind.id); U.step(w, 'name', miss); const said = U.screenHtml(w);
  ok('named wrongly, it says which it is, and what the other would have shown', said.toLowerCase().includes('not quite. this is ' + (w.blind.id === 'normal' ? 'a normal heart' : U.esc(name(w.blind.id)).toLowerCase())) && said.includes(U.esc(name(miss)) + ' would show:') && said.includes(U.esc(B.POOL[miss].tell)));
  const from = { tab: 'calculator', fields: {} }, sim = { tab: 'sim', fields: {} }; U.step(from, 'blind', chance(2)); U.step(sim, 'blind', chance(2));
  ok('asked from a tab with no picture, it is asked on Reference; from the Simulator, there', from.tab === 'reference' && sim.tab === 'sim' && U.asking(from) && U.asking(sim), from.tab + ' ' + sim.tab);
  U.step(w, 'disease', 'ms'); ok('a diagnosis picked from the list ends it', !w.blind && U.look(w).id === 'ms' && !U.screenHtml(w).includes('echo-verdict'));
}

head('the scan it is read beside');
{
  const s = { tab: 'reference', fields: {} }; U.step(s, 'blind', () => 0); const id = s.blind.id, first = s.blind.seen.slice();
  U.step(s, 'view', 'a4c'); U.step(s, 'mode', 'colour'); U.step(s, 'trace', 'tricuspid'); U.step(s, 'trace', 'tricuspid'); U.step(s, 'view', 'plax');
  ok('each picture looked at is noted once: its view and mode, and the Doppler sample only with Doppler on', J(first) === J(['plax|2d|']) && J(s.blind.seen) === J(['plax|2d|', 'a4c|2d|', 'a4c|colour|', 'a4c|doppler|tricuspid', 'plax|2d|'].filter((k, i, a) => a.indexOf(k) === i)), J(s.blind.seen));
  const c = B.scanned(s.blind, [{ view: 'a4c', mode: '2d' }, { view: 'a4c', mode: 'colour' }, { view: 'a4c', mode: 'doppler', trace: 'tricuspid' }, { view: 'a4c', mode: 'doppler', trace: 'inflow' }, { view: 'plax', mode: 'colour' }, { view: 'ivc', mode: '2d' }]);
  ok('a place is seen in its own view and mode, a 2D finding under colour too, a Doppler one only at its own sample; and the views and samples are counted', J(c.places.map(p => p.seen)) === J([true, true, true, false, false, false]) && c.views === 2 && c.colour === 1 && c.samples === 1, J([c.places.map(p => p.seen), c.views, c.colour, c.samples]));
  const under = B.scanned({ seen: ['a5c|colour|'] }, [{ view: 'a5c', mode: '2d' }, { view: 'a5c', mode: 'colour' }, { view: 'a5c', mode: 'doppler', trace: 'aortic' }]).places.map(p => p.seen);
  ok('a 2D finding looked at only in colour is seen, a Doppler one is not', J(under) === J([true, true, false]), J(under));
  U.step(s, 'name', id); const after = s.blind.seen.length; U.step(s, 'view', 'ivc'); B.look(s.blind, { view: 'a2c', mode: '2d' });
  ok('once it is named, nothing more is noted, from the screen or asked of it', s.blind.seen.length === after, s.blind.seen.length + ' of ' + after);
  const places = U.placesOf('as'), mr = U.placesOf('mr'), lines = E.DISEASES.find(d => d.id === 'as').qualitative;
  ok('the places are the heart\'s own signs, each with its line, and a sign drawn on another shape of it is left out', places.length === 3 && !places.some(p => p.i === 1) && places.every(p => p.line === lines[p.i] && p.view === S.SIGNS.as[p.i].view) && mr.length === 2 && !mr.some(p => p.i === 1), J(places.map(p => p.i)) + ' ' + J(mr.map(p => p.i)));
  const html = U.screenHtml(s), list = (html.match(/<ul class="echo-scan">[\s\S]*?<\/ul>/) || [''])[0], placesThere = U.placesOf(id), shows = (list.match(/data-echo-do="sign"/g) || []).length, saw = (list.match(/class="echo-seen"/g) || []).length;
  ok('the verdict lists every place, Seen where the scan went and Show me where it did not, with the counts', placesThere.length > 0 && shows + saw === placesThere.length && saw === B.scanned(s.blind, placesThere).places.filter(p => p.seen).length && /You opened \d+ of 10 views/.test(html), shows + ' to show, ' + saw + ' seen');
}

head('graded by the number on its trace');
{
  const at = (id, version) => { const s = { tab: 'reference', fields: {} }; U.step(s, 'blind', () => 0); s.blind = { id, version, options: [id].concat(B.POOL[id].with), done: false, picked: null, seen: [] }; U.step(s, 'name', id); return s; };
  ok('every heart graded is one the unknown heart can be', Object.keys(B.GRADES).every(id => B.POOL[id]), Object.keys(B.GRADES).join(' '));
  const told = [], wrong = [], values = {};
  for (const id of Object.keys(B.GRADES).filter(id => B.POOL[id] && !B.GRADES[id].pressure)) for (let k = 0; k <= H.VERSIONS[id].length; k++) {
    const s = at(id, k), g = B.GRADES[id], L = E.LESIONS.find(x => x.id === g.lesion); U.step(s, 'trace', g.trace);
    const cap = U.captionOf(s), html = U.screenHtml(s), r = U.readOf(id), shown = (cap.match(g.half ? /halves in (\d+) ms/ : /(\d+\.\d) (m\/s|cm²)/) || [])[1];
    /* By PISA the number is worked out from the three the question gives, which are the heart's own (verify-echoheart-pure holds the shell to its orifice). */
    const ask = (html.match(/aliases at (\d+) cm\/s, ([\d.]+) cm from the orifice, and the leak peaks at ([\d.]+) m\/s/) || []).slice(1).map(Number), worked = ask.length ? +E.pisaEro(ask[1], ask[0], ask[2] * 100).toFixed(2) : NaN;
    if (/\bsevere|\bmild\b|moderate|progressive/i.test(cap) || !/Now grade it/.test(html) || !U.look(s).plain) told.push(id);
    (values[id] = values[id] || []).push([cap + J(r.pisa || 0), r.grade.grade]);
    /* The value graded is the one the trace prints, and its grade is the table's for it. */
    if (g.pisa ? !(worked === r.value && Math.abs(r.value - H.CASES[id].engine.valves.mitral[1]) < 0.03 && r.grade.grade === E.grade(g.lesion, worked).grade && !/data-echo-do="measure"/.test(html)) : (+shown !== r.value || r.grade.grade !== E.grade(g.lesion, +shown).grade)) wrong.push(id + ' ' + (shown || J(ask)) + ' ' + r.value);
    U.step(s, 'grade', 'no such grade'); if (s.blind.graded) wrong.push(id + ' took a grade it does not have');
    const other = L.bands.map(b => b.grade).find(x => x !== r.grade.grade); U.step(s, 'grade', other); U.step(s, 'grade', r.grade.grade);
    const after = U.screenHtml(s);
    if (s.blind.graded !== other || U.look(s).plain || !after.includes('Graded as ' + other) || !after.includes('<b>' + r.grade.grade + '</b>') || /Now grade it/.test(after)) wrong.push(id + ' after');
  }
  ok('named, a heart graded by one number asks for it with nothing on the screen that gives the grade away', told.length === 0, told.join(' '));
  ok('the number graded is the one its trace prints, or by PISA the one its three given numbers make, which is its orifice, with the calculator out of reach; its grade the table\'s; a grade it does not have is no answer, and the first answer stands', wrong.length === 0, wrong.join(', '));
  const same = Object.keys(values).filter(id => new Set(values[id].map(v => v[0])).size !== values[id].length || new Set(values[id].map(v => v[1])).size !== 1);
  ok('every version of a graded heart gives other numbers to work from, and the same grade', Object.keys(values).length === 5 && same.length === 0, same.join(' ') || Object.keys(values).map(id => id + ' ' + values[id].length + ' ' + values[id][0][1]).join(', '));
  const low = at('lflg'); U.step(low, 'grade', U.readOf('lflg').grade.grade); const said = U.screenHtml(low);
  ok('low-flow stenosis reads milder by velocity than its valve area, and the verdict says the two disagree, and why', E.grade('as-ava', H.narrowed('lflg').aortic).grade === 'severe' && U.readOf('lflg').grade.grade !== 'severe' && /The two disagree/.test(said) && /0\.9 cm², <b>severe<\/b> by area/.test(said), U.readOf('lflg').grade.grade);
  /* The pressure: the jet's speed is the one its trace prints, the vena cava the heart's own, and the sum is done here. */
  const off = [], asked = Object.keys(B.GRADES).filter(id => B.GRADES[id].pressure), opts = h => [...h.matchAll(/data-echo-do="grade" data-value="(\d+)"/g)].map(m => +m[1]);
  const sums = {};
  for (const id of asked) for (let k = 0; k <= H.VERSIONS[id].length; k++) {
    const s = at(id, k); U.step(s, 'trace', 'tricuspid');
    const v = +(U.captionOf(s).match(/Peak (\d\.\d) m\/s/) || [])[1], html = U.screenHtml(s), cava = (html.match(/vena cava is ([\d.]+) cm across and narrows by (\d+)%/) || []).slice(1).map(Number);
    const own = H.CASES[id].ivc || H.SHAPE.ivc, ra = own[0] > 2.1 && own[1] <= 0.5 ? 15 : own[0] <= 2.1 && own[1] > 0.5 ? 3 : 8, sum = Math.round(4 * v * v + ra), all = opts(html); (sums[id] = sums[id] || []).push(sum);
    if (cava[0] !== own[0] || cava[1] !== Math.round(own[1] * 100)) off.push(id + ' cava ' + J(cava));
    if (J(all) !== J([0, 3, 8, 15].map(x => Math.round(4 * v * v + x))) || new Set(all).size !== 4 || !all.includes(sum)) off.push(id + ' choices ' + J(all));
    if (!U.look(s).plain || /data-echo-do="measure"/.test(html)) off.push(id + ' told');
    for (const x of all) {
      const t = at(id, k); U.step(t, 'grade', '1'); if (t.blind.graded) off.push(id + ' took 1'); U.step(t, 'grade', String(x)); const h = U.screenHtml(t).match(/<div class="echo-grade-it"[\s\S]*?<\/div>/)[0], why = x === sum ? 'Right: ' + sum : x === all[0] ? 'the gradient alone' : 'right atrial pressure as ' + [3, 8, 15][all.indexOf(x) - 1] + ' mmHg';
      if (!h.includes('data-right="' + (x === sum) + '"') || !h.includes(why) || !h.includes('+ ' + ra + ' = ' + sum + ' mmHg')) off.push(id + ' ' + x + ' said wrong');
    }
  }
  ok('the right ventricle\'s pressure is the jet on its trace and the right atrial pressure of its own vena cava; each wrong choice is one mistake, and is told which', asked.length === 2 && off.length === 0, off.join(', '));
  ok('and each version of the two asks for a pressure of its own', asked.every(id => new Set(sums[id]).size === sums[id].length && sums[id].length > 2), J(sums));
  /* It is called the pulmonary artery's too, which is so only where nothing is narrowed on the way out. */
  ok('no heart asked for it has a narrowed way out of the right ventricle', asked.every(id => (((H.CASES[id].engine || {}).valves || {}).pulmonic || [4])[0] >= 4), asked.join(' '));
  /* The controls would make another heart of the one that was asked: they wait until it is graded, and do not move its grade. */
  const G2 = Object.keys(B.GRADES), controls = h => h.includes('data-echo-phys="hr"'), early = G2.filter(id => controls(U.screenHtml(at(id)))), late = [];
  for (const id of G2) { const s = at(id), truth = U.readOf(id), other = H.beat(id === 'normal' ? 'as' : 'normal'); H.useBeat(id, Object.assign({}, other)); const tried = f => { try { return f(); } catch (e) { return { threw: e.message }; } }, moved = tried(() => U.readOf(id)); U.step(s, 'grade', truth.grade.grade); const h = String(tried(() => U.screenHtml(s))); if (J([moved.value, moved.grade]) !== J([truth.value, truth.grade]) || !controls(h) || !/data-right="true"><h3/.test(h)) late.push(id); H.useBeat(id, null); }
  ok('the controls wait until the heart is graded, and moved since they do not move its grade', G2.length === 7 && early.length === 0 && late.length === 0, early.concat(late).join(' '));
  const none = at('hcm'); ok('a heart that is not graded by one number is not asked to be', !/Now grade it/.test(U.screenHtml(none)) && !U.look(none).plain);
}

head('what settles it is true of the heart');
{
  const b = (id, c) => H.beat(id).ch[c], ef = id => (b(id, 'vlv').hi - b(id, 'vlv').lo) / b(id, 'vlv').hi, st = (id, t) => H.state(id, t), shape = id => Object.assign({}, H.SHAPE, H.CASES[id]);
  const most = (id, t) => G.read(id, t, E, true).marks.length ? Math.abs(G.read(id, t, E, true).marks[0].v) : 0;
  /* Mitral E in each beat of the breath, as [peak, how far the breath is in], and how much it falls from out to in. */
  const eByBreath = id => { const T = G.TRACES.inflow, n = H.beat(id).beats, out = []; for (let k = 0; k < n; k++) { let m = 0; for (let f = k + 0.62; f < k + 0.98; f += 1 / 128) m = Math.max(m, T.v(id, H.state(id, f), f)); out.push([m, H.state(id, k + 0.8).insp]); } return out; };
  const swing = id => { const e = eByBreath(id).sort((p, q) => p[1] - q[1]), lo = e[e.length - 1][0], hi = e[0][0]; return e.length > 1 ? (hi - lo) / hi : 0; };
  /* A full vena cava: the calculator's own right atrial pressure from it is the highest, 15 mmHg. */
  const full = id => E.raPressure(shape(id).ivc[0], shape(id).ivc[1] * 100) === 15;
  /* The left atrium as drawn, its widest across the beat, against the normal heart's. */
  const la = id => { let m = 0; for (let t = 0; t < H.beat(id).beats; t += 1 / 64) m = Math.max(m, H.state(id, t).la); return m; }, bigLA = id => la(id) > 1.15 * la('normal');
  /* When in the beat each chamber caves in, at its deepest. */
  const caves = (id, k) => { let m = -1, at = -1; for (let t = 0; t < 1; t += 1 / 128) { const v = H.state(id, t)[k]; if (v > m) { m = v; at = t; } } return [m, at]; };
  const facts = [
    ['as jet fast, ventricle good', () => most('as', 'aortic') >= 4 && ef('as') > 0.55], ['lflg jet moderate, ventricle weak and large', () => most('lflg', 'aortic') < 3 && most('lflg', 'aortic') > 1.8 && ef('lflg') < 0.35 && b('lflg', 'vlv').hi > 200],
    ['hcm septum over the back wall, no fixed valve gradient', () => st('hcm', 0.1).tS > 1.6 * st('hcm', 0.1).tP && most('hcm', 'aortic') < 2.5 && most('hcm', 'outflow') > 4 && shape('hcm').avT === 0],
    ['amyloid thick all round, small QRS, slow annulus', () => st('amyloid', 0.1).tP > 1.4 && shape('amyloid').low > 0.5 && shape('amyloid').spare === 1 && shape('amyloid').tissue[0] < 6], ['hfpef QRS full, cavity normal, a large atrium, slow annulus', () => shape('hfpef').low === 0 && bigLA('hfpef') && b('hfpef', 'vlv').hi < 140 && ef('hfpef') > 0.55 && shape('hfpef').tissue[0] < 7 && st('hfpef', 0.1).tS > 1.1],
    ['hfref large and weak, nothing narrowed, no leak', () => b('hfref', 'vlv').hi > 200 && ef('hfref') < 0.35 && most('hfref', 'leak') === 0 && most('hfref', 'aortic') < 1.5], ['mr prolapse and a good ventricle', () => shape('mr').prol > 0.5 && ef('mr') > 0.6 && most('mr', 'leak') > 4], ['fmr tethered and weak', () => shape('fmr').teth > 0.5 && ef('fmr') < 0.45 && most('fmr', 'leak') > 2],
    ['ms domed, slow, a large atrium', () => shape('ms').dome > 0.5 && G.read('ms', 'stenosis', E).ms > 2 * G.read('normal', 'stenosis', E).ms && bigLA('ms')], ['ar gap, diastolic jet, good ventricle', () => shape('ar').avGap > 0 && most('ar', 'aortic-leak') > 3 && b('ar', 'vlv').hi > 200 && ef('ar') > 0.6],
    ['tamponade fluid, the atrium caving in before the ventricle, a full cava, E falling with a breath in by more than the 25% of its own line', () => shape('tamponade').eff > 1 && shape('tamponade').peri === 0 && caves('tamponade', 'raIn')[0] > 0.5 && caves('tamponade', 'rvIn')[0] > 0.5 && caves('tamponade', 'raIn')[1] < caves('tamponade', 'rvIn')[1] && full('tamponade') && swing('tamponade') > 0.25], ['constriction sac, no fluid, a bouncing septum, a full cava, brisk', () => shape('constriction').peri > 0.5 && shape('constriction').eff < 0.12 && shape('constriction').bounce > 0.5 && full('constriction') && shape('constriction').tissue[0] > shape('normal').tissue[0]],
    /* The 60 is read from the heart's own line on the Reference tab, the 60/60 sign. */
    ['strain flat and still, its tricuspid gradient under the 60 of its own line', () => shape('rv-strain').flat > 0.5 && shape('rv-strain').rvStill > 0.5 && most('rv-strain', 'tricuspid') > 2 && ((line, tell) => line > 0 && tell === line && E.gradient(most('rv-strain', 'tricuspid')) < line)(+((E.DISEASES.find(d => d.id === 'rv-strain').quantitative.join(' ').match(/TR gradient under (\d+) mmHg/) || [])[1]), +((B.POOL['rv-strain'].tell.match(/gradient under (\d+) mmHg/) || [])[1]))], ['tr leaks with a round septum', () => shape('tr').flat === 0 && most('tr', 'tricuspid') > 1], ['ps fast out', () => most('ps', 'pulmonic') > 1.8 * most('normal', 'pulmonic') && shape('ps').avT === 0], ['pr back', () => most('pr', 'pulmonic-leak') > 1 && most('pr', 'aortic-leak') === 0],
    ['normal thin, brisk, quiet', () => st('normal', 0.1).tS < 1.05 && shape('normal').tissue[0] >= 8 && ['leak', 'aortic-leak', 'tricuspid', 'pulmonic-leak'].every(t => most('normal', t) === 0)]];
  const off = facts.filter(f => !f[1]()).map(f => f[0]);
  ok('one line of facts for each of the ' + IDS.length + ' hearts, and each is so', facts.length === IDS.length && off.length === 0, off.join('; '));
  /* The same is asked of every version, for the question says the same of it. The others stay their own recipes, which is what
     a heart is compared with. */
  const strays = []; let asked = 0;
  for (const f of facts) { const id = f[0].split(' ')[0] === 'strain' ? 'rv-strain' : f[0].split(' ')[0]; for (let k = 1; k <= (H.VERSIONS[id] || []).length; k++) { H.useVersion(id, k); asked++; if (H.version(id) !== k || !f[1]()) strays.push(f[0] + ' in version ' + k); } H.useVersion(id, 0); }
  ok('and it is so of each of their versions', asked === IDS.reduce((n, id) => n + H.VERSIONS[id].length, 0) && asked >= 2 * IDS.length && strays.length === 0, strays.join('; ') || asked + ' versions');
}

head('the outflow tract, and the area it gives');
{
  const area = id => G.integral(id, 'lvot') * E.csa(2.2) / G.integral(id, 'aortic'), given = id => H.CASES[id].engine.valves.aortic[0];
  ok('the two integrals and the tract\'s width give back the valve the engine was given, in both stenoses', ['as', 'lflg'].every(id => Math.abs(area(id) - given(id)) < 0.04), ['as', 'lflg'].map(id => area(id).toFixed(2) + ' of ' + given(id)).join(', '));
  const tract = G.measure('as', E).lvotVti;
  ok('and the tract\'s integral is the stroke volume\'s, as the calculator is given it', Math.abs(G.integral('as', 'lvot') - tract) < 1, G.integral('as', 'lvot').toFixed(1) + ' and ' + tract + ' cm');
  const odd = []; for (const id of ['normal'].concat(E.DISEASES.map(d => d.id))) for (const t of U.SAMPLES) { const r = G.read(id, t, E); if (!r.note || /NaN|undefined|Infinity/.test(r.note + J(r.marks))) odd.push(id + ' ' + t); }
  ok('every sample can be asked of every heart, and answers', odd.length === 0 && U.SAMPLES.every(t => G.TRACES[t]), odd.slice(0, 5).join(', '));
  ok('a valve that does not leak has no jet to measure, whatever its forward flow', G.read('ms', 'leak', E).marks.length === 0 && G.read('as', 'aortic-leak', E).marks.length === 0);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
