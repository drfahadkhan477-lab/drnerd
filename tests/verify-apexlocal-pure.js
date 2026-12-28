#!/usr/bin/env node
/**
 * Apex on the local references, tools/apex_local.js, which only tools/apex_api.py puts into a page.
 *
 *   node tests/verify-apexlocal-pure.js
 *
 * What it sends (the typed words, to this origin, and nothing else), what it takes for an answer, what it draws, and that
 * while it is on no provider is asked: the page's hooks are run with it there and with it gone. The panel against the real
 * server is tests/apex-local-browser.js.
 */
'use strict';
process.on('uncaughtException', e => { console.log('  FAIL  the suite threw  → ' + e.stack); process.exit(1); });
process.on('unhandledRejection', e => { console.log('  FAIL  the suite threw  → ' + (e && e.stack || e)); process.exit(1); });
const fs = require('fs');
const path = require('path');
const vm = require('vm');
let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const src = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const load = (files, extra = {}) => {
  const ctx = Object.assign({ console, setTimeout, clearTimeout, AbortController, location: { protocol: 'http:' } }, extra);
  ctx.window = ctx; vm.createContext(ctx);
  for (const f of files) vm.runInContext(src(f), ctx);
  return ctx;
};
const L = load(['tools/apex_local.js']).ApexLocal;

(async () => {
head('what it sends');
{
  const r = L.request('  amber  ');
  ok('only the typed question, to the same origin, with no redirect, credential or cache',
    r.method === 'POST' && r.mode === 'same-origin' && r.redirect === 'error' && r.credentials === 'omit' &&
    r.cache === 'no-store' && r.body === '{"question":"amber"}' && same(r.headers, { 'Content-Type': 'application/json' }));
}

head('what it takes for an answer');
const citation = { ref: 1, source: 'Synthetic', chapter: '7. Signals', page: 8, page_label: '8.e2', section: 'Labels',
  content_type: 'table', table_id: 'Table 7.1', figure_id: null, verification: 'machine_corroborated' };
const answered = { status: 'answered', answer: 'Answer [1]', citations: [citation] };
const parse = over => L.parse(Object.assign({}, answered, over));
{
  ok('chapter, printed page, table and who read the page are on the reference', same(parse({}), { answer: 'Answer [1]',
    sources: ['[1] Synthetic · Ch. 7. Signals · p. 8.e2 · Labels · Table 7.1 · page read by machine, not yet confirmed by you'] }));
  ok('a page the owner confirmed carries no such note',
    parse({ citations: [{ ...citation, verification: 'owner_confirmed' }] }).sources[0].endsWith('Table 7.1'));
  ok('a server with no page label gives the page', parse({ citations: [{ ...citation, page_label: undefined }] }).sources[0].includes(' p. 8 '));
  const bad = [{ citations: [] }, { answer: 'Unsupported' }, { answer: 'Claim [2]' }, { citations: [citation, citation] },
    { citations: [{ ...citation, ref: 2 }] }, { citations: [{ ...citation, page: 0 }] }, { citations: [{ ...citation, chapter: '' }] },
    { citations: [{ ...citation, figure_id: 'F1' }] }, { citations: [{ ...citation, page_label: '9.e1' }] },
    { citations: [{ ...citation, page_label: '8 or 9' }] }, { status: 'insufficient_evidence' }, { status: 'other' }];
  const kept = bad.filter(b => parse(b) !== null);
  ok('a missing, repeated, mismatched or invalid reference withholds the answer', !kept.length, kept.length + ' of ' + bad.length + ' let through');
  ok('nothing found has no reference and none of the model\'s prose',
    same(parse({ status: 'insufficient_evidence', answer: 'Prose', citations: [] }), { answer: 'The indexed references do not establish an answer.', sources: [] }));
}

head('what it draws');
{
  const kit = { e: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'), icon: () => '', apexLocalHtml: () => '[DEVICE]', head: '[HEAD]' };
  const html = L.html({ busy: false, turns: [{ question: '<ask>', answer: '<img> [1]', sources: ['[1] <source>'] }], draft: '<draft>', error: '<err>', link: 'ready' }, kit);
  ok('the question, answer, reference, draft and error are escaped', ['&lt;ask>', '&lt;img> [1]', '&lt;source>', '&lt;draft>', '&lt;err>'].every(x => html.includes(x)) && !/<(img|ask|source|draft|err)>/.test(html));
  ok('its own box to write in, with none of the providers\' prompts', html.includes('id="localQuestion"') && html.includes('[DEVICE]') && html.startsWith('[HEAD]') && !html.includes('id="aiIn"') && !html.includes('data-chip='));
}

head('while it is on, no provider is asked');
{
  const wrap = { classList: { toggle() {}, remove() {} } }, drawn = [];
  const env = { aiBusy: false, apexAway: () => false, apexReady: () => true, toggleAI() {}, fire: () => drawn.push('fire'),
    provider: () => 'gemini', cur: () => ({ key: 'k', model: 'm' }), hosted: () => true };
  const doc = { getElementById: id => id === 'ai' ? wrap : id === 'shell' ? { classList: { contains: () => true } } : null };
  const run = async local => {
    const c = load(['src/core/apexwire.js', 'src/core/oneshot.js', 'src/app/apexpanel.js'], { document: doc, root: null, requestAnimationFrame: f => f() });
    if (local !== undefined) c.ApexLocal = { on: () => local, build: () => { drawn.push('local'); return local; } };
    drawn.length = 0;
    let asked = 'sent'; try { asked = c.ApexPanel.ask('why?', env); } catch (e) { asked = 'threw'; }
    const called = drawn.includes('fire');
    let reached = false; const shot = await c.OneShot.ask(Object.assign({}, env, { APEX_SHARING: () => ({ guard: () => { reached = true; throw new Error('x'); } }), wire: () => c.ApexWire }), 'p', 5).catch(() => 'threw');
    let fired = 'returned'; try { c.ApexPanel.fire('text', false, { get aiBusy() { fired = 'read the page'; return true; }, apexAway: () => true }); } catch (e) { fired = 'threw'; }
    return { asked, called, reached, shot, fired, relay: c.ApexWire.hosted({ provider: 'gemini', gemini: {} }, { protocol: 'https:' }) };
  };
  const on = await run(true), off = await run(false), none = await run(undefined);
  ok('the page\'s own asks, a chip\'s prompt and the summary call stop at the panel', on.asked === false && !on.called && !on.reached && on.shot === '' && on.fired === 'returned');
  ok('with Gemini chosen they go on as before', off.asked === true && off.called && off.reached && off.fired === 'read the page');
  ok('without the file they go on as before, and the site\'s relay is there', none.asked === true && none.called && none.reached && none.relay === true);
  ok('the local server has no relay, whichever is chosen', on.relay === false && off.relay === false);
}

head('one question, and a failure');
{
  const sent = [], els = {};
  const c = load(['tools/apex_local.js'], { document: { getElementById: id => els[id] || null },
    fetch: async (u, o) => { sent.push([u, o.body || '']); return c.reply(u); } });
  const env = { aiBusy: false, apexAway: () => false, builds: 0, buildAI() { this.builds++; } };
  c.reply = u => ({ ok: true, status: 200, json: async () => u === '/ask' ? answered : { status: 'ready' } });
  await c.ApexLocal.ask('first', env);
  ok('an answer is kept with its reference and the draft goes', c.ApexLocal.state.turns.length === 1 && c.ApexLocal.state.draft === '' && !env.aiBusy);
  for (const [name, reply, say] of [['the server is unreachable', () => { throw new Error('off'); }, 'unavailable'],
    ['the device is refused', () => ({ ok: false, status: 403 }), 'not allowed'], ['the reply breaks the contract', () => ({ ok: true, json: async () => ({ status: 'answered', answer: 'x', citations: [] }) }), 'unavailable']]) {
    c.reply = reply; await c.ApexLocal.ask('keep me', env);
    ok('when ' + name + ' the draft stays, it says so, and nothing else is sent', c.ApexLocal.state.draft === 'keep me' && c.ApexLocal.state.error.includes(say) &&
      c.ApexLocal.state.turns.length === 1 && !env.aiBusy && sent.every(([u]) => u === '/ask' || u === '/ready'));
  }
  c.reply = () => ({ ok: true, json: async () => answered }); env.aiBusy = true; const n = sent.length;
  await c.ApexLocal.ask('second at once', env); env.aiBusy = false;
  ok('a second question waits for the first', sent.length === n);
}

head('no build carries it');
{
  ok('the shell has no slot for it', !src('app/systole.html').includes('apexlocal') );
}
console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
})();
