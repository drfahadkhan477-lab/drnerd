#!/usr/bin/env node
/*
 * The sound a question is about, src/app/murmur.js (issue #977): which question offers one, and what its button does.
 *
 *   node tests/verify-murmur-pure.js
 *
 * Every question here is invented, and has no stem worth reading: the match is by topic tags alone. The player runs over an
 * audio context written here, with the Lab's real sounds; what it sounds like through a speaker is not checked.
 */
'use strict';
let M = require('../src/app/murmur.js').Murmur; const HS = require('../src/lab/heartsounds.js').HeartSounds;
let passed = 0, failed = 0;
const ok = (name, good, detail) => { if (good) { passed++; console.log('  PASS  ' + name); } else { failed++; console.log('  FAIL  ' + name + (detail === undefined ? '' : '  → ' + detail)); } };
const head = t => console.log('\n' + t);
const J = JSON.stringify, tick = () => new Promise(r => setImmediate(r));
const id = (topics, more) => { const s = M.forQuestion(Object.assign({ topics }, more)); return s && s.id; };

(async () => {
  head('which question offers a sound');
  const all = Object.keys(M.SOUNDS), tags = all.flatMap(k => M.SOUNDS[k].map(t => [k, t]));
  ok('every sound in the table is one the Lab makes', all.length === 9 && all.every(k => HS.lesionById(k) && HS.lesionById(k).id === k), all.join());
  ok('each of its tags finds it, however it is cased or punctuated, and none stands for two', tags.every(([k, t]) => id([t]) === k && id([t.toUpperCase().replace(/ /g, '-')]) === k) && new Set(tags.map(x => x[1].toLowerCase())).size === tags.length);
  ok('among other tags, or in a string of them, it is still found', id(['Echocardiography', 'Mitral stenosis']) === 'ms' && id('Guidelines; Ventricular septal defect') === 'vsd');
  ok('what sounds unlike the Lab\'s own is offered nothing', ['Acute mitral regurgitation', 'Functional mitral regurgitation', 'Low-flow low-gradient aortic stenosis', 'Prosthetic mitral stenosis', 'Hypertrophic cardiomyopathy', 'Aortic stenosis and sport'].every(t => id([t]) === null));
  ok('nor is a question with no tag, whatever its words or its chapter say', [{}, null, { q: 'a murmur of aortic stenosis', ch: 'Valvular Heart Disease', o: [{ t: 'Mitral stenosis' }] }, { topics: [] }, { topics: 7 }].every(q => M.forQuestion(q) === null));

  head('the offer');
  const e = s => 'E(' + s + ')', icon = n => '[' + n + ']', html = M.linkHtml({ topics: ['aortic stenosis'] }, e, icon);
  ok('a button that names an action and the sound, not pressed, with a line under it for a screen reader to be told', /data-action="hearMurmur" data-sound="as" aria-pressed="false"/.test(html) && html.includes('E(Aortic stenosis)') && /role="status"><\/p>/.test(html) && !/\son[a-z]+=/.test(html), html);
  ok('a split second sound is not called a murmur', /split second sound/.test(M.linkHtml({ topics: ['ASD'] }, e, icon)) && M.linkHtml({ topics: ['statins'] }, e, icon) === '');

  head('the tap');
  /* Each visit is a page of its own: the module keeps its audio context from one sound to the next. */
  const fresh = () => { const f = require.resolve('../src/app/murmur.js'); delete require.cache[f]; M = require(f).Murmur; };
  const made = [], page = (over) => {
    if (!over || !over.keep) fresh();
    const log = [], line = { textContent: '' }, btn = { dataset: { sound: 'as' }, isConnected: true, pressed: 'false', setAttribute: (k, v) => { btn.pressed = v; }, parentElement: { querySelector: () => line } };
    let there; const ctx = { state: 'suspended', destination: 'OUT', resume: () => { log.push('resume'); return Promise.resolve(); }, createBuffer: (c, n, r) => ({ n, r, copyToChannel: s => log.push('samples ' + (s.length === n)) }),
      createBufferSource: () => { const s = { connect: d => log.push('to ' + d), start: () => log.push('start'), stop: () => log.push('stop') }; made.push(s); return s; } };
    const env = Object.assign({ audio: () => { log.push('audio'); return ctx; }, load: () => { log.push('load'); return new Promise(r => { there = r; }); }, sounds: () => HS }, over);
    return { log, line, btn, env, come: async v => { there(v); await tick(); } };
  };
  const none = page({ audio: () => null }); await M.listen(none.btn, none.env);
  ok('a browser with no audio says so, and the button is not left pressed', /cannot play sound/.test(none.line.textContent) && none.btn.pressed === 'false' && !none.log.includes('load'), none.line.textContent);
  let p = page(); M.listen(p.btn, p.env);
  ok('the audio is opened inside the tap, before the file is asked for', J(p.log) === J(['audio', 'resume', 'load']) && p.btn.pressed === 'true', J(p.log));
  await p.come(true);
  ok('then it plays, and its line is the Lab\'s own, with where to look when nothing is heard', J(p.log.slice(3)) === J(['samples true', 'to OUT', 'start']) && p.line.textContent.startsWith(HS.lesionById('as').blurb) && /silent switch/.test(p.line.textContent), J(p.log) + p.line.textContent);
  await M.listen(p.btn, p.env);
  ok('tapped again, it stops', p.log[p.log.length - 1] === 'stop' && p.btn.pressed === 'false' && p.log.filter(x => x === 'start').length === 1);
  p = page(); M.listen(p.btn, p.env); await p.come(true); made[made.length - 1].onended();
  ok('left alone, it ends by itself and the button is up again', p.btn.pressed === 'false');
  p = page(); M.listen(p.btn, p.env); M.listen(p.btn, p.env); await p.come(true);
  ok('stopped before the file has come, it does not start when it does', !p.log.includes('start') && p.btn.pressed === 'false');
  p = page(); M.listen(p.btn, p.env); await p.come(false);
  ok('a file that will not load says so, and can be asked for again', /did not load\. Try again/.test(p.line.textContent) && p.btn.pressed === 'false');
  p = page(); M.listen(p.btn, p.env); await p.come(true); p.btn.isConnected = false; await new Promise(r => setTimeout(r, 450));
  ok('with the question gone from the page, the sound stops', p.log[p.log.length - 1] === 'stop');
  const a = page(), b = page({ keep: true }); M.listen(a.btn, a.env); await a.come(true); M.listen(b.btn, b.env); await b.come(true); M.stop();
  ok('one sound at a time', a.log.includes('stop') && a.btn.pressed === 'false');

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
