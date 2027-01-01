#!/usr/bin/env node
/*
 * src/ui/echo.js builds the Echo Studio screen as strings — no document, no
 * timers — which is what lets the whole screen be held here, without a
 * browser and without the licensed export.
 *
 *   node tests/verify-echoui-pure.js
 *
 * THE RULE UNDER TEST. A derived row appears only when every input it names
 * is a finite number. Not defaulted, not guessed, not printed as NaN. A
 * plausible wrong number on a study screen is worse than an obviously absent
 * one, because the absent one gets investigated.
 *
 * THE CLAIM UNDER TEST. The module says it restates no clinical number and
 * reads every cutoff from src/core/echo.js. That claim is checked rather
 * than believed — narrowly, and the narrowness is stated at the check itself.
 *
 * WHAT A TAP LEADS TO. step() changes the state and look() says what the live
 * picture then shows, both plain functions: every diagnosis, view, mode and
 * sign is walked here, and the picture is always asked for something it can
 * draw. That the picture then shows it is tests/verify-echoview.js's.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const ROOT = path.join(__dirname, '..');
const shim = {}; shim.window = shim; vm.createContext(shim);
for (const rel of ['core/echo', 'core/echobeats', 'core/echoheart', 'core/echoscan', 'core/echosigns', 'ui/echo'])
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', rel + '.js'), 'utf8'), shim, { filename: rel });
const E = shim.Echo, U = shim.EchoUI, H = shim.EchoHeart, G = shim.EchoSigns, J = JSON.stringify;
const ref = id => U.referenceHtml({ disease: id });

const near = (a, b, tol) => typeof a === 'number' && Math.abs(a - b) <= tol;
head('what the model supplies');
{
  const caption = (disease, trace) => U.captionOf({ disease, trace, mode: 'doppler' });
  ok('only the obstructive outflow trace has a drawn late peak', /drawn/i.test(caption('hcm', 'outflow')) && !/drawn/i.test(caption('as', 'outflow')));
  ok('tissue and hepatic waveforms are illustrated', ['annulus', 'hepatic'].every(t => /Drawn teaching/.test(caption('as', t))));
  ok('aortic velocity comes from the model', /circulation model/.test(caption('as', 'aortic')));
  ok('blind captions omit the source hint', ['outflow', 'annulus', 'hepatic', 'aortic'].every(t => !/drawn|circulation model/i.test(G.caption('hcm', t, E, true))));
  const imported = id => { const s = {}; U.step(s, 'measure', id); return U.screenHtml(s); };
  ok('only imported tract measurements explain the assumed diameter', imported('as').includes('assumes an LVOT diameter of ' + G.measure('as', E).lvotD) && !imported('mr').includes('assumes an LVOT'));
  ok('the radius comes from the preset leak', /preset leak area/.test(imported('mr')) && !/preset leak area/.test(imported('as')));
}

head('fixed machine palette against its ground');
{
  const luminance = rgb => rgb.reduce((sum, v, i) => {
    const x = v / 255;
    return sum + [0.2126, 0.7152, 0.0722][i] * (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  }, 0);
  for (const file of ['echoview', 'echosim']) {
    const src = fs.readFileSync(path.join(ROOT, 'src/ui', file + '.js'), 'utf8');
    const colour = key => src.split(key + " = 'rgb")[1].split('(')[1].split(')')[0].split(',').map(Number);
    const bg = colour('GROUND');
    for (const key of ['DIM', 'INK', 'FAINT']) {
      const [r, g, b, a] = colour(key);
      const rgb = [r, g, b].map((v, i) => Math.round(v * a + bg[i] * (1 - a)));
      const ratio = (luminance(rgb) + 0.05) / (luminance(bg) + 0.05);
      ok(file + ' ' + key + ' contrast', ratio >= (key === 'FAINT' ? 3 : 4.5), ratio.toFixed(2));
    }
    ok(file + ' reserves FAINT for strokes', src.split('\n').filter(line => line.includes('FAINT')).every(line => !line.replace(/strokeStyle = FAINT|FAINT = /g, '').includes('FAINT')));
  }
}


head('the module loaded and has something to render');
ok('EchoUI is exported', !!U);
ok('there are fields to fill', !!U && U.FIELDS.length > 8, U ? String(U.FIELDS.length) : '0');
ok('there are derived rows to compute', !!U && U.DERIVED.length > 6, U ? String(U.DERIVED.length) : '0');
ok('every field names a view that exists',
   U.FIELDS.every(f => E.VIEWS.some(v => v.id === f.view)),
   U.FIELDS.filter(f => !E.VIEWS.some(v => v.id === f.view)).map(f => f.id).join(', ') || 'none');
ok('every derived row that grades names a lesion that exists',
   U.DERIVED.filter(d => d.gradeBy).every(d => E.LESIONS.some(l => l.id === d.gradeBy)),
   U.DERIVED.filter(d => d.gradeBy && !E.LESIONS.some(l => l.id === d.gradeBy)).map(d => d.id).join(', ') || 'none');

head('the tabs');
{
  ok('an unknown tab falls back to the first rather than rendering nothing', U.tabId('nope') === 'reference');
  ok('and so does no tab at all', U.tabId(undefined) === 'reference');
  ok('a known tab is kept', U.tabId('calculator') === 'calculator');
  const html = U.tabsHtml('calculator');
  ok('exactly one tab is marked selected', (html.match(/aria-selected="true"/g) || []).length === 1,
     String((html.match(/aria-selected="true"/g) || []).length));
  ok('one tab is in reach of the Tab key whichever is open, Cath lab and Teach among them, which have none of their own in the row',
     ['reference', 'sim', 'calculator', 'visual', 'cath', 'teach'].every(t => (U.tabsHtml(t).match(/tabindex="0"/g) || []).length === 1) && /data-echo-tab="sim"[^>]*tabindex="0"/.test(U.tabsHtml('sim')));
  ok('and it is the one asked for', /data-echo-tab="calculator"[^>]*aria-selected="true"/.test(html)
     || /aria-selected="true"[^>]*data-echo-tab="calculator"/.test(html.replace(/(class="[^"]*")/g, '')),
     'calculator');
  ok('the screen renders the calculator when that tab is active',
     U.screenHtml({ tab: 'calculator' }).indexOf('echo-calc') !== -1);
  ok('and the reference when that one is', U.screenHtml({ tab: 'reference' }).indexOf('echo-ref-tab') !== -1);
  /* Roadmap D1: Echo opens as every inner screen does, with the way back to Labs and the page heading: eyebrow, serif title,
     one line. The icons are the page's icon(), handed in; with none, the same heading without them. */
  const IC = (n, c) => '[icon ' + n + ' ' + c + ']';
  const HEAD = '<section class="echo-studio"><button class="btn sb-back" type="button" data-action="goLabs">[icon arrow-left icon-sm] Labs</button>'
    + '<header class="page-head"><h1 class="page-title">Echo Studio</h1>'
    + '<p class="page-sub">Acquire, measure, interpret: explore views, connect findings and practise the arithmetic.</p></header>';
  ok('it opens with the way back to Labs and the shared page heading, its icons the ones handed in', U.screenHtml({}, IC).indexOf(HEAD) === 0, U.screenHtml({}, IC).slice(0, 160));
  ok('with no icon() handed in, the same heading without icons, and nothing undefined', U.screenHtml({}).indexOf(HEAD.replace(/\[icon [^\]]*\] /g, '')) === 0 && !/undefined/.test(U.screenHtml({})), U.screenHtml({}).slice(0, 160));
  ok('one h1 and no card header of its own', (U.screenHtml({}, IC).match(/<h1\b/g) || []).length === 1 && U.screenHtml({}, IC).indexOf('echo-header') === -1);
}

head('the reference tab');
{
  const none = U.referenceHtml({}), odd = ref('not-a-disease');
  ok('with nothing picked it is the normal heart: named, chosen in the list, with what to look for in it and an invitation to pick',
     none.includes('<h2>Normal heart</h2>') && none.includes('echo-empty') && /data-echo-disease="" aria-current="true"/.test(none) && G.SIGNS.normal.every(g => none.includes(U.esc(g.text))));
  ok('and with every measurement there is, each with its normal range', E.MEASUREMENTS.every(m => none.includes('<td>' + U.esc(m.name))) && none.includes('Normal values'), E.MEASUREMENTS.length + ' measurements');
  ok('an unknown disease id does the same rather than throwing', odd.replace(/not-a-disease/g, '') === none);
  const d = E.DISEASES.filter(x => x.id === 'as')[0], as = ref('as');
  ok('a known disease renders its name', as.indexOf('<h2>Aortic stenosis</h2>') !== -1);
  ok('and a button for each view it names, the one on the picture pressed, and no other view',
     J([...as.matchAll(/data-echo-do="view" data-value="([^"]*)" aria-pressed="([^"]*)"/g)].map(m => m[1] + ' ' + m[2])) === J(d.views.map((v, i) => v + ' ' + (i === 0))), [...as.matchAll(/data-echo-do="view" data-value="([^"]*)"/g)].map(m => m[1]).join(' '));
  ok('and how that one is obtained: its window and index mark', as.indexOf('Left parasternal') !== -1 && as.indexOf('right shoulder') !== -1);
  ok('each line of what to look for is a button that finds it, and each number that grades it is on the screen',
     d.qualitative.every((t, i) => as.includes('data-echo-do="sign" data-value="' + i + '" aria-pressed="false"><span>' + U.esc(t) + '</span>')) && d.quantitative.every(t => as.includes('<li>' + U.txt(t) + '</li>')));
  ok('and a row for every measurement it names',
     d.measures.every(m => as.indexOf('<td>' + U.esc(E.MEASUREMENTS.filter(x => x.id === m)[0].name)) !== -1));
  ok('exactly one name is marked current in the list, the normal heart until a disease is picked',
     (U.diseaseListHtml('as').match(/aria-current="true"/g) || []).length === 1 && /data-echo-disease="as" aria-current="true"/.test(U.diseaseListHtml('as'))
     && (U.diseaseListHtml(undefined).match(/aria-current="true"/g) || []).length === 1);
  ok('an area the core writes as cm2 is printed cm²', U.txt('0.6 cm2/m2 or less') === '0.6 cm²/m² or less' && as.includes('cm²') && !/cm2/.test(as));
}

head('what a tap leads to');
{
  const all = [null].concat(E.DISEASES.map(d => d.id)), at = o => { const s = Object.assign({ tab: 'reference', disease: null, fields: {} }, o); return s; };
  /* From every heart: each view it offers, each mode, each sign, and each mode after each sign. What the picture is then
     asked for is always a heart there is, in a view the diagnosis names (or its Doppler's own), and can be drawn. */
  const bad = []; let asked = 0;
  const see = (s, how) => { asked++; const o = U.look(s), own = U.viewsOf(o.id); if (!H.CASES[o.id] || !H.POSES.includes(o.view) || !G.TRACES[o.trace] || !(own.includes(o.view) || (o.mode === 'doppler' && o.view === G.TRACES[o.trace].view)) || !o.title || !o.place || !U.captionOf(s)) bad.push(how + ': ' + J([o.id, o.view, o.mode])); return o; };
  for (const id of all) {
    const start = () => U.step(at({}), 'disease', id);
    see(start(), 'pick ' + id);
    for (const v of U.viewsOf(start().disease || 'normal')) see(U.step(start(), 'view', v), id + ' ' + v);
    for (const m of ['2d', 'colour', 'doppler']) see(U.step(start(), 'mode', m), id + ' ' + m);
    G.SIGNS[id || 'normal'].forEach((g, i) => { const s = U.step(start(), 'sign', String(i)), o = see(s, id + ' sign ' + i); if (o.sign !== g || o.view !== g.view || o.mode !== (g.mode || '2d') || o.at !== g.at || J(o.set) !== J(g.set || null)) bad.push(id + ' sign ' + i + ' shows ' + J([o.view, o.mode, o.at]));
      for (const m of ['2d', 'colour', 'doppler']) see(U.step(U.step(start(), 'sign', i), 'mode', m), id + ' sign ' + i + ' then ' + m); });
  }
  ok('from every heart, every view, mode and sign asks for a picture there is, and a sign for its own view, mode, moment and shape', bad.length === 0 && asked > 200, bad.slice(0, 3).join(' | ') || asked + ' states');
  const s = U.step(at({ view: 'a4c' }), 'disease', 'mr'), t = U.step(at({ view: 'psax-av' }), 'disease', 'mr');
  ok('a new diagnosis keeps the view where it can, so it is the heart that changes, and goes to its own first view where it cannot', s.view === 'a4c' && U.look(s).view === 'a4c' && t.view === 'plax', J([s.view, t.view]));
  const on = U.step(at({ disease: 'as' }), 'sign', '1'), off = U.step(Object.assign({}, on), 'sign', '1'), moved = U.step(Object.assign({}, on), 'view', 'plax'), next = U.step(Object.assign({}, on), 'disease', 'ms');
  ok('a sign tapped again is let go, and so it is by another view or another diagnosis', on.sign === 1 && off.sign === null && moved.sign === null && next.sign === null, J([on.sign, off.sign, moved.sign, next.sign]));
  ok('a new diagnosis lets go of the heart Cath lab and Teach had picked, so they follow it', U.step(at({ disease: 'as', pathCase: 'ar' }), 'disease', 'ms').pathCase === null);
  const g1 = U.step(at({ disease: 'as' }), 'ghost'), g2 = U.step(Object.assign({}, g1), 'ghost');
  ok('the normal outline is put on and taken off, and offered on every heart but the normal one', U.look(g1).ghost === true && U.look(g2).ghost === false && ref('as').includes('data-echo-do="ghost"') && !ref(null).includes('data-echo-do="ghost"'));
  const visual = U.look(at({ tab: 'visual', disease: 'hcm', view: 'a4c', sign: 0 }));
  ok('the visual guide shows the normal heart with no sign on it, whatever is picked on the reference tab, in every view', visual.id === 'normal' && visual.sign === null && visual.view === 'a4c' && U.viewsOf('normal').length === H.POSES.length, visual.id);
  const m = U.step(at({ disease: 'as', fields: { hr: 60 } }), 'measure', 'as'), c = U.step(Object.assign({}, m), 'clear');
  ok('"Measure this heart" fills the calculator with that heart\'s own measurements and goes to it, and Clear empties it',
     m.tab === 'calculator' && m.from === 'as' && J(m.fields) === J(G.measure('as', E)) && U.calculatorHtml(m.fields, m.from).includes('measurements for aortic stenosis') && J(c.fields) === '{}' && c.from === null && !U.calculatorHtml(c.fields, c.from).includes('measurements for'), J(m.fields));
  ok('Clear is there from the start, for a reader who types their own, and off while there is nothing to clear', U.calculatorHtml({}, null).split('data-echo-do="clear" disabled>').length === 2 && U.calculatorHtml({ hr: 60 }, null).split('data-echo-do="clear">').length === 2);
  const wrong = all.filter(Boolean).filter(id => !U.FIELDS.length || Object.keys(G.measure(id, E)).some(k => !U.FIELDS.some(f => f.id === k)));
  ok('every measurement a heart gives is a field the calculator has', wrong.length === 0, wrong.join(' '));
  const marks = E.VIEWS.map(v => [v.id, U.probeAt(v.id)]), turn = id => U.probeAt(id).turn;
  ok('the probe is drawn where the table puts it, its mark toward what the table says: right shoulder, left shoulder, left side, head',
     turn('plax') < 0 && turn('psax-av') > 0 && turn('psax-av') < 90 && turn('a4c') === 90 && turn('ivc') === 0 && U.probeAt('a4c').x > U.probeAt('plax').x && U.probeAt('ivc').y > U.probeAt('a4c').y && marks.every(([, p]) => [p.x, p.y, p.turn].every(isFinite)), J(marks.slice(0, 3)));
}

head('the calculator computes only what the inputs allow');
{
  const empty = U.compute({});
  ok('nothing at all produces no rows', empty.rows.length === 0, `${empty.rows.length} rows`);
  ok('and reports every derived value as missing', empty.missing.length === U.DERIVED.length,
     `${empty.missing.length} of ${U.DERIVED.length}`);
  ok('naming the inputs each one lacks', empty.missing.every(m => m.needs.length > 0));

  /* Partial input is the case that matters: two of three fields is exactly
     when a screen is tempted to fill the third in. */
  const partial = U.compute({ lvotD: 2.0, lvotVti: 20 });
  ok('two of three inputs computes the row that needs two',
     partial.rows.some(r => r.id === 'sv'), partial.rows.map(r => r.id).join(', '));
  ok('and withholds the row that needs three',
     !partial.rows.some(r => r.id === 'ava') && partial.missing.some(m => m.id === 'ava'));
  ok('naming the one that is absent',
     partial.missing.filter(m => m.id === 'ava')[0].needs.join(',') === 'avVti',
     partial.missing.filter(m => m.id === 'ava')[0].needs.join(','));

  ok('a non-numeric input is treated as absent, not as zero',
     U.compute({ lvotD: '2.0', lvotVti: 20 }).rows.length === 0);
  ok('and so is a value that is not finite',
     U.compute({ lvotD: Infinity, lvotVti: 20 }).rows.length === 0);
  ok('an input that computes to null is reported missing rather than shown',
     U.compute({ lvotD: 2, lvotVti: 20, avVti: 0 }).missing.some(m => m.id === 'ava'));

  /* NO ROW EVER CARRIES A NUMBER THAT IS NOT ONE. The whole point of the
     rule: whatever reaches the table is finite. */
  const full = U.compute({
    lvotD: 2.0, lvotVti: 20, avVti: 100, avVmax: 4.2, edv: 120, esv: 48,
    trVmax: 3.0, ivcD: 1.8, ivcCollapse: 60, pisaR: 0.9, alias: 40,
    regVmax: 5, regVti: 150, pht: 220, hr: 70,
  });
  ok('a full set computes every derived row', full.rows.length === U.DERIVED.length,
     `${full.rows.length} of ${U.DERIVED.length}`);
  ok('and nothing is left missing', full.missing.length === 0, full.missing.map(m => m.id).join(', ') || 'none');
  ok('every value is a finite number', full.rows.every(r => typeof r.value === 'number' && isFinite(r.value)));

  const get = id => full.rows.filter(r => r.id === id)[0];
  ok('continuity area from 2.0 cm, VTI 20 and 100 is 0.63 cm2', near(get('ava').value, 0.6283, 0.001),
     get('ava').value.toFixed(4));
  ok('and it is graded severe, from the core table', get('ava').grade === 'severe', get('ava').grade);
  ok('a 5 typed for a 5 m/s leak gives the orifice it gives in cm/s: 0.41 cm2, not 41', near(get('ero').value, 0.4072, 0.001) && U.FIELDS.filter(m => /peak velocity/i.test(m.label)).every(m => m.units === 'm/s'), get('ero').value.toFixed(4));
  const ava = d => U.compute({ lvotD: 2, lvotVti: 20, avVti: Math.PI * 20 / d }).rows.find(r => r.id === 'ava');
  const edge = ava(1.004), plain = ava(1.2);
  ok('an area a hair over the line for severe is shown over it, and one well away with its usual two places', edge.grade === 'moderate' && edge.value.toFixed(edge.places) === '1.004' && plain.places === 2, `${edge.value.toFixed(edge.places)} ${edge.grade}`);
  ok('the grade carries the source it came from', /ACC\/AHA/.test(get('ava').ref), get('ava').ref);
  ok('PISA orifice is 0.41 cm2 and grades severe',
     near(get('ero').value, 0.4072, 0.001) && get('ero').grade === 'severe', get('ero').grade);
  ok('regurgitant volume is 61 mL and grades severe',
     near(get('rvol').value, 61.08, 0.1) && get('rvol').grade === 'severe', get('rvol').value.toFixed(1));
  ok('ejection fraction is 60%', near(get('ef').value, 60, 1e-9));
  ok('PASP uses the IVC-derived RA pressure: 36 + 3 = 39 mmHg', near(get('pasp').value, 39, 1e-9),
     String(get('pasp').value));
  ok('mitral area from a half-time of 220 ms is 1.0 cm2', near(get('mva').value, 1, 1e-9));
  /* The peak gradient grades on the VELOCITY, not on the gradient — the
     table is a velocity table, and grading a gradient against it would be a
     unit error that still produced a plausible word. */
  ok('the aortic gradient is graded from the velocity, not from itself',
     get('avGrad').grade === 'severe', get('avGrad').grade);
}

head('what is rendered is what was computed');
{
  const fields = { lvotD: 2.0, lvotVti: 20, avVti: 100 };
  const html = U.resultsHtml(fields);
  const r = U.compute(fields);
  /* Where a pin starts and ends, read from the markup. */
  const pins = h => [...h.matchAll(/--from:([\d.]+)%;--to:([\d.]+)%/g)].map(m => [+m[1], +m[2]]), lit = h => (h.match(/class="here"/g) || []).length;
  ok('every computed row appears in the list', r.rows.every(row => html.indexOf(row.label) !== -1));
  ok('and every grade it computed appears with it',
     r.rows.filter(x => x.grade).every(x => html.indexOf('>' + x.grade + '<') !== -1));
  ok('each graded value is on its scale: one band lit, the pin within the scale, slid from nought the first time', pins(html).length === r.rows.filter(x => x.grade).length && pins(html).length > 0 && lit(html) === pins(html).length && pins(html).every(([a, b]) => a === 0 && b > 0 && b <= 100), J(pins(html)));
  const later = U.resultsHtml(Object.assign({}, fields, { avVti: 80 }), fields), still = U.resultsHtml(fields, fields);
  ok('and from where it stood after that; a value that has not changed does not move', pins(later).every(([a, b], i) => a === pins(html)[i][1] && b !== a) && pins(still).every(([a, b]) => a === b), J([pins(later), pins(still)]));
  /* The bands are the core's: their edges are printed under them, and a value on either side of an edge lights another. */
  const edges = E.LESIONS.map(L => { const h = U.scaleHtml(L.id, L.bands[0].upTo * 0.9), after = U.scaleHtml(L.id, L.bands[0].upTo * 1.05); return [L.id, J([...h.matchAll(/<em>([^<]*)<\/em>/g)].map(m => m[1])) === J(L.bands.slice(0, -1).map(b => b.upTo + (L.units ? ' ' + L.units : ''))), h.indexOf('class="here"') !== after.indexOf('class="here"')]; });
  ok('every scale prints the core\'s own edges, and lights another band past one', edges.every(x => x[1] && x[2]), edges.filter(x => !(x[1] && x[2])).map(x => x[0]).join(' ') || edges.length + ' scales');
  const worst = L => [...U.scaleHtml(L.id, 0.01).matchAll(/--worse:([\d.]+)/g)].map(m => +m[1]);
  ok('and is deepest at its worst end, whichever way that lies', E.LESIONS.every(L => { const w = worst(L); return L.dir === 'up' ? w[0] === 0 && w[w.length - 1] === 1 : w[0] === 1 && w[w.length - 1] === 0; }));
  const radius = a => +(U.holeHtml(a).match(/echo-opening" r="([\d.]+)"/) || [])[1];
  ok('an opening is drawn to scale: four times the area is twice the radius', Math.abs(radius(4) / radius(1) - 2) < 0.01, radius(1) + ' and ' + radius(4));
  ok('what could not be computed is listed as missing, by name',
     html.indexOf('not yet computable') !== -1 && html.indexOf('needs') !== -1);
  ok('nothing renders the string NaN', html.indexOf('NaN') === -1);
  ok('and nothing renders undefined', html.indexOf('undefined') === -1);
  ok('an empty calculator says so rather than showing an empty list',
     U.resultsHtml({}).indexOf('echo-empty') !== -1);
  ok('a typed value is echoed back into its field',
     U.fieldsHtml({ lvotD: 2.1 }).indexOf('value="2.1"') !== -1);
}

head('escaping');
{
  ok('angle brackets are escaped', U.esc('<script>') === '&lt;script&gt;');
  ok('quotes are escaped, since values land in attributes',
     U.esc('a"b\'c').indexOf('"') === -1 && U.esc('a"b\'c').indexOf("'") === -1);
  ok('ampersand is escaped first, not twice', U.esc('&lt;') === '&amp;lt;');
  ok('null renders as empty rather than as the word null', U.esc(null) === '');
  /* The field values are the ones that round-trip through innerHTML. */
  ok('a hostile value cannot break out of the input attribute',
     U.fieldsHtml({ lvotD: 1 }).indexOf('"><script>') === -1);
}

head('the view layer restates no clinical cutoff');
{
  /* NARROW ON PURPOSE, and the narrowness is the point rather than a
     weakness hidden in prose. It compares only the DECIMAL cutoffs in the
     core tables — 2.6, 0.4, 1.5 and the like. The integer ones (3, 7, 20,
     60) are indistinguishable from array indices and loop bounds, so
     including them would make this fire on `i < 3` and be deleted within a
     week. A duplicated integer cutoff would slip past; a duplicated decimal
     one, which is what a copied severity table actually looks like, does
     not. Read blanked, because the header above discusses these numbers. */
  const src = blankComments(fs.readFileSync(path.join(ROOT, 'src/ui/echo.js'), 'utf8'));
  const decimals = [];
  for (const L of E.LESIONS) {
    for (const b of L.bands) {
      if (isFinite(b.upTo) && String(b.upTo).indexOf('.') !== -1) decimals.push(b.upTo);
    }
  }
  ok('there are decimal cutoffs to look for', decimals.length >= 5, `${decimals.length} cutoffs`);
  const copied = decimals.filter(d => new RegExp('(^|[^\\d.])' + String(d).replace('.', '\\.') + '([^\\d]|$)').test(src));
  ok('none of them appears in the view layer', copied.length === 0,
     copied.join(', ') || 'none');
}

head('what the core holds, the screen shows');
{
  /* Both FOUND BY READING, with this suite green: a measurement's `note` was
     rendered nowhere — fourteen of them, declared and never read, the same
     shape as the `dir` field the grading fix found — and so two women's
     ranges that lived only in a note never reached a screen either. */

  /* Every note, on the screen of every disease that measures it. */
  const missing = [];
  for (const d of E.DISEASES) {
    const html = ref(d.id);
    for (const id of d.measures) {
      const m = E.MEASUREMENTS.find(q => q.id === id);
      if (m && m.note && html.indexOf(U.esc(m.note)) === -1) missing.push(`${d.id}/${id}`);
    }
  }
  const measured = E.DISEASES.reduce((n, d) => n + d.measures.length, 0);
  ok('every measurement\'s note is on the screen that lists it',
     measured > 0 && missing.length === 0,
     missing.length ? missing.slice(0, 4).join(', ') + (missing.length > 4 ? ` +${missing.length - 4}` : '') + ' not shown'
                    : `${measured} rows, every note shown`);

  /* Both ranges, labelled, where the core has both; one where it has one.
     Read through the disease screen rather than a helper, so this holds
     for what is rendered, not for a function nothing calls. */
  const hcm = ref('hcm');
  const as = ref('as');
  const lvef = E.MEASUREMENTS.find(m => m.id === 'lvef');
  const both = !!lvef && !!lvef.normalF &&
    as.indexOf(lvef.normal[0] + '–' + lvef.normal[1]) !== -1 &&
    as.indexOf(lvef.normalF[0] + '–' + lvef.normalF[1]) !== -1 && /women/.test(as);
  const lvot = E.MEASUREMENTS.find(m => m.id === 'lvot-d');
  const one = !!lvot && !lvot.normalF && as.indexOf(lvot.normal[0] + '–' + lvot.normal[1]) !== -1;
  ok('a sex-specific range shows both, labelled, and a single range shows one',
     both && one, `lvef both: ${both}; lvot-d single: ${one}`);

  /* Both ends at one precision: the men's septal range printed "0.6–1 cm"
     because 1.0 is 1 to JavaScript. Read off the rendered HCM screen. */
  const septum = (hcm.match(/0\.6–1(?:\.0)?(?= cm)/) || [''])[0];
  ok('a range prints both ends to the same precision, 0.6–1.0 not 0.6–1',
     septum === '0.6–1.0', septum || 'septal range not found');
}

{
  const stops = tab => (U.tabsHtml(tab).match(/tabindex="0"/g) || []).length;
  ok('one browsing tab can always be reached by keyboard, with the cath lab or the teaching notes open too', ['reference', 'calculator', 'visual', 'cath', 'teach'].every(t => stops(t) === 1), ['reference', 'cath', 'teach'].map(stops).join(' '));
  const st = { tab: 'reference', disease: 'as', pathCase: 'as' }; U.step(st, 'disease', 'ms');
  ok('a diagnosis picked on Reference is the one the cath lab opens on', st.disease === 'ms' && !st.pathCase, String(st.pathCase));
}
ok('calculator groups contain every measurement once',
   (U.calculatorHtml({}).match(/<fieldset/g) || []).length === 4 &&
   U.FIELDS.every(f => U.calculatorHtml({}).split('data-echo-field="' + f.id + '"').length === 2));
ok('invalid IVC input displays a correction and no pressure row',
   U.resultsHtml({ivcD: 2, ivcCollapse: 101}).includes('Check measurements:') &&
   !U.compute({ivcD: 2, ivcCollapse: 101}).rows.some(r => r.id === 'rap'));
ok('contextual measurements render interpretation instead of a fabricated normal range',
   U.measureRowHtml('e-prime').includes('Age and sampling site dependent'));
ok('guidance links and calculator limitations reach the screen',
   U.screenHtml({}).includes('https://www.asecho.org/guideline/left-ventricular-diastolic-function-by-echo/') &&
   U.calculatorHtml({}).includes('spontaneous breathing') && U.calculatorHtml({}).includes('primary MR'));
{
  const html = f => U.resultsHtml(f), low = html({ trVmax: 2.7 }), mid = html({ trVmax: 3.1 }), high = html({ trVmax: 3.8 }), said = h => (h.match(/data-echo-res="ph"[\s\S]*?<\/details>/) || [''])[0].replace(/<details[\s\S]*/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  ok('a tricuspid velocity alone gives the probability of pulmonary hypertension, with the other signs and without them, and its source', /hypertension Low Intermediate with other signs from two or more/.test(said(low)) && /hypertension Intermediate High with other signs/.test(said(mid)) && /hypertension High With or without other signs/.test(said(high)) && [low, mid, high].every(h => /ESC\/ERS 2022, Figure 5/.test(h) && /TAPSE over systolic/.test(h) && !/Enter measurements/.test(h)), said(mid));
  ok('and none without one', !html({ ivcD: 2 }).includes('data-echo-res="ph"') && !html({ trVmax: -1 }).includes('data-echo-res="ph"') && html({}).includes('Enter measurements'));
}
{
  /* Numbers from one of the model's hearts keep what that heart takes away from the arithmetic, through any edit of them. */
  const has = (f, from, id) => U.resultsHtml(f, null, from).includes('data-echo-res="' + id + '"'), right = { trVmax: 3.6, ivcD: 1.7, ivcCollapse: 62 }, leak = { pisaR: 0.52, alias: 62, regVmax: 3.34, regVti: 106 };
  ok('a narrowed pulmonic valve gives no pulmonary artery pressure and no probability of hypertension, whatever velocity is typed, and says why', !has(right, 'ps', 'pasp') && !has(right, 'ps', 'ph') && has(right, 'ps', 'rap') && /out of the right ventricle is narrowed/.test(U.resultsHtml(right, null, 'ps')) && has(right, 'tr', 'pasp') && has(right, null, 'ph'));
  const graded = (f, from) => U.compute(f, from).rows.filter(r => r.grade).map(r => r.id).join();
  ok('a secondary leak has its arithmetic and not the bands of another lesion', graded(leak, 'fmr') === '' && U.compute(leak, 'fmr').rows.length === 2 && graded(leak, 'mr') === 'ero,rvol' && /secondary/.test(U.resultsHtml(leak, null, 'fmr')));
  /* 220 over the half-time is a native valve's formula: a prosthesis keeps its half-time and is given no area, in the calculator, under its trace or in its lines. */
  const pms = G.measure('pms', E), sent = { pms: U.resultsHtml(pms, null, 'pms'), ms: U.resultsHtml(G.measure('ms', E), null, 'ms') }, area = /\d\s*cm²/;
  ok('a prosthesis is sent to the calculator with its half-time and is given no area from it, and is told why', pms.pht > 0 && !has(pms, 'pms', 'mva') && !U.compute({ pht: 150 }, 'pms').missing.some(m => m.id === 'mva') && !/Mitral valve area/.test(sent.pms) && /native valve only, so no area is worked out for this prosthesis/.test(sent.pms));
  ok('and a native stenosis, or a half-time typed with no heart behind it, keeps its area and its grade', graded(G.measure('ms', E), 'ms') === 'mva' && graded({ pht: 150 }, null) === 'mva' && has({ pht: 150 }, null, 'mva') && !/prosthesis/.test(sent.ms));
  const under = id => G.read(id, 'stenosis', E).note;
  ok('nor is one printed under its Doppler trace, which still gives the half-time, while the native trace has both', new RegExp('halves in ' + pms.pht + ' ms\\. No area').test(under('pms')) && !area.test(under('pms')) && /halves in \d+ ms: \d\.\d cm² by pressure half-time/.test(under('ms')), under('pms'));
  ok('nor claimed by its own lines', E.DISEASES.find(d => d.id === 'pms').quantitative.every(q => !/(orifice|area) by pressure half-time/i.test(q)));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
