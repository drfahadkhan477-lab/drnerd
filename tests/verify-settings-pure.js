#!/usr/bin/env node
/*
 * The Settings sheet — src/app/settings.js (roadmap E1, part 7h).
 *
 *   node tests/verify-settings-pure.js
 *
 * Pure Node: the module runs in a context with a stub document (elements that record their attributes, values and
 * focus), a stub localStorage and frames held by hand, and an env whose every function records that it was asked. The
 * sheet as a fellow sees it, its layout on an iPad and its keys, are verify-settings' and verify-readsize's, in a browser.
 *
 * What is measured, rather than assumed:
 *   - the text-size and reading-width rows: one step per name, the one that holds marked and the only one in the tab
 *     order, each naming its action;
 *   - a display choice: the width handed to setReadWidth by its name; any other kept with the width left out, applied,
 *     the reader's place put back, and the controls set again, in that order; reset clears both stores, the theme to
 *     Auto, saved, the renderers told, size and width to their defaults, and draws, in the page's order;
 *   - each select set to what holds; Settings closed, a control that is not drawn is passed over;
 *   - the Home heart's choices: the model and the wallpaper kept (anything unknown as the default) and Home's motion
 *     asked; the motion toggled only when it differs;
 *   - Apex's: how it opens kept, and toggled at once only while it is open and differs; where it answers from toggled
 *     only when it differs; aiSettings opens Apex's section;
 *   - the build's stamp read from a comment in <head>, else SYSTOLE_BUILD; the jump to a section under the sheet's head;
 *   - closing: nothing without a sheet; with one, closed, removed, what it made inert given back with its aria-hidden as
 *     it was, Apex drawn again, and focus returned to where it was, or to the gear;
 *   - opening: a second open only focuses the section asked for; the first draws the sheet with its five sections,
 *     fills it in the page's order, and focuses its title, or Apex's heading;
 *   - the page: its twenty names one line each over SETTINGS_ENV, the env read from the page and run, every part the
 *     module asks of it given and nothing more, the slot below the env, and the sheet's state no longer the page's.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const MOD = read('src/app/settings.js');
let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n' + t);
const J = x => JSON.stringify(x);
const safe = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };

/* An element that records what is done to it. */
function el(id, tag = 'div') {
  const e = { id, tagName: tag.toUpperCase(), attrs: {}, value: '', focused: 0, removed: false, closed: false, children: [], listeners: {}, innerHTML: '', isConnected: true,
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }, removeAttribute(k) { delete this.attrs[k]; },
    hasAttribute(k) { return k in this.attrs; }, focus() { this.focused++; log.push('focus ' + this.id); }, remove() { this.removed = true; log.push('remove ' + this.id); },
    close() { this.closed = true; log.push('close ' + this.id); }, addEventListener(t, f) { this.listeners[t] = f; }, querySelector: sel => (e.q || {})[sel] || null,
    querySelectorAll: () => [], closest: () => null, getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0 }) };
  return e;
}
let log = [];
function world(store = {}, extra = {}) {
  log = [];
  const els = {}, made = [];
  const document = { dispatchEvent: e => log.push(e.type), activeElement: null, head: {}, documentElement: { classList: { contains: () => false } },
    getElementById: id => els[id] || null, querySelectorAll: sel => (sel === '[data-settings-inert]' ? Object.values(els).filter(e => 'data-settings-inert' in e.attrs) : []),
    createElement: tag => { const e = el('made-' + tag, tag); made.push(e); return e; },
    createTreeWalker: () => { const list = (extra.comments || []).slice(); return { nextNode: () => (list.length ? { data: list.shift() } : null) }; },
    body: { append: e => { log.push('append ' + e.id); els[e.id] = e; }, insertBefore: () => {}, children: [] } };
  const localStorage = { getItem: k => { if (extra.throws) throw new Error('blocked'); return k in store ? store[k] : null; }, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  const c = Object.assign({ Event, document, localStorage, NodeFilter: { SHOW_COMMENT: 128 }, requestAnimationFrame: f => f, navigator: {}, location: { protocol: 'https:' } }, extra.globals || {});
  c.window = c; vm.createContext(c); vm.runInContext(MOD, c);
  return { M: c.SettingsScreen || {}, els, store, made, document, c };
}
/* An env whose every function logs its call and hands back what the test says. */
function envFor(over = {}) {
  const fns = ['readWidth', 'readSize', 'setReadWidth', 'setReadSize', 'readingAnchor', 'displaySettings', 'applyDisplaySettings', 'apexOpensFull', 'prefersSteampunk', 'homeWallpaper',
    'syncHomeMotion', 'toggleAtlasMotion', 'buildStamp', 'storageLine', 'themeOptHtml', 'setInert', 'buildAI', 'setupHtml', 'bindSetup', 'settingsApex', 'apexHosted', 'saveJSON', 'applyTheme',
    'save', 'notifyThemeRenderers', 'refreshSettingsThemes', 'render', 'syncSettingsControls', 'readSizeHtml', 'readWidthHtml', 'settingsDevice', 'settingsSpy', 'closeSettings', 'openSettings',
    'apexIsFull', 'toggleApexFull', 'toggleGrounded'];
  const env = { APEX_SHARING: () => ({ revoke() {} }), READ_WIDTHS: () => ['Narrow', 'Medium', 'Wide', 'Full'], READ_SIZES: () => ['Standard', 'Large', 'Larger', 'Largest'], DISPLAY_KEY: () => 'DK', READ_KEY: () => 'RK',
    WIDTH_DEFAULT: () => 2, AI_GROUNDED: () => false, atlasPaused: () => false, Wallpaper: () => ({ KINDS: ['none', 'dusk', 'aurora'] }), BANK: () => ({ name: 'Invented' }), TOTAL_Q: () => 4,
    CHAPTERS: () => ['a', 'b'], THEMES: () => [], AI: () => ({ provider: 'gemini', gemini: { key: '' } }), AI_CFG: () => 'CFG', S: () => ({}), APEX_OPENS: () => 'AO',
    icon: n => '[' + n + ']', e: s => s };
  for (const f of fns) env[f] = (...a) => { log.push(f + (a.length ? ' ' + J(a) : '')); return undefined; };
  return Object.assign(env, over);
}

head('removing a personal key needs a confirmed write');
for (const failure of ['refused', 'stale', 'unreadable']) {
  const ai = { provider: 'gemini', gemini: { key: 'marker', model: 'chosen' } };
  const extra = {};
  const w = world({ CFG: J(ai) }, extra);
  const box = w.els.settingsApex = el('settingsApex');
  box.q = Object.fromEntries(['removeApexKey', 'removeApexConfirm', 'cancelRemoveApexKey', 'confirmRemoveApexKey', 'apexKeyStatus'].map(k => ['#' + k, el(k)]));
  let retry = false, redraws = 0;
  /* The key read back from both stores (roadmap T05): the stored settings here, and a session copy the suite holds. */
  const session = { gemini: 'marker' };
  const env = envFor({ AI: () => ai, settingsApex: () => { redraws++; }, apexKeyGone: p => !(JSON.parse(w.store.CFG || '{}')[p] || {}).key && !session[p], saveJSON: (k, value) => {
    if (retry && !value.gemini.key) delete session.gemini;
    if (!retry && failure === 'refused') return false;
    if (retry || failure !== 'stale') w.store[k] = J(value);
    extra.throws = !retry && failure === 'unreadable';
    return true;
  } });
  w.M.settingsApex(env);
  const remove = box.q['#confirmRemoveApexKey'].onclick;
  remove();
  const status = box.q['#apexKeyStatus'].textContent || '';
  ok(failure + ' storage leaves the connection unchanged and reports unconfirmed removal',
    !redraws && ai.gemini.key === 'marker' && ai.provider === 'gemini' && /could not confirm/i.test(status) && !status.includes('marker'));
  retry = true;
  extra.throws = false;
  remove();
  ok(failure + ' storage can be retried without losing model or provider',
    redraws === 1 && ai.gemini.key === '' && ai.gemini.model === 'chosen' && ai.provider === 'gemini' && w.store.CFG === J(ai));
}
{
  /* The settings were written without the key, but this session's copy is still there: not removed, and said so. */
  const ai = { provider: 'gemini', gemini: { key: 'marker', model: 'chosen' } };
  const w = world({ CFG: J(ai) }, {});
  const box = w.els.settingsApex = el('settingsApex');
  box.q = Object.fromEntries(['removeApexKey', 'removeApexConfirm', 'cancelRemoveApexKey', 'confirmRemoveApexKey', 'apexKeyStatus'].map(k => ['#' + k, el(k)]));
  let redraws = 0;
  const env = envFor({ AI: () => ai, settingsApex: () => { redraws++; }, apexKeyGone: () => false, saveJSON: (k, value) => { w.store[k] = J(value); return true; } });
  w.M.settingsApex(env);
  box.q['#confirmRemoveApexKey'].onclick();
  ok('a key still held for the session is not called removed', !redraws && ai.gemini.key === 'marker' && /could not confirm/i.test(box.q['#apexKeyStatus'].textContent || ''));
}

head('the text-size and reading-width rows');
{
  const w = world();
  const sizes = String(safe(() => w.M.readSizeHtml(envFor({ readSize: () => 2 }))));
  const widths = String(safe(() => w.M.readWidthHtml(envFor({ readWidth: () => 0 }))));
  const opts = (h, cls) => [...h.matchAll(new RegExp('<button class="' + cls + '([^"]*)"[^>]*tabindex="(-?\\d)"[^>]*aria-checked="(\\w+)"[^>]*data-(?:read|width)="(\\d)"[^>]*data-action="(\\w+)"', 'g'))].map(m => [m[1].trim(), m[2], m[3], m[4], m[5]]);
  ok('a step for each size, the one that holds on and checked, the only one in the tab order, each naming setReadSize',
     J(opts(sizes, 'read-opt')) === J([['', '-1', 'false', '0', 'setReadSize'], ['', '-1', 'false', '1', 'setReadSize'], ['on', '0', 'true', '2', 'setReadSize'], ['', '-1', 'false', '3', 'setReadSize']]), J(opts(sizes, 'read-opt')));
  ok('and for each width, naming setReadWidth', J(opts(widths, 'width-opt').map(o => [o[0], o[3], o[4]])) === J([['on', '0', 'setReadWidth'], ['', '1', 'setReadWidth'], ['', '2', 'setReadWidth'], ['', '3', 'setReadWidth']]), J(opts(widths, 'width-opt')));
  ok('each row is a labelled group under its heading', /id="readSizeH">Text size</.test(sizes) && /aria-labelledby="readSizeH"/.test(sizes) && /id="readWidthH">Reading width</.test(widths) && /aria-labelledby="readWidthH"/.test(widths));
}

head('a display choice, and reset');
{
  const w = world({ DK: '{"layout":"focused"}' });
  safe(() => w.M.updateDisplaySetting('width', 'full', envFor()));
  ok('the width is handed to setReadWidth by its name, and nothing else is done', J(log) === J(['setReadWidth [3]']), J(log));
  log = [];
  safe(() => w.M.updateDisplaySetting('layout', 'split', envFor({ readingAnchor: () => (log.push('anchor'), () => log.push('restore')), displaySettings: () => (log.push('displaySettings'), { layout: 'focused', width: 'wide', pencil: 'off' }) })));
  ok('another is kept with the width left out, applied, the place put back, and the controls set again, in that order',
     w.store.DK === J({ layout: 'split', pencil: 'off' }) && J(log) === J(['anchor', 'displaySettings', 'applyDisplaySettings', 'restore', 'syncSettingsControls']), w.store.DK + ' ' + J(log));
  const r = world({ DK: 'x', RK: '2' }), S = { theme: 'midnight' }; log = [];
  safe(() => r.M.resetDisplaySettings(envFor({ S: () => S })));
  ok('reset clears both stores, sets the theme to Auto, and goes through the page\'s steps in its order',
     J(r.store) === '{}' && S.theme === 'auto' && J(log) === J(['applyTheme', 'save', 'notifyThemeRenderers', 'setReadSize [0]', 'setReadWidth [2]', 'applyDisplaySettings', 'syncSettingsControls', 'refreshSettingsThemes', 'render']), J(log));
}

head('the sheet\'s controls set to what holds');
{
  const w = world();
  const sel = n => { const e = el(n, 'select'); return e; };
  const box = el('generalSettings', 'dialog'); box.q = {};
  for (const n of ['layout', 'pencil', 'apexGrounded', 'apexOpens', 'heartModel', 'heartMotion', 'homeWallpaper']) box.q['[name="' + n + '"]'] = sel(n);
  w.els.generalSettings = box;
  safe(() => w.M.syncSettingsControls(envFor({ displaySettings: () => ({ layout: 'split', pencil: 'on' }), AI_GROUNDED: () => true, apexOpensFull: () => true, prefersSteampunk: () => false,
    atlasPaused: () => true, homeWallpaper: () => 'dusk' })));
  const vals = Object.fromEntries(Object.entries(box.q).map(([k, v]) => [k.slice(7, -2), v.value]));
  ok('each select is what holds', J(vals) === J({ layout: 'split', pencil: 'on', apexGrounded: 'grounded', apexOpens: 'full', heartModel: 'anatomical', heartMotion: 'paused', homeWallpaper: 'dusk' }), J(vals));
  const partial = el('generalSettings', 'dialog'); partial.q = { '[name="layout"]': sel('layout') }; w.els.generalSettings = partial;
  ok('a control that is not drawn is passed over', safe(() => (w.M.syncSettingsControls(envFor({ displaySettings: () => ({ layout: 'focused' }) })), partial.q['[name="layout"]'].value)) === 'focused');
  delete w.els.generalSettings; log = [];
  ok('and with Settings closed, nothing is read', safe(() => (w.M.syncSettingsControls(envFor()), log.length)) === 0, J(log));
}

head('the Home heart\'s choices');
{
  const w = world(); log = [];
  safe(() => w.M.setHeartModel('anatomical', envFor())); const a = w.store['systole.heartModel'];
  safe(() => w.M.setHeartModel('odd', envFor()));
  ok('the model is kept, anything else as steampunk, and Home\'s motion asked and the controls set each time', a === 'anatomical' && w.store['systole.heartModel'] === 'steampunk' && J(log) === J(['syncHomeMotion', 'syncSettingsControls', 'syncHomeMotion', 'syncSettingsControls']), J(log));
  safe(() => w.M.setHomeWallpaper('aurora', envFor())); const b = w.store['systole.wallpaper']; safe(() => w.M.setHomeWallpaper('none', envFor())); const c = w.store['systole.wallpaper']; safe(() => w.M.setHomeWallpaper('odd', envFor()));
  ok('a wallpaper is kept by its kind, None and anything unknown as none', b === 'aurora' && c === 'none' && w.store['systole.wallpaper'] === 'none', J([b, c, w.store['systole.wallpaper']]));
  log = []; safe(() => w.M.setHeartMotion('paused', envFor({ atlasPaused: () => true }))); const same = J(log);
  log = []; safe(() => w.M.setHeartMotion('paused', envFor({ atlasPaused: () => false })));
  ok('the motion is toggled only when it differs, and the controls set either way', same === J(['syncSettingsControls']) && J(log) === J(['toggleAtlasMotion', 'syncSettingsControls']), same + ' ' + J(log));
  /* Live, before the mechanical heart's module is here (the split build's MEDICAL_SRC): kept where the module reads it. */
  const motion = win => { const m = el('heartMotion', 'select'), b = el('generalSettings', 'dialog'); b.q = { '[name="layout"]': el('layout', 'select'), '[name="heartMotion"]': m }; win.els.generalSettings = b;
    safe(() => win.M.syncSettingsControls(envFor({ displaySettings: () => ({}), AI_GROUNDED: () => false, apexOpensFull: () => false, prefersSteampunk: () => true, homeWallpaper: () => 'none', atlasPaused: () => false }))); return m.value; };
  const steady = envFor({ atlasPaused: () => false });
  safe(() => w.M.setHeartMotion('live', steady)); const on = [w.store['systole.heartLive'], motion(w)];
  safe(() => w.M.setHeartMotion('on', steady)); const off = [w.store['systole.heartLive'], motion(w)];
  ok('Live chosen before the heart\'s module is here is kept for it, shown, and taken back', J(on) === J(['1', 'live']) && J(off) === J([undefined, 'on']), J([on, off]));
}

head('Apex\'s choices');
{
  const w = world(); const shell = el('shell'); shell.classList = { contains: c => c === 'ai-open' && shell.open }; w.els.shell = shell;
  shell.open = true; log = []; safe(() => w.M.setApexOpens('full', envFor({ apexIsFull: () => false }))); const toggled = J(log);
  log = []; safe(() => w.M.setApexOpens('full', envFor({ apexIsFull: () => true }))); const same = J(log);
  shell.open = false; log = []; safe(() => w.M.setApexOpens('side', envFor({ apexIsFull: () => true }))); const closed = J(log);
  ok('how Apex opens is kept, and toggled at once only while it is open and differs', w.store.AO === 'side' && toggled === J(['toggleApexFull']) && same === '[]' && closed === '[]', J([toggled, same, closed, w.store]));
  log = []; safe(() => w.M.setApexGrounded(true, envFor({ AI_GROUNDED: () => false }))); const g1 = J(log); log = []; safe(() => w.M.setApexGrounded(true, envFor({ AI_GROUNDED: () => true })));
  ok('where it answers from is toggled only when it differs, and the controls set either way', g1 === J(['toggleGrounded', 'syncSettingsControls']) && J(log) === J(['syncSettingsControls']), g1 + ' ' + J(log));
  log = []; safe(() => w.M.aiSettings(envFor()));
  ok('aiSettings opens Settings at Apex', J(log) === J(['openSettings ["apex"]']), J(log));
}

head('the build\'s stamp, and a jump to a section');
{
  const a = world({}, { comments: ['nothing', 'systole-build abc123 commit 9f8e7d release 1.2.3'] });
  const b = world({}, { comments: ['systole-build abc123 commit 9f8e7d'] });
  const c = world({}, { globals: { SYSTOLE_BUILD: { build: 'split' } } });
  ok('the stamp is read from a comment in <head>, the release where it has one, else SYSTOLE_BUILD, else null',
     J(a.M.buildStamp()) === J({ build: 'abc123', commit: '9f8e7d', release: '1.2.3' }) && J(b.M.buildStamp()) === J({ build: 'abc123', commit: '9f8e7d', release: '' }) && J(c.M.buildStamp()) === J({ build: 'split' }) && world().M.buildStamp() === null,
     J([a.M.buildStamp(), c.M.buildStamp()]));
  const w = world(); const box = el('generalSettings'); const h = el('sec-h'); const sec = { offsetTop: 300 };
  h.closest = () => sec; box.q = { header: { offsetHeight: 60 } }; box.scrollTop = 0; w.els.generalSettings = box; w.els['sec-h'] = h; log = [];
  w.M.settingsJump('sec-h');
  ok('a jump scrolls the section to just under the sheet\'s head and gives it the keyboard', box.scrollTop === 232 && h.focused === 1, String(box.scrollTop));
  ok('and a jump to nothing does nothing', safe(() => (w.M.settingsJump('none'), 'ok')) === 'ok');
}

head('closing');
{
  const w = world(); log = [];
  ok('with no sheet, nothing', safe(() => (w.M.closeSettings(envFor()), log.length)) === 0, J(log));
  const box = el('generalSettings', 'dialog'), bd = el('settingsBackdrop'), a = el('a'), b = el('b'), gear = el('settingsBtn');
  a.attrs = { 'data-settings-inert': '', 'data-settings-hidden': 'missing', 'aria-hidden': 'true' }; b.attrs = { 'data-settings-inert': '', 'data-settings-hidden': 'false', 'aria-hidden': 'true' };
  Object.assign(w.els, { generalSettings: box, settingsBackdrop: bd, a, b, settingsBtn: gear }); log = [];
  safe(() => w.M.closeSettings(envFor()));
  ok('Settings signals close before removing the dialog', log[0] === 'settings-close', J(log));
  ok('with one: closed and removed with its backdrop, what it made inert given back with aria-hidden as it was, Apex drawn again, focus to the gear',
     box.closed && box.removed && bd.removed && J([a.attrs, b.attrs]) === J([{}, { 'aria-hidden': 'false' }]) && log.includes('setInert [{},false]') === false && log.filter(x => x.startsWith('setInert')).length === 2
       && log.includes('buildAI') && gear.focused === 1 && log.indexOf('buildAI') < log.indexOf('focus settingsBtn'), J(log));
}

head('opening');
{
  const w = world(); const open = el('generalSettings', 'dialog'), title = el('settingsTitle'), apexH = el('apexSettingsHeading');
  Object.assign(w.els, { generalSettings: open, settingsTitle: title, apexSettingsHeading: apexH }); log = [];
  safe(() => w.M.openSettings(envFor(), 'apex'));
  ok('a second open only focuses the section asked for', J(log) === J(['focus apexSettingsHeading']) && w.made.length === 0, J(log));
  const v = world(); const t2 = el('settingsTitle'); v.els.settingsTitle = t2; log = [];
  safe(() => v.M.openSettings(envFor({ readSizeHtml: () => 'SIZES', readWidthHtml: () => 'WIDTHS' })));
  const box = v.made.find(e => e.tagName === 'DIALOG') || {};
  const sections = [...String(box.innerHTML).matchAll(/<section aria-labelledby="(\w+)"/g)].map(m => m[1]);
  ok('the first draws a dialog named Settings with its five sections, the two rows inside Reading', box.id === 'generalSettings' && box.attrs['aria-labelledby'] === 'settingsTitle' && box.attrs['aria-modal'] === 'true'
     && J(sections) === J(['readingSettingsHeading', 'appearanceSettingsHeading', 'heartSettingsHeading', 'apexSettingsHeading', 'deviceSettingsHeading']) && /SIZES[\s\S]*WIDTHS/.test(box.innerHTML), J(sections));
  const order = log.filter(x => !x.startsWith('readSizeHtml') && !x.startsWith('readWidthHtml'));
  ok('then appends it, fills it in the page\'s order, and focuses its title', J(order.slice(0, 5)) === J(['append generalSettings', 'syncSettingsControls', 'refreshSettingsThemes', 'settingsApex', 'settingsDevice'])
     && /^settingsSpy /.test(order[5] || '') && t2.focused === 1, J(order));
  ok('Settings signals open after mounting the dialog', order.indexOf('settings-open') > 0 && order[0] === 'append generalSettings', J(order));
  ok('its icons are drawn by the page\'s icon()', /\[nav-settings\]/.test(box.innerHTML) && /\[set-device\]/.test(box.innerHTML));
}

head('the page: nineteen names one line each over SETTINGS_ENV');
{
  const page = blankComments(read('app/systole.html'));
  const count = t => page.split(t).length - 1;
  const LINES = ['function readWidthHtml(){ return SettingsScreen.readWidthHtml(SETTINGS_ENV); }', 'function readSizeHtml(){ return SettingsScreen.readSizeHtml(SETTINGS_ENV); }',
    'function updateDisplaySetting(key,value){ SettingsScreen.updateDisplaySetting(key,value,SETTINGS_ENV); }', 'function syncSettingsControls(){ SettingsScreen.syncSettingsControls(SETTINGS_ENV); }',
    'function setHeartModel(v){ SettingsScreen.setHeartModel(v,SETTINGS_ENV); }', 'function setHomeWallpaper(v){ SettingsScreen.setHomeWallpaper(v,SETTINGS_ENV); }',
    'function setHeartMotion(v){ SettingsScreen.setHeartMotion(v,SETTINGS_ENV); }', 'function buildStamp(){ return SettingsScreen.buildStamp(); }',
    'function settingsDevice(){ SettingsScreen.settingsDevice(SETTINGS_ENV); }', 'function settingsSpy(box){ SettingsScreen.settingsSpy(box); }',
    'function refreshSettingsThemes(){ SettingsScreen.refreshSettingsThemes(SETTINGS_ENV); }', 'function closeSettings(){ SettingsScreen.closeSettings(SETTINGS_ENV); }',
    'function settingsApex(p){ SettingsScreen.settingsApex(SETTINGS_ENV,p); }', 'function resetDisplaySettings(){ SettingsScreen.resetDisplaySettings(SETTINGS_ENV); }',
    'function settingsJump(id){ SettingsScreen.settingsJump(id); }', 'function openSettings(section){ return Lazy.openSettings(SETTINGS_ENV,section,m=>toast(m)); }',
    'function aiSettings(){ SettingsScreen.aiSettings(SETTINGS_ENV); }', 'function setApexOpens(v){ SettingsScreen.setApexOpens(v,SETTINGS_ENV); }',
    'function setApexGrounded(want){ SettingsScreen.setApexGrounded(want,SETTINGS_ENV); }'];
  ok('each name is one line into the module, declared once', LINES.every(l => count(l) === 1) && LINES.every(l => count(l.slice(0, l.indexOf('(') + 1)) === 1), LINES.filter(l => count(l) !== 1).join(' | '));
  const GONE = ['settingsReturnFocus', 'settingsProvider', 'Kept on this iPad', 'Remove saved key', 'createTreeWalker'];
  ok('and the sheet\'s words and state are no longer the page\'s', GONE.every(t => count(t) === 0), GONE.filter(t => count(t)).join(' '));
  const envText = (page.match(/const SETTINGS_ENV=\{[\s\S]*?\};\n/) || [''])[0];
  const slot = page.indexOf('@@SLOT[src:src/app/settings.js]@@');
  ok('the module is written into the page once, below SETTINGS_ENV', count('@@SLOT[src:src/app/settings.js]@@') === 1 && envText && slot > page.indexOf(envText), String(slot));
  const asked = [...new Set([...blankComments(MOD).matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...envText.matchAll(/[{,]\s*(\w+)(?=[:,}])/g)].map(m => m[1]).sort();
  ok('every part the module asks of env, SETTINGS_ENV gives, and nothing more', asked.length > 30 && J(asked) === J(given), J(asked.filter(k => !given.includes(k))) + ' / ' + J(given.filter(k => !asked.includes(k))));
  /* The env run over stand-ins: each function key reaches the page's function of that name, with what it was handed. */
  const fnKeys = given.filter(k => !/^[A-Z_]+$/.test(k) && !['atlasPaused', 'Wallpaper', 'icon', 'e', 'S', 'AI'].includes(k));
  const ctx = { calls: [] }; vm.createContext(ctx);
  const ran = safe(() => {
    vm.runInContext(fnKeys.map(n => `function ${n}(){ calls.push('${n} ' + JSON.stringify([].slice.call(arguments))); return '${n}'; }`).join('\n')
      + "\nfunction e(s){ calls.push('e '+s); return 'E'; } function icon(){ return 'I'; }\nvar READ_WIDTHS='RW', READ_SIZES='RS', DISPLAY_KEY='DK', READ_KEY='RK', WIDTH_DEFAULT=2, AI_GROUNDED=true, atlasPaused=false, Wallpaper='WP', BANK='BK', TOTAL_Q=4, CHAPTERS='C', THEMES='T', AI='AI', AI_CFG='CFG', S='S', APEX_OPENS='AO';\n"
      + envText.replace(/^const /, 'var '), ctx);
    const E = ctx.SETTINGS_ENV;
    const vals = ['READ_WIDTHS', 'READ_SIZES', 'DISPLAY_KEY', 'READ_KEY', 'WIDTH_DEFAULT', 'AI_GROUNDED', 'atlasPaused', 'Wallpaper', 'BANK', 'TOTAL_Q', 'CHAPTERS', 'THEMES', 'AI', 'AI_CFG', 'S', 'APEX_OPENS'].map(k => E[k]());
    const back = fnKeys.map(k => E[k]('x', 'y'));
    return J([vals, back.every((v, i) => v === fnKeys[i]), E.e('w'), E.icon === ctx.icon]);
  });
  ok('SETTINGS_ENV, read from the page and run, hands the page\'s names as they are, icon itself, and each function key reaches the page\'s function of that name',
     ran === J([['RW', 'RS', 'DK', 'RK', 2, true, false, 'WP', 'BK', 4, 'C', 'T', 'AI', 'CFG', 'S', 'AO'], true, 'E', true]), ran);
  const handed = safe(() => ctx.calls.filter(c => /^(setReadWidth|openSettings|bindSetup|settingsSpy|setInert) /.test(c)));
  ok('and those that take arguments are handed them', J([].concat(handed).sort()) === J(['bindSetup ["x","y"]', 'openSettings ["x"]', 'setInert ["x","y"]', 'setReadWidth ["x"]', 'settingsSpy ["x"]']), J(handed));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
