#!/usr/bin/env node
/*
 * The header's capsule, src/app/gnav.js: where it shows, which item it lights, and what it draws.
 *
 *   node tests/verify-gnav-pure.js
 *
 * Pure Node. The module is handed a stand-in icon() that says what it was asked, so what is expected is written here, never
 * read back from the module. What is measured:
 *   - the four items, in order, and each one's action and destination;
 *   - for every screen the app has and every page of Home's pager, whether the capsule shows and which item it lights,
 *     against a table written out here (docs/UI-REVAMP.md, C): never on Home's first page or where a question is read,
 *     Labs for the screens reached from the Labs page, Brain for Progress, nothing for Chapters and the searches;
 *   - that it is no tab bar: no role="tab", no .home-tabs, one aria-current at most, and hidden where it does not show;
 *   - the page's side, read from the shell's text: buildNav draws it between the brand and the buttons, renderNow and
 *     homeMark keep it in step, ACTIONS names gnavGo, and gnavGo sends Chapters to goStudy and the pages to Home's pager.
 */
'use strict';
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { blankComments } = require('./_source.js');
const G = require('../src/app/gnav.js').GNav;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + String(detail).replace(/\s+/g, ' ') : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);
const kit = { icon: (n, c) => '[icon ' + n + (c ? ' ' + c : '') + ']' };

head('the items');
ok('four, in order: Home, Brain, Labs, Chapters', J(G.ITEMS.map(i => i.key)) === J(['home', 'brain', 'labs', 'chapters']) && J(G.ITEMS.map(i => i.label)) === J(['Home', 'Brain', 'Labs', 'Chapters']), J(G.ITEMS));
{
  const html = G.gnavHtml('study', 0, kit);
  const btns = [...html.matchAll(/<button class="gnav-it" type="button" data-action="([^"]*)" data-go="([^"]*)" aria-label="([^"]*)"( aria-current="page")?>(\[icon [^\]]*\])<span>([^<]*)<\/span><\/button>/g)];
  ok('each a button naming one action, gnavGo, with its destination as data', btns.length === 4 && btns.every(m => m[1] === 'gnavGo') && J(btns.map(m => m[2])) === J(['home', 'brain', 'labs', 'chapters']), J(btns.map(m => m[1] + ':' + m[2])));
  ok('each with its own icon from the sprite and its name both spoken and shown', J(btns.map(m => m[5])) === J(['[icon home icon-sm]', '[icon brain icon-sm]', '[icon activity icon-sm]', '[icon book icon-sm]']) && btns.every(m => m[3] === m[6]), J(btns.map(m => m[5])));
  ok('a labelled group with the lit capsule first, not a nav of its own (the header is the nav)', /^<div class="gnav" id="gnav" role="group" aria-label="Sections"><span class="gnav-ind" aria-hidden="true"><\/span><button/.test(html) && html.endsWith('</button></div>') && !/<nav\b/.test(html), html.slice(0, 120));
}

head('where it shows and what it lights, screen by screen');
/* Every value S.screen takes (buildScreen in app/systole.html), and Home's three pages. Written out, not derived. */
const TABLE = [
  ['home', 0, false, null], ['home', 1, true, 'brain'], ['home', 2, true, 'labs'],
  ['guest', 0, false, null], ['quiz', 0, false, null], ['results', 0, false, null], ['mock', 0, false, null], ['mockreport', 0, false, null],
  ['study', 0, true, 'chapters'],
  ['lab', 0, true, 'labs'], ['echo', 0, true, 'labs'], ['practice', 0, true, 'labs'], ['sessions', 0, true, 'labs'],
  ['stats', 0, true, 'brain'], ['refs', 0, true, 'labs'], ['memory', 0, true, 'labs'], ['annotations', 0, true, 'labs'],
  ['search', 0, true, null], ['notesearch', 0, true, null], ['book', 0, true, null],
];
const shell = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
/* buildScreen's dispatch is src/app/page.js's since E1 part 7j (env.S().screen there). */
const screens = [...new Set([...(blankComments(shell) + blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'page.js'), 'utf8'))).matchAll(/(?:env\.S\(\)|\bS)\.screen==='([a-z]+)'\?/g)].map(m => m[1]))];
ok('the table names every screen buildScreen draws (precondition)', screens.length >= 15 && screens.every(s => TABLE.some(r => r[0] === s)), 'buildScreen: ' + screens.join(' '));
const wrongShown = TABLE.filter(([s, p, sh]) => G.gnavShown(s, p, false) !== sh).map(r => r[0] + '/' + r[1]);
ok('shown on Brain, Labs and every study screen; not on Home\'s first page or where a question is read', wrongShown.length === 0, wrongShown.join(', '));
const wrongLit = TABLE.filter(([s, p, , lit]) => G.gnavActive(s, p) !== lit).map(r => `${r[0]}/${r[1]}: ${G.gnavActive(r[0], r[1])}`);
ok('lit: Brain or Labs on their pages, Labs for what the Labs page opens, Brain for Progress, Chapters for its own, nothing for the searches', wrongLit.length === 0, wrongLit.join(', '));
ok('and never in focus mode, where the header is gone', TABLE.every(([s, p]) => G.gnavShown(s, p, true) === false));

head('no tab bar');
{
  const all = TABLE.map(([s, p]) => G.gnavHtml(s, p, kit));
  ok('no role="tab" and no .home-tabs anywhere it is drawn', all.every(h => !/role="tab"|home-tabs?\b/.test(h)));
  ok('at most one item marked current, and exactly the lit one', TABLE.every(([s, p, , lit], i) => {
    const cur = [...all[i].matchAll(/data-go="([a-z]+)"[^>]*aria-current="page"/g)].map(m => m[1]);
    return lit ? J(cur) === J([lit]) : cur.length === 0; }));
  ok('drawn hidden where it does not show, so a move along the pager can bring it in', TABLE.every(([s, p, sh], i) => /^<div class="gnav"[^>]*\shidden>/.test(all[i]) === !sh));
}

head('the page\'s side');
{
  const code = blankComments(shell);
  /* Since E1 part 7j the capsule's three page functions are src/app/gnav.js's, each body as it stood but for reaching the page
     through GNAV_ENV: their text is read there, with env.S() and env.homePage() back to the page's S and homePage. */
  const GNAV = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'gnav.js'), 'utf8'));
  const moved = GNAV.slice(GNAV.indexOf('function gnavSync(env){')).replace(/env\.S\(\)/g, 'S').replace(/env\.homePage(?![\w=])/g, 'homePage').replace(/env\.homePage=/g, 'homePage=')
    .replace(/env\.(\w+)\(/g, '$1(').replace(/function (\w+)\(([^)]*?),?env\)\{/g, 'function $1($2){').replace(/\n  const icon=env\.icon;/, '');
  const genv = (code.match(/const GNAV_ENV=\{[\s\S]*?\};\n/) || [''])[0];
  const GRAW = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'gnav.js'), 'utf8');
  const gpart = blankComments(GRAW.slice(GRAW.indexOf('/* Moved from the page in E1, part 7j')));
  const gAsked = [...new Set([...gpart.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const gGiven = [...new Set([...genv.matchAll(/[{,]\s*(?:get |set )?(\w+)\s*(?=[:(,}])/g)].map(m => m[1]))].sort();
  ok('every part the three ask of env, GNAV_ENV gives, and nothing more', gAsked.length > 5 && J(gAsked) === J(gGiven), J(gAsked.filter(k => !gGiven.includes(k))) + ' / ' + J(gGiven.filter(k => !gAsked.includes(k))));
  const gc = { calls: [] }; vm.createContext(gc);
  const gran = (() => { try { vm.runInContext("var S='S', TOTAL_Q=9, homePage=1; function icon(){ return 'I'; }\n" + ['homeMotionOK', 'homeOpen', 'homeGo', 'goHome', 'goStudy', 'themeIsDark'].map(n => `function ${n}(){ calls.push('${n} ' + JSON.stringify([].slice.call(arguments))); return '${n}'; }`).join('\n') + '\n' + genv.replace(/^const /, 'var '), gc);
    const E = gc.GNAV_ENV; const r = [E.S(), E.TOTAL_Q(), E.icon === gc.icon, E.homePage]; E.homePage = 2; r.push(vm.runInContext('homePage', gc));
    r.push(['homeMotionOK', 'homeOpen', 'homeGo', 'goHome', 'goStudy', 'themeIsDark'].map(k => E[k](4)).join(','), gc.calls.join('|')); return J(r); } catch (err) { return 'THREW ' + err.message; } })();
  ok('GNAV_ENV, read from the page and run, hands S, the count and icon itself, reads and writes homePage, and reaches each page function',
     gran === J(['S', 9, true, 1, 2, 'homeMotionOK,homeOpen,homeGo,goHome,goStudy,themeIsDark', 'homeMotionOK []|homeOpen [4]|homeGo [4]|goHome []|goStudy []|themeIsDark []']), gran);
  /* A getter or setter on the env is a property, never a function: a call of one throws as the page draws (it did, in Chromium,
     before this check: env.homePage() on every header). */
  const accessors = [...genv.matchAll(/[{,]\s*(?:get|set) (\w+)\(/g)].map(m => m[1]);
  const calledAccessors = [...new Set([...gpart.matchAll(/\benv\.(\w+)\(/g)].map(m => m[1]))].filter(k => accessors.includes(k));
  ok('no getter or setter of GNAV_ENV is called as a function', accessors.length > 0 && calledAccessors.length === 0, J(calledAccessors));
  /* The header drawn and kept in step through the page's own GNAV_ENV, not a stand-in: the module over the env as the page builds it. */
  const drawn = (() => { try {
    /* querySelector and requestAnimationFrame because gnavGo reads the pressed item before navigating and, from another
       screen, offers focus to the new one a frame later (both return nothing here, so no focus is given). */
    const dc = { calls: [], requestAnimationFrame: () => 0, document: { getElementById: () => null, querySelector: () => null, body: { classList: { toggle() {} } } } }; dc.window = dc; vm.createContext(dc);
    vm.runInContext(GRAW + "\nvar S={screen:'study',sessionTotal:4,sessionCorrect:3,focusMode:false}, TOTAL_Q=9, homePage=2; function icon(n){ return '['+n+']'; }\n"
      + ['homeMotionOK', 'homeOpen', 'homeGo', 'goHome', 'goStudy'].map(n => `function ${n}(){ calls.push('${n}'); }`).join('\n') + "\nfunction themeIsDark(){ return false; }\n" + genv.replace(/^const /, 'var '), dc);
    const html = vm.runInContext('GNav.buildNav(GNAV_ENV)', dc); vm.runInContext('GNav.gnavSync(GNAV_ENV)', dc); vm.runInContext("S.screen='stats'; GNav.gnavGo('brain',GNAV_ENV); GNav.gnavGo('chapters',GNAV_ENV); S.screen='home'; GNav.gnavGo('chapters',GNAV_ENV)", dc);
    return J([/class="nav"/.test(html) && /score-pill/.test(html), vm.runInContext('homePage', dc), dc.calls]); } catch (err) { return 'THREW ' + err.message; } })();
  ok('over the page\'s own GNAV_ENV the header draws, keeps in step, and a capsule item opens Home on its page, or Chapters from any screen, Home\'s pages too', drawn === J([true, 1, ['goHome', 'goStudy', 'goStudy']]), drawn);
  ok('gnavSync, gnavGo and buildNav are one line each into the module over GNAV_ENV',
     ['function gnavSync(){ GNav.gnavSync(GNAV_ENV); }', 'function gnavGo(k){ GNav.gnavGo(k,GNAV_ENV); }', 'function buildNav(){ return GNav.buildNav(GNAV_ENV); }'].every(l => code.split(l).length === 2));
  /* An answer to the question of the day changes the session's score without a redraw of Home, so the bar is drawn alone. */
  {
    const bar = { innerHTML: '' }, c = { document: { getElementById: id => id === 'navbar' ? bar : null }, S: { screen: 'home', sessionCorrect: 2, sessionTotal: 3 } };
    c.window = c; vm.createContext(c); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'gnav.js'), 'utf8'), c);
    const env = { S: () => c.S, TOTAL_Q: () => 9, icon: n => '[' + n + ']', homePage: 0, themeIsDark: () => false };
    const drew = (() => { try { c.GNav.paintBar(env); c.S.sessionTotal = 4; c.GNav.paintBar(env); return bar.innerHTML.includes('<span>2/4</span>'); } catch (err) { return 'THREW ' + err.message; } })();
    const none = (() => { try { c.document.getElementById = () => null; c.GNav.paintBar(env); return true; } catch (err) { return 'THREW ' + err.message; } })();
    ok('paintBar() draws the bar alone, with the session\'s score as it stands, and with no bar draws nothing; one line in the page',
       drew === true && none === true && code.split('function paintBar(){ GNav.paintBar(GNAV_ENV); }').length === 2, J([drew, none]));
  }
  ok('the module is written into the page once', (shell.match(/@@SLOT\[src:src\/app\/gnav\.js\]@@/g) || []).length === 1);
  ok('buildNav draws it between the brand and the buttons', /<\/div>\s*\$\{GNav\.gnavHtml\(S\.screen,typeof homePage==='number'\?homePage:0,\{icon\}\)\}\s*<div class="nav-right">/.test(moved));
  /* The draw is src/app/page.js's renderNow (E1, part 6b), which reaches the page's functions through env. */
  const draw = (blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'page.js'), 'utf8')).match(/function renderNow\(env\)\{[\s\S]*?\n\}/) || [''])[0];
  ok('renderNow puts it right after drawing the bar, and homeMark when the page changes', /bar\.innerHTML=env\.buildNav\(\); env\.gnavSync\(\);/.test(draw) && /gnavSync:\(\)=>gnavSync\(\)/.test(code)
     /* homeMark() is src/app/home.js's mark() since roadmap E1, part 7v, over HOME_PAGE_ENV, which hands it the page's gnavSync. */
     && /function homeMark\(\)\{ return HomeScreen\.mark\(HOME_PAGE_ENV\); \}/.test(code) && /const HOME_PAGE_ENV=\{[\s\S]*?gnavSync:\(\)=>gnavSync\(\)[\s\S]*?\};\n/.test(code)
     && /function mark\(env\)\{[\s\S]*?env\.gnavSync\(\);\s*\}/.test(blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'home.js'), 'utf8'))));
  ok('ACTIONS names gnavGo, with the destination from the button', /gnavGo:el=>gnavGo\(el\.dataset\.go\)/.test(code));
  const fn = (moved.match(/function gnavGo\(k\)\{[\s\S]*?\n\}/) || [''])[0];
  ok('gnavGo: Home, Brain and Labs glide the pager there (Home through homeOpen, which hands focus back to the door that was used), or open Home on that page; Chapters is its own screen', /\{home:0,brain:1,labs:2,chapters:-1\}\[k\]/.test(fn) && /const onHome=S\.screen==='home'&&p>=0;[\s\S]*if\(onHome\)\{ if\(p===0\) homeOpen\(0\); else homeGo\(p\); \} else if\(p<0\) goStudy\(\); else \{ homePage=p; goHome\(\); \}/.test(fn), fn.replace(/\s+/g, ' ').slice(0, 200));
  ok('the session score beside it is spoken as what it is, not as bare numbers (docs/UI-REVAMP.md, D)',
     /<div class="score-pill" role="img" aria-label="This session: \$\{S\.sessionCorrect\} of \$\{S\.sessionTotal\} correct, \$\{p\}%"/.test(moved));
  ok('gnavSync shows it only where the module says and only from 700px, and folds Home\'s search while it is up', /GNav\.gnavShown\(S\.screen,page,!!S\.focusMode\)&&!\(window\.matchMedia&&matchMedia\('\(max-width:699px\)'\)\.matches\)/.test(moved) && /classList\.toggle\('has-gnav',want\)/.test(moved));
}

head('the back buttons it takes over (app/css/gnav.css)');
{
  /* The rule in gnav.css that sets a back button aside while the capsule is up, read as text with comments blanked: a
     display:none under body.has-gnav outside the header (the header folds its own search with rules of the same shape). */
  const css = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'css', 'gnav.css'), 'utf8'));
  const rules = [...css.matchAll(/([^{}]+)\{\s*display\s*:\s*none\s*\}/g)].map(m => m[1].split(',').map(x => x.trim()).filter(Boolean))
    .filter(sels => sels.length && sels.every(x => x.startsWith('body.has-gnav ') && !x.startsWith('body.has-gnav .nav')));   // .nav: the header's own
  const sels = rules.length === 1 ? rules[0].map(x => x.slice('body.has-gnav '.length)) : [];
  /* Brain's and Labs' own Home button, and no other: every screen a Labs tile opens keeps its way back (the owner's choice,
     December 2026; T3.6 had set those aside too). */
  const WANT = ['.home-back'];
  ok('one rule, and only while the capsule is up (body.has-gnav), sets aside exactly these', rules.length === 1 && J(sels) === J(WANT), J(rules));
  /* Every button the app's modules draw: its classes, its attributes, and its file. */
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  /* A file's path from the repository root with / between its parts, as it is written below: on Windows path.relative
     answers with \, and the owner's gate of 25 November 2026, on Windows, failed the precondition here in both engines. */
  const rel = f => path.relative(path.join(__dirname, '..'), f).replace(/\\/g, '/');
  const files = walk(path.join(__dirname, '..', 'src')).filter(f => f.endsWith('.js'));
  const buttons = files.flatMap(f => [...blankComments(fs.readFileSync(f, 'utf8')).matchAll(/<button class="([^"]*)"([^>]*)>/g)].map(m => ({
    file: rel(f), cls: m[1].split(/\s+/),
    attrs: Object.fromEntries([...m[2].matchAll(/([a-z-]+)="([^"]*)"/g)].map(a => [a[1], a[2]])) })));
  const one = (sel, b) => /^\.[a-z-]+$/.test(sel) ? b.cls.includes(sel.slice(1)) : null;
  ok('the source was read: many buttons, each selector understood (precondition)', buttons.length > 50 && WANT.every(x => buttons.some(b => one(x, b) !== null)), buttons.length + ' buttons');
  const hit = sels.map(x => ({ x, b: buttons.filter(b => one(x, b)) }));
  ok('each selector sets aside a button the app draws, none a name nothing has', hit.length === WANT.length && hit.every(h => h.b.length > 0), J(hit.map(h => h.x + ': ' + h.b.length)));
  ok('and each goes where the capsule\'s Home goes', hit.flatMap(h => h.b).length === 2 && hit.flatMap(h => h.b).every(b => b.attrs['data-action'] === 'homeOpen' && b.attrs['data-page'] === '0'), J(hit.flatMap(h => h.b).map(b => b.file + ' ' + J(b.attrs))));

  /* The screens a Labs tile opens, read from the tiles themselves, with Chapters, Progress and the notes search, which
     the header and Brain open; and the module that draws each: so a tile added later fails here until its screen has a way back. Each begins with one, before its heading, and it names where it goes. */
  const DRAWN_BY = { goLab: 'src/app/rhythmlab.js', goEcho: 'src/ui/echo.js', goPractice: 'src/lab/ui.js', goSessions: 'src/app/sessions.js', goStudy: 'src/app/study.js', goStats: 'src/app/stats.js',
    openSearch: 'src/app/search.js', goRefs: 'src/app/refs.js', goMemory: 'src/app/memory.js', goAnnotations: 'src/app/annotations.js', goNoteSearch: 'src/app/notesearchscreen.js' };
  const home = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'home.js'), 'utf8')), from = home.indexOf('function labsHtml('), labs = home.slice(from, home.indexOf('\n}\n', from));
  const tiles = [...new Set([...labs.matchAll(/class="(?:lab-card|door)[^"]*"[^>]*data-action="([^"]*)"/g)].map(m => m[1]))];
  const opens = tiles.concat('goStudy', 'goStats', 'goNoteSearch').map(t => {
    const text = DRAWN_BY[t] ? blankComments(fs.readFileSync(path.join(__dirname, '..', DRAWN_BY[t]), 'utf8')) : '';
    const back = text.search(/<button class="(?:btn sb-back|study-back|plab-back)"[^>]*(?:data-action="(?:goLabs|goHome|\$\{ANNO)|data-act="leave")/), title = text.search(/<header class="(?:page-head|plab-pagehead)"/);
    return [t, back >= 0 && title > back, back < 0 ? 'no way back' : title > back ? '' : 'after the heading']; });
  ok('each screen a Labs tile opens, and Chapters, Progress and the notes search, begins with its way back, before its heading', tiles.length === 8 && opens.every(o => o[1]), tiles.length + ' tiles; ' + (opens.filter(o => !o[1]).map(o => o[0] + ': ' + o[2]).join(', ') || 'all'));
  ok('Home\'s pages by their numbers, as the capsule names them, and Home for anything else', J([0, 1, 2, 3, undefined].map(G.pageName)) === J(['Home', 'Brain', 'Labs', 'Home', 'Home']), J([0, 1, 2, 3, undefined].map(G.pageName)));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
