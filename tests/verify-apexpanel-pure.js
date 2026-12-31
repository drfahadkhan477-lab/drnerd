#!/usr/bin/env node
/*
 * The Apex panel's markup — src/app/apexpanel.js.
 *
 *   node tests/verify-apexpanel-pure.js
 *
 * Pure Node, over invented threads. The module is given the question open, its thread and a kit and returns
 * markup; nothing in the first seven parts has a page. The kit there is stand-ins: e('x') is "E(x)", md('x')
 * "MD(x)", clip('x', n) "CLIP n(x)", icon() "[icon name cls]", the page's own pieces are "[LOCAL]" and "[SETUP]",
 * so what the panel is expected to say is worked out here and never read back from the module.
 *
 * What is measured, rather than assumed:
 *   - the head: Apex, what it answers from or about, grounding, full screen, settings and close;
 *   - with no key: the head, the actions on this device, the settings and the caution, in that order;
 *   - the thread: what was asked, each reply as it went, what Apex can do when there is none, the dots;
 *   - what a reply drew on, for this thread only, and the questions as ways to open them;
 *   - the figures: asked of the page with what they depend on, open or shut, each as a way to open it;
 *   - the prompts, the box, Send or Stop, the caution and what Apex is powered by;
 *   - that it reads what it is handed and changes nothing;
 *   - the page's lines: buildAI(), its kit, the figures' memo, the handlers and ids the markup names, and
 *     those lines over the page's own helpers, prompts, providers and markdown.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');
const M = require('../src/app/apexpanel.js').ApexPanel;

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

const Q = { id: 'Q1', ch: 'Valves & more', n: 12, img: 2 };
const HITS = [{ kind: 'r', id: 'r1', title: 'Note <one>' }, { kind: 'q', id: 'Q7', ch: 'Heart failure', n: 31 }];
const FIGS = [{ key: 'k1', dataUrl: 'data:image/png;base64,AA', caption: 'Cap <1>', noteTitle: 'Note <one>' }, { key: 'k2', dataUrl: 'data:image/png;base64,BB', caption: 'Cap 2', noteTitle: 'N2' }];
let figCalls = [];
const kitOf = over => Object.assign({
  AI: { provider: 'gemini' }, AI_GROUNDED: false, REF: [1, 2, 3],
  MODELS: { gemini: [['g-pro', 'Gemini Pro — the best'], ['g-flash', 'Flash']], openai: [['o1', 'O one']] },
  PROVIDERS: [['gemini', 'Google <Gemini>', 'free'], ['openai', 'OpenAI', 'paid']],
  CHIPS: [['Why <is> this?', 'p0'], ['Kill', 'p1'], ['Picked', 'p2', q => !!q], ['Never', 'p3', () => false]],
  aiBusy: false, lastHits: HITS, lastHitsKey: 'Q1', apexChipsOpen: false, apexFigsOpen: false,
  apexFigsFor: (hits, lastBot, hist) => (figCalls.push(J([hits.map(h => h.id), lastBot, hist.length])), FIGS),
  /* The first figure's size is known, the second's is not (an AVIF, say): only the first carries one. */
  refImgAttrs: (key, src) => (key === 'k1' && src === 'data:image/png;base64,AA' ? ' width="9" height="4"' : ''),
  apexHosted: () => true, apexLocalHtml: inTray => (inTray ? '[TRAY]' : '[LOCAL]'), setupHtml: () => '[SETUP]', visionBadge: q => ' · VB(' + q.id + ')',
  cur: () => ({ key: '', model: 'g-pro' }), clip: (s, n) => 'CLIP' + n + '(' + s + ')', md: s => 'MD(' + s + ')',
  e: s => 'E(' + s + ')', icon: (name, cls) => '[icon ' + name + (cls ? ' ' + cls : '') + ']',
}, over);
const HIST = [{ role: 'user', content: 'Why <b>?' }, { role: 'assistant', content: 'Because **x**' }];
const headOf = (q, over) => run(() => M.headHtml(q, kitOf(over)));
const panel = (q, hist, over) => run(() => M.panelHtml('[HEAD]', q, hist, kitOf(over)));
const setup = over => run(() => M.setupPanelHtml('[HEAD]', kitOf(over)));
/* docs/ROADMAP.md, E2: each control names an action (data-action) heard by the page's one listener; none carries an
   inline handler, read as any attribute whose name starts "on". */
const actionsOf = html => [...html.matchAll(/\sdata-action="([^"]*)"/g)].map(m => m[1]);
const inlineOf = html => [...html.matchAll(/\s(on[a-z]+)\s*=/gi)].map(m => m[1]);

head('the head');
{
  const h = headOf(Q);
  const sub = x => g1(x, /<span class="ai-sub">([\s\S]*?)<\/span><\/span>\s*<\/div>/) || '';
  const CTL = '<div class="ai-ctl">\n        <button class="ai-ctl-btn ai-size" type="button" data-action="toggleApexFull" title="Full screen"\n          aria-label="Full screen" aria-pressed="false">[icon expand icon-sm]</button>\n        <button class="ai-ctl-btn ai-close" type="button" data-action="toggleAI" title="Close Apex" aria-label="Close Apex"\n          >[icon x icon-sm]</button>\n      </div>\n    </div>';
  ok('the head: its avatar and its name, which are not a control (a tap on them once closed Apex by accident)',
     h.startsWith('<div class="ai-head">\n      <div class="ai-mark">\n        <span class="ai-avatar"><canvas id="apexAvatar" aria-hidden="true"></canvas></span>')
     && h.includes('<span class="ai-title">Apex</span>') && !/<button[^>]*class="ai-mark/.test(h) && !h.includes('ai-mark-close'), h.slice(0, 160));
  ok('then two buttons of their own: full screen, and close (toggleAI), each named', h.endsWith(CTL), h.slice(-420));
  ok('full screen already, the same button says it goes back, and shows the collapse mark', headOf(Q, { full: true }).includes('title="Beside the question"\n          aria-label="Leave full screen" aria-pressed="true">[icon collapse icon-sm]</button>'));
  ok('the question\'s number, through e(), and what the model sees of its figures (it changes what the answers can be trusted with)', sub(h).trim() === 'Item E(12) · VB(Q1)', sub(h));
  ok('beside the session\'s place, "This question" and not the bank\'s number: one count, the quiz\'s', sub(run(() => M.headHtml(Q, kitOf(), '[S]')).replace('</div>[S]', '</div>')).trim() === 'This question · VB(Q1)');
  ok('and the session the page draws, in the head after Apex\'s name and before the buttons, and nothing without one', run(() => M.headHtml(Q, kitOf(), '[S]')).includes('</div>[S]<div class="ai-ctl">') && h.includes('</div><div class="ai-ctl">'));
  ok('away from a question, "Cardiology tutor", and no figures asked about', sub(headOf(null)).trim() === 'Cardiology tutor', sub(headOf(null)));
  const g = headOf(Q, { AI_GROUNDED: true }), g1n = headOf(null, { AI_GROUNDED: true, REF: [1] });
  ok('grounded, the notes it answers from instead, and "note" for one', sub(g).trim() === '<span class="grounded-tag">grounded · 3 notes</span>' && g1n.includes('grounded · 1 note</span>') && headOf(null, { AI_GROUNDED: true, REF: [] }).includes('grounded · 0 notes</span>'), sub(g));
  ok('and nothing else in it: grounding and the connection are Settings\' (two actions, two buttons)', J(actionsOf(h)) === J(['toggleApexFull', 'toggleAI']) && J(actionsOf(g)) === J(['toggleApexFull', 'toggleAI']) && (h.match(/<button/g) || []).length === 2, J(actionsOf(h)));
  ok('and the head carries no inline handler, grounded or not', [h, g, headOf(null)].every(x => inlineOf(x).length === 0), [h, g].map(x => inlineOf(x).join(' ')).join(' | ') || 'none');
}

head('with no key to call with');
{
  ok('the head, the actions on this device, the settings, and that Apex is a study aid that can be wrong, in that order', setup() === '[HEAD][LOCAL][SETUP]<div class="ai-disclaim">Study aid, not clinical advice — Apex can be wrong; check anything that changes care.</div>', setup());
}

head('the thread');
{
  const p = panel(Q, HIST);
  const body = g1(p, /<div class="ai-body" id="aiBody" role="region" aria-label="Apex conversation" tabindex="0">([\s\S]*?)<\/div>\n/) || '';
  ok('after the head, the conversation as a region the keyboard can reach, and the thread alone in it', p.startsWith('[HEAD]<div class="ai-body" id="aiBody" role="region" aria-label="Apex conversation" tabindex="0"><div class="msg user">'), p.slice(0, 140));
  ok('what was asked, through e(); the reply as markdown', body === '<div class="msg user">E(Why <b>?)</div><div class="msg bot">MD(Because **x**)</div>', body);
  const odd = panel(Q, [{ role: 'assistant', content: 'Old', reused: true }, { role: 'assistant', content: 'Bad <x>', err: true }, { role: 'assistant', content: 'Cut', incomplete: true }]);
  ok('a reply that reused an explanation says so; a failed one is an error through e(), not markdown; one cut short says so', odd.includes('<div class="msg bot"><p class="src-lbl">Reused explanation · matching context</p>MD(Old)</div><div class="msg bot">[icon alert icon-sm] E(Bad <x>)</div><div class="msg bot">MD(Cut)<p class="src-lbl">Response reached its output limit and may be incomplete. Ask Apex to continue.</p></div>'), g1(odd, /tabindex="0">([\s\S]{0,300})/));
  const none = panel(Q, []);
  ok('with no thread, one quiet line asking for a question, and on no question for anything', none.includes('<div class="ai-body" id="aiBody" role="region" aria-label="Apex conversation" tabindex="0"><div class="msg bot ai-hello"><p>Ask about this question, or anything in cardiology.</p></div></div>') && panel(null, []).includes('<p>Ask anything in cardiology.</p>') && !none.includes('[LOCAL]'), g1(none, /<div class="msg bot[^>]*>([\s\S]*?)<\/div>/));
  ok('while a reply is being written, the dots after the thread, and only then', panel(Q, HIST, { aiBusy: true }).includes('MD(Because **x**)</div><div class="msg bot" id="aiLive"><span class="typing"><i></i><i></i><i></i></span></div></div>') && !p.includes('aiLive'));
  /* The owner's report of 15 December 2026: on to the next question while a reply was written, the dots showed in the
     new question's empty thread, then nothing, and the answer was found on going back. */
  const mine = panel(Q, HIST, { aiBusy: true, busy: { key: 'Q1', label: 'Item 12' } });
  const away = panel(Q, [], { aiBusy: true, busy: { key: 'Q9', label: 'Item 40' } });
  ok('the dots are drawn in the thread the reply belongs to', mine.includes('id="aiLive"') && !mine.includes('ai-elsewhere'), g1(mine, /tabindex="0">([\s\S]{0,200})/));
  ok('in another thread, no dots: where the reply is going, and the way back to it', !away.includes('id="aiLive"') && away.includes('<div class="ai-elsewhere" role="status">[icon message-circle icon-sm]<span>Apex is still answering in E(Item 40). The reply is kept there.</span><button type="button" class="ai-elsewhere-go" data-jump-back="E(Q9)">Go back</button></div>') && !away.includes('ai-hello'), g1(away, /tabindex="0">([\s\S]{0,300})/));
  const landed = panel(Q, [], { aiBusy: false, busy: { key: 'Q9', label: 'Item 40' } });
  ok('once it has come, that it is ready there, until that thread is seen', landed.includes('<span>Apex’s reply is ready in E(Item 40).</span><button type="button" class="ai-elsewhere-go" data-jump-back="E(Q9)">Go back</button>') && !landed.includes('id="aiLive"'), g1(landed, /tabindex="0">([\s\S]{0,300})/));
  ok('the general thread has no question to go back to: it says where it is, with no button', panel(Q, [], { aiBusy: true, busy: { key: '_general', label: 'x' } }).includes('Apex is still answering in E(your general conversation, on Home). The reply is kept there.</span></div>') && !panel(Q, [], { aiBusy: true, busy: { key: '_general', label: 'x' } }).includes('data-jump-back'));
}

head('what a reply drew on');
{
  const p = panel(Q, HIST);
  const strip = g1(p, /(<div class="src-strip" data-apex-sources>[\s\S]*?<\/div>)/) || '';
  ok('for this thread: a note by its title, clipped to 26 and through e(); a question by its chapter\'s first word and number, as a way to open it', strip === '<div class="src-strip" data-apex-sources><span class="src-lbl">drawing on</span><span class="src-pill ref">[icon folder icon-sm] E(CLIP26(Note <one>))</span><button class="src-pill" data-jump="Q7">E(Heart) · 31</button></div>', strip);
  ok('nothing for another thread\'s, and nothing with nothing drawn on', !panel(Q, HIST, { lastHitsKey: 'Q2' }).includes('data-apex-sources') && !panel(Q, HIST, { lastHits: [] }).includes('data-apex-sources'));
  ok('away from a question, the general thread\'s', panel(null, HIST, { lastHitsKey: '_general' }).includes('data-apex-sources') && !panel(null, HIST, { lastHitsKey: 'Q1' }).includes('data-apex-sources'));
  ok('after the conversation and before the figures', p.indexOf('data-apex-sources') > p.indexOf('id="aiBody"') && p.indexOf('data-apex-sources') < p.indexOf('id="aiFigWrap"'));
}

head('the figures');
{
  figCalls = [];
  const p = panel(Q, HIST);
  ok('asked of the page with this thread\'s notes, the last reply and the thread', J(figCalls) === J([J([['r1', 'Q7'], 'Because **x**', 2])]), J(figCalls));
  figCalls = [];
  panel(Q, [HIST[1], HIST[0]]); panel(Q, HIST, { lastHitsKey: 'Q2' }); panel(Q, [{ role: 'assistant' }]);
  ok('the last reply is none when the reader spoke last, the notes none for another thread, and a reply with no text is ""', J(figCalls) === J([J([['r1', 'Q7'], '', 2]), J([[], 'Because **x**', 2]), J([['r1', 'Q7'], '', 1])]), J(figCalls));
  const fs_ = g1(p, /(<div class="fig-strip[\s\S]*?<\/div><\/div>)/) || '';
  ok('shut, its toggle says how many and from where', fs_.startsWith('<div class="fig-strip" id="aiFigWrap">\n    <button class="src-lbl fig-toggle" type="button" id="aiFigs" aria-controls="aiFigList"\n      aria-expanded="false">[icon chevron-down icon-sm]2 figures from those notes</button>\n    <div class="fig-list" id="aiFigList">'), fs_.slice(0, 260));
  ok('open, said so; one figure is "figure"', panel(Q, HIST, { apexFigsOpen: true }).includes('<div class="fig-strip open" id="aiFigWrap">') && panel(Q, HIST, { apexFigsOpen: true }).includes('aria-expanded="true">[icon chevron-down icon-sm]2 figures') && panel(Q, HIST, { apexFigsFor: () => [FIGS[0]] }).includes('1 figure from those notes</button>'));
  ok('each a way to open it full size, by openFigureFrom(), its caption through e() and clipped to 150 as alt and caption, and its note clipped to 44', fs_.includes('<figure class="ai-fig" data-action="openFigureFrom" role="button" tabindex="0"\n      title="Open this figure full size"><img src="data:image/png;base64,AA" alt="E(Cap <1>)" width="9" height="4" loading="lazy">\n      <figcaption>E(CLIP150(Cap <1>))<span class="ai-fig-src">E(CLIP44(Note <one>))</span></figcaption></figure>') && times(fs_, '<figure class="ai-fig"') === 2);
  ok('each with its own width and height, asked by its key and picture, and none for a figure whose size is not known', fs_.includes('alt="E(Cap <1>)" width="9" height="4" loading="lazy">') && fs_.includes('<img src="data:image/png;base64,BB" alt="E(Cap 2)" loading="lazy">'), (fs_.match(/<img[^>]*>/g) || []).join(' '));
  ok('none, no strip', !panel(Q, HIST, { apexFigsFor: () => [] }).includes('fig-strip'));
}

head('the tray, the box and the caution');
{
  const p = panel(Q, HIST);
  const chips = g1(p, /(<div class="chips[\s\S]*?<\/div>)/) || '';
  ok('the tray: the session\'s asks and the actions on this device first (the page\'s, for the tray), then the prompts that apply to the question, the first two hot, each through e()', chips.startsWith('<div class="chips" id="aiChips">[TRAY]<button class="chip hot" data-chip="0">E(Why <is> this?)</button><button class="chip hot" data-chip="1">E(Kill)</button><button class="chip" data-chip="2">E(Picked)</button>\n') && !chips.includes('Never') && !p.replace(chips, '').includes('[TRAY]') && !p.includes('[LOCAL]'), chips.slice(0, 120));
  ok('then Explain draft, and Clear thread once there is one', chips.includes('<button class="chip" data-chip="explain" title="Explain your draft using supplied context, without study tools">Explain draft · no tools</button>') && chips.endsWith('<button class="chip" data-chip="clear">Clear thread</button></div>') && !panel(Q, []).includes('data-chip="clear"'));
  ok('the prompts open, and the button to them on and expanded, only when open', panel(Q, HIST, { apexChipsOpen: true }).includes('<div class="chips open" id="aiChips">') && panel(Q, HIST, { apexChipsOpen: true }).includes('<button class="ai-more on" id="aiMore" type="button"\n         aria-controls="aiChips" aria-expanded="true"') && p.includes('<button class="ai-more" id="aiMore" type="button"\n         aria-controls="aiChips" aria-expanded="false"'));
  ok('the box to write in, named, asking about the question or, on none, anything; and Send', p.includes('<textarea id="aiIn" rows="1" placeholder="Ask about this question…" aria-label="Message Apex"></textarea>') && panel(null, HIST).includes('placeholder="Ask Apex anything in cardiology…"') && p.includes('<button class="ai-send" id="aiSend" type="button"\n         title="Send" aria-label="Send"\n         >[icon send icon-sm]</button>'));
  ok('while a reply is being written, Stop', panel(Q, HIST, { aiBusy: true }).includes('<button class="ai-send stopping" id="aiSend" type="button"\n         title="Stop" aria-label="Stop generating"\n         >[icon stop]</button>'));
  ok('the caution closes the panel, and nothing after it: no model or provider line, which Settings says', p.endsWith('</div><div class="ai-disclaim">Study aid, not clinical advice — Apex can be wrong; check anything that changes care.</div></div>') && !/ai-powered|Powered by/.test(p), p.slice(-160));
  ok('in that order: the conversation, what it drew on, the figures, the tray, the box, the caution', ['id="aiBody"', 'data-apex-sources', 'id="aiFigWrap"', 'id="aiChips"', 'id="aiIn"', 'id="aiSend"', 'class="ai-disclaim"'].every((t, i, a) => i === 0 || p.indexOf(a[i - 1]) < p.indexOf(t)) && p.endsWith('</div></div>'));
}

head('the place you had scrolled to');
{
  /* A conversation 1000 tall in a box 300 high: scrolled to 700 it is at its end. Every write to its scrollTop is
     counted, since on iOS a write during a momentum scroll stops it. */
  const box = top => { const b = { scrollHeight: 1000, clientHeight: 300, writes: 0, _t: top };
    Object.defineProperty(b, 'scrollTop', { get() { return this._t; }, set(v) { this.writes++; this._t = v; } }); return b; };
  const A = M;
  const safely = fn => { try { return fn(); } catch (err) { return 'THREW ' + err.message; } };
  ok('the slack is 40px', A.STICK === 40, String(A.STICK));
  ok('at the bottom is within 40px of the end, not 40 itself: 700, 680 and 661 are; 660 and 0 are not', [700, 680, 661].every(t => A.atBottom(box(t)) === true) && [660, 0].every(t => A.atBottom(box(t)) === false),
     [700, 680, 661, 660, 0].map(t => t + ':' + A.atBottom(box(t))).join(' '));
  ok('and no element counts as at the bottom', A.atBottom(null) === true && A.atBottom(undefined) === true);
  const near = box(680), up = box(100);
  safely(() => A.stick(near)); safely(() => A.stick(up));
  ok('a reply arriving keeps you at the end if you were near it, and leaves you where you are if you were reading further up',
     near.scrollTop === 1000 && up.scrollTop === 100 && up.writes === 0, near.scrollTop + ' / ' + up.scrollTop + ' (' + up.writes + ' writes)');
  ok('and with no conversation it is nothing to do', safely(() => A.stick(null)) === undefined);
  const pinned = box(400), back = box(100), same = box(250), oneOff = box(251), twoOff = box(252);
  safely(() => A.keepPlace(pinned, { pinned: true, top: 400 })); safely(() => A.keepPlace(back, { pinned: false, top: 250 }));
  [same, oneOff, twoOff].forEach(b => safely(() => A.keepPlace(b, { pinned: false, top: 250 })));
  ok('after a rebuild: the end if you were at it, else the place you were', pinned.scrollTop === 1000 && back.scrollTop === 250, pinned.scrollTop + ' / ' + back.scrollTop);
  ok('and nothing written when you are there already, or a pixel off', same.writes === 0 && oneOff.writes === 0 && oneOff.scrollTop === 251 && twoOff.writes === 1 && twoOff.scrollTop === 250,
     [same.writes, oneOff.writes, twoOff.writes].join(' writes, ') + ' writes');
  /* Read with its comments blanked: the shell explains itself, and quotes what is looked for. */
  const pg = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const n = t => pg.split(t).length - 1;
  ok('the page\'s apexAtBottom() and apexStick() are one line each, apexPanelRestore() puts you back through keepPlace(), and the page keeps no copy',
     n('function apexAtBottom(el){ return ApexPanel.atBottom(el); }') === 1 && n('function apexStick(body){ ApexPanel.stick(body); }') === 1
     /* apexPanelRestore() is the module's panelRestore() since E1 part 7r, which calls its own keepPlace(). */
     && n('function apexPanelRestore(st){ ApexPanel.panelRestore(st,APEX_BUILD_ENV); }') === 1 && (blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'apexpanel.js'), 'utf8')).match(/function panelRestore\(st,env\)\{[\s\S]*?\n\}/) || [''])[0].includes('    keepPlace(body,st);')
     && n('APEX_STICK') === 0 && n('body.scrollTop = want') === 0 && n('body.scrollTop=body.scrollHeight') === 0);
}

head('it reads what it is given and changes nothing');
const KIT_READS = new Set();
{
  const wrote = [];
  const watched = (o, into, name) => new Proxy(o, {
    get(t, k) { if (typeof k === 'string' && into) into.add(k); return t[k]; },
    set(t, k) { wrote.push(name + ' set ' + String(k)); return true; },
    deleteProperty(t, k) { wrote.push(name + ' delete ' + String(k)); return true; },
    defineProperty(t, k) { wrote.push(name + ' define ' + String(k)); return true; },
  });
  const deepWatch = (o, name) => (o && typeof o === 'object') ? watched(Array.isArray(o) ? o.map((x, i) => deepWatch(x, name + '.' + i)) : Object.fromEntries(Object.entries(o).map(([k, v]) => [k, deepWatch(v, name + '.' + k)])), null, name) : o;
  const kit = watched(kitOf({ AI: deepWatch({ provider: 'gemini' }, 'AI'), REF: deepWatch([1, 2], 'REF'), lastHits: deepWatch(HITS, 'hits') }), KIT_READS, 'kit');
  const outs = [run(() => M.headHtml(deepWatch(Q, 'q'), kit)), run(() => M.setupPanelHtml('[HEAD]', kit)), run(() => M.panelHtml('[HEAD]', deepWatch(Q, 'q'), deepWatch(HIST, 'hist'), kit)),
    run(() => M.headHtml(null, watched(kitOf({ AI_GROUNDED: true }), KIT_READS, 'kit')))];
  const names = [...KIT_READS].sort().join(' ');
  ok('of its kit, nineteen names: the page\'s seventeen, and the two build() adds (busy, full)', !outs.some(o => o.startsWith('THREW')) && names === 'AI_GROUNDED CHIPS REF aiBusy apexChipsOpen apexFigsFor apexFigsOpen apexLocalHtml busy clip e full icon lastHits lastHitsKey md refImgAttrs setupHtml visionBadge', names);
  ok('it sets, deletes and defines nothing on the question, the thread, the notes drawn on, the settings or the kit', wrote.length === 0, wrote.join(', ') || 'nothing');
  const deep = o => { if (o && typeof o === 'object') { Object.values(o).forEach(deep); Object.freeze(o); } return o; };
  const frozen = run(() => M.panelHtml('[HEAD]', deep(Object.assign({}, Q)), deep(HIST.map(m => Object.assign({}, m))), deep(kitOf({ lastHits: HITS.map(h => Object.assign({}, h)), apexFigsFor: () => FIGS }))));
  ok('given everything frozen, it draws the same panel', !frozen.startsWith('THREW') && frozen === panel(Q, HIST) && frozen.includes('2 figures from those notes'), frozen.slice(0, 60));
  const readsOf = f => { const r = new Set(); run(() => f(watched(kitOf({ AI_GROUNDED: true }), r, 'kit'))); run(() => f(watched(kitOf(), r, 'kit'))); return [...r].sort().join(' '); };
  ok('of those, the head reads six, the setup two and the panel fourteen, each only what it draws with', readsOf(k => M.headHtml(Q, k)) === 'AI_GROUNDED REF e full icon visionBadge' && readsOf(k => M.setupPanelHtml('[HEAD]', k)) === 'apexLocalHtml setupHtml'
     && readsOf(k => M.panelHtml('[HEAD]', Q, HIST, k)) === 'CHIPS aiBusy apexChipsOpen apexFigsFor apexFigsOpen apexLocalHtml busy clip e icon lastHits lastHitsKey md refImgAttrs', readsOf(k => M.headHtml(Q, k)) + ' · ' + readsOf(k => M.setupPanelHtml('[HEAD]', k)) + ' · ' + readsOf(k => M.panelHtml('[HEAD]', Q, HIST, k)));
}

head('the page hands the module what it has, and keeps what touches the page');
{
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw);
  const count = text => page.split(text).length - 1;
  const SLOT = '@@SLOT[src:src/app/apexpanel.js]@@';
  const KIT = 'const apexKit=()=>({AI_GROUNDED,REF,CHIPS,aiBusy,lastHits,lastHitsKey,apexChipsOpen,apexFigsOpen,apexFigsFor,refImgAttrs,\n  apexLocalHtml,setupHtml,visionBadge,clip,md,e,icon});';
  /* buildAI() and apexFigsFor() are src/app/apexpanel.js's build() and figsFor() since E1 part 7r (buildAI as ApexPanel.build,
     the owner's decision); the page keeps each name as one line, handing APEX_BUILD_ENV. Their text is read in the module. */
  const mod = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'apexpanel.js'), 'utf8'));
  const mcount = text => mod.split(text).length - 1;
  const PAGE_BUILD = 'function buildAI(){ ApexPanel.build(APEX_BUILD_ENV); }';
  const BUILD = `function build(env){
  const wrap=document.getElementById('ai'); if(!wrap)return;
  if(root.ApexLocal&&root.ApexLocal.build(wrap,env)) return;
  const panelWas=env.apexPanelState();
  const q=(env.S().screen==='quiz'&&env.S().questions.length)?env.S().questions[env.S().qIdx]:null;
  const hist=env.chatFor(q);
  const session=env.apexSessionHtml(), kit=env.apexKit();
  if(busyThread&&!env.aiBusy&&busyThread.key===(q?q.id:'_general')) busyThread=null;
  kit.full=env.apexIsFull(); kit.busy=busyThread;
  const head=headHtml(q,kit,session);
  wrap.classList.toggle('has-session',!!session);`;
  const BRANCH = `  if(!env.cur().key && !env.apexHosted()) {
    wrap.innerHTML=setupPanelHtml(head,kit); env.bindSetup(); env.mountApexAvatar(); return; }
  env.apexPutPanel(wrap,panelHtml(head,q,hist,kit));
  wrap.querySelectorAll('[data-jump]').forEach(b=>b.onclick=()=>env.peekQuestion(b.dataset.jump));
  wrap.querySelectorAll('[data-jump-back]').forEach(b=>b.onclick=()=>env.jumpTo(b.dataset.jumpBack));
  env.bindChat(q);
  env.apexPanelRestore(panelWas);
  env.mountApexAvatar();
}`;
  const MEMO = `function figsFor(hits,lastBot,hist,env){
${' '.repeat(2)}`;
  ok('buildAI() reads the panel\'s state and the thread, makes the kit once, tells it whether Apex is full screen and which thread a reply is for (forgotten once that thread is seen with the reply in it), and draws the head first, with the session in it (the master Apex Brain)', mcount(BUILD) === 1 && count(PAGE_BUILD) === 1 && count('function buildAI(') === 1);
  ok('then, with no key, the setup, bound; otherwise the panel, its questions wired to peekQuestion() and its way back to a reply to jumpTo(), the chat bound, the state restored, the avatar started', mcount(BRANCH) === 1 && mod.indexOf(BRANCH) > mod.indexOf(BUILD) && mod.indexOf(BRANCH) - mod.indexOf(BUILD) < BUILD.length + 200);
  ok('the module is written into the page once, above apexKit() and buildAI()', count(SLOT) === 1 && page.indexOf(SLOT) < page.indexOf('const apexKit=') && page.indexOf(SLOT) < page.indexOf(PAGE_BUILD));
  ok('the kit is made at each drawing, never kept: a function, called by buildAI() alone, through APEX_BUILD_ENV', count(KIT) === 1 && count('apexKit') === 3 && count('apexKit:()=>apexKit()') === 1 && count('apexKit()') === 1 && mcount('apexKit') === 1 && mcount('env.apexKit()') === 1, count('apexKit') + ' ' + count('apexKit()') + ' ' + mcount('env.apexKit()'));
  const handed = String(g1(page, /const apexKit=\(\)=>\(\{([^}]*)\}\);/)).replace(/\s+/g, '');
  ok('the kit is the seventeen names the module was seen to ask for of the page, each under its own name', KIT_READS.size === 19 && handed.split(',').concat(['busy', 'full']).sort().join(' ') === [...KIT_READS].sort().join(' '), handed);
  const memo = g1(mod, /(function figsFor\(hits,lastBot,hist,env\)\{[\s\S]*?\n\})/) || '';
  ok('the figures\' memo is the module\'s: keyed on the notes, the reply\'s length and whether one is being written, kept in figMemo, which figsFor alone writes', memo.startsWith(MEMO) && memo.includes("const figKey=hits.map(h=>h.id).join(',')+'|'+lastBot.length+'|'+(env.aiBusy?1:0);") && memo.includes('if(figMemo.key!==figKey){') && memo.endsWith('  return figMemo.figs;\n}') && mcount('let figMemo={key:null,figs:[]};') === 1 && mcount('figMemo=') === 2 && count('apexFigMemo') === 0
     && count('function apexFigsFor(hits,lastBot,hist){ return ApexPanel.figsFor(hits,lastBot,hist,APEX_BUILD_ENV); }') === 1, memo.slice(0, 80));
  ok('and finds none while a reply is being written or with no thread, three at most, none the reply already placed', memo.includes("figMemo={ key:figKey, figs:(hist.length&&!env.aiBusy)\n      ? env.refFiguresForHits(hits,3).filter(f=>lastBot.indexOf('refimg://'+f.key)<0)\n      : [] };"));
  const all = headOf(Q) + panel(Q, HIST) + setup();
  const handlers = [...new Set(actionsOf(all))].sort();
  ok('its markup names three actions, and carries no inline handler', J(handlers) === J(['openFigureFrom', 'toggleAI', 'toggleApexFull']) && inlineOf(all).length === 0, handlers.join(' ') + ' · inline: ' + (inlineOf(all).join(' ') || 'none'));
  ok('and each is a function the page declares, once', handlers.length > 0 && handlers.every(n => count('function ' + n + '(') === 1), handlers.map(n => n + ':' + count('function ' + n + '(')).join(' '));
  /* Each in the page's ACTIONS table once, calling the page's function of that name; a figure hands itself, as its
     handler's (this) did, so openFigureFrom() can bring the figures around it. */
  const TABLE = { openFigureFrom: 'openFigureFrom:el=>openFigureFrom(el),', toggleAI: 'toggleAI:()=>toggleAI(),', toggleApexFull: 'toggleApexFull:()=>toggleApexFull(),' };
  const table = (page.match(/const ACTIONS=\{([\s\S]*?)\n\};/) || [])[1] || '';
  ok('each is in the page\'s ACTIONS table once, calling the page\'s function of that name; a figure is handed itself',
     handlers.length === 3 && handlers.every(n => table.split(TABLE[n] || '\u0000').length === 2), handlers.map(n => n + ':' + (table.split(TABLE[n] || '\u0000').length - 1)).join(' '));
  /* The gathering is src/ui/figzoom.js's (FigZoom.gather), read with its comments blanked like the page. */
  const figzoom = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'figzoom.js'), 'utf8'));
  ok('and openFigureFrom() gathers the figures that name its action, with the pearl\'s',
     figzoom.split(`querySelectorAll('figure[data-action="openFigureFrom"],.ref-fig[data-action="openFigureFrom"]')`).length === 2
     /* openFigureFrom() is one line into src/ui/figviewer.js since E1 part 7k, which gathers through the page's FigZoom. */
     && count('function openFigureFrom(el){ return FigViewer.openFrom(el,FIG_VIEWER_ENV); }') === 1
     && blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'figviewer.js'), 'utf8')).split('const g=env.FigZoom().gather(el);').length === 2);
  /* Found by the page, or by what moved out of it in E1 parts 7p and 7q: the stream's reading (src/core/apexwire.js) and the
     panel's wiring (src/app/apexpanel.js), each read with its comments blanked. */
  const moved = ['src/core/apexwire.js', 'src/app/apexpanel.js'].map(f => blankComments(fs.readFileSync(path.join(__dirname, '..', f), 'utf8')));
  const found = id => count("getElementById('" + id + "')") + moved.reduce((n, t) => n + t.split("getElementById('" + id + "')").length - 1, 0);
  const IDS = ['apexAvatar', 'aiBody', 'aiLive', 'aiFigWrap', 'aiFigs', 'aiFigList', 'aiChips', 'aiMore', 'aiIn', 'aiSend'];
  ok('the ids the page finds again are each drawn once: the avatar, the conversation, the figures, the prompts, the box', IDS.every(id => times(headOf(Q) + panel(Q, HIST, { aiBusy: true }), 'id="' + id + '"') === 1) && IDS.every(id => found(id) >= 1 || id === 'aiFigList'), IDS.map(id => id + ':' + found(id)).join(' '));
  const WORDS = ['Cardiology tutor', 'Ask me anything about the item', 'Reused explanation · matching context', 'from those notes', 'Explain draft · no tools', 'Clear thread', 'called directly from this device'];
  ok('and the panel\'s own words are no longer in the page', WORDS.every(t => count(t) === 0), WORDS.map(t => count(t)).join(' '));

  /* The setup's markup is src/app/apexsetup.js since roadmap E1 moved setupHtml() there: the module, the page's one line
     into it and the env it hands over are read as they ship.
     The page's own lines over its own helpers, prompts, providers and markdown (src/core/markdown.js) and its own
     visionBadge() over the real Vision: two drawings with a thread whose notes have figures, then a third with a
     reply being written, then one where the key is gone. */
  const whole = (from, to) => { const a = page.indexOf(from); if (a < 0 || page.indexOf(from, a + 1) >= 0) return '\nthrow new Error("not in the page once: ' + from.replace(/["\\]/g, '') + '");\n'; const b = page.indexOf(to, a); return raw.slice(a, b + to.length); };
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const parts = [read('src/core/textkit.js'), read('src/core/markdown.js'), read('src/core/vision.js'), read('src/core/imagesize.js'), read('src/core/refassets.js'), whole('function refImgSize(key,src){', '\n'), whole('const REF_IMG_ENV=', '\n'), whole('function refImgAttrs(key,src){', '\n'), whole('function icon(name, cls){', '\n'), whole('const e=s=>', '\n'), whole('function clip(s,n){', '\n'),
    whole('const PROVIDERS=[', '\n];'), whole('const MODELS={', '\n};'), read('src/core/apexwire.js'), whole('function cur(){', '\n'), whole('function apexHosted(){', '\n'), whole('const APEX_ASK={', '\n};'), whole('const CHIPS=[', '\n];'),
    whole('function chatFor(q){', '\n'), whole('const APEX_CHAT_ENV={', '};\n'), whole('const APEX_LOCAL_ENV=', '\n'), whole('function apexLocalHtml(inTray){', '\n'), whole('function apexIsFull(){', '\n'), whole('function visionBadge(q){', '\n'), read('src/app/quiz.js'), whole('function figsHeld(q){', '\n'), whole('const KEY_PREFIX=', '\n'), read('src/app/apexsetup.js'), whole('function setupHtml(p){', '\n'), whole('const APEX_SETUP_ENV={', '};'), whole('function md(t){', '\n'),
    read('src/app/apexpanel.js'), whole('const apexKit=()=>', 'icon});'), whole('function buildAI(){', '\n'), whole('function apexFigsFor(', '\n'), whole('const APEX_BUILD_ENV={', '};\n')].join('\n');
  const log = [];
  const classes = [];
  const wrap = { innerHTML: '', classList: { toggle: (c, on) => classes.push(c + ' ' + on) }, querySelectorAll: () => [...wrap.innerHTML.matchAll(/data-jump="([^"]*)"/g)].map(m => ({ dataset: { jump: m[1] } })) };
  const ctx = {
    location: { protocol: 'https:' }, document: { getElementById: id => (id === 'ai' ? wrap : id === 'shell' ? { classList: { contains: c => c === 'ai-full' && ctx.FULL } } : null) },
    S: { screen: 'quiz', questions: [{ id: 'Q1', ch: 'Valves & more', n: 12, img: 1 }], qIdx: 0, answered: true }, REF: [1, 2], AI_GROUNDED: false, FULL: false,
    AI: { provider: 'gemini', gemini: { key: '', model: 'gemini-2.5-flash' }, openai: { key: '', model: '' } }, CHATS: {},
    aiBusy: false, lastHits: [{ kind: 'r', id: 'n1', title: 'Valve note' }, { kind: 'q', id: 'Q9', ch: 'Heart failure', n: 4 }], lastHitsKey: 'Q1', apexChipsOpen: false, apexFigsOpen: true,
    dueQuestions: () => [1, 2], refImgSrc: k => 'data:x/' + k, checkClaudeSession: () => {},
    refFiguresForHits: (hits, n) => (log.push('figures ' + hits.map(h => h.id).join(',') + ' ' + n), [{ key: 'f1', dataUrl: 'data:image/png;base64,F1', caption: 'Valve <cap>', noteTitle: 'Valve note' }, { key: 'f2', dataUrl: 'data:image/png;base64,F2', caption: 'Placed', noteTitle: 'Valve note' }]),
    apexPanelState: () => (log.push('state'), { s: 1 }), apexPanelRestore: st => log.push('restore ' + J(st)), bindChat: q => log.push('bindChat ' + (q && q.id)), bindSetup: () => log.push('bindSetup'),
    /* The page's apexPutPanel() keeps the conversation that is scrolling and puts the rest in around it; a page's
       nodes are tests/verify-apexpage.js's to hold. Here the panel is its markup, put in whole. */
    apexPutPanel: (w, html) => { w.innerHTML = html; },
    mountApexAvatar: () => log.push('avatar'), peekQuestion: id => log.push('peek ' + id), apexSessionHtml: () => '[SESSION]', onSession: () => false,
  };
  ctx.window = ctx; vm.createContext(ctx);
  const ask = code => { try { return vm.runInContext(code, ctx); } catch (err) { return 'THREW ' + err.message; } };
  const loaded = ask(parts + '\nCHATS.Q1=[{role:"user",content:"Why?"},{role:"assistant",content:"See refimg://f2 and **this**"}];\n"loaded"');
  log.length = 0; ask('buildAI()');
  const first = wrap.innerHTML, firstLog = log.slice();
  ok('the page\'s own buildAI() draws the panel: what it is answering from, the thread as markdown, the actions on this device in the tray', loaded === 'loaded' && /<span class="ai-sub">\s*This question · sees 1 figure<\/span>/.test(first) && first.includes('<div class="msg user">Why?</div>') && first.includes('<strong>this</strong>') && first.includes('Review due cards (2)'), String(loaded).slice(0, 60) + ' · ' + g1(first, /<span class="ai-sub">([^<]*)/));
  ok('the caution ends it, with no model line; the prompt for a question answered is there', first.endsWith('check anything that changes care.</div></div>') && !first.includes('ai-powered') && first.includes('data-chip="2">Why did I pick that?</button>'), first.slice(-80));
  ok('the figures from the notes drawn on, less the one the reply placed, open as the page left them', times(first, '<figure class="ai-fig"') === 1 && first.includes('alt="Valve &lt;cap&gt;"') && first.includes('<div class="fig-strip open" id="aiFigWrap">') && first.includes('1 figure from those notes'));
  ok('and the page then wires the question drawn on, binds the chat to the question, restores what it read, and starts the avatar, in that order', J(firstLog) === J(['state', 'figures n1,Q9 3', 'bindChat Q1', 'restore {"s":1}', 'avatar']), J(firstLog));
  log.length = 0; ask('buildAI()');
  ok('the panel is marked as holding a session when it does (full screen gives it a column)', classes[classes.length - 1] === 'has-session true', J(classes));
  ok('the session is in the head, after Apex\'s name and before its buttons, before the conversation', /<\/span><\/span><\/div>\[SESSION\]<div class="ai-ctl">[\s\S]*?<\/div><\/div><div class="ai-body"/.test(first.replace(/\s*\n\s*/g, '')), (first.match(/.{40}\[SESSION\].{30}/) || ['no session'])[0]);
  ok('drawn again with nothing changed, the same panel, and the figures are not looked for again', wrap.innerHTML === first && !log.some(l => l.startsWith('figures')), J(log));
  log.length = 0; ask('aiBusy=true; buildAI()');
  const busyLog = log.slice(); log.length = 0; ask('aiBusy=false; buildAI()');
  /* The memo is the module's own since E1 part 7r: that it was kept for the reply in progress is seen in the next drawing,
     which, the reply done, looks the figures up again (the key it holds says one is being written). */
  ok('with a reply being written: the dots, Stop, no figures, none looked for, and the memo kept for this reply in progress', busyLog.indexOf('state') === 0 && !busyLog.some(l => l.startsWith('figures')) && J(log.filter(l => l.startsWith('figures'))) === J(['figures n1,Q9 3']), J([busyLog, log]));
  ask('aiBusy=true; buildAI()');
  ok('and it was drawn with the dots and Stop, and no figures', wrap.innerHTML.includes('id="aiLive"') && wrap.innerHTML.includes('aria-label="Stop generating"') && !wrap.innerHTML.includes('fig-strip'));
  log.length = 0; ask('aiBusy=false; location.protocol="file:"; buildAI()');
  ok('with no key and no site to call through: the setup, bound, with no conversation', wrap.innerHTML.includes('id="aiKey"') && !wrap.innerHTML.includes('id="aiBody"') && wrap.innerHTML.endsWith('check anything that changes care.</div>') && J(log) === J(['state', 'bindSetup', 'avatar']), J(log));
  ok('and on the setup screen too, in the head', /<\/div>\[SESSION\]<div class="ai-ctl">/.test(wrap.innerHTML.replace(/\s*\n\s*/g, '')) && wrap.innerHTML.indexOf('[SESSION]') < wrap.innerHTML.indexOf('id="aiKey"'));
}

head('the actions on this device and the tool chips, moved from the page');
{
  /* Each expected string is what the page's own apexLocalHtml() and toolStrip() drew before they moved, over the same invented
     state, with the real escape and icons (src/core/textkit.js). */
  const GOLD = {
   "plain": "<div class=\"src-strip\" data-apex-local-actions role=\"group\" aria-label=\"On this device — no AI request\">\n    <span class=\"src-lbl\">On this device · no AI request</span>\n    <button type=\"button\" class=\"src-pill\" data-action=\"apexLocalAction\" data-local=\"notes\" >Find notes</button><button type=\"button\" class=\"src-pill\" data-action=\"apexLocalAction\" data-local=\"bank\" >Find questions</button><button type=\"button\" class=\"src-pill\" data-action=\"apexLocalAction\" data-local=\"progress\" >My progress</button><button type=\"button\" class=\"src-pill\" data-action=\"apexLocalAction\" data-local=\"review\" disabled>No cards due</button>\n  </div>",
   "busy": "<div class=\"src-strip\" data-apex-local-actions role=\"group\" aria-label=\"On this device — no AI request\">\n    <span class=\"src-lbl\">On this device · no AI request</span>\n    <button type=\"button\" class=\"src-pill\" data-action=\"apexLocalAction\" data-local=\"notes\" disabled>Find notes</button><button type=\"button\" class=\"src-pill\" data-action=\"apexLocalAction\" data-local=\"bank\" disabled>Find questions</button><button type=\"button\" class=\"src-pill\" data-action=\"apexLocalAction\" data-local=\"progress\" disabled>My progress</button><button type=\"button\" class=\"src-pill\" data-action=\"apexLocalAction\" data-local=\"review\" disabled>No cards due</button>\n  </div>",
   "tray": "<div class=\"src-strip\" data-apex-local-actions role=\"group\" aria-label=\"On this device — no AI request\">\n    <span class=\"src-lbl\">On this device · no AI request</span>\n    <button type=\"button\" class=\"src-pill\" data-action=\"apexLocalAction\" data-local=\"notes\" >Find notes</button><button type=\"button\" class=\"src-pill\" data-action=\"apexLocalAction\" data-local=\"bank\" >Find questions</button><button type=\"button\" class=\"src-pill\" data-action=\"apexLocalAction\" data-local=\"progress\" >My progress</button><button type=\"button\" class=\"src-pill\" data-action=\"apexLocalAction\" data-local=\"review\" >Review due cards (2)</button>\n  </div>",
   "trayAsks": "<div class=\"src-strip sb-asks\" role=\"group\" aria-label=\"Ask Apex about this session\"><span class=\"src-lbl\">This session</span><button class=\"src-pill sb-ask\" type=\"button\" data-action=\"apexAsk\" data-ask=\"This session on X: 0 right and 0 wrong of 0 answered, 0 to go. What should I study next, and why?\">What should I study next?</button><button class=\"src-pill sb-ask\" type=\"button\" data-action=\"apexAsk\" data-ask=\"Quiz me with three short questions on X, one at a time, and wait for my answer to each.\">Quiz me</button></div><div class=\"src-strip\" data-apex-local-actions role=\"group\" aria-label=\"On this device — no AI request\">\n    <span class=\"src-lbl\">On this device · no AI request</span>\n    <button type=\"button\" class=\"src-pill\" data-action=\"apexLocalAction\" data-local=\"notes\" >Find notes</button><button type=\"button\" class=\"src-pill\" data-action=\"apexLocalAction\" data-local=\"bank\" >Find questions</button><button type=\"button\" class=\"src-pill\" data-action=\"apexLocalAction\" data-local=\"progress\" >My progress</button><button type=\"button\" class=\"src-pill\" data-action=\"apexLocalAction\" data-local=\"review\" >Review due cards (2)</button>\n  </div>",
   "tools": "<div class=\"tool-run\"><span class=\"tool-chip\"><svg class=\"icon icon-sm\" aria-hidden=\"true\"><use href=\"#i-zap\"></use></svg> searching your bank</span><span class=\"tool-chip\"><svg class=\"icon icon-sm\" aria-hidden=\"true\"><use href=\"#i-zap\"></use></svg> remembering that</span><span class=\"tool-chip\"><svg class=\"icon icon-sm\" aria-hidden=\"true\"><use href=\"#i-zap\"></use></svg> unknown_tool</span></div>"
  };
  const T = require('../src/core/textkit.js').TextKit;
  const esc = s => T.esc(s), icon = (n, c) => T.icon(n, c);
  const val = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
  let asksAsked = 0;
  const env = o => Object.assign({ due: () => 0, onSession: () => false, asks: () => (asksAsked++, '[ASKS]'), busy: () => false, e: esc }, o);
  ok('the row is the page\'s, to the byte: nothing due, two due, and everything disabled while Apex writes',
     val(() => M.localHtml(false, env())) === GOLD.plain && val(() => M.localHtml(false, env({ due: () => 2 }))) === GOLD.tray && val(() => M.localHtml(false, env({ busy: () => true }))) === GOLD.busy);
  const SB = require('../src/ui/sessionbrain.js').SessionBrain;
  const model = { n: 3, qIdx: 1, states: [], items: [1, 2, 3], chapter: 'X', resumed: false };
  asksAsked = 0;
  ok('in the tray on a question, the session\'s asks come first, as the page drew them', val(() => M.localHtml(true, env({ due: () => 2, onSession: () => true, asks: () => SB.asksHtml(model, esc) }))) === GOLD.trayAsks);
  asksAsked = 0;
  const off = [val(() => M.localHtml(true, env())), val(() => M.localHtml(false, env({ onSession: () => true })))];
  ok('and only there: off a question, or out of the tray, the asks are not drawn, nor asked for', off.every(h => !h.includes('[ASKS]')) && asksAsked === 0, `${asksAsked} asks`);
  const LABELS = { search_question_bank: 'searching your bank', remember: 'remembering that' };
  const trace = [{ kind: 'call', name: 'search_question_bank' }, { kind: 'result', name: 'x' }, { kind: 'call', name: 'remember' }, { kind: 'call', name: 'unknown_tool' }];
  ok('the chips are the page\'s, to the byte: each call by its label or its name, results left out', val(() => M.toolStripHtml(trace, LABELS, { icon, e: esc })) === GOLD.tools);
  ok('no call, no strip', val(() => M.toolStripHtml([{ kind: 'result', name: 'x' }], LABELS, { icon, e: esc })) === '' && val(() => M.toolStripHtml([], LABELS, { icon, e: esc })) === '');
  ok('a name that is not a label is escaped', val(() => M.toolStripHtml([{ kind: 'call', name: '<b>' }], {}, { icon, e: esc })).includes('&lt;b&gt;'));
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const n = t => page.split(t).length - 1;
  const LOCAL = 'function apexLocalHtml(inTray){ return ApexPanel.localHtml(inTray,APEX_LOCAL_ENV); }', TOOLS = 'function toolStrip(){ return ApexPanel.toolStripHtml(toolTrace,TOOL_LABEL,{icon,e}); }';
  const ENV = "const APEX_LOCAL_ENV={due:()=>dueQuestions().length,onSession:()=>onSession(),asks:()=>SessionBrain.asksHtml(sessionBrainModel(),e),busy:()=>aiBusy,e:s=>e(s)};";
  ok('the page keeps apexLocalHtml() and toolStrip() as one line each, defined once, beside the env the row is handed, and no copy of either',
     n(LOCAL) === 1 && n(TOOLS) === 1 && n(ENV) === 1 && n('function apexLocalHtml(') === 1 && n('function toolStrip(') === 1 && n('data-apex-local-actions') === 0 && n('class="tool-run"') === 0,
     [n(LOCAL), n(TOOLS), n(ENV), n('data-apex-local-actions'), n('class="tool-run"')].join(' '));
}

head('the conversation, moved from the page in E1, part 7q: the thread, the box and its controls, a message sent, an ask, grounded mode');
{
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'apexpanel.js'), 'utf8');
  const el = (id, over = {}) => { const cls = new Set(over.cls || []); const e = Object.assign({ id, value: '', style: {}, attrs: {}, dataset: {}, scrollHeight: 300,
    classList: { toggle: (c, on) => { (on === undefined ? !cls.has(c) : on) ? cls.add(c) : cls.delete(c); }, contains: c => cls.has(c), add: c => cls.add(c) },
    setAttribute: (k, v) => { e.attrs[k] = v; }, focus: () => { e.focused = true; }, querySelectorAll: () => over.chips || [] }, over); e.cls = cls; return e; };
  const world = (over = {}) => {
    const log = [], els = {};
    ['aiIn', 'aiSend', 'aiMore', 'aiChips', 'aiFigs', 'aiFigWrap'].forEach(id => { els[id] = el(id); });
    const chips = ['explain', 'clear', '1'].map(c => el('chip-' + c, { dataset: { chip: c } }));
    els.ai = el('ai', { chips }); els.shell = el('shell', { cls: over.open ? ['ai-open'] : [] });
    (over.missing || []).forEach(id => { delete els[id]; });
    const c = { document: { getElementById: id => els[id] || null, querySelectorAll: () => [] },
      localStorage: { setItem: (k, v) => log.push('store ' + k + '=' + v) } };
    c.window = c; vm.createContext(c); vm.runInContext(SRC, c);
    const CHATS = over.CHATS || {};
    const env = { APEX_SHARING: () => ({ request: send => { send(); return true; }, origin: () => ({ provider: "gemini", route: "direct", grounded: false }), revoke() {} }), aiBusy: !!over.busy, AI_GROUNDED: !!over.grounded, apexChipsOpen: false, apexFigsOpen: false, lastHits: null, lastHitsKey: null,
      CHATS: () => CHATS, AI_CHAT: () => 'chat-key', CHIPS: () => [['A', 'first prompt'], ['B', 'second prompt']], REF: () => over.REF || [{ id: 'r1' }], APEX_ASK: () => ({ why: 'WHY?', misses: 'MISSES?' }),
      S: () => over.S || { screen: 'quiz', questions: [{ id: 'Q1' }, { id: 'Q2' }], qIdx: 1 },
      aiAbort: () => (over.noAbort ? null : { abort: () => log.push('abort') }), apexSetState: st => log.push('state ' + st), apexAway: () => !!over.away,
      apexTrim: h => { log.push('trim ' + h.length); return h; }, refFenceRoll: () => log.push('roll'), saveJSON: (k, v) => log.push('save ' + k + ' ' + J(v)),
      retrievedContext: (t, q) => { if (over.searchThrows) throw new Error('index'); log.push('search ' + t + ' ' + (q && q.id)); return { text: '+ctx', hits: ['h1'] }; },
      buildAI: () => log.push('buildAI busy=' + env.aiBusy), streamReply: (q, h, x, o) => log.push('reply ' + (q && q.id) + ' ' + h.length + ' ' + x + ' ' + o),
      toggleAI: () => { log.push('toggleAI'); els.shell.cls.add('ai-open'); }, apexReady: () => over.ready !== false, toast: m => log.push('toast ' + m),
      askApex: p => { log.push('askApex ' + p); return 'asked'; } };
    env.fire = (t, x) => { log.push('fire ' + t + (x ? ' explain' : '')); };
    env.chatFor = q => c.ApexPanel.chatFor(q, env);
    return { P: c.ApexPanel, env, log, els, chips, CHATS, c };
  };
  { const w = world(); const t1 = w.P.chatFor({ id: 'Q1' }, w.env), t2 = w.P.chatFor({ id: 'Q1' }, w.env), g = w.P.chatFor(null, w.env);
    ok('a question\'s thread is made once and kept; away from a question, the general one', t1 === t2 && Array.isArray(t1) && w.CHATS.Q1 === t1 && w.CHATS._general === g && t1.length === 0); }
  { const w = world(); w.P.bindChat({ id: 'Q1' }, w.env); const ta = w.els.aiIn;
    ta.value = 'Why'; ta.oninput(); ta.value = '  '; ta.oninput();
    ok('typing grows the box to its text, 120 px at most, and the avatar listens while there are words', ta.style.height === '120px' && J(w.log) === J(['state listening', 'state idle']), J([ta.style.height, w.log]));
    w.log.length = 0; let prevented = 0; ta.value = 'Ask this';
    ta.onkeydown({ key: 'Enter', shiftKey: true, preventDefault: () => prevented++ }); ta.onkeydown({ key: 'Enter', shiftKey: false, preventDefault: () => prevented++ });
    w.els.aiSend.onclick();
    ok('Enter sends what is in the box (Shift-Enter does not), and so does the send button', J(w.log) === J(['fire Ask this', 'fire Ask this']) && prevented === 1, J(w.log));
    w.log.length = 0; w.env.aiBusy = true; ta.oninput(); w.els.aiSend.onclick();
    ok('while a reply is being written the avatar is left alone, and the button stops the reply', J(w.log) === J(['abort']), J(w.log));
    w.log.length = 0; w.els.aiMore.onclick();
    const chipsOpen = [w.env.apexChipsOpen, w.els.aiChips.cls.has('open'), w.els.aiMore.cls.has('on'), w.els.aiMore.attrs['aria-expanded']];
    w.els.aiMore.onclick();
    ok('the prompts open and close in place, said to assistive technology', J(chipsOpen) === J([true, true, true, 'true']) && w.env.apexChipsOpen === false && !w.els.aiChips.cls.has('open') && w.els.aiMore.attrs['aria-expanded'] === 'false' && w.log.length === 0, J(chipsOpen));
    w.els.aiFigs.onclick();
    ok('so do the figures, without drawing the panel again', w.env.apexFigsOpen === true && w.els.aiFigWrap.cls.has('open') && w.els.aiFigs.attrs['aria-expanded'] === 'true' && w.log.length === 0, J(w.log));
    w.env.aiBusy = false; w.CHATS.Q1 = [{ role: 'user', content: 'x' }]; ta.value = 'my draft';
    w.chips[0].onclick(); ta.value = ''; w.chips[0].onclick(); w.chips[2].onclick(); w.chips[1].onclick();
    ok('Explain sends the draft explain-only, or puts the cursor in an empty box; a numbered prompt sends its text; Clear empties this thread, saves and redraws',
       J(w.log) === J(['fire my draft explain', 'fire second prompt', 'save chat-key {}', 'buildAI busy=false']) && ta.focused === true && !('Q1' in w.CHATS), J(w.log));
    const bare = world({ missing: ['aiIn', 'aiSend', 'aiMore', 'aiFigs'] }); let threw = '';
    try { bare.P.bindChat(null, bare.env); } catch (err) { threw = err.message; }
    ok('a panel without the box or its controls is bound without a fault', threw === '', threw); }
  { const w = world({ CHATS: { Q2: [{ role: 'user', content: 'before' }] } }); w.els.aiIn.value = ' Why B? '; w.els.aiIn.style.height = '80px';
    w.P.fire(' Why B? ', true, w.env);
    ok('the fence rolls and retrieval finishes before saving, clearing the draft and requesting the reply',
       J(w.log) === J(['roll', 'search Why B? Q2', 'trim 1', 'save chat-key {"Q2":[{"role":"user","content":"before"},{"role":"user","content":"Why B?","apexOrigin":{"provider":"gemini","route":"direct","grounded":false}}]}', 'buildAI busy=true', 'reply Q2 2 +ctx true'])
       && w.els.aiIn.value === '' && w.els.aiIn.style.height === 'auto' && J(w.env.lastHits) === J(['h1']) && w.env.lastHitsKey === 'Q2' && w.env.aiBusy === true, J(w.log)); }
  { const w = world({ S: { screen: 'home', questions: [], qIdx: 0 }, searchThrows: true }); w.els.aiIn.value = 'a half-typed draft';
    let threw = ''; try { w.P.fire('A chip\'s prompt', false, w.env); } catch (err) { threw = err.message; }
    ok('away from a question, the general thread; a draft that is not what went is kept; a search that fails costs the context, not the message',
       threw === '' && w.els.aiIn.value === 'a half-typed draft' && w.CHATS._general.length === 1 && w.env.lastHitsKey === '_general' && J(w.env.lastHits) === '[]' && w.log[w.log.length - 1] === 'reply null 1  false', J(w.log)); }
  for (const explain of [false, true]) {
    const send = (grounded, hits) => {
      const w = world({ grounded });
      w.env.retrievedContext = () => ({ text: '+evidence', hits });
      let sent;
      w.env.streamReply = (q, hist, context) => { sent = context; };
      w.P.fire('At the limit?', explain, w.env);
      return sent;
    };
    const context = send(true, ['note']);
    ok('Grounded ' + (explain ? 'Explain' : 'Send') + ' distinguishes covered boundaries from missing evidence',
       (explain ? context.endsWith('+evidence') : context.startsWith('+evidence\n\n')) &&
       context.includes('strict and inclusive limits') &&
       context.includes('only the unsupported parts') && context.includes('Never combine a blanket refusal') &&
       context.includes('If notes conflict') && context.includes('If no part is supported'));
    ok('open and empty searches keep their original context', send(false, ['note']) === '+evidence' && send(true, []) === '+evidence');
  }
  { const cases = [false, true].map(explain => {
      const w = world({ grounded: true, searchThrows: true, CHATS: { Q2: [{ role: 'user', content: 'before' }] } });
      w.els.aiIn.value = '  amber?  ';
      w.env.lastHits = ['previous'];
      w.P.fire('amber?', explain, w.env);
      return !w.env.aiBusy && w.els.aiIn.value === '  amber?  ' && J(w.env.lastHits) === '["previous"]' &&
        J(w.CHATS.Q2) === '[{"role":"user","content":"before"}]' && w.log.length === 2 &&
        w.log[0] === 'roll' && /^toast .*could not search.*try again/i.test(w.log[1]) && !w.log[1].includes('index');
    });
    ok('a failed Grounded search leaves the draft and thread intact and stops Send and Explain', cases.every(Boolean)); }
  { const r = ['', '   ', null].map(t => { const w = world(); w.P.fire(t, false, w.env); return w.log.length; });
    const busy = world({ busy: true }); busy.P.fire('x', false, busy.env); const away = world({ away: true }); away.P.fire('x', false, away.env);
    ok('nothing is sent with nothing written, while a reply is on its way, or while a mock block is open', J(r) === '[0,0,0]' && busy.log.length === 0 && away.log.length === 0 && !away.CHATS._general); }
  { const ask = over => { const w = world(over); const r = w.P.ask('Explain', w.env); return [r, w.log]; };
    ok('an ask opens the panel and sends', J(ask({})) === J([true, ['toggleAI', 'fire Explain']]), J(ask({})));
    ok('with the panel open it only sends', J(ask({ open: true })) === J([true, ['fire Explain']]));
    ok('with no way to call a model the panel opens on its setup, and nothing is sent; nor while a reply is on its way', J(ask({ ready: false })) === J([false, ['toggleAI']]) && J(ask({ busy: true, open: true })) === J([false, []]));
    ok('in a mock block, or with no shell, nothing at all', J(ask({ away: true })) === J([false, []]) && J(ask({ missing: ['shell'] })) === J([false, []]));
    const w = world();
    ok('the two asks offered on a question and the results send the page\'s why and misses prompts through askApex', w.P.askWhy(w.env) === 'asked' && w.P.askMisses(w.env) === 'asked' && J(w.log) === J(['askApex WHY?', 'askApex MISSES?']), J(w.log)); }
  { const no = world({ REF: [] }); no.P.toggleGrounded(no.env);
    ok('grounded mode is refused while there are no notes: nothing changed, said why', no.env.AI_GROUNDED === false && J(no.log) === J(['toast Import your reference notes first — grounded mode has nothing to read yet.']), J(no.log));
    const w = world(); w.P.toggleGrounded(w.env); const on = w.log.slice(); w.log.length = 0; w.P.toggleGrounded(w.env);
    ok('on: kept on the device, the panel drawn, said; and off again', J(on) === J(['abort', 'store accsap12.grounded=1', 'buildAI busy=false', 'toast Grounded: Apex will answer only from your reference library.'])
       && J(w.log) === J(['abort', 'store accsap12.grounded=0', 'buildAI busy=false', 'toast Open mode: Apex will use its own knowledge again.']) && w.env.AI_GROUNDED === false, J([on, w.log]));
    const off = world({ REF: [], grounded: true }); off.P.toggleGrounded(off.env);
    ok('and turned off even when the notes are gone', off.env.AI_GROUNDED === false, J(off.log)); }

  /* The page's side: the one-line names, and APEX_CHAT_ENV, which the four modules' 7q parts are handed. */
  const app = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const LINES = ['function chatFor(q){ return ApexPanel.chatFor(q,APEX_CHAT_ENV); }', 'function bindChat(q){ ApexPanel.bindChat(q,APEX_CHAT_ENV); }',
    'function fire(text,explainOnly=false){ ApexPanel.fire(text,explainOnly,APEX_CHAT_ENV); }', 'function askApex(prompt){ return ApexPanel.ask(prompt,APEX_CHAT_ENV); }',
    'function askApexWhy(){ return ApexPanel.askWhy(APEX_CHAT_ENV); }', 'function askApexMisses(){ return ApexPanel.askMisses(APEX_CHAT_ENV); }',
    'function toggleGrounded(){ ApexPanel.toggleGrounded(APEX_CHAT_ENV); }'];
  ok('the page keeps the seven as one line each into ApexPanel', LINES.every(l => app.split(l).length === 2), LINES.filter(l => app.split(l).length !== 2).join(' | '));
  const envText = (app.match(/const APEX_CHAT_ENV=\{[\s\S]*?\};\n/) || [''])[0];
  ok('APEX_CHAT_ENV is made once, above the boot, which binds an open panel\'s chat', app.split('const APEX_CHAT_ENV={').length === 2 && app.indexOf('const APEX_CHAT_ENV={') < app.indexOf('(function boot(){'));
  const MARK = '/* Moved from the page in E1, part 7q', MARK2 = '/* THE CONVERSATION, moved from the page in E1, part 7q', MARK3 = '/* A LAPSED SIGN-IN, SAID AND RENEWED: moved from the page in E1, part 7q';
  const partOf = (f, mark) => { const t = fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); const a = t.indexOf(mark); const rest = t.slice(a);
    const ends = ['\nroot.', '/* THE PANEL ITSELF, moved from the page in E1, part 7r'].map(x => rest.indexOf(x)).filter(x => x > 0); return a < 0 ? '' : blankComments(rest.slice(0, Math.min(...ends))); };
  const parts = [partOf('src/app/apexpanel.js', MARK2), partOf('src/core/apexwire.js', MARK), partOf('src/core/apexturn.js', MARK), partOf('src/core/accessgate.js', MARK3)];
  const asked = [...new Set(parts.flatMap(t => [...t.matchAll(/\benv\.(\w+)/g)].map(m => m[1])))].sort();
  const given = [...new Set([...envText.matchAll(/[{,]\s*(?:get |set )?(\w+)\s*[:(]/g)].map(m => m[1]))].sort();
  ok('every part the four modules\' 7q parts ask of env, APEX_CHAT_ENV gives, and nothing more', parts.every(t => t.length > 0) && asked.length > 30 && J(asked) === J(given),
     J(asked.filter(k => !given.includes(k))) + ' / ' + J(given.filter(k => !asked.includes(k))));
  const LETS = ['aiBusy', 'lastHits', 'lastHitsKey', 'pendingNav', 'AI_GROUNDED', 'apexChipsOpen', 'apexFigsOpen'];
  const fns = given.filter(k => /^[a-z]/.test(k) && k !== 'aiAbort' && !LETS.includes(k));
  const vals = given.filter(k => !fns.includes(k) && !LETS.includes(k));
  /* startQuiz(ch,mode,deck) takes a deck flushNav never handed it: the due cards are asked for by chapter and mode, as in the page. */
  const arity = n => { if (n === 'startQuiz') return 2; const m = app.match(new RegExp('\\bfunction ' + n + '\\(([^)]*)\\)')) || app.match(new RegExp('\\bconst ' + n + '=\\(([^)]*)\\)=>'));
    return m ? (m[1].trim() ? m[1].split(',').length : 0) : -1; };
  const pc = { calls: [] }; vm.createContext(pc);
  const ran = (() => { try {
    vm.runInContext(fns.map(n => `function ${n}(){ calls.push('${n} ' + JSON.stringify([].slice.call(arguments))); return '${n}'; }`).join('\n') + '\n'
      + vals.map(v => `var ${v}='${v}';`).join('\n') + '\n' + LETS.map(v => `var ${v}='was ${v}';`).join('\n') + '\n' + envText.replace(/^const /, 'var '), pc);
    const E = pc.APEX_CHAT_ENV;
    const lent = LETS.map(k => E[k]); LETS.forEach(k => { E[k] = 'now ' + k; });
    const back = LETS.map(k => vm.runInContext(k, pc));
    return J([vals.every(v => E[v]() === v), fns.every(n => E[n]('a', 'b', 'c', 'd') === n), lent.every((v, i) => v === 'was ' + LETS[i]), back.every((v, i) => v === 'now ' + LETS[i]),
      pc.calls.every(cl => { const [n, args] = [cl.split(' ')[0], JSON.parse(cl.slice(cl.indexOf(' ') + 1))]; return args.length === arity(n) && args.every((x, i) => x === 'abcd'[i]); }) || pc.calls.filter(cl => { const [n, args] = [cl.split(' ')[0], JSON.parse(cl.slice(cl.indexOf(' ') + 1))]; return args.length !== arity(n); })]);
  } catch (err) { return 'THREW ' + err.message; } })();
  ok('APEX_CHAT_ENV, read from the page and run, hands the page\'s names, reads and writes its seven lets and views, and reaches each page function with every argument it takes',
     ran === J([true, true, true, true, true]), ran);
}

head('the panel itself, moved from the page in E1, part 7r: what survives a rebuild, the actions here, the figures\' memo, the avatars, full screen, open and shut');
{
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'apexpanel.js'), 'utf8');
  const node = (id, over = {}) => { const cls = new Set(over.cls || []); const n = Object.assign({ id, value: '', style: {}, scrollTop: 0, scrollHeight: 1000, clientHeight: 200, selectionStart: 0, selectionEnd: 0, log: [],
    classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle: c => { if (cls.has(c)) { cls.delete(c); return false; } cls.add(c); return true; } },
    focus: o => n.log.push('focus' + (o && o.preventScroll ? ' preventScroll' : '')), setSelectionRange: (a, b) => n.log.push('select ' + a + '-' + b),
    addEventListener: (t, f) => { n.listeners = n.listeners || {}; n.listeners[t] = f; } }, over); n.cls = cls; return n; };
  const world = (over = {}) => {
    const log = [], store = {}, els = {};
    ['aiIn', 'aiBody', 'shell', 'aiFab', 'apexAvatar', 'apexFabAvatar', 'markEl', 'doorEl'].forEach(id => { els[id] = node(id, (over.nodes || {})[id]); });
    (over.missing || []).forEach(id => { delete els[id]; });
    const doc = { activeElement: over.active ? els[over.active] : null, getElementById: id => els[id] || null,
      querySelector: sel => (sel === '#ai .ai-body' ? els.markEl : sel === '.home-door-apex' ? els.doorEl : null) };
    const c = { document: doc, localStorage: { setItem: (k, v) => { store[k] = v; } } };
    c.window = c; vm.createContext(c); vm.runInContext(SRC, c);
    let made = 0;
    const Apex = { avatar: (cv, o) => { const a = { n: ++made, cv: cv.id, o, st: o.state, destroyed: false, pulses: [], setState: x => { a.st = x; }, pulse: k => a.pulses.push(k), destroy: () => { a.destroyed = true; } }; return a; } };
    const env = { aiBusy: !!over.busy, apexAv: null, fabAvatar: null, homePage: over.homePage === undefined ? 0 : over.homePage,
      S: () => over.S || { screen: 'home' }, Apex: () => (over.noApex ? undefined : Apex), apexAtBottom: el => { log.push('atBottom ' + (el && el.id)); return !!over.atBottom; },
      apexAway: () => !!over.away, goNoteSearch: () => log.push('notes'), openSearch: () => log.push('bank'), goStats: () => log.push('progress'),
      dueQuestions: () => over.due || [], startQuiz: (ch, m) => log.push('quiz ' + ch + ' ' + m), refFiguresForHits: (h, n) => { log.push('figures ' + n); return over.figs || []; },
      buildAI: () => log.push('buildAI'), syncHomeMotion: () => log.push('motion'), apexOpensFull: () => !!over.opensFull,
      apexIsFull: () => c.ApexPanel.isFull(), toggleApexFull: () => { log.push('toggleFull'); c.ApexPanel.toggleFull(env); } };
    return { P: c.ApexPanel, env, log, store, els, doc };
  };
  { const w = world({ nodes: { aiIn: { value: 'half a question', selectionStart: 2, selectionEnd: 6 }, aiBody: { scrollTop: 340 } }, active: 'aiIn', atBottom: true });
    const st = w.P.panelState(w.env);
    ok('before a rebuild: the draft and its selection, the caret in the box, not reading, the scroll, and whether it was at the bottom (asked of the page)',
       J(st) === J({ text: 'half a question', start: 2, end: 6, focus: true, reading: false, top: 340, pinned: true }) && J(w.log) === J(['atBottom aiBody']), J(st));
    const r = world({ active: 'aiBody', missing: ['aiIn'] }).P; const none = world({ missing: ['aiIn', 'aiBody'] });
    ok('reading the conversation, or with no panel at all, it says so', r.panelState(world({ active: 'aiBody' }).env).reading === true
       && J(none.P.panelState(none.env)) === J({ text: '', start: 0, end: 0, focus: false, reading: false, top: 0, pinned: false }), J(none.P.panelState(none.env))); }
  { const w = world({ nodes: { aiIn: { scrollHeight: 90 }, aiBody: { scrollTop: 0, scrollHeight: 900 } } });
    w.P.panelRestore({ text: 'draft', start: 1, end: 3, focus: true, reading: true, top: 120, pinned: false }, w.env);
    ok('after it: the draft back at its height, the caret and selection back, the conversation focused without a jump, and the place kept',
       w.els.aiIn.value === 'draft' && w.els.aiIn.style.height === '90px' && J(w.els.aiIn.log) === J(['focus', 'select 1-3']) && J(w.els.aiBody.log) === J(['focus preventScroll']) && w.els.aiBody.scrollTop === 120, J([w.els.aiIn, w.els.aiBody.log, w.els.aiBody.scrollTop]));
    const sent = world(); sent.P.panelRestore({ text: '', start: 0, end: 0, focus: true, reading: false, top: 0, pinned: true }, sent.env);
    const away = world(); away.P.panelRestore({ text: '', start: 0, end: 0, focus: false, reading: false, top: 0, pinned: true }, away.env);
    ok('a question just sent leaves the box empty and the caret in it, and a box that did not have it is not given it',
       J(sent.els.aiIn.log) === J(['focus', 'select 0-0']) && away.els.aiIn.log.length === 0, J([sent.els.aiIn.log, away.els.aiIn.log]));
    const p = world({ nodes: { aiBody: { scrollTop: 0, scrollHeight: 900 } } }); p.P.panelRestore({ text: '', pinned: true }, p.env);
    ok('at the bottom it stays at the bottom; an empty draft is not written; nothing read is nothing put back', p.els.aiBody.scrollTop === 900 && p.els.aiIn.value === '' && p.els.aiIn.log.length === 0
       && (() => { try { p.P.panelRestore(null, p.env); return true; } catch (_) { return false; } })()); }
  { const act = (a, over) => { const w = world(over); w.P.localAction(a, w.env); return w.log; };
    ok('the actions here open the notes\' search, the bank\'s, progress, and the due cards', J(['notes', 'bank', 'progress'].map(a => act(a))) === J([['notes'], ['bank'], ['progress']]) && J(act('review', { due: [1] })) === J(['quiz null due']));
    ok('none while a reply is on its way or a mock block is open, and no review with nothing due', act('notes', { busy: true }).length === 0 && act('notes', { away: true }).length === 0 && act('review', {}).length === 0); }
  { const w = world({ figs: [{ key: 'a' }, { key: 'b' }] }), hits = [{ id: 'n1' }];
    const first = w.P.figsFor(hits, 'see refimg://b', [1], w.env), again = w.P.figsFor(hits, 'see refimg://b', [1], w.env);
    ok('the figures from the notes drawn on, three asked for, less the one the reply placed; the same notes and reply are not looked up again',
       J(first) === J([{ key: 'a' }]) && again === first && J(w.log) === J(['figures 3']), J([first, w.log]));
    const longer = w.P.figsFor(hits, 'see refimg://b and refimg://a', [1], w.env);
    w.env.aiBusy = true; const busy = w.P.figsFor(hits, 'see refimg://b', [1], w.env); w.env.aiBusy = false; const empty = w.P.figsFor([{ id: 'n2' }], '', [], w.env);
    ok('while a reply is written, none and none looked for; a longer reply is looked up again; with no thread, none', J(busy) === '[]' && J(longer) === '[]' && J(empty) === '[]' && J(w.log) === J(['figures 3', 'figures 3']), J(w.log)); }
  { const w = world({ busy: true }); w.P.mountAvatar(w.env); const a1 = w.env.apexAv; w.env.aiBusy = false; w.P.mountAvatar(w.env); const a2 = w.env.apexAv;
    ok('the panel\'s avatar is made again with each drawing, the last one destroyed, thinking while a reply is written', a1.cv === 'apexAvatar' && a1.st === 'thinking' && a1.destroyed === true && a2.st === 'idle' && a2.destroyed === false && a2.n === 2, J([a1, a2]));
    const gone = world({ missing: ['apexAvatar'] }); gone.env.apexAv = a2; gone.P.mountAvatar(gone.env);
    ok('with no canvas, the old one destroyed and none made', gone.env.apexAv === null && a2.destroyed === true);
    w.P.mountFab(w.env); const fab = w.env.fabAvatar; w.P.mountFab(w.env);
    ok('the floating button\'s avatar is made once, small and badged, and pulses to the touch', fab && fab.cv === 'apexFabAvatar' && fab.o.size === 26 && fab.o.badge === true && w.env.fabAvatar === fab
       && (w.els.aiFab.listeners.pointerenter(), w.els.aiFab.listeners.pointerdown(), J(fab.pulses) === '[2,4]'), J(fab && fab.pulses));
    w.P.setState('speaking', w.env); w.P.pulse(3, w.env);
    ok('both avatars are told one state; the panel\'s alone pulses with the words', a2.st === 'speaking' && fab.st === 'speaking' && J(a2.pulses) === '[3]' && J(fab.pulses) === '[2,4]');
    const bare = world(); let threw = ''; try { bare.P.setState('tool', bare.env); bare.P.pulse(1, bare.env); } catch (err) { threw = err.message; }
    const noApex = world({ noApex: true }); noApex.P.mountFab(noApex.env); const noCv = world({ missing: ['apexFabAvatar'] }); noCv.P.mountFab(noCv.env);
    ok('with no avatar, telling it is nothing; with no avatar script or no canvas, the button has none', threw === '' && noApex.env.fabAvatar === null && noCv.env.fabAvatar === null, threw); }
  { const w = world();
    const was = w.P.isFull(); w.P.toggleFull(w.env);
    ok('full screen opens the panel too, is remembered with it, hides the floating button, draws the panel and asks Home\'s motion again',
       was === false && w.P.isFull() === true && w.els.shell.cls.has('ai-open') && w.store['accsap12.aifull'] === '1' && w.store['accsap12.aiopen'] === '1' && w.els.aiFab.style.display === 'none' && J(w.log) === J(['buildAI', 'motion']), J([w.store, w.log]));
    w.P.toggleFull(w.env);
    ok('and back beside the question, the panel still open', w.P.isFull() === false && w.els.shell.cls.has('ai-open') && w.store['accsap12.aifull'] === '0');
    const none = world({ missing: ['shell'] }); none.P.toggleFull(none.env);
    ok('with no shell, nothing', none.log.length === 0 && none.P.isFull() === false); }
  { const w = world(); w.P.openHome(w.env); const once = w.log.filter(x => x === 'toggleFull').length; w.P.openHome(w.env);
    ok('Home\'s door opens Apex full screen, once, and puts the focus on its conversation without a jump', once === 1 && w.log.filter(x => x === 'toggleFull').length === 1 && w.P.isFull() && J(w.els.markEl.log) === J(['focus preventScroll', 'focus preventScroll']), J(w.log)); }
  { const kept = v => { const c = { localStorage: { getItem: k => { if (v === null) throw new Error('refused'); return k === 'AO' ? v : null; } } }; c.window = c; vm.createContext(c); vm.runInContext(SRC, c); return c.ApexPanel.opensFull('AO'); };
    ok('how it opens is read from what Settings kept, and storage that throws is the side', kept('full') === true && kept('side') === false && kept(null) === false); }
  { const w = world({ opensFull: true }); w.P.toggle(w.env);
    ok('opened: full screen when Settings says so, remembered, the floating button hidden, the panel drawn, Home\'s motion asked',
       w.els.shell.cls.has('ai-open') && w.els.shell.cls.has('ai-full') && w.store['accsap12.aiopen'] === '1' && w.els.aiFab.style.display === 'none' && J(w.log) === J(['buildAI', 'motion']), J([w.store, w.log]));
    w.log.length = 0; w.P.toggle(w.env);
    ok('shut: full screen left, both remembered, the button back, nothing drawn, and on Home\'s first page the focus goes back to its door',
       !w.els.shell.cls.has('ai-open') && !w.els.shell.cls.has('ai-full') && w.store['accsap12.aifull'] === '0' && w.store['accsap12.aiopen'] === '0' && w.els.aiFab.style.display === 'flex' && J(w.log) === J(['motion']) && J(w.els.doorEl.log) === J(['focus preventScroll']), J([w.store, w.log]));
    const side = world(); side.P.toggle(side.env);
    const q = world({ S: { screen: 'quiz' }, nodes: { shell: { cls: ['ai-open'] } } }); q.P.toggle(q.env); const p2 = world({ homePage: 2, nodes: { shell: { cls: ['ai-open'] } } }); p2.P.toggle(p2.env);
    ok('beside the question when Settings says so; shut away from Home\'s first page, the focus is left where it is', side.els.shell.cls.has('ai-open') && !side.els.shell.cls.has('ai-full') && q.els.doorEl.log.length === 0 && p2.els.doorEl.log.length === 0); }

  /* The page's side: the fourteen one-line names, and APEX_BUILD_ENV. */
  const app = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const LINES = ['function apexPanelState(){ return ApexPanel.panelState(APEX_BUILD_ENV); }', 'function apexPanelRestore(st){ ApexPanel.panelRestore(st,APEX_BUILD_ENV); }',
    'function apexLocalAction(action){ ApexPanel.localAction(action,APEX_BUILD_ENV); }', 'function buildAI(){ ApexPanel.build(APEX_BUILD_ENV); }',
    'function apexPutPanel(wrap,html){ ApexPanel.putPanel(wrap,html); }', 'function apexFigsFor(hits,lastBot,hist){ return ApexPanel.figsFor(hits,lastBot,hist,APEX_BUILD_ENV); }',
    'function mountApexAvatar(){ ApexPanel.mountAvatar(APEX_BUILD_ENV); }', 'function apexSetState(s){ ApexPanel.setState(s,APEX_BUILD_ENV); }', 'function apexPulse(n){ ApexPanel.pulse(n,APEX_BUILD_ENV); }',
    'function mountFabAvatar(){ ApexPanel.mountFab(APEX_BUILD_ENV); }', 'function apexIsFull(){ return ApexPanel.isFull(); }', 'function toggleApexFull(){ ApexPanel.toggleFull(APEX_BUILD_ENV); }',
    'function openHomeApex(){ ApexPanel.openHome(APEX_BUILD_ENV); }', 'function toggleAI(){ ApexPanel.toggle(APEX_BUILD_ENV); }'];
  ok('the page keeps the fourteen as one line each into ApexPanel', LINES.every(l => app.split(l).length === 2), LINES.filter(l => app.split(l).length !== 2).join(' | '));
  const envText = (app.match(/const APEX_BUILD_ENV=\{[\s\S]*?\};\n/) || [''])[0];
  ok('APEX_BUILD_ENV is made once, above the boot, which draws an open panel and mounts both avatars', app.split('const APEX_BUILD_ENV={').length === 2 && app.indexOf('const APEX_BUILD_ENV={') < app.indexOf('(function boot(){'));
  const t = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'apexpanel.js'), 'utf8');
  const part7r = blankComments(t.slice(t.indexOf('/* THE PANEL ITSELF, moved from the page in E1, part 7r'), t.indexOf('\nroot.ApexPanel')));
  const asked = [...new Set([...part7r.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...new Set([...envText.matchAll(/[{,]\s*(?:get |set )?(\w+)\s*[:(]/g)].map(m => m[1]))].sort();
  ok('every part the module\'s 7r part asks of env, APEX_BUILD_ENV gives, and nothing more', asked.length > 20 && J(asked) === J(given), J(asked.filter(k => !given.includes(k))) + ' / ' + J(given.filter(k => !asked.includes(k))));
  const LETS = ['aiBusy', 'apexAv', 'fabAvatar'], RO = ['homePage'];
  const fns = given.filter(k => /^[a-z]/.test(k) && !LETS.includes(k) && !RO.includes(k)), vals = given.filter(k => !fns.includes(k) && !LETS.includes(k) && !RO.includes(k));
  const arity = n => { const m = app.match(new RegExp('\\bfunction ' + n + '\\(([^)]*)\\)')) || app.match(new RegExp('\\bconst ' + n + '=\\(([^)]*)\\)=>')); return m ? (m[1].trim() ? m[1].split(',').length : 0) : -1; };
  /* Two the panel calls with fewer than they take, as the page did: startQuiz(chapter,mode) and bindSetup(), whose root and the rest default. */
  const CALLED = { startQuiz: 2, bindSetup: 0 };
  const pc = { calls: [] }; vm.createContext(pc);
  const ran = (() => { try {
    vm.runInContext(fns.map(n => `function ${n}(){ calls.push('${n} ' + JSON.stringify([].slice.call(arguments))); return '${n}'; }`).join('\n') + '\n'
      + vals.filter(v => v !== 'Apex').map(v => `var ${v}='${v}';`).join('\n') + '\nvar homePage=2;\n' + LETS.map(v => `var ${v}='was ${v}';`).join('\n') + '\n' + envText.replace(/^const /, 'var '), pc);
    const E = pc.APEX_BUILD_ENV;
    const noApex = E.Apex(); vm.runInContext("var Apex='Apex';", pc);
    const lent = LETS.map(k => E[k]); LETS.forEach(k => { E[k] = 'now ' + k; });
    return J([noApex === undefined, vals.every(v => E[v]() === v), E.homePage === 2, fns.every(n => E[n]('a', 'b', 'c') === n), lent.every((v, i) => v === 'was ' + LETS[i]), LETS.every(k => vm.runInContext(k, pc) === 'now ' + k),
      pc.calls.filter(cl => { const [n, args] = [cl.split(' ')[0], JSON.parse(cl.slice(cl.indexOf(' ') + 1))]; return args.length !== (n in CALLED ? CALLED[n] : arity(n)) || !args.every((x, i) => x === 'abc'[i]); })]);
  } catch (err) { return 'THREW ' + err.message; } })();
  ok('APEX_BUILD_ENV, read from the page and run, hands the page\'s names (no avatar script is none), reads and writes aiBusy and both avatars, reads homePage, and reaches each page function with every argument it takes',
     ran === J([true, true, true, true, true, true, []]), ran);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
