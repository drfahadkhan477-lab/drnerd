#!/usr/bin/env node
/*
 * What a guest is given — src/app/guest.js, and the pearls the build picks for one, scripts/guest-pearls.js.
 *
 *   node tests/verify-guest-pure.js
 *
 * Pure Node: the module is run over a stand-in document whose cookie is the role, and the shell's text is read for the
 * places that ask it. The markup it trims needs a real parser, and what a guest can reach by tapping is tests/verify-guest.js's,
 * in a browser. What the Worker refuses is tests/verify-worker.js's.
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { blankComments } = require('./_source.js');
const { guestPearls } = require('../scripts/guest-pearls.js');
const { Pearl } = require('../src/core/pearl.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => { cond ? passed++ : failed++; console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : '')); };
const head = t => console.log('\n── ' + t + ' ──');
const J = JSON.stringify;

function page(cookie) {
  const set = names => { const s = new Set(names); return { add: (...a) => a.forEach(x => s.add(x)), remove: (...a) => a.forEach(x => s.delete(x)), contains: x => s.has(x),
    toggle: (x, on) => (on ? s.add(x) : s.delete(x)), list: () => [...s].sort().join(' ') }; };
  const els = { shell: { classList: set(['ai-open', 'ai-full']) }, aiFab: { style: { display: 'none' } } };
  const doc = { cookie, body: { classList: set([]) }, getElementById: id => els[id] || null };
  const c = { document: doc, console }; c.window = c; vm.createContext(c);
  vm.runInContext(read('src/app/guest.js'), c);
  return { G: c.Guest, doc, els, c };
}

head('who is a guest');
{
  const on = c => page(c).G.on;
  ok('a page the Worker called a guest\'s', on('systole_role=guest') && on('a=b; systole_role=guest') && on('systole_role=guest; a=b'));
  ok('and nobody else\'s: the owner, no cookie, another cookie, a word that only begins like it',
     ![ 'systole_role=owner', '', 'x_systole_role=guest', 'systole_role=guestbook', 'other=systole_role=guest' ].some(on));
}

head('for everyone else nothing changes');
for (const cookie of ['', 'systole_role=owner']) {
  const { G, doc, els } = page(cookie), S = { screen: 'echo', answered: false }, table = { goEcho() {} }, chips = [['a', 'b']];
  G.hold(S, doc);
  ok(`with ${cookie || 'no role'}, every screen, button and prompt is as the page made it`, S.screen === 'echo' && doc.body.classList.list() === '' && els.shell.classList.contains('ai-open') &&
     (G.cut(table), typeof table.goEcho === 'function') && G.trim('<b data-action="goEcho">') === '<b data-action="goEcho">' && G.chips(chips) === chips && G.mayAsk(S) === true);
}

head('the screens a guest has');
{
  const screens = [...new Set([...blankComments(read('src/app/page.js')).matchAll(/env\.S\(\)\.screen==='([a-z]+)'\?/g)].map(m => m[1]))].filter(s => s !== 'guest');
  ok('every screen the app draws was found (precondition)', screens.length >= 15, screens.join(' '));
  const { G, doc } = page('systole_role=guest');
  const lands = s => { const S = { screen: s, mode: 'all' }; G.hold(S, doc); return S.screen; };
  const kept = screens.filter(s => lands(s) === s), moved = screens.filter(s => lands(s) !== s);
  ok('only the quiz and its results are kept', J(kept.sort()) === J(['quiz', 'results']), kept.join(' '));
  ok('and every other becomes the guest\'s own', moved.every(s => lands(s) === 'guest') && lands('guest') === 'guest' && lands('a-screen-to-come') === 'guest');
  const due = { screen: 'quiz', mode: 'due' }; G.hold(due, doc);
  ok('a review of what is due, which ends in the ratings, is not a guest\'s quiz', due.screen === 'guest');
}

head('Apex, on an answered question alone');
{
  const { G, doc, els } = page('systole_role=guest');
  const at = (screen, answered) => G.mayAsk({ screen, answered });
  ok('asked once the question is answered, and not before, nor from another screen', at('quiz', true) && !at('quiz', false) && !at('results', true) && !at('guest', false));
  G.hold({ screen: 'quiz', answered: true }, doc);
  ok('its button and its panel stay where it may be asked', doc.body.classList.list() === 'guest guest-ask' && els.shell.classList.contains('ai-open'));
  G.hold({ screen: 'quiz', answered: false }, doc);
  ok('and at the next question the panel is put away and the button is offered again after the answer', doc.body.classList.list() === 'guest' && !els.shell.classList.contains('ai-open') && !els.shell.classList.contains('ai-full') && els.aiFab.style.display === 'flex');
  const shell = read('app/systole.html'), names = [...shell.slice(shell.indexOf('const CHIPS=['), shell.indexOf('];', shell.indexOf('const CHIPS=['))).matchAll(/^\s*\['([^']+)'/gm)].map(m => m[1]);
  ok('the page\'s prompts were found, and each a guest keeps is one of them (precondition)', names.length > 8 && G.PROMPTS.every(p => names.includes(p)), names.join(', '));
  const cut = G.chips(names.map(n => [n, 'p:' + n])), shown = cut.filter(c => !c[2] || c[2]({})).map(c => c[0]);
  ok('the prompts that read the record, build a quiz or save a note are hidden, and every prompt keeps its place', J(shown) === J(names.filter(n => G.PROMPTS.includes(n))) && cut.every((c, i) => c[1] === 'p:' + names[i]), shown.join(', '));
}

head('the buttons that work');
{
  const { G } = page('systole_role=guest'), shell = blankComments(read('app/systole.html'));
  const at = shell.indexOf('const ACTIONS={'), names = [...shell.slice(at, shell.indexOf('Actions.install(document,', at)).matchAll(/^ {2}([A-Za-z]+):/gm)].map(m => m[1]);
  const mine = (table => { G.cut(table); return Object.keys(table); })(Object.fromEntries(names.map(n => [n, () => n])));
  ok('the page\'s table was read, and holds every action a guest is given (precondition)', names.length > 100 && G.ALLOWED.every(n => names.includes(n)), names.length + ' actions; missing: ' + G.ALLOWED.filter(n => !names.includes(n)).join(' '));
  ok('a guest\'s table holds those alone', J(mine.sort()) === J([...G.ALLOWED].sort()));
  const never = ['goEcho', 'goLab', 'goPractice', 'goSessions', 'startMock', 'startDue', 'startDueTop', 'rateReview', 'startHearts', 'openHeart', 'goRefs', 'refExport', 'goNoteSearch', 'goBook', 'goMemory', 'goStats', 'exportMarkup',
    'openSettings', 'openSearch', 'pearlNext', 'pearlOpen', 'startVoice', 'offlineButton', 'askApexMisses', 'apexLocalAction', 'gnavGo', 'homeOpen', 'openHomeApex'];
  ok('none of Echo Studio, Sessions, the Labs, the notes, the review queue, search or Settings is in it', never.every(n => names.includes(n)) && !never.some(n => mine.includes(n)), never.filter(n => mine.includes(n) || !names.includes(n)).join(' '));
}

head('the pearl of the day');
{
  const { G } = page('systole_role=guest'), list = [{ text: 'a' }, { text: 'b' }, { text: 'c' }];
  const days = ['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'].map(d => G.pearlOf(list, d).text).join('');
  ok('one for a day, the next day the next, and round again', new Set(days.slice(0, 3)).size === 3 && days[3] === days[0], days);
  ok('the same all day, and across a year\'s end', G.pearlOf(list, '2027-01-01') === G.pearlOf(list, '2027-01-01') && G.pearlOf(list, '2026-12-31') !== G.pearlOf(list, '2027-01-01'));
  ok('none where there are none, and a day it cannot read is no error', G.pearlOf([], '2027-01-01') === null && G.pearlOf(null, '') === null && G.pearlOf(list, 'soon') === list[0]);

  const say = (c, n) => `**Invented agent ${c}${n}** should be started at ${n + 1}.5 mg twice daily, whereas invented agent ${c}Z should be avoided below an invented ejection fraction of ${20 + n}%, because the invented pressure falls further.`;
  const notes = []; for (const c of ['Alpha', 'Beta', 'Gamma']) for (let n = 0; n < 20; n++) notes.push({ id: c + n, title: `${c} — part ${n}`, body: `## Private heading ${c}${n}\n\nPrivate opening words of the note.\n\n${say(c, n)}`, tags: 'secret-tag', source: 'Secret source p. ' + n });
  ok('the invented notes hold more pearls than a guest is given (precondition)', Pearl.harvest(notes).length === 60, String(Pearl.harvest(notes).length));
  const few = guestPearls(notes), text = J(few);
  ok('a guest is given thirty, from every chapter alike', few.length === 30 && ['Alpha', 'Beta', 'Gamma'].every(c => few.filter(p => p.text.includes('agent ' + c)).length === 10));
  ok('each the passage and what it is about, and nothing else of the note', few.every(p => J(Object.keys(p)) === J(['concept', 'text'])) && !/Private opening|secret-tag|Secret source/.test(text));
  ok('the same notes make the same list, in whatever order they come', J(guestPearls([...notes].reverse())) === text);
  ok('no notes, no pearls', J([guestPearls([]), guestPearls(null)]) === '[[],[]]');
}

head('the guest\'s own screen');
{
  const { G, c } = page('systole_role=guest');
  const q = (id, ch) => ({ id, ch }), POOL = [q('a1', 'Alpha'), q('a2', 'Alpha'), q('b1', 'B<eta>')];
  const kit = over => ({ S: () => ({ practice: { a1: { n: 1 } }, missed: new Set(['a1']) }), POOL, CHAPTERS: ['Alpha', 'B<eta>'], CH_COLORS: {}, chIcon: () => '', chInk: x => x,
    e: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), icon: n => `[${n}]`, todayISO: () => '2027-01-01', flaggedQs: () => [], themeIsDark: () => false, ...over });
  const html = G.screenHtml(kit());
  ok('how many questions there are and how many are answered, in all and by chapter', /3 questions, 1 answered/.test(html) && /1 of 2 answered/.test(html) && /0 of 1 answered/.test(html));
  ok('every button on it is one that works for a guest', [...html.matchAll(/data-action="([^"]*)"/g)].length >= 4 && [...html.matchAll(/data-action="([^"]*)"/g)].every(m => G.ALLOWED.includes(m[1])));
  ok('the missed are offered, the flagged only where there are some', /Missed \(1\)/.test(html) && !/Flagged/.test(html) && /Flagged \(4\)/.test(G.screenHtml(kit({ flaggedQs: () => [1, 2, 3, 4] }))));
  ok('a chapter\'s name is escaped', html.includes('data-ch="B&lt;eta&gt;"') && !html.includes('B<eta>'));
  ok('with no pearl there is no empty card', !/guest-pearl/.test(html));
  c.fetch = async url => ({ ok: true, json: async () => (url === 'x' ? [{ concept: 'C<1>', text: 'T & U' }, { text: 7 }, null] : []) });
  let times = 0;
  G.loadPearls('x', () => { times++; }).then(() => {
    const now = G.screenHtml(kit());
    ok('one that arrives is drawn, escaped, and what is not a pearl is dropped', times === 1 && /Pearl of the day: C&lt;1&gt;<\/h2><p>T &amp; U<\/p>/.test(now));
    c.fetch = async () => { throw new Error('offline'); };
    return G.loadPearls('x', () => { times++; });
  }).then(() => {
    ok('and a list that does not arrive draws nothing and throws nothing', times === 1);
    head('where the page asks');
    const shell = read('app/systole.html'), has = s => shell.split(s).length === 2;
    ok('the buttons go through it, and the page draws its screen', has('Actions.install(document,ACTIONS);\nGuest.cut(ACTIONS);') && has('function buildGuest(){ return Guest.screenHtml(GUEST_ENV); }'));
    ok('the module is in the page once, above both', has('@@SLOT[src:src/app/guest.js]@@') && shell.indexOf('@@SLOT[src:src/app/guest.js]@@') < shell.search(/\bGuest\./));
    /* The modules that ask it, each run with the guest's page beside it and then without. */
    const beside = (file, cookie) => { const w = page(cookie); vm.runInContext(read(file), w.c); return w; };
    const drawn = cookie => { const w = beside('src/app/page.js', cookie), S = { screen: 'echo', mode: 'all' }; w.G.trim = h => 'cut:' + h;
      w.c.Page.render({ doc: () => w.doc, win: () => ({}), state: () => S, lastScreen: null, renderNow() {}, showCrashScreen(e) { throw e; } });
      return S.screen + ' ' + w.c.Page.buildScreen({ S: () => S, buildGuest: () => 'theirs', buildEchoScreen: () => 'echo' }); };
    ok('a draw comes to the guest\'s screen, cut; the owner\'s is untouched', drawn('systole_role=guest') === 'guest cut:theirs' && drawn('systole_role=owner') === 'echo echo', drawn('systole_role=guest') + ' | ' + drawn('systole_role=owner'));
    const asks = (cookie, answered) => { const w = beside('src/app/apexpanel.js', cookie), got = []; w.c.ApexLocal = null;
      const env = { S: () => ({ screen: 'quiz', answered, questions: [{ id: 'q' }], qIdx: 0 }), toast: m => got.push('said ' + m), apexAway: () => false, aiBusy: false, refFenceRoll() {},
        APEX_SHARING: () => ({ request: () => { got.push('sent'); return true; } }) };
      w.els.aiIn = null; w.c.ApexPanel.fire('why?', false, env); return got.join(); };
    ok('Apex is not asked of a question a guest has not answered, and is of one they have', asks('systole_role=guest', false) === 'said ' + G.FIRST && asks('systole_role=guest', true) === 'sent' && asks('systole_role=owner', false) === 'sent', asks('systole_role=guest', false));
    const panel = read('src/app/apexpanel.js');
    { const w = beside('src/ui/sessionbrain.js', 'systole_role=guest'); let n = 0; const env = { onSession: () => { n++; return false; } };
      ok('no session is at the head of a guest\'s panel, nor looked for', w.c.SessionBrain.panelHtml(env) === '' && n === 0); }
    ok('and what a guest asks goes without the study tools', /const G=guest\(\); if\(G\)\{ if\(!G\.mayAsk\(env\.S\(\)\)\) return env\.toast\(G\.FIRST\); explainOnly=true; \}/.test(panel));
    const toggled = (cookie, answered) => { const w = beside('src/app/apexpanel.js', cookie); w.els.shell.classList.remove('ai-open', 'ai-full'); w.c.localStorage = { setItem() {} }; w.els.shell.classList.toggle = x => (w.els.shell.classList.contains(x) ? w.els.shell.classList.remove(x) : w.els.shell.classList.add(x));
      w.c.ApexPanel.toggle({ S: () => ({ screen: 'quiz', answered }), apexOpensFull: () => false, buildAI() {}, syncHomeMotion() {} }); return w.els.shell.classList.contains('ai-open'); };
    ok('nor does its button open before the answer', !toggled('systole_role=guest', false) && toggled('systole_role=guest', true) && toggled('', false));
    const summed = cookie => { const w = beside('src/core/apexsummary.js', cookie); let n = 0; w.c.ApexSummary.run({ summarised: () => { n++; return true; } }); return n; };
    ok('a guest\'s sitting is not summarised, which would spend their allowance', summed('systole_role=guest') === 0 && summed('') === 1);
    const pwa = read('scripts/build-pwa.js'), loader = read('scripts/ref-images-loader.js');
    ok('the split build asks for a guest\'s pearls in place of the notes and their figures', /if\(typeof Guest !== 'undefined' && Guest\.on\) return Guest\.loadPearls\('__GUEST_PEARLS__'/.test(pwa) &&
       pwa.indexOf("Guest.loadPearls('__GUEST_PEARLS__'") < pwa.indexOf("return fetch('content/refs-seed.json')") && /Guest\.on\) return;/.test(loader));
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
}
