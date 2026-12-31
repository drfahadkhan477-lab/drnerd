#!/usr/bin/env node
/*
 * The voice session, moved from the page — src/app/voice.js (roadmap E1, part 7o).
 *
 *   node tests/verify-voicesession-pure.js
 *
 * Pure Node. The module runs in a vm over a stub browser: a speechSynthesis that records what it is asked to say and
 * can be made never to finish, a SpeechRecognition whose last instance a check answers by hand, a document that keeps
 * one #voiceDock, and timers a check runs by hand, so no wait below depends on a real clock. env is a recording stand-in
 * for VOICE_ENV, with _voice as a plain property, as the page's getter and setter make it.
 *
 * What is measured, rather than assumed:
 *   - Lazy.voiceSR(): the standard SpeechRecognition first, then WebKit's, else nothing; voiceAvailable(): both
 *     halves, or no card, and the module asked for with the card; a tap before the module has come;
 *   - say(): the dock says "Speaking" only while a session runs; it resolves on onend, after 4000 ms + 90 ms a character
 *     when onend never comes, and at once when speaking throws;
 *   - hear(): a recogniser in US English, one final result; the transcript, or null on an error, an end, nine seconds'
 *     silence, a session no longer live (which is stopped, if it is still the one running) or a question answered by
 *     hand; and stop() closes the open listener at once;
 *   - dock(): made once, a polite status with the only Stop button, by its action, no inline handler; what it says of the
 *     state and the question; taken away, with the body's class, at null;
 *   - start(): the toasts for no speech and nothing to ask; the plan's questions without a quarantined or optionless one,
 *     started in review mode; a session only when the quiz screen came up, run from its start;
 *   - stop(): the session forgotten, the dock gone, speech cancelled, a cancel that throws no error;
 *   - run(): over a scripted VoiceMode, each effect as the page did it: ask (the quiz moved up to the question, every
 *     part said), speak, listen (what was heard shown), record (an answer selected, or the session stopped when one was
 *     tapped), done (the summary said, then forgotten); feedback read rates the answer 3 when right and 1 when wrong;
 *     a session no longer live is stopped; a newer session is left alone;
 *   - the page: eight one-line names over VOICE_ENV, voiceLive unchanged, the module slotted once above them, _voice
 *     the page's let, VOICE_ENV giving every part the module asks of env, and VOICE_ENV read from the page and run: each
 *     arrow reaches the page name of the same name, and _voice is read and written through it.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

const ROOT = path.join(__dirname, '..');
const MOD = fs.readFileSync(path.join(ROOT, 'src', 'app', 'voice.js'), 'utf8');

let passed = 0, failed = 0, summarised = false;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = JSON.stringify;
process.on('exit', () => { if (!summarised) { console.log('  FAIL  the suite ended before its tally'); process.exitCode = 1; } });

/* ── a stub browser ── */
function browser(o = {}) {
  const log = [];
  let clock = 0, nextId = 1;
  const timers = new Map();
  const add = (f, ms, every) => { const id = nextId++; timers.set(id, { f, at: clock + ms, ms, every }); return id; };
  const advance = ms => {
    const end = clock + ms;
    for (;;) {
      let best = null;
      for (const [id, t] of timers) if (t.at <= end && (!best || t.at < best[1].at)) best = [id, t];
      if (!best) break;
      clock = best[1].at;
      if (best[1].every) best[1].at += best[1].ms; else timers.delete(best[0]);
      best[1].f();
    }
    clock = end;
  };
  const recs = [];
  class Rec { constructor() { recs.push(this); this.started = false; this.stopped = false; } start() { this.started = true; if (o.recThrows) throw new Error('no mic'); } stop() { this.stopped = true; } }
  const said = [];
  const synth = { speak: u => { said.push(u.text); if (o.speakThrows) throw new Error('busy'); if (!o.neverEnds) Promise.resolve().then(() => u.onend && u.onend()); },
    cancel: () => { log.push('cancel'); if (o.cancelThrows) throw new Error('nope'); } };
  class Utt { constructor(t) { this.text = t; } }
  /* One element store: the dock is the only element the module makes. */
  const els = {};
  const bodyCls = new Set();
  const mkEl = () => {
    const attrs = {}, kids = {};
    const el = { attrs, dataset: {}, innerHTML: '', setAttribute: (k, v) => { attrs[k] = v; }, remove: () => { if (els[el.id] === el) delete els[el.id]; },
      querySelector: sel => (kids[sel] = kids[sel] || { textContent: '' }) };
    return el;
  };
  const document = { getElementById: id => els[id] || null, createElement: () => mkEl(),
    body: { appendChild: el => { els[el.id] = el; log.push('append ' + el.id); }, classList: { add: c => bodyCls.add(c), remove: c => bodyCls.delete(c) } } };
  const win = {};
  if (o.sr !== false) win.SpeechRecognition = o.sr || Rec;
  if (o.webkit) win.webkitSpeechRecognition = o.webkit;
  if (o.synth !== false && !o.noSpeak) win.speechSynthesis = synth;
  if (o.synth !== false && !o.noUtt) win.SpeechSynthesisUtterance = Utt;
  const c = { window: win, document, speechSynthesis: synth, SpeechSynthesisUtterance: Utt, Promise, Math,
    setTimeout: (f, ms) => add(f, ms, false), clearTimeout: id => timers.delete(id),
    setInterval: (f, ms) => add(f, ms, true), clearInterval: id => timers.delete(id) };
  vm.createContext(c); vm.runInContext(MOD, c);
  return { V: win.VoiceSession, c, win, log, said, recs, els, bodyCls, advance, timers, Rec, Utt, now: () => clock };
}
/* A recording stand-in for VOICE_ENV. */
function envFor(b, o = {}) {
  const log = [];
  const S = Object.assign({ screen: 'quiz', answered: false, qIdx: 0, questions: [] }, o.S || {});
  const env = { _voice: o.voice === undefined ? null : o.voice, S: () => S, QBYID: () => o.byId || {}, VoiceMode: () => o.VoiceMode || { init: n => ({ n }) },
    icon: n => '[' + n + ']', toast: m => log.push('toast ' + m), planNow: m => (log.push('plan ' + m), { items: (o.plan || []).map(id => ({ id })) }),
    startQuiz: (ch, mode, qs) => { log.push('startQuiz ' + J([ch, mode, qs.map(q => q.id)])); if (o.quizUp !== false) { S.screen = 'quiz'; S.questions = qs; S.qIdx = 0; } },
    nextQ: () => { S.qIdx++; log.push('nextQ'); }, selectOpt: i => log.push('select ' + i), rateReview: g => { log.push('rate ' + g); if (o.onRate) o.onRate(S); },
    voiceLive: v => (o.live ? o.live(v, env) : env._voice === v), VOICE_SR: () => b.win.SpeechRecognition || b.win.webkitSpeechRecognition, voiceAvailable: () => (o.available === undefined ? true : o.available),
    voiceSay: t => { log.push('say ' + t); return Promise.resolve(); }, voiceHear: v => { log.push('hear'); return Promise.resolve(o.heard === undefined ? null : o.heard); },
    voiceDock: (st, t) => log.push('dock ' + st + (t ? ' ' + t : '')), stopVoice: () => { log.push('stop'); env._voice = null; },
    runVoice: (v, ev) => log.push('run ' + ev.type) };
  return { env, log, S };
}
const flush = () => new Promise(r => setImmediate(r));

(async () => {
head('which recogniser, and whether there is a card');
{
  /* Asked before the module is here (the split build's VOICE_SRC), so these are src/app/lazy.js's. */
  const LAZY = fs.readFileSync(path.join(ROOT, 'src', 'app', 'lazy.js'), 'utf8');
  const lazy = g => { const c = Object.assign({ Promise, scripts: [] }, g); c.window = c;
    c.document = { createElement: () => ({ remove() {} }), head: { appendChild: x => c.scripts.push(x) } }; vm.createContext(c); vm.runInContext(LAZY, c);
    c.said = []; c.env = { VOICE_SR: () => c.Lazy.voiceSR(), toast: m => c.said.push(m) }; return c; };
  const speech = { speechSynthesis: {}, SpeechSynthesisUtterance: function () {}, VOICE_SRC: 'vendor/v.js' }, all = o => lazy(Object.assign({}, speech, o));
  const std = all({ SpeechRecognition: 'STD', webkitSpeechRecognition: 'WK' }), wk = all({ webkitSpeechRecognition: 'WK' }), none = all({});
  ok('the standard SpeechRecognition first, then WebKit\'s, else nothing', std.Lazy.voiceSR() === 'STD' && wk.Lazy.voiceSR() === 'WK' && none.Lazy.voiceSR() === undefined);
  const lacks = [none, all({ SpeechRecognition: 'STD', speechSynthesis: undefined }), all({ SpeechRecognition: 'STD', SpeechSynthesisUtterance: undefined })];
  const can = c => c.Lazy.voiceAvailable(c.env);
  ok('a card only with speech and a recogniser both', can(std) === true && can(wk) === true && lacks.every(c => can(c) === false));
  ok('and the module is asked for as the card is, before any tap, and not where there is no card', std.scripts.length === 1 && std.scripts[0].src === 'vendor/v.js' && wk.scripts.length === 1 && lacks.every(c => c.scripts.length === 0),
     J([std, wk, ...lacks].map(c => c.scripts.length)));
  /* A tap before the module is here starts nothing: iPad Safari would not speak outside it. It says so, and stop is safe. */
  let started = 0, stopped = 0;
  std.Lazy.stopVoice(std.env); const tap = std.Lazy.startVoice(std.env);
  std.VoiceSession = { start: v => { if (v === std.env) started++; }, stop: v => { if (v === std.env) stopped++; } }; std.scripts[0].onload(); await tap;
  const early = J([started, std.said]); std.Lazy.startVoice(std.env); std.Lazy.stopVoice(std.env);
  ok('a tap before it has come starts no session but says to tap again, and the next tap starts one at once', early === J([0, ['The voice session is ready. Tap again to start.']]) && started === 1 && stopped === 1 && std.said.length === 1, J([early, started, stopped]));
  const lost = wk.Lazy.startVoice(wk.env); wk.scripts[0].onerror(); await lost;
  ok('or that it did not load', J(wk.said) === J(['The voice session did not load. Try again.']), J(wk.said));
}

head('say(): speaking, and when it is done');
{
  const b = browser(); const { env, log } = envFor(b, { voice: { id: 1 } });
  let done = false; b.V.say('Hello', env).then(() => { done = true; }); await flush(); await flush();
  ok('the dock says Speaking while a session runs, the text is spoken, and it resolves on onend', J(log) === J(['dock speaking']) && J(b.said) === J(['Hello']) && done === true, J(log));
  const b2 = browser(); const e2 = envFor(b2); b2.V.say('x', e2.env); await flush();
  ok('and nothing on the dock with no session', e2.log.length === 0, J(e2.log));
  const slow = browser({ neverEnds: true }); const s = envFor(slow); let fin = false; slow.V.say('abcd', s.env).then(() => { fin = true; });
  slow.advance(4000 + 4 * 90 - 1); await flush(); const early = fin; slow.advance(1); await flush();
  ok('a browser that never fires onend is waited for 4000 ms and 90 ms a character, no longer', early === false && fin === true, J([early, fin]));
  const busy = browser({ speakThrows: true }); let at = false; busy.V.say('x', envFor(busy).env).then(() => { at = true; }); await flush();
  ok('and speaking that throws resolves at once', at === true);
}

head('hear(): one answer, or none');
{
  const go = async (o = {}, act) => {
    const b = browser(o.browser); const session = { id: 's' }; const w = envFor(b, Object.assign({ voice: session }, o));
    let out = 'pending'; b.V.hear(session, w.env).then(v => { out = v; });
    await act(b, w, session); await flush();
    return { get out() { return out; }, b, w, rec: b.recs[b.recs.length - 1] };
  };
  const heard = await go({}, async b => { b.recs[0].onresult({ results: [[{ transcript: 'B' }]] }); });
  ok('a recogniser in US English, one final result, started; the dock says Listening', heard.rec.lang === 'en-US' && heard.rec.interimResults === false && heard.rec.maxAlternatives === 1 && heard.rec.started
     && J(heard.w.log) === J(['dock listening Say a letter, or “repeat”']), J(heard.w.log));
  ok('what was said comes back, and the recogniser is stopped', heard.out === 'B' && heard.rec.stopped === true, J(heard.out));
  const bad = await go({}, async b => { b.recs[0].onresult({ results: [] }); });
  const err = await go({}, async b => { b.recs[0].onerror(); });
  const end = await go({}, async b => { b.recs[0].onend(); });
  ok('a result with nothing in it, an error and an end are each null', bad.out === null && err.out === null && end.out === null, J([bad.out, err.out, end.out]));
  const quiet = await go({}, async b => { b.advance(8999); await flush(); });
  const quietOut = quiet.out; quiet.b.advance(1); await flush();
  ok('silence is waited for nine seconds, then null', quietOut === 'pending' && quiet.out === null, J([quietOut, quiet.out]));
  const gone = await go({ live: () => false }, async b => { b.advance(250); });
  ok('a session no longer live is stopped at the next quarter second, if still the one running, and the listen is null', gone.out === null && gone.w.log.includes('stop'), J(gone.w.log));
  const other = await go({ live: () => false }, async (b, w) => { w.env._voice = { id: 'newer' }; b.advance(250); });
  ok('but a newer session is not stopped by an older listen', other.out === null && !other.w.log.includes('stop'), J(other.w.log));
  const tapped = await go({}, async (b, w) => { w.S.answered = true; b.advance(250); });
  ok('a question answered by hand ends the listen', tapped.out === null && tapped.w.log.includes('stop'), J(tapped.w.log));
  const cut = await go({}, async (b, w) => { b.V.stop(w.env); });
  ok('stop() closes the open listener at once, its recogniser stopped', cut.out === null && cut.rec.stopped === true && cut.b.timers.size === 0, J([cut.out, cut.b.timers.size]));
  const throws = await go({ browser: { recThrows: true } }, async () => {});
  ok('a recogniser that will not start is null', throws.out === null);
}

head('the dock');
{
  const b = browser(); const { env } = envFor(b, { voice: { state: { i: 1, count: 5 } } });
  b.V.dock('listening', 'Say a letter', env);
  const d = b.els.voiceDock;
  ok('made once on the body, a polite status', !!d && d.attrs.role === 'status' && d.attrs['aria-live'] === 'polite' && b.bodyCls.has('voice-on') && b.log.filter(x => x === 'append voiceDock').length === 1);
  ok('holding the Stop button by its action, its icons, and no inline handler', /<button class="vd-stop" id="voiceStop" data-action="stopVoice" aria-label="Stop the voice session">\[stop\]<span>Stop<\/span><\/button>/.test(d.innerHTML)
     && d.innerHTML.includes('[mic]') && !/\son\w+=/.test(d.innerHTML), d.innerHTML.slice(0, 80));
  ok('saying the state, the question of how many, and the text', d.dataset.state === 'listening' && d.querySelector('.vd-state').textContent === 'Listening' && d.querySelector('.vd-sub').textContent === 'Question 2 of 5 · Say a letter',
     d.querySelector('.vd-sub').textContent);
  b.V.dock('speaking', '', env); const again = b.log.filter(x => x === 'append voiceDock').length;
  ok('drawn again in place', again === 1 && d.querySelector('.vd-state').textContent === 'Speaking' && d.querySelector('.vd-sub').textContent === 'Question 2 of 5');
  env._voice = null; b.V.dock('other', 'Hi', env);
  ok('with no session, Voice and only the text', d.querySelector('.vd-state').textContent === 'Voice' && d.querySelector('.vd-sub').textContent === 'Hi');
  b.V.dock(null, '', env);
  ok('and taken away at null, with the body\'s class', !b.els.voiceDock && !b.bodyCls.has('voice-on'));
}

head('start() and stop()');
{
  const b = browser();
  const no = envFor(b, { available: false }); b.V.start(no.env);
  ok('where the browser cannot speak and listen, a toast, and nothing else', J(no.log) === J(['toast This browser cannot speak and listen. Try Safari or Chrome.']), J(no.log));
  const byId = { a: { id: 'a', o: [1] }, b: { id: 'b', bad: true, o: [1] }, c: { id: 'c', o: [] }, d: { id: 'd', o: [1, 2] } };
  const empty = envFor(b, { plan: ['b', 'c', 'zz'], byId }); b.V.start(empty.env);
  ok('a plan with nothing askable: a toast, no quiz', J(empty.log) === J(['plan 10', 'toast Nothing to ask: there are no questions to draw from.']), J(empty.log));
  const off = envFor(b, { plan: ['a'], byId, quizUp: false }); off.S.screen = 'home'; b.V.start(off.env);
  ok('a quiz that did not come up starts no session', off.env._voice === null && !off.log.some(x => x.startsWith('run')), J(off.log));
  const w = envFor(b, { plan: ['a', 'b', 'c', 'd'], byId, VoiceMode: { init: n => ({ n }) } }); b.V.start(w.env);
  ok('ten minutes\' plan, without a quarantined or optionless question, started in review mode', w.log[0] === 'plan 10' && w.log[1] === 'startQuiz [null,"due",["a","d"]]', J(w.log));
  const v = w.env._voice;
  ok('a session over the quiz\'s deck, at its question, run from its start', !!v && v.deck === w.S.questions && v.state.n === 2 && v.at === 0 && J(v.pending) === '[]' && w.log[2] === 'run start', J(w.log));
  const s = envFor(b, { voice: { id: 1 } }); b.V.stop(s.env);
  ok('stop(): the session forgotten, the dock gone, speech cancelled', s.env._voice === null && J(s.log) === J(['dock null']) && b.log.includes('cancel'), J(s.log));
  const t = browser({ cancelThrows: true }); const st = envFor(t, { voice: {} });
  ok('and a cancel that throws is no error', (() => { try { t.V.stop(st.env); return true; } catch (_) { return false; } })());
}

head('run(): each effect as the page did it');
{
  /* A scripted VoiceMode: each event's effects are listed by the check. */
  const scripted = script => ({ step: (state, ev) => ({ state: Object.assign({}, state, { seen: (state.seen || []).concat(ev.type) }), effects: (script[ev.type] || []) }),
    speakable: q => ({ parts: ['P1 ' + q.id, 'P2 ' + q.id] }) });
  const deck = [{ id: 'q0' }, { id: 'q1' }, { id: 'q2' }];
  const mk = (script, o = {}) => {
    const b = browser(); const v = { deck, state: { i: 0, count: 3, results: o.results || [], phase: o.phase }, at: 0 };
    const w = envFor(b, Object.assign({ voice: v, VoiceMode: scripted(script), S: { questions: deck, qIdx: 0 } }, o));
    return { b, v, w };
  };
  { const { b, v, w } = mk({ start: [{ type: 'ask', i: 2 }] }); await b.V.run(v, { type: 'start' }, w.env);
    ok('ask: the quiz moved up to the question, the session at it, every part said, then questionRead', J(w.log) === J(['nextQ', 'nextQ', 'say P1 q2', 'say P2 q2']) && v.at === 2 && J(v.state.seen) === J(['start', 'questionRead']), J([w.log, v.state.seen])); }
  { const { b, v, w } = mk({ start: [{ type: 'speak', text: 'Right.' }] }, { phase: 'feedback', results: [{ correct: true }] });
    let n = 0; w.env.VoiceMode.step = undefined; const vm2 = scripted({ start: [{ type: 'speak', text: 'Right.' }] });
    w.env.VoiceMode = () => ({ step: (s, ev) => (n++ < 3 ? vm2.step(s, ev) : { state: s, effects: [] }), speakable: vm2.speakable });
    await b.V.run(v, { type: 'start' }, w.env);
    ok('speak in feedback: said, then feedbackRead, which rates a right answer 3', w.log[0] === 'say Right.' && w.log.includes('rate 3'), J(w.log)); }
  { const { b, v, w } = mk({ feedbackRead: [] }, { results: [{ correct: false }], onRate: S => { S.qIdx = 1; } }); await b.V.run(v, { type: 'feedbackRead' }, w.env);
    ok('and a wrong one 1, the session moved with the quiz', J(w.log) === J(['rate 1']) && v.at === 1, J(w.log)); }
  { const { b, v, w } = mk({ start: [{ type: 'listen' }] }, { heard: 'C' }); await b.V.run(v, { type: 'start' }, w.env);
    ok('listen: what was heard shown on the dock, then heard', J(w.log) === J(['hear', 'dock speaking Heard “C”']) && J(v.state.seen) === J(['start', 'heard']), J([w.log, v.state.seen])); }
  { const { b, v, w } = mk({ start: [{ type: 'listen' }] }, { heard: null }); await b.V.run(v, { type: 'start' }, w.env);
    ok('and nothing heard is silence', J(w.log) === J(['hear']) && J(v.state.seen) === J(['start', 'silence']), J([w.log, v.state.seen])); }
  { const { b, v, w } = mk({ start: [{ type: 'record', choice: 2 }] }); await b.V.run(v, { type: 'start' }, w.env);
    ok('record: the answer selected', J(w.log) === J(['select 2']), J(w.log)); }
  { const { b, v, w } = mk({ start: [{ type: 'record', choice: 2 }] }); w.S.answered = true; await b.V.run(v, { type: 'start' }, w.env);
    ok('but one answered by hand stops the session, and selects nothing', J(w.log) === J(['stop']), J(w.log)); }
  { const { b, v, w } = mk({ start: [{ type: 'done', summary: 'Two of three.' }] }); await b.V.run(v, { type: 'start' }, w.env);
    ok('done: the summary said, then the session forgotten and the dock taken away', J(w.log) === J(['say Two of three.', 'dock null']) && w.env._voice === null, J(w.log)); }
  { const { b, v, w } = mk({ start: [{ type: 'speak', text: 'x' }] }, { live: () => false }); await b.V.run(v, { type: 'start' }, w.env);
    ok('a session no longer live is stopped before its next effect', J(w.log) === J(['stop']), J(w.log)); }
  { const { b, v, w } = mk({ start: [{ type: 'speak', text: 'x' }] }); w.env._voice = { newer: true }; await b.V.run(v, { type: 'start' }, w.env);
    /* And one that takes over while this one speaks: its next effect is not this session's to act on, nor to stop. */
    const t = mk({ start: [{ type: 'speak', text: 'x' }, { type: 'speak', text: 'y' }] }); const said = t.w.env.voiceSay;
    t.w.env.voiceSay = x => { const r = said(x); t.w.env._voice = { newer: true }; return r; }; await t.b.V.run(t.v, { type: 'start' }, t.w.env);
    ok('and a newer session is left alone, before the loop or between two effects', w.log.length === 0 && w.env._voice.newer === true
       && J(t.w.log) === J(['say x']) && t.w.env._voice.newer === true, J([w.log, t.w.log])); }
  { const { b, v, w } = mk({ start: [{ type: 'ask', i: 0 }] }); let n = 0; w.env.voiceLive = s => (w.env._voice === s && n++ < 2);
    await b.V.run(v, { type: 'start' }, w.env);
    ok('a session that ends mid-question is stopped before the next part', J(w.log) === J(['say P1 q0', 'stop']), J(w.log)); }
}

head('the page keeps the names, and hands the module every part it asks for');
{
  const raw = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
  const app = blankComments(raw);
  const LINES = ['const VOICE_SR=()=>Lazy.voiceSR();', 'function voiceAvailable(){ return Lazy.voiceAvailable(VOICE_ENV); }', 'function voiceSay(text){ return VoiceSession.say(text,VOICE_ENV); }',
    'function voiceHear(session){ return VoiceSession.hear(session,VOICE_ENV); }', 'function voiceDock(state,text){ VoiceSession.dock(state,text,VOICE_ENV); }',
    'function startVoice(){ Lazy.startVoice(VOICE_ENV); }', 'function stopVoice(){ Lazy.stopVoice(VOICE_ENV); }', 'function runVoice(v,event){ return VoiceSession.run(v,event,VOICE_ENV); }'];
  const once = ['VOICE_SR=', 'function voiceAvailable(', 'function voiceSay(', 'function voiceHear(', 'function voiceDock(', 'function startVoice(', 'function stopVoice(', 'function runVoice('];
  const bad = LINES.filter(l => app.split(l).length !== 2).concat(once.filter(f => app.split(f).length !== 2).map(f => f + ' not defined once'));
  ok('the page keeps the eight as one line each over VOICE_ENV, into VoiceSession, or into Lazy where the module may not be here yet, each defined once', bad.length === 0, bad.join(' | '));
  ok('voiceLive() is still the one line into VoiceMode, and _voice the page\'s let', app.split('function voiceLive(v){ return VoiceMode.live(v,_voice,S); }').length === 2 && app.split('\nlet _voice=null;').length === 2);
  ok('and none of the bodies stays in the page', !app.includes('new SpeechSynthesisUtterance(') && !app.includes("getElementById('voiceDock')") && !app.includes('VoiceMode.step(') && !app.includes('let _hearing'));
  const slot = app.indexOf('@@SLOT[src:src/app/voice.js]@@'), env = app.indexOf('const VOICE_ENV={');
  ok('the module is slotted once, above the env and the names', app.split('@@SLOT[src:src/app/voice.js]@@').length === 2 && slot >= 0 && slot < env && LINES.every(l => env < app.indexOf(l)));
  const envText = (app.slice(env).match(/^const VOICE_ENV=\{[\s\S]*?\};\n/) || [''])[0];
  const asked = [...new Set([...blankComments(MOD).matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...envText.matchAll(/(?:[{,]\s*|(?:get|set) )(\w+)(?=\s*[:(])/g)].map(m => m[1]);
  const missing = asked.filter(k => !given.includes(k));
  ok('every part the module asks of env, the page\'s env gives', asked.length >= 19 && missing.length === 0, missing.join(', ') || `${asked.length} parts`);
  /* VOICE_ENV read from the page and run, in a context whose page names record their own name when called. */
  const names = ['icon', 'toast', 'planNow', 'startQuiz', 'nextQ', 'selectOpt', 'rateReview', 'voiceLive', 'VOICE_SR', 'voiceAvailable', 'voiceSay', 'voiceHear', 'voiceDock', 'stopVoice', 'runVoice'];
  const called = [];
  const c = { S: 'THE_S', QBYID: 'THE_QBYID', VoiceMode: 'THE_VOICEMODE', _voice: null };
  for (const n of names) c[n] = (...a) => (called.push(n), n);
  vm.createContext(c);
  let E = null; try { vm.runInContext('var _voice=null;' + envText.replace('const VOICE_ENV=', 'var VOICE_ENV=') + ';', c); E = c.VOICE_ENV; } catch (err) { E = null; }
  const reached = E ? names.filter(n => { try { return E[n]() === n; } catch (_) { return false; } }) : [];
  ok('VOICE_ENV, run, reaches each page name by its own name', E && J(reached) === J(names) && J(called) === J(names), J(names.filter(n => !reached.includes(n))));
  const views = E && E.S() === 'THE_S' && E.QBYID() === 'THE_QBYID' && E.VoiceMode() === 'THE_VOICEMODE';
  let rw = false; if (E) { E._voice = 'V1'; rw = c._voice === 'V1' && E._voice === 'V1'; c._voice = 'V2'; rw = rw && E._voice === 'V2'; }
  ok('hands the page\'s S, QBYID and VoiceMode as they are when asked, and reads and writes the page\'s _voice', views && rw, J([views, rw]));
}

summarised = true;
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
})();
