#!/usr/bin/env node
/*
 * The reference library's screen — src/app/refs.js.
 *
 *   node tests/verify-refs-pure.js
 *
 * Pure Node, over invented notes. The module is given the notes and a kit and returns markup; nothing in the
 * first four parts has a page. The kit there is stand-ins: refCard(r) says which note it drew ("[card r1]"),
 * icon() says its name, and refViewed() and refsNewestFirst() answer with what this file decides, so what the
 * screen is expected to say is worked out here and never read back from the module.
 *
 * What is measured, rather than assumed:
 *   - the pager: how many the next page holds, how many are left, and nothing with none left;
 *   - the library: the newest refShown notes in the order given, the count of notes indexed, the pager,
 *     the form and its buttons, and the line that stands in for no notes;
 *   - one note on its own: that note only, the way back, no pager, the form hidden unless it is edited;
 *   - "Save changes" and Cancel while a note is edited, "Add note" otherwise;
 *   - that it reads only the length of the notes and the seven names of the kit, and changes nothing;
 *   - the page's one line: what it hands over, the actions the markup names with no inline handler, each in
 *     the page's ACTIONS table over the page's function, refCard() kept for refMore(), and that line over the
 *     page's own refCard() and the real Markdown draws a library made here, its buttons tapped through the
 *     real src/core/actions.js;
 *   - the wiring that moved from the page (docs/ROADMAP.md, E1), over an env that writes down what it is asked
 *     and stand-in elements: the next page and the pager's watch, Save, Edit, Cancel, Delete (which asks),
 *     Export and the way in; the seventeen names it asks of the env; REFS_STATE over the page's own four
 *     variables; and the page's eight one-line names. That the old bodies and these behave alike on every input
 *     was replayed when they moved, outside this suite; verify-reflist pages the library in a browser;
 *   - what the library reads, moved from the page too: the notes newest first, as a copy that leaves the page's
 *     order alone, and the note being looked at, if it is still there; the page's two lines handing over REF and
 *     refViewing, and no copy of either rule.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');
const M = require('../src/app/refs.js').RefsScreen; require('../src/app/refsview.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + String(detail).replace(/\s+/g, ' ') : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);
const run = f => { try { return String(f()); } catch (err) { return 'THREW ' + err.message; } };
const g1 = (s, re) => (s.match(re) || [])[1];
const times = (html, text) => html.split(text).length - 1;

const notes = n => Array.from({ length: n }, (_, k) => ({ id: 'r' + k, title: 'Note ' + k, ts: k }));
/* refsNewestFirst() is the page's; here it gives the notes in the reverse of the order they are made in. */
const kitOf = (REF, over) => Object.assign({
  refViewed: () => null, refsNewestFirst: () => REF.slice().reverse(), refShown: 3, refEditing: null, REF_PAGE: 3,
  refCard: r => '[card ' + r.id + ']', icon: (name, cls) => '[icon ' + name + (cls ? ' ' + cls : '') + ']',
}, over);
const draw = (REF, over) => run(() => M.screenHtml(REF, kitOf(REF, over)));
const cards = html => [...html.matchAll(/\[card ([^\]]*)\]/g)].map(m => m[1]);
const label = html => g1(html, /<div class="section-label">([^<]*)<\/div>/);
/* docs/ROADMAP.md, E2. Attribute names, read tag by tag with each value consumed whole, so text inside a value is never
   taken for a name; and the actions the markup names, in the order drawn. */
const attrsOf = tag => [...tag.replace(/^<[a-z0-9-]+/i, '').matchAll(/([^\s=>"'\/]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g)].map(m => m[1].toLowerCase());
const inlineOf = html => [...html.matchAll(/<[a-z][^>"']*(?:("[^"]*"|'[^']*')[^>"']*)*>/gi)].flatMap(m => attrsOf(m[0])).filter(n => /^on/.test(n));
const actionsOf = html => [...html.matchAll(/data-action="([^"]*)"/g)].map(m => m[1]);
const formTag = html => g1(html, /(<div class="ref-new"[^>]*>)/);

head('the pager');
{
  ok('with more left than a page, it offers a page and says how many are left', M.pagerHtml(24, 30) === '<div class="ref-pager" id="refPager"><button class="chip" type="button" data-action="refMore">Show 24 more</button><span>30 more in your library</span></div>', M.pagerHtml(24, 30));
  ok('with fewer left than a page, it offers those', M.pagerHtml(24, 5).includes('>Show 5 more</button><span>5 more in your library</span>') && M.pagerHtml(24, 1).includes('Show 1 more'));
  ok('with none left, nothing', M.pagerHtml(24, 0) === '' && M.pagerHtml(24, -3) === '');
}

head('the library');
{
  const REF = notes(5), html = draw(REF);
  ok('the newest refShown notes, in the order the page gives them', J(cards(html)) === J(['r4', 'r3', 'r2']), J(cards(html)));
  ok('then the pager for the rest, by the page\'s size', html.includes('<div class="ref-pager" id="refPager"><button class="chip" type="button" data-action="refMore">Show 2 more</button><span>2 more in your library</span></div>') && html.indexOf('[card r2]') < html.indexOf('refPager'));
  const ten = draw(notes(10));
  ok('with more left than a page, the next page is a whole page, by the size the page gives', ten.includes('>Show 3 more</button><span>7 more in your library</span>'), g1(ten, /(Show \d+ more<\/button><span>[^<]*)/));
  ok('with every note shown, no pager', !draw(notes(3)).includes('refPager') && !draw(notes(2)).includes('refPager') && J(cards(draw(notes(2)))) === J(['r1', 'r0']));
  ok('it says how many notes are indexed: "5 notes", "1 note"', label(html) === '5 notes indexed' && label(draw(notes(1))) === '1 note indexed', label(html));
  const none = draw([]);
  ok('with no notes, a line says how to add one, and no card or pager', none.includes('No notes yet. Add one above, or import a markdown file.') && cards(none).length === 0 && !none.includes('refPager') && label(none) === '0 notes indexed', label(none));
  ok('the form is shown, with its three fields', formTag(html) === '<div class="ref-new">' && times(html, '<input id="refT"') === 1 && times(html, '<input id="refG"') === 1 && times(html, '<textarea id="refB"') === 1);
  ok('it opens with the way back to Labs, before its heading', html.indexOf('<button class="btn sb-back" type="button" data-action="goLabs">[icon arrow-left icon-sm] Labs</button>') > 0 && html.indexOf('sb-back') < html.indexOf('page-head'), html.slice(0, 160));
  ok('its buttons: Add note, Import, Export, each by its action', J(actionsOf(g1(html, /<div class="ref-btns">([\s\S]*?)<\/div>/) || '')) === J(['refSave', 'refImportText', 'refExport']) && html.includes('data-action="refSave">Add note</button>'), J(actionsOf(g1(html, /<div class="ref-btns">([\s\S]*?)<\/div>/) || '')));
  ok('no way back to the library from the library', !html.includes('Show all notes') && !html.includes('Source note'));
  ok('it is named, once', !html.includes('page-eyebrow') && html.includes('<h1 class="page-title">Reference notes</h1>'));
}

head('one note on its own');
{
  const REF = notes(5), one = REF[1];
  const html = draw(REF, { refViewed: () => one });
  ok('that note only, and no pager, however many there are', J(cards(html)) === J(['r1']) && !html.includes('refPager'), J(cards(html)));
  ok('headed "Source note", with the way back to study and to every note', label(html) === 'Source note' && html.includes('<div class="ref-btns"><button class="chip" data-action="goHome">Back to study</button><button class="chip" data-action="goRefs">Show all notes</button></div>'), label(html));
  ok('the form is hidden', formTag(html) === '<div class="ref-new" hidden style="display:none">', formTag(html));
  const editing = draw(REF, { refViewed: () => one, refEditing: 'r1' });
  ok('unless that note is being edited', formTag(editing) === '<div class="ref-new">', formTag(editing));
}

head('a note being edited');
{
  const html = draw(notes(2), { refEditing: 'r0' });
  ok('the button says "Save changes", and Cancel is offered', html.includes('data-action="refSave">Save changes</button>') && html.includes('data-action="refCancel">Cancel</button>'));
  ok('not otherwise', !draw(notes(2)).includes('refCancel') && draw(notes(2)).includes('>Add note</button>'));
}

head('it reads what it is given, and changes nothing');
const KIT_READS = new Set(), REF_READS = new Set();
{
  const wrote = [];
  const watched = (o, into, name) => new Proxy(o, {
    get(t, k) { if (typeof k === 'string') into.add(k); return t[k]; },
    set(t, k) { wrote.push(name + ' set ' + String(k)); return true; },
    deleteProperty(t, k) { wrote.push(name + ' delete ' + String(k)); return true; },
    defineProperty(t, k) { wrote.push(name + ' define ' + String(k)); return true; },
  });
  const REF = notes(5);
  const outs = [{}, { refViewed: () => REF[0] }, { refEditing: 'r1' }].map(o => run(() => M.screenHtml(watched(REF, REF_READS, 'REF'), watched(kitOf(REF, o), KIT_READS, 'kit'))));
  const names = s => [...s].sort().join(' ');
  ok('of the notes it reads only how many there are', !outs.some(o => o.startsWith('THREW')) && names(REF_READS) === 'length', names(REF_READS));
  ok('of the kit, seven names', names(KIT_READS) === 'REF_PAGE icon refCard refEditing refShown refViewed refsNewestFirst', names(KIT_READS));
  ok('it sets, deletes and defines nothing on either', wrote.length === 0, wrote.join(', ') || 'nothing');
  /* The page's refsNewestFirst() hands back a list of its own; a module that sorted or cut the notes where they
     stood would change the page's REF. Frozen, a write throws. */
  const ice = Object.freeze(notes(5).map(Object.freeze)), list = Object.freeze(ice.slice().reverse());
  const frozen = run(() => M.screenHtml(ice, kitOf(ice, { refsNewestFirst: () => list })));
  ok('given the notes and the list frozen, it draws the same screen', !frozen.startsWith('THREW') && frozen === draw(notes(5)), frozen.slice(0, 60));
}

head('the page hands the module what it has, and keeps what the markup names');
{
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw);
  const count = text => page.split(text).length - 1;
  const SLOT = '@@SLOT[src:src/app/refs.js]@@';
  const LINE = 'function buildRefs(){ return RefsScreen.screenHtml(REF,{refViewed,refsNewestFirst,refShown,refEditing,refCard,REF_PAGE,icon}); }';
  ok('buildRefs() is one line: the notes and the kit', count(LINE) === 1 && count('function buildRefs(') === 1);
  ok('the module is written into the page once, above that line', count(SLOT) === 1 && page.indexOf(LINE) > page.indexOf(SLOT));
  const handed = String(g1(page, /RefsScreen\.screenHtml\(REF,\{([^}]*)\}\); \}/));
  ok('the kit is the seven names the module was seen to ask for, each the page\'s own under its own name', KIT_READS.size === 7 && handed.split(',').sort().join(' ') === [...KIT_READS].sort().join(' '), handed);
  /* What the controls do moved into the module (the last part); the look-ups are its own, over the document it is handed. */
  const MOD = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'refs.js'), 'utf8'));
  const inMod = text => MOD.split(text).length - 1;
  ok('refPager() is no longer the page\'s; refCard() is, and the module\'s more() adds a page of cards with the page\'s refCard()',
     count('function refPager(') === 0 && !/[^.\w$]refPager\(/.test(page) && count('function refCard(r){') === 1 && inMod("pager.insertAdjacentHTML('beforebegin',next.map(r=>env.card(r)).join(''));") === 1 && count('card:r=>refCard(r)') === 1);
  const looks = [...MOD.matchAll(/getElementById\('(refPag[^']*)'\)/g)].map(m => m[1]);
  ok('the module finds the pager by the id it gives it, wherever it looks, and the page no longer looks', looks.length === 2 && looks.every(id => id === 'refPager') && !/getElementById\('refPag/.test(page) && M.pagerHtml(24, 2).includes('id="refPager"'), looks.join(' '));
  const WORDS = ['Your reference library', 'No notes yet', 'Source note', 'Show all notes', ' more in your library</span>'];
  ok('and the screen\'s own words are no longer in the page', WORDS.every(t => count(t) === 0), WORDS.map(t => count(t)).join(' '));
  const all = draw(notes(5)) + draw(notes(5), { refViewed: () => notes(5)[0] }) + draw(notes(2), { refEditing: 'r0' });
  const actions = [...new Set(actionsOf(all))].sort();
  /* The stand-in cards are the suite's; the page's own refCard() is not this module's, and keeps its handlers. */
  ok('its markup, the library, one note and a note edited, names eight actions and carries no inline handler',
     J(actions) === J(['goHome', 'goLabs', 'goRefs', 'refCancel', 'refExport', 'refImportText', 'refMore', 'refSave']) && inlineOf(all).length === 0, actions.join(' ') + ' · ' + (inlineOf(all).join(' ') || 'no on* attribute'));
  const tableOf = name => (page.match(new RegExp('const ' + name + '=\\{([\\s\\S]*?)\\n\\};')) || [])[1] || '';
  const keyed = (t, n) => (tableOf(t).match(new RegExp('(^|\\s)' + n + ':', 'g')) || []).length;
  const entry = n => n + ':()=>' + n + '(),';
  ok('each is in the page\'s ACTIONS table once, calling the page\'s function of that name with nothing, as the handler did, and in neither of the others; each function is declared once, and the listener is installed',
     actions.length === 8 && actions.every(n => tableOf('ACTIONS').split(entry(n)).length === 2 && keyed('ACTIONS', n) === 1 && keyed('INPUT_ACTIONS', n) === 0 && keyed('CHANGE_ACTIONS', n) === 0 && count('function ' + n + '(') === 1) && count('Actions.install(document,ACTIONS);') === 1,
     actions.map(n => n + ':' + keyed('ACTIONS', n) + (tableOf('ACTIONS').split(entry(n)).length === 2 ? '' : ' (not as written)') + '/' + count('function ' + n + '(')).join(' '));
  ok('the three fields the module reads on saving, and fills on editing, are drawn, by their ids', ['refT', 'refG', 'refB'].every(id => inMod("doc.getElementById('" + id + "')") === 2 && count("getElementById('" + id + "')") === 0 && times(all, 'id="' + id + '"') === 3), ['refT', 'refG', 'refB'].map(id => inMod("doc.getElementById('" + id + "')") + '/' + count("getElementById('" + id + "')")).join(' '));

  /* The page's own line, its own refCard(), refsNewestFirst(), refViewed() and helpers, the real Markdown, and this
     module, in a context that has nothing else. */
  const whole = (from, to) => { const a = page.indexOf(from); if (a < 0 || page.indexOf(from, a + 1) >= 0) return '\nthrow new Error("not in the page once: ' + from.replace(/["\\]/g, '') + '");\n'; const b = page.indexOf(to, a); return raw.slice(a, b + to.length); };
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const parts = [read('src/core/markdown.js'), whole('function icon(name, cls){', '\n'), fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'textkit.js'), 'utf8'), whole('const e=s=>', '\n'), 'function refImgSrc(){ return ""; }', read('src/core/imagesize.js'),
    /* refImgSize() is one line into src/core/refassets.js since E1 part 7n, over REF_IMG_ENV. */
    read('src/core/refassets.js'), whole('function refImgSize(key,src){', '\n'), whole('const REF_IMG_ENV=', '\n'),
    whole('function md(t){', '\n'), whole('const REF_PAGE=', '\n'), whole('let refShown=REF_PAGE', '\n').replace(/^let /, 'var '), whole('let refEditing=null, refViewing=null;', '\n').replace(/^let /, 'var '),
    whole('function refCard(r){', '\n'), whole('const refsNewestFirst=()=>', '\n'), whole('const refViewed=()=>', '\n'), read('src/app/refs.js'), read('src/app/refsview.js'), whole('function buildRefs(){', '\n')].join('\n');
  const ctx = { REF: Array.from({ length: 30 }, (_, k) => ({ id: 'n' + k, title: k === 29 ? 'Amyloid <b>red</b> flags' : 'Note ' + k, tags: '', body: '### Head\nbody ' + k, ts: k, source: '' })) };
  ctx.window = ctx; vm.createContext(ctx);
  const ask = code => { try { return vm.runInContext(code, ctx); } catch (err) { return 'THREW ' + err.message; } };
  const loaded = ask(parts + '\n"loaded"');
  const html = String(ask('buildRefs()'));
  const titles = [...html.matchAll(/<h2 class="ref-title">([^<]*)<\/h2>/g)].map(m => m[1]);
  ok('the page\'s own line draws the newest page of the library through its own refCard(), titles escaped by its e()',
     loaded === 'loaded' && titles.length === 24 && titles[0] === 'Amyloid &lt;b&gt;red&lt;/b&gt; flags' && titles[23] === 'Note 6', String(loaded).slice(0, 60) + ' · ' + titles.length + ' · ' + titles[0]);
  ok('the real Markdown draws the body, and the pager offers the six left', html.includes('<div class="ref-body" tabindex="0" role="group" aria-label="Note content"><h3>Head</h3>') && html.includes('>Show 6 more</button><span>6 more in your library</span>') && label(html) === '30 notes indexed');
  ask('refViewing = "n3"');
  const one = String(ask('buildRefs()'));
  ok('with one note looked at, only that one, through the page\'s refViewed()', [...one.matchAll(/<h2 class="ref-title">([^<]*)<\/h2>/g)].map(m => m[1]).join() === 'Note 3' && label(one) === 'Source note');
  ask('refViewing = "gone"');
  ok('a note looked at and then deleted leaves the library, as the page\'s refViewed() says', label(String(ask('buildRefs()'))) === '30 notes indexed');

  /* A tap, as the page takes it: the real src/core/actions.js listening on a stand-in document over the page's own
     tables, with a recording stand-in for each function they call, and as the element each button the page's own line
     drew that names an action (the cards' are refCard()'s, not this screen's), in the order drawn: the library with a
     note edited, then one note looked at. */
  ask('refViewing = null; refEditing = "n0"');
  const edited = String(ask('buildRefs()'));
  ask('refViewing = "n3"; refEditing = null');
  const looked = String(ask('buildRefs()'));
  const tcalls = [];
  const tctx = { tcalls }; tctx.window = tctx; vm.createContext(tctx);
  const tables = ['ACTIONS', 'INPUT_ACTIONS', 'CHANGE_ACTIONS'].map(t => (page.match(new RegExp('const ' + t + '=\\{[\\s\\S]*?\\n\\};')) || ['const ' + t + '={};'])[0].replace(/^const /, 'var ')).join('\n');
  const called = [...new Set([...tables.matchAll(/([A-Za-z_$][\w$]*)\(/g)].map(m => m[1]))];
  vm.runInContext(read('src/core/actions.js') + '\nvar S={chapter:null}, offlineJob={busy:false};\n'
    + called.map(n => `function ${n}(){ tcalls.push(${J(n)} + (arguments.length ? " " + JSON.stringify([].slice.call(arguments)) : "")); }`).join('\n') + '\n' + tables
    + '\nvar listeners=[]; var doc={ addEventListener:(t,f)=>listeners.push([t,f]), removeEventListener(){}, contains:()=>true };\nActions.install(doc,ACTIONS);\nActions.install(doc,INPUT_ACTIONS,"input");\nActions.install(doc,CHANGE_ACTIONS,"change");', tctx);
  const tapAll = html => { tcalls.length = 0; [...html.matchAll(/<button\b([^>]*)>/g)].forEach(m => {
    const at = Object.fromEntries([...m[1].matchAll(/([a-z-]+)="([^"]*)"/g)].map(x => [x[1], x[2]]));
    /* dataset as a browser builds it: each data-* attribute, its name in camel case (data-ref-id is refId). */
    const dataset = Object.fromEntries(Object.entries(at).filter(([k]) => k.startsWith('data-')).map(([k, v]) => [k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()), v]));
    const el = { nodeType: 1, dataset, getAttribute: k => (k in at ? at[k] : null), closest: sel => (sel === '[data-action]' && 'data-action' in at ? el : null) };
    tctx.listeners.filter(l => l[0] === 'click').forEach(l => l[1]({ type: 'click', target: el })); }); return tcalls.slice(); };
  const tapsEdited = tapAll(edited), tapsLooked = tapAll(looked);
  /* A card's Edit and Delete name actions too (refCard(), docs/ROADMAP.md, E2), each with its own note's id: worked out
     here from the cards drawn, in the order drawn, newest first. */
  const cardTaps = html => [...html.matchAll(/data-ref-id="([^"]*)" data-action="refEdit"/g)].flatMap(m => ['refEdit ' + J([m[1]]), 'refRemove ' + J([m[1]])]);
  ok('tapped through the real Actions and the page\'s tables, with a note edited: Labs, Save, Cancel, Import, Export with nothing, then each card\'s Edit and Delete with its own note\'s id, then the pager',
     cardTaps(edited).length === 48 && cardTaps(edited)[0] === 'refEdit ["n29"]' && J(tapsEdited) === J(['goLabs', 'refSave', 'refCancel', 'refImportText', 'refExport', ...cardTaps(edited), 'refMore']), J(tapsEdited).slice(0, 220));
  ok('and with one note looked at: Labs, the hidden form\'s, then Back to study and Show all notes, with nothing, so the whole library is shown, then that note\'s Edit and Delete',
     J(tapsLooked) === J(['goLabs', 'refSave', 'refImportText', 'refExport', 'goHome', 'goRefs', 'refEdit ["n3"]', 'refRemove ["n3"]']), J(tapsLooked));
}

head('the wiring: the pager, the form, Delete, Export and the way in (docs/ROADMAP.md, E1)');
{
  /* The module's eight over an env that writes down what it is asked, in order, a state object like REFS_STATE, and
     stand-in elements that say what they were told. Every answer is worked out here. */
  const W = require('../src/app/refs.js').RefsScreen;
  const N = k => ({ id: 'n' + k, title: 'T' + k, tags: 'g' + k, body: 'b' + k, ts: k });
  const make = o => {
    o = o || {}; const log = [];
    const st = Object.assign({ editing: null, viewing: null, shown: 2, watch: null }, o.st || {});
    const notes = o.notes || [N(0), N(1), N(2), N(3), N(4)];
    const env = { state: () => st, notes: () => notes, page: () => 2, card: r => 'C' + r.id, newest: () => notes.slice().reverse(), viewed: () => o.viewed || null,
      add: (t, b, g) => log.push('add ' + J([t, b, g])), update: (id, pt) => log.push('update ' + id + ' ' + J(pt)), del: id => log.push('del ' + id), more: () => log.push('more'),
      observer: () => o.Observer, style: el => { log.push('style ' + (el && el.id)); return { overflowY: o.overflow || 'visible' }; },
      screen: () => o.screen || 'refs', show: x => log.push('show ' + x), render: () => log.push('render'), top: () => log.push('top'), toast: m => log.push('toast ' + m) };
    return { st, env, log };
  };
  const watcher = said => ({ disconnect: () => said.push('disconnect'), unobserve: el => said.push('unobserve ' + el.id), observe: el => said.push('observe ' + el.id) });
  const pagerEl = said => { const btn = { textContent: '' }, span = { textContent: '' };
    return { id: 'refPager', btn, span, insertAdjacentHTML: (where, h) => said.push('insert ' + where + ' ' + h), remove: () => said.push('remove pager'), querySelector: q => (q === 'button' ? btn : q === 'span' ? span : null) }; };
  const docWith = els => ({ getElementById: id => (id in els ? els[id] : null) });

  /* more() */
  let said = [], w = make({ st: { watch: watcher(said) } }), pg = pagerEl(said);
  W.more(docWith({ refPager: pg }), w.env);
  ok('more(): the next page of cards, newest first, added before the pager in place, and counted', J(said.slice(0, 1)) === J(['insert beforebegin Cn2Cn1']) && w.st.shown === 4, J(said) + ' · ' + w.st.shown);
  ok('more(): the pager says what is left, and its watch is asked again where the row is now', pg.btn.textContent === 'Show 1 more' && pg.span.textContent === '1 more in your library' && J(said.slice(1)) === J(['unobserve refPager', 'observe refPager']), pg.btn.textContent + ' · ' + pg.span.textContent);
  said = []; w = make({ st: { shown: 2 }, notes: [N(0), N(1), N(2), N(3), N(4), N(5), N(6)] }); pg = pagerEl(said);
  W.more(docWith({ refPager: pg }), w.env);
  ok('more() with more than a page left: the button offers one page, and the line says all that is left', pg.btn.textContent === 'Show 2 more' && pg.span.textContent === '3 more in your library', pg.btn.textContent + ' · ' + pg.span.textContent);
  said = []; w = make({ st: { shown: 4, watch: watcher(said) } }); pg = pagerEl(said);
  W.more(docWith({ refPager: pg }), w.env);
  ok('more(), the last page: the cards added, the pager gone, its watch let go', J(said) === J(['insert beforebegin Cn0', 'remove pager', 'disconnect']) && w.st.shown === 5 && w.st.watch === null, J(said));
  said = []; w = make({ st: { shown: 5 } }); pg = pagerEl(said);
  W.more(docWith({ refPager: pg }), w.env);
  ok('more() with nothing left and no watch: no card, the pager gone, nothing thrown', J(said) === J(['remove pager']) && w.st.shown === 5, J(said));
  const still = o => { const sd = []; const x = make(Object.assign({ st: { watch: watcher(sd) } }, o)); W.more(docWith(o.noPager ? {} : { refPager: pagerEl(sd) }), x.env); return sd.length === 0 && x.st.shown === 2; };
  ok('more() does nothing with no pager, off the library, or with one note looked at', still({ noPager: true }) && still({ screen: 'home' }) && still({ viewed: N(1) }));

  /* mountPager() */
  const made = [];
  function Obs(cb, opts) { this.cb = cb; this.opts = opts; this.said = []; made.push(this); }
  Obs.prototype.observe = function (el) { this.said.push('observe ' + el.id); }; Obs.prototype.disconnect = function () { this.said.push('disconnect'); };
  said = []; w = make({ Observer: Obs, overflow: 'auto', st: { watch: watcher(said) } }); const app = { id: 'app' };
  W.mountPager(docWith({ refPager: { id: 'refPager' }, app }), w.env);
  const ob = made[0] || {};
  ok('mountPager(): the old watch let go, and the pager watched, 900 px ahead, in the app\'s own scroller when it scrolls', J(said) === J(['disconnect']) && w.st.watch === ob && ob.opts && ob.opts.root === app && ob.opts.rootMargin === '0px 0px 900px 0px' && J(ob.said) === J(['observe refPager']), J([said, ob.opts && ob.opts.rootMargin, ob.said]));
  ob.cb([{ isIntersecting: false }]); const quiet = w.log.filter(x => x === 'more').length; ob.cb([{ isIntersecting: false }, { isIntersecting: true }]);
  ok('mountPager(): the next page asked for as the row comes within reach, and not before', quiet === 0 && w.log.filter(x => x === 'more').length === 1, quiet + ' then ' + w.log.filter(x => x === 'more').length);
  made.length = 0; w = make({ Observer: Obs, overflow: 'visible' }); W.mountPager(docWith({ refPager: { id: 'refPager' }, app }), w.env);
  ok('mountPager(): in the page\'s own scroll when the app does not scroll', made.length === 1 && made[0].opts.root === null, made.length && String(made[0].opts.root));
  made.length = 0; said = []; w = make({ Observer: undefined, st: { watch: watcher(said) } }); W.mountPager(docWith({ refPager: { id: 'refPager' }, app }), w.env);
  const noObs = w.st.watch === null && made.length === 0 && J(said) === J(['disconnect']);
  w = make({ Observer: Obs }); W.mountPager(docWith({ app }), w.env);
  ok('mountPager(): with no observer in the browser, or no pager, the old watch let go and nothing watched', noObs && w.st.watch === null && made.length === 0, J(said));

  /* save(), edit(), cancel() */
  const field = v => ({ value: v });
  const form = (t, g, b) => docWith({ refT: field(t), refG: field(g), refB: field(b) });
  w = make({ st: { editing: 'n1', viewing: 'n1' } }); W.save(form('  T  ', ' tag ', '  '), w.env);
  ok('save() with no body: says so, and saves, closes and draws nothing', J(w.log) === J(['toast Write something in the note body first.']) && w.st.editing === 'n1' && w.st.viewing === 'n1', J(w.log));
  w = make({ st: { editing: 'n1', viewing: 'n1' } }); W.save(form(' New T ', ' g ', ' body '), w.env);
  ok('save() of a note being edited: that note updated with the fields trimmed, the form closed, the library shown, and said so',
     J(w.log) === J(['update n1 {"title":"New T","tags":"g","body":"body"}', 'render', 'toast Saved — this note is now searchable.']) && w.st.editing === null && w.st.viewing === null, J(w.log));
  w = make({ st: { editing: 'gone' } }); W.save(form('t', 'g', 'b'), w.env);
  ok('save() of a note deleted while it was edited: what was typed kept as a new note', J(w.log.slice(0, 1)) === J(['add ["t","b","g"]']) && w.st.editing === null, J(w.log));
  w = make(); W.save(form('t', '', 'b'), w.env);
  ok('save() with nothing being edited: a new note, title, body and tags in that order', J(w.log) === J(['add ["t","b",""]', 'render', 'toast Saved — this note is now searchable.']), J(w.log));
  const fT = field('x'), fG = field('x'), fB = field('x'); let atRender = null;
  w = make({ notes: [N(0), { id: 'bare', ts: 9 }] }); w.env.render = () => { w.log.push('render'); atRender = fT.value; };
  W.edit(docWith({ refT: fT, refG: fG, refB: fB }), 'n0', w.env);
  ok('edit(): the form opened for that note, drawn, then filled with its title, tags and body, and the page put at its top',
     w.st.editing === 'n0' && J(w.log) === J(['render', 'top']) && atRender === 'x' && fT.value === 'T0' && fG.value === 'g0' && fB.value === 'b0', J([w.log, fT.value, fG.value, fB.value]));
  W.edit(docWith({ refT: fT, refG: fG, refB: fB }), 'bare', w.env);
  ok('edit() of a note with no title, tags or body fills the form with nothing for each', fT.value === '' && fG.value === '' && fB.value === '', J([fT.value, fG.value, fB.value]));
  w = make(); W.edit(docWith({}), 'nope', w.env);
  ok('edit() of a note that is not there does nothing', w.log.length === 0 && w.st.editing === null, J(w.log));
  w = make({ st: { editing: 'n2' } }); W.cancel(w.env);
  ok('cancel(): the form closed and drawn again', w.st.editing === null && J(w.log) === J(['render']), J(w.log));

  /* remove(), which asks with the page's confirm(), stood in for here */
  const realConfirm = global.confirm;
  const asking = (answer, f) => { const asked = []; global.confirm = m => { asked.push(m); return answer; }; try { f(); } finally { global.confirm = realConfirm; } return asked; };
  w = make({ st: { editing: 'n3' } }); let asked = asking(true, () => W.remove('n3', w.env));
  ok('remove(): asks, then deletes that note, closes its form if it was open, and draws again', J(asked) === J(['Delete this reference note?']) && J(w.log) === J(['del n3', 'render']) && w.st.editing === null, J([asked, w.log]));
  w = make({ st: { editing: 'n1' } }); asking(true, () => W.remove('n3', w.env));
  ok('remove() of another note leaves the form being edited open', w.st.editing === 'n1' && J(w.log) === J(['del n3', 'render']), J(w.log));
  w = make({ st: { editing: 'n3' } }); asked = asking(false, () => W.remove('n3', w.env));
  ok('remove() told no deletes, closes and draws nothing', asked.length === 1 && w.log.length === 0 && w.st.editing === 'n3', J(w.log));

  /* exportNotes(), over a Blob, URL and timer stood in for */
  const real = { Blob: global.Blob, URL: global.URL, setTimeout: global.setTimeout }, out = [];
  global.Blob = function (parts, opts) { this.text = parts.join(''); this.type = opts.type; out.push('blob ' + this.type); };
  global.URL = { createObjectURL: b => { out.push('url of ' + b.text.length + ' chars'); return 'blob:1'; }, revokeObjectURL: u => out.push('revoke ' + u) };
  const timers = []; global.setTimeout = (f, ms) => { timers.push([f, ms]); return 1; };
  let link = null;
  try { w = make({ notes: [N(0)] }); W.exportNotes({ createElement: tag => (link = { tag, click: () => out.push('click ' + link.download + ' ' + link.href) }) }, w.env); timers.forEach(t => t[0]()); }
  finally { global.Blob = real.Blob; global.URL = real.URL; global.setTimeout = real.setTimeout; }
  const want = JSON.stringify([N(0)], null, 1);
  ok('exportNotes(): every note as JSON, a link that downloads it by its file name, clicked, and its address let go four seconds on',
     link && link.tag === 'a' && J(out) === J(['blob application/json', 'url of ' + want.length + ' chars', 'click accsap12-reference-notes.json blob:1', 'revoke blob:1']) && J(timers.map(t => t[1])) === J([4000]), J(out));

  /* go() */
  w = make({ st: { editing: 'n1', viewing: 'n2', shown: 9 } }); W.go('n4', w.env);
  ok('go() with a note\'s id: that note on its own, no form open, the pager from its first page, drawn and at its top', w.st.viewing === 'n4' && w.st.editing === null && w.st.shown === 2 && J(w.log) === J(['show refs', 'render', 'top']), J(w.log));
  w = make({ st: { viewing: 'n2' } }); W.go(undefined, w.env); const a1 = w.st.viewing; W.go({ type: 'click' }, w.env);
  ok('go() with no id, or with what is not one: the whole library', a1 === null && w.st.viewing === null, J([a1, w.st.viewing]));

  /* What the eight ask of the env. */
  const names = new Set(); made.length = 0;
  const sp = make({ Observer: Obs, st: { watch: watcher([]) } }), spy = new Proxy(sp.env, { get: (t, k) => { names.add(String(k)); return t[k]; } });
  const rb = { Blob: global.Blob, URL: global.URL, setTimeout: global.setTimeout };
  global.Blob = function () {}; global.URL = { createObjectURL: () => 'u', revokeObjectURL() {} }; global.setTimeout = () => 1; global.confirm = () => true;
  try {
    W.more(docWith({ refPager: pagerEl([]) }), spy); W.mountPager(docWith({ refPager: { id: 'refPager' }, app }), spy); made[0].cb([{ isIntersecting: true }]);
    W.save(form('t', 'g', 'b'), spy); sp.st.editing = 'n0'; W.save(form('t', 'g', 'b'), spy); W.save(form('t', 'g', ''), spy);
    W.edit(docWith({ refT: field(''), refG: field(''), refB: field('') }), 'n1', spy); W.cancel(spy); W.remove('n1', spy);
    W.exportNotes({ createElement: () => ({ click() {} }) }, spy); W.go('n1', spy);
  } finally { global.Blob = rb.Blob; global.URL = rb.URL; global.setTimeout = rb.setTimeout; global.confirm = realConfirm; }
  const NAMES = ['add', 'card', 'del', 'more', 'newest', 'notes', 'observer', 'page', 'render', 'screen', 'show', 'state', 'style', 'toast', 'top', 'update', 'viewed'];
  /* The way in before the markup has come (src/app/refsview.js, its own file in the split build). */
  { const { screenHtml } = W; let come = () => {}; const t = make({}); t.env.view = () => { t.log.push('ask'); return { then: f => { come = f; } }; };
    try { W.screenHtml = undefined; W.go('n1', t.env); const waited = J(t.log); W.screenHtml = screenHtml; come(true);
      ok('go() before the markup is here asks for it, and shows the library only when it has come', waited === J(['ask']) && J(t.log) === J(['ask', 'show refs', 'render', 'top']) && t.st.viewing === 'n1', waited + ' ' + J(t.log));
      W.screenHtml = undefined; t.log.length = 0; W.go('n1', t.env); come(false);
      ok('and where it cannot be had, says the notes are safe and stays where it was', t.log.length === 2 && /^toast Notes did not load\. They are safe/.test(t.log[1]), J(t.log));
    } finally { W.screenHtml = screenHtml; }
    const core = { console }; core.window = core; require('vm').runInNewContext(require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'app', 'refs.js'), 'utf8'), core);
    ok('a note is written, changed and deleted by the first download, not by the file that comes later', ['addNote', 'updateNote', 'deleteNote', 'save', 'adopt', 'rateRecall'].every(n => typeof core.RefsScreen[n] === 'function') && !core.RefsScreen.screenHtml); }
  ok('the eight ask the env for those seventeen names and no other', J([...names].sort()) === J(NAMES), J([...names].sort()));

  /* The page: eight one-line names over one env, its state lent through REFS_STATE, the bodies gone. */
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw), count = t => page.split(t).length - 1, SLOT = '@@SLOT[src:src/app/refs.js]@@';
  const LINES = ['function refMore(){ RefsScreen.more(document,REFS_ENV); }', 'function mountRefPager(){ RefsScreen.mountPager(document,REFS_ENV); }', 'function refSave(){ RefsScreen.save(document,REFS_ENV); }',
    'function refEdit(id){ RefsScreen.edit(document,id,REFS_ENV); }', 'function refCancel(){ RefsScreen.cancel(REFS_ENV); }', 'function refRemove(id){ RefsScreen.remove(id,REFS_ENV); }',
    'function refExport(){ RefsScreen.exportNotes(document,REFS_ENV); }', 'function goRefs(id){ RefsScreen.go(id,REFS_ENV); }'];
  ok('the page keeps the eight names, each one line that hands the module the page\'s env, below the module\'s slot', LINES.every(l => count(l) === 1 && page.indexOf(l) > page.indexOf(SLOT)), LINES.map(l => count(l)).join(' '));
  const ENV = (page.match(/const REFS_ENV=\{[\s\S]*?\};/) || [''])[0];
  const LENDS = ['state:()=>REFS_STATE', 'view:()=>Lazy.pages()', 'notes:()=>REF', 'page:()=>REF_PAGE', 'card:r=>refCard(r)', 'newest:()=>refsNewestFirst()', 'viewed:()=>refViewed()', 'add:(t,b,g)=>refAdd(t,b,g)',
    'update:(id,p)=>refUpdate(id,p)', 'del:id=>refDelete(id)', 'more:()=>refMore()', 'observer:()=>window.IntersectionObserver', 'style:el=>getComputedStyle(el)', 'screen:()=>S.screen',
    'show:s=>{ S.screen=s; }', 'render:()=>render()', 'top:()=>toTop()', 'toast:m=>toast(m)'];
  const lent = ENV.replace(/^const REFS_ENV=\{|\};$/g, '').replace(/\s*\n\s*/g, '');
  ok('the env lends the seventeen names the module asks for, and the way its markup is loaded, each the page\'s own, asked when used', count('const REFS_ENV={') === 1 && LENDS.every(l => ENV.includes(l)) && lent.length === LENDS.join(',').length, lent.slice(0, 200));
  /* REFS_STATE, run over the page's own four declarations: what it reads and writes is the page's variables. */
  const STATE = (page.match(/const REFS_STATE=\{[\s\S]*?\};/) || [''])[0];
  const sctx = {}; vm.createContext(sctx);
  const sres = (() => { try { return vm.runInContext('const REF_PAGE=24;\n' + raw.slice(page.indexOf('let refEditing=null, refViewing=null;'), page.indexOf('\n', page.indexOf('let refEditing=null, refViewing=null;'))) + '\n'
    + raw.slice(page.indexOf('let refShown=REF_PAGE'), page.indexOf('\n', page.indexOf('let refShown=REF_PAGE'))) + '\n' + STATE
    + '\nconst before=[REFS_STATE.editing,REFS_STATE.viewing,REFS_STATE.shown,REFS_STATE.watch]; REFS_STATE.editing="e"; REFS_STATE.viewing="v"; REFS_STATE.shown=7; REFS_STATE.watch="w";'
    + '\nJSON.stringify([before,[refEditing,refViewing,refShown,refPageWatch]])', sctx); } catch (err) { return 'THREW ' + err.message; } })();
  ok('REFS_STATE reads the page\'s refEditing, refViewing, refShown and refPageWatch, and writes them', sres === J([[null, null, 24, null], ['e', 'v', 7, 'w']]), sres);
  const GONE = ["pager.insertAdjacentHTML('beforebegin'", "refPageWatch=new IntersectionObserver", "const t=document.getElementById('refT')", "document.getElementById('refB').value=r.body", 'refDelete(id); if(refEditing===id)', 'accsap12-reference-notes.json', "S.screen='refs'", 'Delete this reference note?'];
  ok('and the bodies, and the dialog, are no longer the page\'s', GONE.every(t => count(t) === 0), GONE.map(t => t.slice(0, 24) + ':' + count(t)).join(' '));
}

head('one note\'s card');
{
  /* The real Markdown and the real escaper, as the page hands them; the icon a stand-in that says its name. */
  const MD = require('../src/core/markdown.js').Markdown, esc = require('../src/core/textkit.js').TextKit.esc;
  const kit = { md: t => MD.render(t, esc), e: esc, icon: (n, c) => '[icon ' + n + (c ? ' ' + c : '') + ']' };
  const card = r => { try { return M.cardHtml(r, kit); } catch (err) { return 'THREW ' + err.message; } };
  const evil = card({ id: 'n"1<', title: 'Mitral <b>stenosis</b>', source: 'Ch 3 <i>x</i>', tags: 'a,<b>,c', body: 'Text.' });
  ok('the title, the id on Edit and Delete, the source and the tags are escaped', evil.includes('<h2 class="ref-title">Mitral &lt;b&gt;stenosis&lt;/b&gt;</h2>')
     && (evil.match(/data-ref-id="n&quot;1&lt;"/g) || []).length === 2 && evil.includes('[icon folder icon-sm] Ch 3 &lt;i&gt;x&lt;/i&gt;') && evil.includes('<span>&lt;b&gt;</span>')
     && !/<b>|<i>/.test(evil), evil.slice(0, 120));
  ok('Edit and Delete name their actions', /data-action="refEdit">Edit</.test(evil) && /data-action="refRemove">Delete</.test(evil) && !/\son[a-z]+=/.test(evil));
  const bare = card({ id: 'n2', body: 'Text.' });
  ok('a note with no title is an untitled note, and no source or tags draw nothing', bare.includes('<h2 class="ref-title">Untitled note</h2>') && !bare.includes('ref-src') && !bare.includes('ref-tags'));
  const tags = Array.from({ length: 11 }, (_, i) => 't' + i).join(', ');
  const many = card({ id: 'n3', tags, body: '' });
  ok('the first eight tags are shown, and the rest are counted, named in its title', (many.match(/<span>t\d+<\/span>/g) || []).length === 8
     && many.includes('<span class="ref-more" title="t8, t9, t10">+3 more</span>'), (many.match(/ref-tags">.*<\/div>/) || [''])[0].slice(0, 160));
  const eight = card({ id: 'n4', tags: 'a,b,c,d,e,f,g,h', body: '' });
  ok('eight tags are all shown, with no count', (eight.match(/<span>[a-h]<\/span>/g) || []).length === 8 && !eight.includes('ref-more'));
  const sparse = (card({ id: 'n5', tags: 'a,, ,b', body: '' }).match(/<div class="ref-tags">(.*?)<\/div>/) || ['', ''])[1];
  ok('empty tags between commas are passed over: two tags, and no empty one', sparse === '<span>a</span><span>b</span>', sparse);
  const excerpt = card({ id: 'n6', body: '#### Starts deep\n\nx\n\n### A section\n\ny\n\n#### Inside it' });
  ok('a #### before any ### is an h3, a ### stays h3, and a #### after it is an h4', /<h3>Starts deep<\/h3>[\s\S]*<h3>A section<\/h3>[\s\S]*<h4>Inside it<\/h4>/.test(excerpt) && !/<h4>Starts deep/.test(excerpt),
     (excerpt.match(/<h[34]>[^<]*<\/h[34]>/g) || []).join(' '));
  ok('the body is a group a screen reader names, and can be focused', /<div class="ref-body" tabindex="0" role="group" aria-label="Note content">/.test(bare));
  const r = { id: 'n7', title: 'T', tags: 'a', body: '#### x' }, before = J(r); card(r);
  ok('the note given is not changed', J(r) === before);
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const LINE = 'function refCard(r){ return RefsScreen.cardHtml(r,{md,e,icon}); }';
  ok('the page\'s refCard() is one line handing over its markdown, escaper and icons, and the card is no longer the page\'s',
     page.split(LINE).length === 2 && page.split('function refCard(').length === 2 && !page.includes('class="ref-card"') && !page.includes('hasSection'), String(page.split(LINE).length - 1));
}

head('what the library reads, moved from the page');
{
  const notes = [{ id: 'a', ts: 20 }, { id: 'b', ts: 30 }, { id: 'c', ts: 10 }];
  const before = J(notes);
  const sorted = run(() => J(M.newestFirst(notes).map(r => r.id)));
  ok('the notes newest first, by when each was written', sorted === '["b","a","c"]', sorted);
  const out = (() => { try { return M.newestFirst(notes); } catch (_) { return null; } })();
  ok('as a list of its own: the page\'s notes keep their order', out !== notes && J(notes) === before, J(notes.map(r => r.id)));
  const seen = ['b', 'gone', null, '', undefined].map(id => run(() => J(M.viewed(notes, id)))).join(' ');
  ok('the note looked at is the note with that id, the very note', (() => { try { return M.viewed(notes, 'b') === notes[1]; } catch (_) { return false; } })());
  ok('and a note deleted while looked at, or none looked at, is no view', seen === J(notes[1]) + ' null null null null', seen);
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'), page = blankComments(raw), n = t => page.split(t).length - 1;
  const LINES = ['const refsNewestFirst=()=>RefsScreen.newestFirst(REF);', 'const refViewed=()=>RefsScreen.viewed(REF,refViewing);'];
  ok('the page keeps both names, each one line handing over REF and refViewing, defined once',
     LINES.every(l => n(l) === 1) && n('const refsNewestFirst=') === 1 && n('const refViewed=') === 1, LINES.map(n).join(' '));
  ok('and no copy of either rule', n('.sort((a,b)=>b.ts-a.ts)') === 0 && n('r.id===refViewing') === 0, [n('.sort((a,b)=>b.ts-a.ts)'), n('r.id===refViewing')].join(' '));
}

head('the notes written: added, changed, deleted, taken from another window, and a recall rated (E1 part 7n)');
{
  const W = require('../src/app/refs.js').RefsScreen;
  /* A stub REF_STORE_ENV: REF a plain field the setter replaces, the page's names recording arrows, NoteReviews and FSRS
     enough to rate. */
  const mk = (notes, o = {}) => {
    const calls = [];
    const env = { REF: notes, REF_KEY: 'k.ref', reloadingForRestore: !!o.reloading,
      RefStore: { whole: () => o.whole !== false, get: () => o.stored, catchUp: () => { calls.push(['catchUp']); if (o.other) env.REF = o.other; } },
      Store: { isRestoring: () => !!o.restoring }, NoteRecall: { keys: html => [...html.matchAll(/\[(\w+)\]/g)].map(m => m[1]) },
      NoteReviews: { valid: v => v === undefined || (v && typeof v === 'object'), rate: (prev, key, grade, day, F) => (o.noRate ? null : Object.assign({}, prev, { [key]: { due: day + '+' + grade, F } })) },
      FSRS: 'fsrs', RefAssets: o.assets, saveJSON: (k, v) => { calls.push(['save', k, v.length]); return o.saveFails ? false : true; },
      invalidateIndex: () => calls.push(['invalidate']), md: t => '<p>' + t + '</p>', todayISO: () => '2026-12-09',
      showShared: w => calls.push(['show', w]) };
    return { env, calls };
  };
  const a = mk([]);
  const r = W.addNote('T', 'B', 'g', undefined, a.env);
  ok('add: a note stamped with an id and the time, blanks for what is missing, pushed, saved under REF_KEY and the index thrown away, in that order',
     a.env.REF.length === 1 && a.env.REF[0] === r && /^r[0-9a-z]{9,}$/.test(r.id) && r.title === 'T' && r.source === '' && typeof r.ts === 'number' &&
     J(a.calls) === J([['save', 'k.ref', 1], ['invalidate']]), J(r) + ' ' + J(a.calls));
  /* One tick and the same random draw every time, so the check is decided by the id's own rule, not by chance: with the
     clock and Math.random() held still, forty notes still need forty ids. */
  const ids = (() => { const now = Date.now, rnd = Math.random; Date.now = () => 1765700000000; Math.random = () => 0.5;
    try { return new Set(Array.from({ length: 40 }, () => W.addNote('', '', '', '', mk([]).env).id)); } finally { Date.now = now; Math.random = rnd; } })();
  ok('and forty added in one tick have forty ids', ids.size === 40, String(ids.size));
  const b = mk([{ id: 'x', body: 'a [k1] [k2]', recallSchedule: { k1: 1, k2: 2 } }]);
  W.updateNote('x', { body: 'a [k2]', title: 'new' }, b.env);
  ok('update: the patch applied, the recall schedule keeps only the keys the new body still has, saved and re-indexed',
     J(b.env.REF[0]) === J({ id: 'x', body: 'a [k2]', recallSchedule: { k2: 2 }, title: 'new' }) && J(b.calls) === J([['save', 'k.ref', 1], ['invalidate']]), J(b.env.REF[0]));
  const b2 = mk([{ id: 'x', body: 'a' }]);
  W.updateNote('nope', { body: 'z' }, b2.env);
  ok('and a note that is not there: nothing changed, saved or thrown away', b2.calls.length === 0 && b2.env.REF[0].body === 'a');
  const swept = [], notes = [{ id: 'x', body: 'one' }, { id: 'y', body: 'two' }];
  const c = mk(notes, { assets: { sweep: (bodies, opts) => swept.push([bodies, opts]) } });
  W.deleteNote('x', c.env);
  ok('delete: REF replaced through the setter by the notes left, saved, re-indexed, and the figures swept against what is left, authoritatively',
     c.env.REF !== notes && J(c.env.REF) === J([{ id: 'y', body: 'two' }]) && J(c.calls) === J([['save', 'k.ref', 1], ['invalidate']]) && J(swept) === J([[['two'], { authoritative: true }]]), J(swept));
  const c2 = mk([{ id: 'x', body: 'one' }], { assets: { sweep: () => { throw new Error('db'); } } }), c3 = mk([{ id: 'x', body: 'one' }]);
  ok('and a sweep that throws, or no figure store at all, throws nothing out of the delete', (() => { try { W.deleteNote('x', c2.env); W.deleteNote('x', c3.env); return c2.env.REF.length === 0 && c3.env.REF.length === 0; } catch (_) { return false; } })());
  const c4 = mk([{ id: 'x', body: 'one' }, { id: 'y', body: 'two' }], { whole: false, assets: { sweep: () => c4.calls.push(['sweep']) } });
  W.deleteNote('x', c4.env);
  ok('and while the notes are not known to be all there are, the note goes and no figure is looked at', c4.env.REF.length === 1 && J(c4.calls) === J([['save', 'k.ref', 1], ['invalidate']]), J(c4.calls));
  const now = [{ id: 'n', body: 'b' }], d = mk([{ id: 'old', body: '' }], { stored: now });
  W.adopt(d.env);
  ok('adopt: REF is what the notes\' store holds now, the index is thrown away, and it is drawn where it shows', d.env.REF === now && J(d.calls) === J([['invalidate'], ['show', 'refs']]), J(d.calls));

  const rate = o => {
    const m = mk(o.notes || [{ id: 'n1', body: 'x [k1]' }], o); const el = { closest: () => ({ dataset: { noteId: o.id || 'n1' } }) };
    let due; try { due = W.rateRecall(el, o.key || 'k1', 3, m.env); } catch (err) { due = 'THREW ' + err.message; }
    return { due, m }; };
  {
    const e1 = rate({});
    ok('rate: the due day the module gives, the schedule kept on the note and saved', e1.due === '2026-12-09+3' && e1.m.env.REF[0].recallSchedule.k1.F === 'fsrs' && J(e1.m.calls) === J([['catchUp'], ['save', 'k.ref', 1]]), J([e1.due, e1.m.calls]));
    const e2 = rate({ saveFails: true, notes: [{ id: 'n1', body: 'x [k1]', recallSchedule: { k0: 1 } }] });
    const e3 = rate({ saveFails: true });
    ok('a save that fails gives null and puts back the schedule there was, or none', e2.due === null && J(e2.m.env.REF[0].recallSchedule) === J({ k0: 1 }) && e3.due === null && !('recallSchedule' in e3.m.env.REF[0]), J([e2.m.env.REF[0], e3.m.env.REF[0]]));
    const none = [rate({ reloading: true }), rate({ restoring: true }), rate({ id: 'gone' }), rate({ key: 'k9' }), rate({ noRate: true })];
    ok('null, nothing saved, with a restore reloading or under way, the note gone, a key the note no longer has, or nothing rated', none.every(x => x.due === null && !x.m.calls.some(c => c[0] === 'save')), J(none.map(x => [x.due, x.m.calls])));
    const e4 = rate({ other: [{ id: 'n1', body: 'y [k1]' }] });
    ok('what another window has saved since is taken first, and the note as it is then is rated', e4.due === '2026-12-09+3' && e4.m.env.REF[0].body === 'y [k1]' && !!e4.m.env.REF[0].recallSchedule &&
       J(e4.m.calls.map(c => c[0])) === J(['catchUp', 'save']), J(e4.m.calls));
  }

  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const n = t => page.split(t).length - 1;
  const LINES = ['function refAdd(title,body,tags,source){ return RefsScreen.addNote(title,body,tags,source,REF_STORE_ENV); }',
    'function refUpdate(id,patch){ return RefsScreen.updateNote(id,patch,REF_STORE_ENV); }', 'function refDelete(id){ return RefsScreen.deleteNote(id,REF_STORE_ENV); }',
    'function adoptRefs(){ return RefsScreen.adopt(REF_STORE_ENV); }', 'function rateNoteRecall(el,key,grade){ return RefsScreen.rateRecall(el,key,grade,REF_STORE_ENV); }'];
  ok('the page keeps refAdd, refUpdate, refDelete, adoptRefs and rateNoteRecall as one line each over REF_STORE_ENV', LINES.every(l => n(l) === 1), LINES.map(n).join(' '));
  const envText = (page.match(/const REF_STORE_ENV=\{[\s\S]*?\};/) || [''])[0];
  const asked = [...new Set([...fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'refs.js'), 'utf8').slice(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'refs.js'), 'utf8').indexOf('function addNote(')).matchAll(/\benv\.(\w+)/g)].map(m => m[1]))];
  const lacks = asked.filter(k => !new RegExp('(?:get |set |[{,]\\s*)' + k + '\\b').test(envText));
  ok('REF_STORE_ENV gives every name the five ask of it, REF by getter and setter, and stands below the module\'s slot',
     asked.length >= 13 && lacks.length === 0 && envText.includes('get REF(){ return REF; },set REF(v){ REF=v; }') && page.indexOf('const REF_STORE_ENV=') > page.indexOf('@@SLOT[src:src/app/refs.js]@@'),
     lacks.join(' ') || asked.length + ' names');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
