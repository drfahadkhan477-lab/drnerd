#!/usr/bin/env node
/*
 * Behavioural checks for restoring an annotations backup.
 *
 *   NODE_PATH=$(npm root -g) node tests/verify-backup.js <patched.html|url>
 *
 * importMarkup() has its own inline warning about the bug class this suite
 * exists to catch: "Every other line here updates the live variable as well
 * as the store; this one only wrote, so a restored backup's conversations
 * did not appear until the app was next launched." That was a real, shipped
 * bug, fixed once by hand. Nothing kept it fixed — there was no test driving
 * a real restore and checking both places restored data has to land: the
 * live variable render() reads from right now, and the store a reload reads
 * from later. This suite drives the real importer with a real File, the way
 * verify-assets.js already does for the chapter importer, and checks both.
 *
 * Restored progress must survive an ordinary action before the next boot.
 * Reference figures must survive restoration in an independent storage context.
 * The Progress screen's buttons, which name actions, reach their functions when tapped.
 */
'use strict';
const path = require('path');
const { launch, engineName } = require('./_engine');
const { onDeath, watch } = require('./_deathnote.js');
const { isolated } = require('./_isolate.js');
const { resolved, settled } = require('./_render.js');
const { atOrigin } = require('./_origin.js');
const GEMINI_ORIGIN = 'https://generativelanguage.googleapis.com';

const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-backup.js <patched.html|url>'); process.exit(1); }
const URL = /^https?:\/\//.test(target) ? target : 'file://' + path.resolve(target);

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
let section = '';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };

const answerRestore = d => d.type() === 'confirm' && d.message().startsWith('Restore this backup?') ? d.accept() : d.dismiss();
const boot = async page => {
  page.off('dialog', answerRestore).on('dialog', answerRestore);
  await page.goto(URL, { waitUntil: 'load', timeout: 200000 });
  await page.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined' &&
    typeof importMarkup === 'function', null, { timeout: 120000 });
  await page.evaluate(() => Store.ready());
  await page.waitForTimeout(250);
};

/* Drives the real importer with a real File, exactly as verify-assets.js
   does for the chapter importer — importMarkup() creates its own <input>
   and never hands it back, so the only way to reach it without reimplementing
   the restore logic is to intercept document.createElement for the moment
   it runs. The input's onchange does not return the asynchronous FileReader
   handler. Await that real handler instead of a toast change or a timer: both
   could finish the fixture before its image transaction had committed. */
const restore = `(text) => new Promise((resolve, reject) => {
  const file = new File([text], 'backup.json', { type: 'application/json' });
  const orig = document.createElement;
  let input = null;
  document.createElement = function (tag) {
    const el = orig.call(document, tag);
    if (tag === 'input') { input = el; el.click = () => {}; }
    return el;
  };
  importMarkup();
  document.createElement = orig;
  const dt = new DataTransfer();
  dt.items.add(file);
  Object.defineProperty(input, 'files', { value: dt.files, configurable: true });
  const read = FileReader.prototype.readAsText;
  FileReader.prototype.readAsText = function () {
    const loaded = this.onload;
    this.onload = function () {
      const reader = this, args = arguments;
      Promise.resolve().then(() => loaded.apply(reader, args)).then(resolve, reject);
    };
    const errored = this.onerror;
    this.onerror = function (event) {
      if (errored) errored.call(this, event);
      reject(this.error || new Error('The backup fixture could not be read.'));
    };
    return read.apply(this, arguments);
  };
  try { input.onchange(); }
  finally { FileReader.prototype.readAsText = read; }
})`;

(async () => {
  const browser = await launch();
  /* The page errors were only ever asserted on, live. Kept — an error here is
     still a failure the moment it happens — but also collected, because a
     suite that dies never gets to print the assertion it was building towards.
     See tests/_deathnote.js. */
  const events = [], errors = [];
  onDeath(() => ({ section, checks: passed + failed, errors,
                   events: events.length ? events.join(', ') : 'none' }));
  const page = watch(await browser.newPage(), events);
  page.on('pageerror', e => { errors.push(e.message); ok('no uncaught page error', false, e.message); });
  await boot(page);

  head('a backup made before there was something keeps what was made since');
  {
    /* Looked at after a relaunch, with nothing saved in between: what the page still holds says nothing of what was written. */
    await isolated(browser, {}, async ctx => {
    const a = await ctx.newPage(); a.on('dialog', d => d.accept()); await boot(a);
    await a.evaluate(async restoreFn => {
      const before = JSON.parse(localStorage.getItem('accsap12.v2') || '{}'); delete before.hearts; delete before.flagged;
      S.hearts = { as: { due: '2026-12-29', last: '2026-12-28', reps: 0, lapses: 1, ivl: 1, stability: 0.4, difficulty: 7, v: 1 } }; S.flagged.add(ALL_Q[0].id); save();
      await new Function('return ' + restoreFn)()(JSON.stringify({ v: 6, stats: before }));
    }, restore);
    await a.reload(); await a.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined'); await a.evaluate(() => Store.ready());
    const kept = await a.evaluate(() => ({ hearts: Object.keys(S.hearts), flags: S.flagged.size }));
    ok('an older backup restored and the app opened again: the hearts scheduled since, and the flags, are still there', kept.hearts.join() === 'as' && kept.flags === 1, JSON.stringify(kept));
    });
  }

  head('two banks with identical ids keep separate study records');
  {
    const ctx=await browser.newContext(), a=await ctx.newPage();
    await boot(a);
    await a.evaluate(async () => {
      const id=ALL_Q[0].id;
      S.flagged.add(id);
      S.srs[id]={reps:3,due:'2026-11-01',stability:4,difficulty:5};
      save();
      for(const [key,value] of [[AI_CHAT,{[id]:[{role:'user',content:'fixture-A'}]}],
        [INK_KEY,{[id+':0']:[{p:[1]}]}],[NOTE_KEY,{[id]:[{text:'fixture-A'}]}],
        [LOG_KEY,[{id,ts:1,correct:true}]]]) Store.set(key,value);
      if(!await Store.flush())throw new Error("Seed writes failed");
    });
    // The open panel creates an empty general thread. Count actual messages.
    const counts=()=>[S.flagged.size,Object.keys(S.srs).length,Object.values(CHATS).reduce((n,h)=>n+h.length,0),
      Object.keys(INK).length,Object.keys(NOTES).length,LOG.length].join(',');
    const b=await ctx.newPage();
    await b.addInitScript(()=>{
      Object.defineProperty(window,'TextKit',{configurable:true,set(kit){
        const repair=kit.repairAnswerMetadata;
        kit.repairAnswerMetadata=qs=>{
          repair(qs);
          for(const q of qs)q.s='Synthetic replacement '+q.id;
        };
        Object.defineProperty(window,'TextKit',{value:kit,configurable:true});
      }});
    });
    await b.route(u=>atOrigin(u,GEMINI_ORIGIN),route=>route.abort());
    await require('./_apex-sharing').approveMockSharing(b);
    b.on('dialog',d=>d.accept());
    // WebKit's offline emulation also blocks file navigation. Block all
    // HTTP(S) instead, so both banks must open from the standalone file.
    if(URL.startsWith('file:'))await ctx.route(/^https?:/,route=>route.abort());
    await b.goto(URL);
    await b.waitForFunction(()=>typeof S!=="undefined"&&typeof Store!=="undefined");
    await b.evaluate(()=>Store.ready());
    ok('a colliding bank starts without flags, schedules, chat, ink, notes or log',await b.evaluate(counts)==='0,0,0,0,0,0');
    const original=await a.evaluate(()=>window.BankSession&&BankSession.seal);
    await b.evaluate(({fn,text})=>(new Function('return '+fn)())(text),{
      fn:restore,text:JSON.stringify({bankSeal:original,chat:{other:[{role:'user',content:'fixture-A'}]}})});
    ok('a foreign backup cannot inject chat even with restore confirmation enabled',
      await b.evaluate(()=>Object.keys(CHATS).length===0&&document.getElementById('toast').textContent.includes('different bank')));
    // Exercise the real panel and adapter with no network. Do not log payloads.
    await b.evaluate(()=>{
      AI.provider='gemini';
      AI.gemini={key:'fixture',model:'gemini-2.5-flash'};
      jumpTo(ALL_Q[0].id);
      if(!document.getElementById('shell').classList.contains('ai-open'))toggleAI();
      buildAI();
    });
    await b.waitForFunction(()=>S.screen==='quiz'&&document.getElementById('aiIn'));
    await b.evaluate(({src,origin})=>{
      const atOrigin=new Function('return '+src)();
      window.__isolationProbe={sent:false,leak:document.body.textContent.includes('fixture-A')};
      const real=window.fetch;
      window.fetch=(url,opts)=>{
        if(!atOrigin(url,origin))return real(url,opts);
        const body=String(opts.body);
        window.__isolationProbe.sent=body.includes('fixture-B');
        window.__isolationProbe.leak=window.__isolationProbe.leak||body.includes('fixture-A');
        return Promise.resolve(new Response('data: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}}));
      };
      fire('fixture-B');
    },{src:atOrigin.toString(),origin:GEMINI_ORIGIN});
    await b.waitForFunction(()=>!aiBusy);
    const probe=await b.evaluate(()=>window.__isolationProbe);
    ok('the new panel and intercepted Apex request exclude the original marker',probe.sent&&!probe.leak);
    await b.evaluate(()=>{S.flagged.clear();save();saveJSON(AI_CHAT,{});});
    await b.close();
    a.off('dialog',answerRestore).on('dialog',d=>d.message().startsWith('Return to')?d.accept():d.dismiss());
    await a.reload();
    await a.waitForFunction(()=>typeof S!=="undefined"&&typeof Store!=="undefined");
    await a.evaluate(()=>Store.ready());
    const recovered=await a.evaluate(counts);
    const originalMarkers=await a.evaluate(()=>{
      const id=ALL_Q[0].id;
      return S.flagged.has(id)&&S.srs[id]?.reps===3&&CHATS[id]?.[0]?.content==='fixture-A'&&
        NOTES[id]?.[0]?.text==='fixture-A'&&INK[id+':0']?.[0]?.p[0]===1&&LOG[0]?.id===id;
    });
    ok('offline return recovers each original record exactly once',recovered==='1,1,1,1,1,1'&&originalMarkers,recovered);
    await ctx.close();
  }

  head('two revisions of one bank, each within reach of its anchor, restore each other\'s backups');
  {
    /* #745's review: matching is not transitive. Revision A and revision B each
       change three different sampled stems, so each matches the original (29 of
       32) and opens its records, but A and B compare as 26 of 32. A backup made
       at A used to be refused at B as "a different bank". */
    const ctx=await browser.newContext(), o=await ctx.newPage();
    if(URL.startsWith('file:'))await ctx.route(/^https?:/,route=>route.abort());
    await boot(o);
    const sampled=await o.evaluate(()=>BankSession.seal.samples.map(x=>x[0]));
    await o.close();
    const revision=async ids=>{
      const p=await ctx.newPage();
      await p.addInitScript(ids=>{
        Object.defineProperty(window,'TextKit',{configurable:true,set(kit){
          const repair=kit.repairAnswerMetadata;
          kit.repairAnswerMetadata=qs=>{ repair(qs); for(const q of qs)if(ids.includes(q.id))q.s=q.s+' (revised)'; };
          Object.defineProperty(window,'TextKit',{value:kit,configurable:true});
        }});
      },ids);
      p.on('dialog',d=>d.accept());
      await p.goto(URL);
      await p.waitForFunction(()=>typeof S!=='undefined'&&typeof Store!=='undefined');
      await p.evaluate(()=>Store.ready());
      return p;
    };
    const A=await revision(sampled.slice(0,3));
    const id=sampled[1];
    const exported=await A.evaluate(async id=>{
      Store.set(NOTE_KEY,{[id]:[{id:'rev',x:1,y:1,text:'made at revision A',color:'#000'}]});
      NOTES[id]=[{id:'rev',x:1,y:1,text:'made at revision A',color:'#000'}];
      if(!await Store.flush())throw new Error('the note was not stored');
      const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;let blob=null;
      URL.createObjectURL=b=>{blob=b;return 'blob:stub';};HTMLAnchorElement.prototype.click=function(){};
      try{ await exportMarkup(); }finally{ URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click; }
      return blob?await blob.text():null;
    },id);
    await A.close();
    const B=await revision(sampled.slice(3,6));
    const opened=await B.evaluate(()=>[BankSession.seal.samples.filter((x,i)=>x[1]===BankSession.profile.seal.samples[i][1]).length,BankSession.profile.adopted===true]);
    ok('(revision B opens the original profile: 29 of 32 samples match its anchor, not adopted)',opened[0]===29&&opened[1]===false,JSON.stringify(opened));
    await B.evaluate(async id=>{ delete NOTES[id]; Store.set(NOTE_KEY,{}); await Store.flush(); },id);
    await B.evaluate(({fn,text})=>(new Function('return '+fn)())(text),{fn:restore,text:exported});
    const after=await B.evaluate(id=>({note:NOTES[id]?.[0]?.text||null,toast:document.getElementById('toast').textContent}),id);
    ok('a backup exported at revision A restores at revision B',after.note==='made at revision A'&&!/different bank/.test(after.toast),JSON.stringify(after.note)+' '+(/different bank/.test(after.toast)?'(refused as a different bank)':''));
    await ctx.close();
  }

  head('a well-formed backup is restored — live view and store together');

  const BACKUP = {
    ink: { 'BKUP_1:0': [{ x: 1, y: 2 }] },
    notes: { BKUP_1: [{ id: 'n1', x: 5, y: 6, text: 'restored note', color: '#f00' }] },
    refs: [{ id: 'r1', title: 'Restored reference', tags: [], body: 'body text', ts: Date.now(), source: 'backup' }],
    log: [{ id: 'BKUP_1', ts: Date.now(), correct: true }],
    chat: { _general: [{ err: false, content: 'restored assistant reply' }] },
    stats: { chStats: { Arrhythmias: { correct: 2, total: 3 } }, sessionCorrect:37,sessionTotal:41,
      missed:['BKUP_1'],srs:{BKUP_1:{reps:3,due:'2026-11-01',stability:4,difficulty:5}},
      futurePreference:{keep:true} },
    mem: [{ id: 'm1', text: 'the fellow prefers terse explanations', kind: 'fact', created: Date.now(), seq: 1 }],
  };

  const r1 = await page.evaluate(
    async ({ restoreFn, backup }) => {
      const restoreCall = new Function('return ' + restoreFn)();
      await restoreCall(JSON.stringify(backup));
      return {
        toast: (document.getElementById('toast') || {}).textContent || '',
        liveInk: JSON.parse(JSON.stringify(INK)),
        liveNotes: JSON.parse(JSON.stringify(NOTES)),
        liveRef: (typeof REF !== 'undefined') ? JSON.parse(JSON.stringify(REF)) : null,
        liveLog: JSON.parse(JSON.stringify(LOG)),
        liveChats: JSON.parse(JSON.stringify(CHATS)),
        liveMem: (typeof Memory !== 'undefined') ? Memory.all() : null,
        storeInk: await Store.get('accsap12.ink', null),
        storeNotes: await Store.get('accsap12.notes', null),
        storeRef: await Store.get('accsap12.ref', null),
        storeLog: await Store.get('accsap12.log', null),
        storeChat: await Store.get('accsap12.chat', null),
        storeStats: await Store.get('accsap12.v2', null),
        storeMem: await Store.get('accsap12.mem', null),
      };
    },
    { restoreFn: restore, backup: BACKUP }
  );

  ok('the success toast is shown', r1.toast === 'Annotations restored.', JSON.stringify(r1.toast));

  ok('ink is live-updated', JSON.stringify(r1.liveInk) === JSON.stringify(BACKUP.ink), JSON.stringify(r1.liveInk));
  ok('and ink is persisted to the store', JSON.stringify(r1.storeInk) === JSON.stringify(BACKUP.ink));

  ok('notes are live-updated', JSON.stringify(r1.liveNotes) === JSON.stringify(BACKUP.notes));
  ok('and notes are persisted to the store', JSON.stringify(r1.storeNotes) === JSON.stringify(BACKUP.notes));

  /* Every build has REF and Memory. A page without them used to print "skipping" and pass; null is now what each check fails on. */
  ok('references are live-updated', JSON.stringify(r1.liveRef) === JSON.stringify(BACKUP.refs));
  ok('and references are persisted to the store', JSON.stringify(r1.storeRef) === JSON.stringify(BACKUP.refs));

  ok('the review log is live-updated', JSON.stringify(r1.liveLog) === JSON.stringify(BACKUP.log));
  ok('and the review log is persisted to the store', JSON.stringify(r1.storeLog) === JSON.stringify(BACKUP.log));

  ok('chat threads are live-updated — the bug the importer\'s own comment warns about',
     JSON.stringify(r1.liveChats) === JSON.stringify(BACKUP.chat), JSON.stringify(r1.liveChats));
  ok('and chat threads are persisted to the store', JSON.stringify(r1.storeChat) === JSON.stringify(BACKUP.chat));

  ok('statistics are persisted to the store', JSON.stringify(r1.storeStats) === JSON.stringify(BACKUP.stats));
  const progress = await page.evaluate(() => {
    const live={correct:S.sessionCorrect,total:S.sessionTotal,missed:S.missed.has('BKUP_1'),reps:S.srs.BKUP_1.reps};
    setTheme('midnight'); return {live,saved:JSON.parse(localStorage.getItem('accsap12.v2'))};
  });
  ok('restored statistics and missed cards are live before another action', progress.live.correct===37&&progress.live.total===41&&progress.live.missed&&progress.live.reps===3);
  ok('changing theme keeps restored progress and unknown schema fields', progress.saved.sessionCorrect===37&&progress.saved.srs.BKUP_1.reps===3&&progress.saved.futurePreference.keep);
  await page.reload();
  await page.waitForFunction(()=>typeof S!=='undefined'&&typeof Store!=='undefined');
  await page.evaluate(()=>Store.ready());
  ok('restored progress survives the action and reload', await page.evaluate(()=>S.sessionCorrect===37&&S.missed.has('BKUP_1')&&S.srs.BKUP_1.reps===3));

  ok('memory is live-updated via Memory.replaceAll, not store-only',
     !!r1.liveMem && r1.liveMem.length === 1 && r1.liveMem[0].text === BACKUP.mem[0].text, JSON.stringify(r1.liveMem));
  ok('and memory is persisted to the store', JSON.stringify(r1.storeMem) === JSON.stringify(BACKUP.mem));

  head('a malformed file is refused, cleanly, and mutates nothing');

  const before = await page.evaluate(() => ({
    ink: JSON.parse(JSON.stringify(INK)),
    notes: JSON.parse(JSON.stringify(NOTES)),
    log: JSON.parse(JSON.stringify(LOG)),
    chats: JSON.parse(JSON.stringify(CHATS)),
  }));

  const r2 = await page.evaluate(
    async ({ restoreFn }) => {
      const restoreCall = new Function('return ' + restoreFn)();
      await restoreCall('{not valid json');
      return {
        toast: (document.getElementById('toast') || {}).textContent || '',
        ink: JSON.parse(JSON.stringify(INK)),
        notes: JSON.parse(JSON.stringify(NOTES)),
        log: JSON.parse(JSON.stringify(LOG)),
        chats: JSON.parse(JSON.stringify(CHATS)),
      };
    },
    { restoreFn: restore }
  );

  ok('the failure toast is shown for a file that will not parse',
     r2.toast === 'That file could not be read.', JSON.stringify(r2.toast));
  ok('ink is untouched by a failed restore', JSON.stringify(r2.ink) === JSON.stringify(before.ink));
  ok('notes are untouched by a failed restore', JSON.stringify(r2.notes) === JSON.stringify(before.notes));
  ok('the log is untouched by a failed restore', JSON.stringify(r2.log) === JSON.stringify(before.log));
  ok('chats are untouched by a failed restore', JSON.stringify(r2.chats) === JSON.stringify(before.chats));

  await page.evaluate(async restoreFn=>{
    const restoreCall=new Function('return '+restoreFn)();
    await restoreCall(JSON.stringify({ink:{wouldReplace:true},stats:{missed:'invalid'}}));
  },restore);
  ok('invalid statistics are refused before any annotations change', await page.evaluate(()=>!INK.wouldReplace&&S.sessionCorrect===37));

  /* A record inside a statistics map is read field by field by the Progress
     screen and the scheduler (d.a in buildStats, S.srs[id].due in forecast7).
     A null one used to pass, be stored, and crash the Progress screen on this
     and every later launch. Each of these must be refused with the whole state
     as it was: the live statistics, the stored copy, and the annotations. */
  const statState = () => page.evaluate(() => JSON.stringify({
    S: { chStats: S.chStats, srs: S.srs, daily: S.daily, practice: S.practice, resume: S.resume },
    stored: localStorage.getItem('accsap12.v2'), ink: INK, notes: NOTES }));
  const nestedBefore = await statState();
  const badNested = {
    'an impossible day': { daily: { '2026-02-30': { a: 1, c: 1 } } },
    'an impossible card due date': { srs: { BKUP_1: { due: '2026-99-99' } } },
    'an out-of-range resume index': { resume: { all: { ids: ['BKUP_1'], i: 4 } } },
    'resume answers that are not a map': { resume: { all: { ids: ['BKUP_1'], i: 0, answers: [] } } },
    'a null day': { daily: { '2026-10-09': null } },
    'a day whose count is not a number': { daily: { '2026-10-09': { a: 'many', c: 0 } } },
    'a day with no counts': { daily: { '2026-10-09': {} } },
    /* One case per required count, here and for chapters and practice below:
       an empty record is refused by whichever count is still required, so it
       cannot show that each one is. */
    'a day with answers but no correct count': { daily: { '2026-10-09': { a: 2 } } },
    'a day with a correct count but no answers': { daily: { '2026-10-09': { c: 1 } } },
    /* A correct answer is counted only as one of the answers, here and for
       chapters and practice: more correct than answered is a record the app
       never wrote (9 of 2 drew a Results row at 450%). */
    'a day with more correct answers than answers': { daily: { '2026-10-09': { a: 1, c: 2 } } },
    'a null card': { srs: { BKUP_1: null } },
    'a card whose due date is not a date string': { srs: { BKUP_1: { due: 5 } } },
    'a card whose last review is not a date string': { srs: { BKUP_1: { due: '2026-11-01', last: 12345 } } },
    'a null chapter': { chStats: { Arrhythmias: null } },
    /* A list has no entries for the entry rules to refuse: only the check
       that each map is an object stops it. */
    'a chapter map that is a list': { chStats: [] },
    'a chapter count that is negative': { chStats: { Arrhythmias: { correct: -1, total: 2 } } },
    /* Answering a question does st.total++ and st.correct++ on the stored
       record (selectOpt), and a practice drill does pr.n++ and pr.c++: a
       missing count turns into NaN, saved as null. A chapter with no total
       then drops off the Results screen's chapter list, and one with no
       correct count shows a wrong percentage there. Both counts are required,
       as a day's a and c are. */
    'a chapter with no counts': { chStats: { Arrhythmias: {} } },
    'a chapter with a total but no correct count': { chStats: { Arrhythmias: { total: 2 } } },
    'a chapter with a correct count but no total': { chStats: { Arrhythmias: { correct: 2 } } },
    'a chapter with more correct answers than answers': { chStats: { Arrhythmias: { correct: 3, total: 2 } } },
    'a null practice record': { practice: { BKUP_1: null } },
    'a practice record with no counts': { practice: { BKUP_1: { t: 1 } } },
    'a practice record with no attempt count': { practice: { BKUP_1: { c: 1, t: 1 } } },
    'a practice record with no correct count': { practice: { BKUP_1: { n: 2, t: 1 } } },
    'a practice record with more correct answers than attempts': { practice: { BKUP_1: { n: 1, c: 2, t: 1 } } },
    'a null resume record': { resume: { all: null } },
    'a resume record whose ids are not a list': { resume: { all: { ids: 'BKUP_1', i: 1 } } },
  };
  /* Restores a file through the real importer and returns the toast it left,
     cleared first so a repeat of the same message is still seen. */
  const importToast = text => page.evaluate(async ({ fn, text }) => {
    const t = document.getElementById('toast'); if (t) t.textContent = '';
    await (new Function('return ' + fn))()(text);
    return (document.getElementById('toast') || {}).textContent || '';
  }, { fn: restore, text });
  for (const [what, stats] of Object.entries(badNested)) {
    const toast = await importToast(JSON.stringify({ v: 5, ink: { wouldReplace: true }, stats }));
    ok('a backup with ' + what + ' is refused', toast === 'That file could not be read.', JSON.stringify(toast));
    ok('and changes nothing', await statState() === nestedBefore);
    const built = await page.evaluate(() => { try { buildStats(); forecast7(); return true; } catch (e) { return e.message; } });
    ok('and the Progress screen still builds', built === true, String(built));
  }

  /* The valid round trip: a whole day record is restored and read. It carries
     a perfect day, chapter and drill as well (correct equal to answered), the
     edge the more-correct-than-answered cases above must not refuse. */
  const dayToast = await importToast(JSON.stringify({ v: 5, stats: { daily: { '2026-10-09': { a: 7, c: 5, r: 2 },
      '2026-10-08': { a: 3, c: 3, r: 0 } },
    srs: { BKUP_1: { reps: 3, due: '2026-11-01', last: '2026-10-01', stability: 4, difficulty: 5 } },
    chStats: { Arrhythmias: { correct: 4, total: 5 }, 'Valvular Disease': { correct: 3, total: 3 } },
    practice: { BKUP_1: { n: 2, c: 1, t: 1 }, BKUP_2: { n: 2, c: 2, t: 1 } } } }));
  ok('a backup with a well-formed day record is restored', dayToast === 'Annotations restored.', JSON.stringify(dayToast));
  /* 4/5, not the 2/3 the first restore left: a refused import must not pass this. */
  ok('and a whole chapter and practice record are restored with it', await page.evaluate(() =>
    S.chStats.Arrhythmias.total === 5 && S.chStats.Arrhythmias.correct === 4 && (S.practice.BKUP_1 || {}).n === 2 && S.practice.BKUP_1.c === 1));
  ok('and so are a perfect day, chapter and practice record', await page.evaluate(() =>
    (S.daily['2026-10-08'] || {}).c === 3 && (S.chStats['Valvular Disease'] || {}).correct === 3 && (S.practice.BKUP_2 || {}).c === 2));
  ok('and the Progress screen reads it', await page.evaluate(() => {
    try { buildStats(); forecast7(); } catch (e) { return e.message; }
    /* Guarded, so a refused round trip fails here rather than killing the
       suite before the sections below it run. */
    const stored = (JSON.parse(localStorage.getItem('accsap12.v2')) || {}).daily || {};
    return (S.daily['2026-10-09'] || {}).a === 7 && (stored['2026-10-09'] || {}).c === 5;
  }) === true);

  /* A device that took a partial record from a backup before the import
     checked for one still holds it, and its export carried it, so its own
     backup was refused whole, ink and notes with it. Seeded where such a
     device keeps it, in the stored blob a launch reads: a chapter with a total
     but no correct count, a drill with no counts, a day with no correct count,
     and the {correct:7,total:1} that a chapter with no total turns into. */
  head('a backup from a device holding records its import refuses still restores');
  const DEVICE = {
    chStats: { Arrhythmias: { correct: 6, total: 9 }, 'Valvular Disease': { total: 3 },
               'Vascular Disease': { correct: 7, total: 1 } },
    practice: { BKUP_1: { n: 3, c: 2, t: 1 }, BKUP_2: { t: 1 } },
    daily: { '2026-10-01': { a: 4, c: 3, r: 0 }, '2026-10-02': { a: 1 } },
    sessionCorrect: 11, sessionTotal: 13,
  };
  await page.evaluate(d => localStorage.setItem('accsap12.v2', JSON.stringify(d)), DEVICE);
  await boot(page);
  const dev = await page.evaluate(async () => {
    let refused = false;
    try { progressFromBackup(JSON.parse(localStorage.getItem('accsap12.v2'))); } catch (_) { refused = true; }
    const create = URL.createObjectURL, click = HTMLAnchorElement.prototype.click; let blob = null;
    URL.createObjectURL = b => { blob = b; return 'blob:stub'; }; HTMLAnchorElement.prototype.click = () => {};
    try { await exportMarkup(); } finally { URL.createObjectURL = create; HTMLAnchorElement.prototype.click = click; }
    return { refused, text: blob ? await blob.text() : null };
  });
  /* A precondition, not the claim: with no record the import refuses in the
     seed, everything below passes whether or not the export leaves any out. */
  ok('the device holds statistics its own import refuses', dev.refused);
  const devStats = dev.text ? JSON.parse(dev.text).stats || {} : {};
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  ok('the export leaves out exactly the records the import refuses',
     same(devStats.chStats, { Arrhythmias: DEVICE.chStats.Arrhythmias }) &&
     same(devStats.practice, { BKUP_1: DEVICE.practice.BKUP_1 }) &&
     same(devStats.daily, { '2026-10-01': DEVICE.daily['2026-10-01'] }) && devStats.sessionCorrect === 11,
     JSON.stringify(devStats.chStats));
  /* Emptied, so a restore that did not happen cannot pass the ink check. */
  await page.evaluate(() => { INK = {}; });
  const devToast = await importToast(dev.text || '');
  ok('and that backup restores', devToast === 'Annotations restored.', JSON.stringify(devToast));
  /* left is for the report only. This failed once in a loaded run, not
     explained, and its line did not say which part. */
  const devLeft = await page.evaluate(() => ({ ok:
    (S.chStats.Arrhythmias || {}).total === 9 && !('Valvular Disease' in S.chStats) && !('Vascular Disease' in S.chStats) &&
    (S.practice.BKUP_1 || {}).n === 3 && !('BKUP_2' in S.practice) &&
    (S.daily['2026-10-01'] || {}).a === 4 && !('2026-10-02' in S.daily) && !!INK['BKUP_1:0'],
    left: JSON.stringify({ chStats: S.chStats, practice: S.practice, daily: S.daily, ink: Object.keys(INK) }) }));
  ok('with its usable statistics and its annotations', devLeft.ok === true, devLeft.left);

  head('restart after staging only new reference images');
  {
    const ctx=await browser.newContext(),p=await ctx.newPage();
    await boot(p);
    const fixture=await page.evaluate(async()=>{
      const assets={},refs=[];
      for(const n of [1,2,3]){
        const key=RefAssets.add(new Uint8Array([41,n]),'fixture.png');
        assets[key]=RefAssets.get(key);
        refs.push({id:'r'+n,body:'![test](refimg://'+key+')'});
      }
      return {v:6,assets,refs,notes:{}};
    });
    const keys=Object.keys(fixture.assets);
    const retry=()=>p.evaluate(({fn,text})=>(new Function('return '+fn)())(text),{fn:restore,text:JSON.stringify(fixture)});
    const reopen=async()=>{
      await p.reload();
      await p.waitForFunction(()=>typeof RefAssets!=='undefined'&&typeof Store!=='undefined');
      await p.evaluate(()=>Promise.all([Store.ready(),RefAssets.ready(),RefStore.ready()]));
    };
    await p.evaluate(async()=>{
      RefAssets.add(new Uint8Array([41,1]),'shared.png');
      await RefAssets.flush();
      const put=IDBObjectStore.prototype.put;
      window.writes=[];
      IDBObjectStore.prototype.put=function(value,key){
        if(this.name==='refimg'){
          window.writes.push(key);
          if(window.writes.length===2)throw new Error('Simulated interruption');
        }
        return put.apply(this,arguments);
      };
    });
    await retry();
    const writes=await p.evaluate(()=>window.writes);
    ok('the interrupted batch attempts only the two missing images',writes.join()===keys.slice(1).join());
    await reopen();
    const snapshot=()=>p.evaluate(keys=>({
      present:keys.map(k=>RefAssets.has(k)), pending:!!localStorage.getItem('accsap12.restorePending'),
      staged:keys.filter(k=>RefAssets.isStaged&&RefAssets.isStaged(k)),
      refs:REF.filter(r=>keys.some(k=>r.body.includes(k))).length
    }),keys);
    const aborted=await snapshot();
    ok('an interrupted batch commits neither new image and keeps the shared one',
      aborted.pending&&aborted.present.join()==='true,false,false'&&!aborted.refs);
    await p.evaluate(()=>{
      const stage=RefAssets.restoreBackup;
      RefAssets.restoreBackup=async assets=>{await stage(assets);return false;};
    });
    await retry();
    await reopen();
    const staged=await snapshot();
    ok('restart before record writes recovers only new staged images',
      staged.pending&&!staged.refs&&staged.staged.join()===keys.slice(1).join()&&staged.present.every(Boolean));
    await p.evaluate(()=>{Store.flush=async()=>false;});
    await retry();
    await reopen();
    const failed=await snapshot();
    ok('a failed record flush retains staged images for retry and leaves the shared copy intact',
      failed.pending&&!failed.refs&&failed.staged.join()===keys.slice(1).join()&&failed.present.every(Boolean));
    await retry();
    await reopen();
    const done=await snapshot();
    ok('retry publishes each reference once and finishes the staged images',
      failed.staged.length===2&&!done.pending&&!done.staged.length&&done.refs===3&&done.present.every(Boolean));
    await ctx.close();
  }

  head('reference images survive a backup on a different device');
  const exported=await page.evaluate(async()=>{
    const raw=atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXGQAAAAASUVORK5CYII=');
    const key=RefAssets.add(Uint8Array.from(raw,c=>c.charCodeAt(0)),'synthetic.png'); await RefAssets.flush();
    REF=[{id:'synthetic-image-note',title:'Synthetic reference',body:'![Synthetic](refimg://'+key+')',tags:[],ts:Date.now()}];
    saveJSON('accsap12.ref',REF);
    const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;let blob;
    URL.createObjectURL=b=>{blob=b;return 'blob:stub';};HTMLAnchorElement.prototype.click=()=>{};
    try{await exportMarkup();}finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;}
    return {key,value:RefAssets.get(key),text:await blob.text()};
  });
  const envelope=JSON.parse(exported.text);
  ok('version 6 exports the cited imported image bytes',envelope.v===6&&envelope.assets[exported.key]===exported.value);
  const context=await browser.newContext(),other=await context.newPage(); await boot(other);
  /* A restore can take longer than the helper's former five-second poll.
     Delay the real asset restore, then prove its bytes survive a reload.
     This holds completion, not the bytes or the persistence assertions. */
  await other.evaluate(()=>{
    const restore=RefAssets.restoreBackup;
    RefAssets.restoreBackup=async assets=>{
      await new Promise(resolve=>setTimeout(resolve,6000));
      return restore(assets);
    };
  });
  await other.evaluate(async({fn,text})=>{await(new Function('return '+fn)())(text);},{fn:restore,text:exported.text});
  ok('a new storage context restores the image and its citation',await other.evaluate(({key,value})=>RefAssets.get(key)===value&&REF[0].body.includes(key),exported));
  /* For the report only: how the image store's open ended on each page, and
     what the restore said, so a failure here says whether the images were
     ever stored. */
  const atRestore=await other.evaluate(()=>({open:RefAssets.openInfo(),toast:(document.getElementById('toast')||{}).textContent||''}));
  await other.reload();
  await other.waitForFunction(()=>typeof RefAssets!=='undefined');
  await other.evaluate(()=>RefAssets.ready());
  const afterReload=await other.evaluate(()=>RefAssets.openInfo());
  ok('restored image bytes survive reload',await other.evaluate(({key,value})=>RefAssets.get(key)===value,exported),
     JSON.stringify({atRestore,afterReload}));
  await context.close();

  /* AN OPEN THAT IS SLOW, NOT HUNG. The image store once gave its database
     4 s; on a loaded machine an open that was fine took longer, so the
     restored images were kept in memory only and were gone after a reload.
     Here every open of that database answers 5 s late. */
  head('an image store whose database answers 5 s late still keeps a restored image');
  {
    const slowContext=await browser.newContext(),slow=watch(await slowContext.newPage(),events,'idb-open-slow');
    /* The connection opens as usual; the image store hears of it 5 s later.
       __held records how long the answer was held once it was handed over. */
    await slow.addInitScript(()=>{
      const real=IDBFactory.prototype.open;
      IDBFactory.prototype.open=function(name){
        const req=real.apply(this,arguments);
        if(name!=='accsap12.assets') return req;
        let handler=null;
        Object.defineProperty(req,'onsuccess',{configurable:true,get(){return handler;},set(fn){handler=fn;}});
        req.addEventListener('success',ev=>{const at=Date.now();setTimeout(()=>{
          window.__held=Date.now()-at; if(handler)handler.call(req,ev);},5000);});
        return req;
      };
    });
    await boot(slow);
    await slow.evaluate(async({fn,text})=>{await(new Function('return '+fn)())(text);},{fn:restore,text:exported.text});
    const toast=await slow.evaluate(()=>(document.getElementById('toast')||{}).textContent||'');
    /* Waited for, because a store that gave up has finished the restore
       before the answer is handed over. */
    const held=await resolved(slow,()=>window.__held,null,{timeout:20000}).catch(()=>null);
    ok('(the database\'s answer really was held for 5 s)',typeof held==='number'&&held>=5000,String(held));
    const opened=await slow.evaluate(()=>RefAssets.openInfo());
    ok('the image store waited for that answer instead of giving up',opened.state==='open'&&opened.ms>=5000,JSON.stringify(opened));
    ok('and the restore says the images were saved',toast==='Annotations restored.',JSON.stringify(toast));
    await slow.reload();
    await slow.waitForFunction(()=>typeof RefAssets!=='undefined');
    await slow.evaluate(()=>RefAssets.ready());
    ok('the restored image survives a reload',await slow.evaluate(({key,value})=>RefAssets.get(key)===value,exported),
       JSON.stringify(await slow.evaluate(()=>RefAssets.openInfo())));
    await slowContext.close();
  }

  /* A version 5 backup restored on a new device brings citations without their
     images. Export used to refuse from then on, ink and progress with it. */
  head('an image the notes cite but this device lacks does not stop the export');
  const partial=await page.evaluate(async()=>{
    const raw=atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXGQAAAAASUVORK5CYII=');
    const kept=RefAssets.add(Uint8Array.from(raw,c=>c.charCodeAt(0)),'synthetic.png'); await RefAssets.flush();
    const lost='u/'+RefAssets.hashBytes(new Uint8Array([1,2,3]))+'.png';
    REF=[{id:'synthetic-missing-image',title:'Synthetic reference',body:'![a](refimg://'+kept+') ![b](refimg://'+lost+')',tags:[],ts:Date.now()}];
    saveJSON('accsap12.ref',REF);
    INK={'synthetic-ink':{strokes:[]}};
    const t=document.getElementById('toast'); if(t) t.textContent='';
    const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;let blob=null;
    URL.createObjectURL=b=>{blob=b;return 'blob:stub';};HTMLAnchorElement.prototype.click=()=>{};
    let result;try{result=await exportMarkup();}finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;}
    return {kept,lost,result,text:blob?await blob.text():null,toast:(document.getElementById('toast')||{}).textContent||''};
  });
  const partialEnv=partial.text?JSON.parse(partial.text):null;
  ok('the backup is still written',partial.result===true&&!!partialEnv,JSON.stringify(partial.toast));
  ok('with the ink and the image that is here, and without the one that is not',
     !!partialEnv&&!!partialEnv.ink['synthetic-ink']&&!!partialEnv.assets[partial.kept]&&!(partial.lost in partialEnv.assets));
  ok('and the user is told an image was left out',/without 1 image/.test(partial.toast),JSON.stringify(partial.toast));

  /* Export and Import both await Store.ready(). An indexedDB.open() that
     fires none of success, error or blocked used to keep that promise pending
     for ever: the buttons did nothing, and said nothing. Each case gets its own
     context, because the stub has to be in place before the modules first open. */
  /* hung: how long counts as for ever. 8 s unless a case says otherwise. */
  const STUB_EXPORT = `async (hung = 8000) => {
    const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;let blob=null;
    URL.createObjectURL=b=>{blob=b;return 'blob:stub';};HTMLAnchorElement.prototype.click=()=>{};
    const t=document.getElementById('toast'); if(t) t.textContent='';
    let result;
    try{ result=await Promise.race([exportMarkup(),new Promise(r=>setTimeout(()=>r('HUNG'),hung))]); }
    finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;}
    return {result,text:blob?await blob.text():null,toast:(document.getElementById('toast')||{}).textContent||''};
  }`;

  head('a database whose open never answers: the app falls back, and Export still works');
  {
    const context = await browser.newContext();
    const p = watch(await context.newPage(), events, 'idb-open-hangs');
    const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(() => {
      const real = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name) {
        if (name === 'accsap12.store' || name === 'accsap12.assets') return new EventTarget();  // never fires
        return real.apply(this, arguments);
      };
    });
    await p.goto(URL, { waitUntil: 'load', timeout: 200000 });
    await p.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined' &&
      typeof exportMarkup === 'function', null, { timeout: 120000 });
    const ready = await p.evaluate(() =>
      Promise.race([Store.ready(), new Promise(r => setTimeout(() => r('HUNG'), 15000))]));
    ok('Store.ready() settles, without a database', !!ready && ready.available === false, JSON.stringify(ready));
    await p.evaluate(() => { INK = { 'HANG:0': [{ p: [1] }] }; saveJSON(INK_KEY, INK); });
    ok('a write lands in localStorage', /HANG:0/.test(await p.evaluate(() => localStorage.getItem('accsap12.ink')) || ''));
    /* Export waits out the image store's own open timeout here, so for ever
       is that timeout plus the 4 s the old 8 s bound had over the old 4 s one. */
    const hung = await p.evaluate(() => RefAssets.OPEN_TIMEOUT_MS + 4000);
    const ex = await p.evaluate(async ({ fn, hung }) => (new Function('return ' + fn)())(hung), { fn: STUB_EXPORT, hung });
    ok('Export completes rather than waiting for ever', ex.result === true, JSON.stringify(ex.result) + ' within ' + hung + ' ms ' + ex.toast);
    ok('with the ink this session wrote', !!ex.text && !!JSON.parse(ex.text).ink['HANG:0']);
    ok('no page error', errs.length === 0, errs.slice(0, 2).join(' | '));
    await context.close();
  }

  head('a database that opens and never says whose it is: the session runs on localStorage');
  {
    /* #745's review: the bank identity check is a read-write transaction inside
       open(), and every managed write waits on it. One WebKit never finished
       held notes, ink and chats in memory alone. Bounded, it gives up, the
       connection is closed and the session writes to the bank's localStorage
       scope, stamped, which the next launch folds in. */
    const context = await browser.newContext();
    const p = watch(await context.newPage(), events, 'idb-identity-hangs');
    const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(() => {
      if (sessionStorage.getItem('identity-heals')) return;
      const real = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name) {
        if (!/accsap12\.store$/.test(name)) return real.apply(this, arguments);
        const never = () => ({});
        const db = { objectStoreNames: { contains: () => true }, createObjectStore() {}, close() {},
          transaction: () => ({ abort() {}, objectStore: () => ({ get: never, put: never, delete: never, count: never, openCursor: never }) }) };
        const req = { result: db };
        setTimeout(() => req.onsuccess && req.onsuccess(), 0);
        return req;
      };
    });
    await p.goto(URL, { waitUntil: 'load', timeout: 200000 });
    await p.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined', null, { timeout: 120000 });
    const id = await p.evaluate(() => ALL_Q[0].id);
    await p.evaluate(id => Store.set(NOTE_KEY, { [id]: [{ id: 'held', x: 1, y: 1, text: 'written while the identity was undecided', color: '#000' }] }), id);
    const r = await p.evaluate(() => Promise.race([Store.ready().then(x => x), new Promise(res => setTimeout(() => res('pending'), 15000))]));
    ok('Store.ready() settles, without the database', r !== 'pending' && r.available === false, JSON.stringify(r));
    const flushed = await p.evaluate(() => Promise.race([Store.flush(), new Promise(res => setTimeout(() => res('pending'), 15000))]));
    ok('the note written while it waited is kept in localStorage', flushed !== 'pending' &&
      await p.evaluate(() => Object.keys(localStorage).some(k => /accsap12\.notes$/.test(k) && localStorage.getItem(k).includes('identity was undecided'))), String(flushed));
    await p.evaluate(() => sessionStorage.setItem('identity-heals', '1'));
    await p.reload({ waitUntil: 'load' });
    await p.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined', null, { timeout: 120000 });
    await p.evaluate(() => Store.ready());
    ok('and it is there after a reload, the database answering again', await p.evaluate(id => (NOTES[id] || []).some(n => /identity was undecided/.test(n.text)), id));
    ok('no page error', errs.length === 0, errs.slice(0, 2).join(' | '));
    await context.close();
  }

  head('a database that opens and then stops answering: Export and Import say so');
  {
    const context = await browser.newContext();
    const p = watch(await context.newPage(), events, 'idb-hydration-hangs');
    const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(() => {
      const real = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name) {
        if (name !== 'accsap12.store') return real.apply(this, arguments);
        const never = () => ({});                    // a request whose handlers never fire
        /* The bank identity check (src/core/store.js identify()) is answered,
           as an empty database claimed for this bank, so the hang is reached
           where this section means it: hydration. Unanswered, the identity
           check gives up and the session runs on localStorage, the next
           section's case. */
        let identified = false;
        const answer = r => { const q = {}; setTimeout(() => { q.result = r; if (q.onsuccess) q.onsuccess(); }, 0); return q; };
        const identity = () => { const tx = { abort() {} };
          tx.objectStore = () => ({ get: () => answer(undefined), count: () => answer(0),
            put: () => { setTimeout(() => tx.oncomplete && tx.oncomplete(), 5); return {}; } });
          return tx; };
        const db = { objectStoreNames: { contains: () => true }, createObjectStore() {}, close() {},
          transaction: (s, mode) => (!identified && mode === 'readwrite' ? (identified = true, identity())
            : { objectStore: () => ({ get: never, put: never, delete: never, openCursor: never }) }) };
        const req = { result: db };
        setTimeout(() => req.onsuccess && req.onsuccess(), 0);
        return req;
      };
      /* The wait Export and Import allow is long; run any timer of 10 s or
         more in 50 ms while a test holds it, and record what was asked for. */
      const st = window.setTimeout;
      window.__longWaits = null;
      window.setTimeout = function (fn, ms, ...a) {
        if (window.__longWaits && ms >= 10000) { window.__longWaits.push(ms); ms = 50; }
        return st.call(this, fn, ms, ...a);
      };
    });
    await p.goto(URL, { waitUntil: 'load', timeout: 200000 });
    await p.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined' &&
      typeof exportMarkup === 'function', null, { timeout: 120000 });
    ok('the stub holds hydration: Store.ready() has not settled after 5 s',
       await p.evaluate(() => Promise.race([Store.ready().then(() => 'settled'),
         new Promise(r => setTimeout(() => r('pending'), 5000))])) === 'pending');
    const ex = await p.evaluate(async fn => { window.__longWaits = [];
      try { return Object.assign(await (new Function('return ' + fn)())(), { waits: window.__longWaits }); }
      finally { window.__longWaits = null; } }, STUB_EXPORT);
    ok('Export gives up rather than waiting for ever', ex.result === false, JSON.stringify(ex.result));
    ok('writes no file', ex.text === null);
    ok('and says why', /not responding/i.test(ex.toast), JSON.stringify(ex.toast));
    ok('after a wait longer than the store\'s own open timeout, and under a minute',
       ex.waits.some(ms => ms > 4000 && ms <= 60000), ex.waits.join(', ') || 'no long wait was set');
    const im = await p.evaluate(async ({ fn, text }) => {
      INK = { 'BEFORE:0': [{ p: [2] }] };
      const t = document.getElementById('toast'); if (t) t.textContent = '';
      window.__longWaits = [];
      try { await (new Function('return ' + fn)())(text); } finally { window.__longWaits = null; }
      return { ink: Object.keys(INK), toast: (document.getElementById('toast') || {}).textContent || '' };
    }, { fn: restore, text: JSON.stringify({ v: 5, ink: { 'AFTER:0': [{ p: [3] }] } }) });
    ok('Import says why it restored nothing', /not responding/i.test(im.toast), JSON.stringify(im.toast));
    ok('and leaves the live ink as it was', im.ink.join() === 'BEFORE:0', im.ink.join());
    ok('no page error', errs.length === 0, errs.slice(0, 2).join(' | '));
    await context.close();
  }

  head('the backup is named for the day on the user\'s calendar, not the day in Greenwich');
  {
    /* The name carries a date so that the newest of several backups can be told at a glance. It was cut from toISOString(), the UTC
       date: east of Greenwich, between local midnight and the UTC midnight, a day behind (the owner's Karachi run, in the small
       hours), and west of it in the evening a day ahead. The rest of the shell has counted the local day since that run (todayISO).
       Two pages, one each side of UTC, each held at an hour where the two days differ, so that a name cut from the UTC date fails on
       both and one shifted for a single side fails on the other. In UTC the two days are the same one and a page that lost its zone
       would pass, so whether the zone took is a check of its own. The date is the page's, held for the length of the export and put
       back. */
    const HELD = [
      { timezoneId: 'Pacific/Auckland', at: '2026-10-20T19:30:00Z', want: 'accsap12-annotations-2026-10-21.json',
        says: 'half past eight on the morning of the 21st in Auckland, still the 20th in Greenwich, is named for the 21st' },
      { timezoneId: 'America/Los_Angeles', at: '2026-10-21T03:30:00Z', want: 'accsap12-annotations-2026-10-20.json',
        says: 'half past eight on the evening of the 20th in Los Angeles, already the 21st in Greenwich, is named for the 20th' },
    ];
    const got = [];
    for (const h of HELD) {
      const context = await browser.newContext({ timezoneId: h.timezoneId });
      const p = watch(await context.newPage(), events, 'named-' + h.timezoneId);
      const errs = [];
      p.on('pageerror', e => errs.push(e.message));
      await boot(p);
      const r = await p.evaluate(async at => {
        const Real = Date, now = Real.parse(at), held = new Real(now);
        const create = URL.createObjectURL, click = HTMLAnchorElement.prototype.click; let name = null, result;
        URL.createObjectURL = () => 'blob:stub'; HTMLAnchorElement.prototype.click = function () { name = this.download; };
        globalThis.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } };
        try { result = await exportMarkup(); }
        finally { globalThis.Date = Real; URL.createObjectURL = create; HTMLAnchorElement.prototype.click = click; }
        return { zone: Intl.DateTimeFormat().resolvedOptions().timeZone, apart: held.getDate() !== held.getUTCDate(), result, name };
      }, h.at);
      got.push({ ...h, ...r, errs });
      await context.close();
    }
    ok('both pages are in the zones they were given, at an hour where the day there is not the day in Greenwich',
       got.every(g => g.zone === g.timezoneId && g.apart), got.map(g => g.zone + (g.apart ? '' : ' (the same day)')).join(', '));
    for (const g of got) {
      ok(`the backup taken at ${g.says}`, g.result === true && g.name === g.want,
         JSON.stringify(g.name) + (g.errs.length ? ' ' + g.errs.slice(0, 1).join('') : ''));
    }
  }

  head('requesting a download is not proof of a saved backup');
  const assurance=await page.evaluate(async()=>{
    const click=HTMLAnchorElement.prototype.click,backup=RefAssets.backup;
    HTMLAnchorElement.prototype.click=function(){};
    RefAssets.backup=async()=>({assets:{},missing:[]});
    try{
      S.sinceBackup=150;S.lastBackup=123;S.screen='stats';save();
      const exported=await exportMarkup();
      const unchanged=S.sinceBackup===150&&S.lastBackup===123;
      S.sinceBackup+=7;
      if(typeof confirmBackupSaved==='function')confirmBackupSaved();
      return {exported,unchanged,confirmed:S.sinceBackup===7&&S.lastBackup>123};
    }finally{HTMLAnchorElement.prototype.click=click;RefAssets.backup=backup;}
  });
  ok('download requests retain the reminder and confirmation preserves later reviews',assurance.exported&&assurance.unchanged&&assurance.confirmed);

  /* In a Safari tab the data has seven days: WebKit deletes all of a site's script-writable storage after seven days of
     Safari use with no visit, the database copy included, and a Home Screen app is exempt. The data panel says so in a
     tab and nowhere else. Read from the panel's own markup under each condition, then once on the engine as it is. */
  head('in a Safari tab, the data panel says how to keep the data, and only there');
  const tab=await page.evaluate(()=>{
    const html=document.documentElement, was=html.classList.contains('installed');
    const as=(vendor,installed)=>{
      Object.defineProperty(navigator,'vendor',{configurable:true,get:()=>vendor});
      html.classList.toggle('installed',installed);
      const box=document.createElement('div'); box.innerHTML=buildStats();
      const n=box.querySelector('#safariTabNote'); return n?n.textContent.replace(/\s+/g,' ').trim():null;
    };
    try{ return {tab:as('Apple Computer, Inc.',false),installed:as('Apple Computer, Inc.',true),other:as('Google Inc.',false)}; }
    finally{ delete navigator.vendor; html.classList.toggle('installed',was); }
  });
  ok('in a Safari tab the panel says to add it to the Home Screen, why, and to export a backup',
     !!tab.tab&&/Home Screen/.test(tab.tab)&&/seven days/.test(tab.tab)&&/exempt/.test(tab.tab)&&/backup/.test(tab.tab),String(tab.tab).slice(0,90));
  ok('and says nothing of it in the installed Home Screen app, or in another browser',tab.installed===null&&tab.other===null,JSON.stringify({installed:tab.installed,other:tab.other}));
  const shown=await page.evaluate(()=>{const box=document.createElement('div');box.innerHTML=buildStats();return !!box.querySelector('#safariTabNote');});
  const webkit=engineName()==='webkit';
  ok(`on this engine as it is (${engineName()}), the note is ${webkit?'shown':'absent'}`,shown===webkit,String(shown));

  /* docs/ROADMAP.md, E2. The Progress screen carries no inline handler: each button names an action that the page's
     ACTIONS table calls through one listener on the document (src/core/actions.js). This taps each button through the
     real page, on a page of its own, with each function the table calls replaced by a recorder, so what is held is
     that the tap reaches the function of that name with what the button carries; what export, import and the rest
     then do is held above and in their own suites. tests/verify-statsscreen-pure.js holds what each button names. A
     tap that cannot be made is that check's FAIL line. */
  head('the Progress screen\'s buttons, tapped');
  {
    const context = await browser.newContext(), p = watch(await context.newPage(), events, 'progress-taps');
    p.on('pageerror', e => { errors.push(e.message); ok('no uncaught page error on the Progress screen', false, e.message); });
    await boot(p);
    const NAMES = ['goHome', 'startQuiz', 'offlineDownload', 'offlineStop', 'exportMarkup', 'confirmBackupSaved', 'importMarkup', 'resetProgress'];
    const set = await p.evaluate(names => {
      window.__taps = [];
      const ok = names.every(n => typeof window[n] === 'function');
      for (const n of names) window[n] = (...args) => {
        if (n === 'importMarkup' && args.length) {
          args[0] = args[0] === document.querySelector('.data-row [data-action="importMarkup"]');
        }
        window.__taps.push([n, ...args]);
      };
      /* A function declared by the page is the global object's property, so the page's own code now finds the recorder
         by that name: asked here through the page's own scope, not through window. */
      const reached = names.every(n => (0, eval)(n) === window[n]);
      window.offlineCapable = () => true; pendingBackupSave = { at: Date.now(), reviews: 0 };
      S.screen = 'stats'; render();
      return { ok, reached };
    }, NAMES);
    await p.waitForFunction(() => !!document.querySelector('.data-row') && !!document.querySelector('.off-btn') && !!document.querySelector('.mast'), null, { timeout: 15000 });
    ok('each function the Progress screen\'s buttons call is the page\'s, and the page finds its recorder by that name', set.ok && set.reached, JSON.stringify(set));
    const tap = async (sel, label) => { await p.evaluate(() => { window.__taps = []; });
      const made = await p.locator(sel).first().click({ timeout: 5000 }).then(() => true, () => false);
      return { made, taps: await p.evaluate(() => window.__taps), label }; };
    const chapter = await p.evaluate(() => CHAPTERS[0]);
    const rows = [
      /* The standalone Progress screen lights Brain, and the capsule can open it; its own way back is there too. */
      [await tap('#gnav .gnav-it[data-go="brain"][aria-current="page"]').then(async r => { const b = await tap('#app .sb-back[data-action="goHome"]'); return { made: r.made && b.made, taps: r.taps.concat(b.taps) }; }),
        [['goHome'], ['goHome']], 'the Brain capsule and the screen\'s own way back each go home'],
      [await tap('.off-btn'), [['offlineDownload']], 'Download the rest downloads the figures'],
      [await p.evaluate(() => { offlineJob.busy = true; }).then(() => tap('.off-btn')), [['offlineStop']], 'while a download runs, the same button stops it'],
      [await tap('.mast'), [['startQuiz', chapter]], 'a chapter\'s ring starts a quiz in that chapter'],
      [await tap('.data-row button:has-text("Export everything")'), [['exportMarkup']], 'Export everything exports'],
      [await tap('.data-row button:has-text("Import backup")'), [['importMarkup', true]], 'Import backup imports and passes its own button'],
      [await tap('.data-row button:has-text("Reset progress")'), [['resetProgress']], 'Reset progress resets'],
    ];
    await p.evaluate(() => { offlineJob.busy = false; });
    for (const [r, want, label] of rows) ok(label + ', by one call a tap and no other', r.made && JSON.stringify(r.taps) === JSON.stringify(want), (r.made ? '' : 'the tap could not be made; ') + JSON.stringify(r.taps));
    await context.close();
  }

  {
    // Export does not depend on motion. Let this test measure the button and
    // the file flow without waiting on Home and Brain's entrance animations.
    const context = await browser.newContext({ reducedMotion: 'reduce' }), p = watch(await context.newPage(), events, 'brain-backup');
    await boot(p);
    await p.evaluate(() => { homePage = 1; goHome(); });
    await settled(p, () => !window.__vtLive && S.screen === 'home' && homePage === 1 && !!document.querySelector('#homePage1:not([inert])'),
      { label: 'Brain Progress opens' });
    const save = p.locator('#homePage1 .data-row [data-action="exportMarkup"]:not([data-encrypted])');
    await p.evaluate(() => document.querySelector('#homePage1 .data-row')?.scrollIntoView({ block: 'center' }));
    const tapError = await save.click({ timeout: 5000 }).then(() => '', e => e.message.split('\n')[0]);
    await settled(p, () => !backupBusy && !window.__vtLive, { label: 'backup export completes' });
    const confirm = p.locator('#homePage1 .data-row [data-action="confirmBackupSaved"]');
    const pending = await p.evaluate(() => pendingBackupSave?.at);
    const visible = await confirm.isVisible();
    if (visible) {
      await confirm.click();
      await settled(p, () => !window.__vtLive, { label: 'backup confirmation redraw' });
    }
    const result = await p.evaluate(() => ({ screen:S.screen, page:homePage, saved:S.lastBackup, pending:pendingBackupSave }));
    ok('exporting in Brain reveals the backup confirmation there, and tapping it records the saved file',
       !tapError && visible && pending > 0 && result.screen === 'home' && result.page === 1 && result.saved === pending && !result.pending && !(await confirm.count()),
       JSON.stringify({ tapError, visible, pending, result }));
    await context.close();
  }

  head('restored accsap12.v2 survives save() and pagehide during the pre-reload window, and arms mirroring after reload');
  {
    const context = await browser.newContext();
    const seedPage = watch(await context.newPage(), events, 'restore-race-seed');
    await boot(seedPage);
    await seedPage.evaluate(async () => {
      const saved = {
        schemaVersion: 1, sessionCorrect: 42, sessionTotal: 50, reviewStreak: 19,
        srs: { BKUP_1: { reps: 5, due: '2026-12-01', stability: 12, difficulty: 4 } },
      };
      localStorage.setItem('accsap12.v2', JSON.stringify(saved));
      Store.mirror('accsap12.v2');
      await new Promise(r => setTimeout(r, 150));
      localStorage.clear();
    });
    await seedPage.close();

    const racePage = watch(await context.newPage(), events, 'restore-race-evicted');
    await racePage.addInitScript(() => {
      const realSetTimeout = window.setTimeout;
      window.__reloadHeld = false;
      window.setTimeout = function (fn, ms, ...args) {
        if (!window.__allowReload && ms === 1400 && /location\.reload/.test(String(fn))) {
          window.__reloadHeld = true;
          return 0;
        }
        return realSetTimeout.call(this, fn, ms, ...args);
      };
    });
    await racePage.goto(URL, { waitUntil: 'load', timeout: 200000 });
    await racePage.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined', null, { timeout: 120000 });
    const preReload = await racePage.evaluate(async () => {
      const ready = await Store.ready();
      const mirroringDuringWindow = Store.health().mirroring;
      /* Empty boot state S tries to save and pagehide tries to mirror before reload completes. */
      save();
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('pagehide'));
      delete document.visibilityState;
      await new Promise(r => setTimeout(r, 150));
      const lsAfter = JSON.parse(localStorage.getItem('accsap12.v2') || '{}');
      const idbMirror = await new Promise(res => {
        const req = indexedDB.open(Store.DB_NAME, 1);
        req.onsuccess = () => {
          const d = req.result;
          const g = d.transaction(Store.STORE, 'readonly').objectStore(Store.STORE).get(Store.MIRROR_PREFIX + 'accsap12.v2');
          g.onsuccess = () => { d.close(); res(g.result || null); };
          g.onerror = () => { d.close(); res(null); };
        };
        req.onerror = () => res(null);
      });
      return { restored: ready.restored, mirroringDuringWindow, lsStreak: lsAfter.reviewStreak,
               lsCorrect: lsAfter.sessionCorrect, idbStreak: idbMirror && idbMirror.reviewStreak };
    });
    ok('mirroring stays unarmed while waiting to reload into restored progress',
       preReload.restored.includes('accsap12.v2') && preReload.mirroringDuringWindow === false,
       JSON.stringify(preReload));
    ok('save() and pagehide before reload do not overwrite restored localStorage or its IDB backup',
       preReload.lsStreak === 19 && preReload.lsCorrect === 42 && preReload.idbStreak === 19,
       JSON.stringify(preReload));

    await racePage.reload({ waitUntil: 'load', timeout: 200000 });
    await racePage.waitForFunction(() => typeof S !== 'undefined' && typeof Store !== 'undefined', null, { timeout: 120000 });
    const postReload = await racePage.evaluate(async () => {
      await Store.ready();
      return { streak: S.reviewStreak, correct: S.sessionCorrect, mirroring: Store.health().mirroring };
    });
    ok('after reload, the app boots with the restored progress and arms mirroring',
       postReload.streak === 19 && postReload.correct === 42 && postReload.mirroring === true,
       JSON.stringify(postReload));
    await context.close();
  }

  head('quota failure on accsap12.store.fellback never leaves an unstamped key for migrate() to delete');
  {
    const context = await browser.newContext();
    const p1 = watch(await context.newPage(), events, 'fellback-quota-seed');
    await boot(p1);
    await p1.evaluate(async () => {
      NOTES = { Q_DB: [{ id: 'n_db', x: 0.1, y: 0.1, text: 'stored in db', color: '#f00' }] };
      saveJSON(NOTE_KEY, NOTES);
      await Store.flush();
      localStorage.removeItem('accsap12.notes');
      localStorage.removeItem('accsap12.store.fellback');
      localStorage.removeItem('accsap12.store.fellback.whole');
    });
    await p1.close();

    const p2 = watch(await context.newPage(), events, 'fellback-quota-fail');
    await p2.addInitScript(() => {
      /* IDB open fails so fallback writes go to localStorage, while localStorage quota blocks the fellback stamp. */
      const realOpen = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name) {
        if (name === 'accsap12.store') {
          const req = {};
          setTimeout(() => req.onerror && req.onerror(), 0);
          return req;
        }
        return realOpen.apply(this, arguments);
      };
      const realSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k === 'accsap12.store.fellback') {
          throw new DOMException('QuotaExceededError', 'QuotaExceededError');
        }
        return realSet.call(this, k, v);
      };
    });
    await boot(p2);
    const quotaRes = await p2.evaluate(() => {
      storageWarned = false;
      let toasted = '';
      const realToast = window.toast;
      window.toast = m => { toasted = m; return realToast(m); };
      try {
        NOTES = { Q_NEW: [{ id: 'n_new', x: 0.2, y: 0.2, text: 'must not be silently deleted', color: '#0f0' }] };
        const saved = saveJSON(NOTE_KEY, NOTES);
        const rawNotes = localStorage.getItem('accsap12.notes');
        const fell = JSON.parse(localStorage.getItem('accsap12.store.fellback') || '[]');
        return { saved, warned: storageWarned, toasted, unstampedLocal: rawNotes !== null && !fell.includes('accsap12.notes') };
      } finally { window.toast = realToast; }
    });
    ok('when the fellback marker hits quota, saveJSON surfaces failure and leaves no unstamped local value',
       quotaRes.saved === false && quotaRes.warned === true && /storage/i.test(quotaRes.toasted) && quotaRes.unstampedLocal === false,
       JSON.stringify(quotaRes));
    await p2.close();
    await context.close();
  }

  head('key-aware merge() preserves per-question strokes, notes, and chat across pre-hydration writes');
  {
    const direct = await page.evaluate(() => ({
      ink: Store.merge('accsap12.ink',
        { 'Q1:q': [{ p: [[1, 1]] }], 'Q2:q': [{ p: [[9, 9]] }] },
        { 'Q1:q': [{ p: [[2, 2]] }] }),
      inkNested: Store.merge('accsap12.ink',
        { Q1: { q: [{ p: [[1, 1]] }] } },
        { Q1: { e: [{ p: [[2, 2]] }] } }),
      notes: Store.merge('accsap12.notes',
        { Q1: [{ id: 'n1', text: 'first' }, { id: 'n2', text: 'before' }] },
        { Q1: [{ id: 'n2', text: 'after' }, { id: 'n3', text: 'third' }] }),
      chat: Store.merge('accsap12.chat',
        { Q1: [{ role: 'user', content: 'q1' }, { role: 'assistant', content: 'a1' }] },
        { Q1: [{ role: 'user', content: 'q2' }, { role: 'assistant', content: 'a2' }] }),
    }));
    ok('Store.merge merges per-question ink arrays and nested slot records instead of replacing Q1',
       direct.ink['Q1:q'].length === 2 && direct.ink['Q2:q'].length === 1 &&
       direct.inkNested.Q1.q.length === 1 && direct.inkNested.Q1.e.length === 1,
       JSON.stringify(direct));
    ok('Store.merge merges per-question notes and chat arrays for question Q1',
       direct.notes.Q1.length === 3 && direct.notes.Q1[0].id === 'n1' &&
       direct.notes.Q1.find(n => n.id === 'n2').text === 'after' &&
       direct.chat.Q1.length === 4 && direct.chat.Q1[0].content === 'q1' && direct.chat.Q1[3].content === 'a2',
       JSON.stringify({ notes: direct.notes.Q1, chat: direct.chat.Q1 }));

    const context = await browser.newContext();
    const seedP = watch(await context.newPage(), events, 'merge-prehyd-seed');
    await boot(seedP);
    await seedP.evaluate(async () => {
      INK = { 'Q1:q': [{ p: [[0.1, 0.2]] }] };
      NOTES = { Q1: [{ id: 'n1', x: 0.1, y: 0.1, text: 'prior note', color: '#f00' }] };
      CHATS = { Q1: [{ role: 'user', content: 'prior q' }, { role: 'assistant', content: 'prior a' }] };
      saveInkNow(); saveJSON(NOTE_KEY, NOTES); saveJSON(AI_CHAT, CHATS);
      await Store.flush();
      localStorage.removeItem('accsap12.ink');
      localStorage.removeItem('accsap12.notes');
      localStorage.removeItem('accsap12.chat');
    });
    await seedP.close();

    const earlyP = watch(await context.newPage(), events, 'merge-prehyd-early');
    await earlyP.addInitScript(() => {
      const realOpen = IDBFactory.prototype.open;
      window.__releaseStoreOpen = null;
      IDBFactory.prototype.open = function (name) {
        const req = realOpen.apply(this, arguments);
        if (name !== 'accsap12.store') return req;
        let handler = null, savedEv = null, released = false;
        Object.defineProperty(req, 'onsuccess', {
          configurable: true, get() { return handler; }, set(fn) { handler = fn; if (released && savedEv && handler) handler.call(req, savedEv); },
        });
        req.addEventListener('success', ev => {
          savedEv = ev;
          if (released && handler) handler.call(req, ev);
        });
        window.__releaseStoreOpen = () => {
          released = true;
          if (savedEv && handler) handler.call(req, savedEv);
        };
        return req;
      };
    });
    await earlyP.goto(URL, { waitUntil: 'load', timeout: 200000 });
    await earlyP.waitForFunction(() => typeof Store !== 'undefined' && typeof saveInkNow === 'function', null, { timeout: 120000 });
    const mergedBoot = await earlyP.evaluate(async () => {
      const wasHydrated = Store.isHydrated();
      INK = { 'Q1:q': [{ p: [[0.5, 0.6]] }] };
      NOTES = { Q1: [{ id: 'n2', x: 0.3, y: 0.3, text: 'early note', color: '#0f0' }] };
      CHATS = { Q1: [{ role: 'user', content: 'early q' }, { role: 'assistant', content: 'early a' }] };
      saveInkNow(); saveJSON(NOTE_KEY, NOTES); saveJSON(AI_CHAT, CHATS);
      if (window.__releaseStoreOpen) window.__releaseStoreOpen();
      await Store.ready();
      await Store.flush();
      return {
        wasHydrated,
        ink: Store.get('accsap12.ink', {})['Q1:q'] || [],
        notes: Store.get('accsap12.notes', {}).Q1 || [],
        chat: Store.get('accsap12.chat', {}).Q1 || [],
      };
    });
    ok('pre-hydration writes merge into stored per-question ink, notes, and chat on ready()',
       mergedBoot.wasHydrated === false && mergedBoot.ink.length === 2 &&
       mergedBoot.notes.length === 2 && mergedBoot.chat.length === 4,
       JSON.stringify(mergedBoot));
    await context.close();
  }

  head('a restore replaces what another window saved meanwhile');
  {
    const context = await browser.newContext();
    const a = watch(await context.newPage(), events, 'restoring'); await boot(a);
    await a.evaluate(async () => { NOTES.Q1 = [{ id: 'n1', text: 'here first' }]; saveJSON(NOTE_KEY, NOTES); await Store.flush(); });
    const b = watch(await context.newPage(), events, 'beside'); await boot(b);
    await b.evaluate(async () => { NOTES.Q1.push({ id: 'n2', text: 'from beside' }); saveJSON(NOTE_KEY, NOTES); await Store.flush(); });
    const kept = () => a.evaluate(() => new Promise((ok, no) => {
      const r = indexedDB.open(Store.DB_NAME);
      r.onerror = () => no(r.error);
      r.onsuccess = () => { const g = r.result.transaction(Store.STORE).objectStore(Store.STORE).get(NOTE_KEY); g.onsuccess = () => { r.result.close(); ok(JSON.stringify(g.result)); }; g.onerror = () => no(g.error); };
    }));
    const before = await kept();
    await a.evaluate(async ({ restoreFn }) => new Function('return ' + restoreFn)()(JSON.stringify({ v: 5, notes: {} })), { restoreFn: restore });
    const after = await kept(), shown = await a.evaluate(() => JSON.stringify(NOTES));
    ok('an empty notes section clears both windows\' notes, in the database and on the page', before.includes('n1') && before.includes('n2') && after === '{}' && shown === '{}', JSON.stringify({ before, after, shown }));
    await context.close();
  }

  head('save() preserves newer schemaVersion with FOREIGN fields, and takeShared() stamps SEEN only after validation');
  {
    const context = await browser.newContext();
    const sp = watch(await context.newPage(), events, 'schema-and-seen');
    await boot(sp);
    const schemaRes = await sp.evaluate(async ({ restoreFn }) => {
      localStorage.setItem('accsap12.v2', JSON.stringify({
        schemaVersion: 4, sessionCorrect: 5, sessionTotal: 6,
        futureDeck: { mode: 'adaptive' },
      }));
      load();
      save();
      const afterLoadSave = JSON.parse(localStorage.getItem('accsap12.v2'));

      const restoreCall = new Function('return ' + restoreFn)();
      await restoreCall(JSON.stringify({
        v: 5,
        stats: { schemaVersion: 5, sessionCorrect: 8, sessionTotal: 10, futureMetric: [7, 8] },
      }));
      setTheme('midnight');
      const afterRestoreSave = JSON.parse(localStorage.getItem('accsap12.v2'));

      localStorage.setItem('accsap12.v2', JSON.stringify({ schemaVersion: 4, sessionCorrect: 2, sessionTotal: 3 }));
      load();
      save();
      const withoutForeign = JSON.parse(localStorage.getItem('accsap12.v2'));
      return {
        loadVer: afterLoadSave.schemaVersion, loadForeign: afterLoadSave.futureDeck,
        restoreVer: afterRestoreSave.schemaVersion, restoreForeign: afterRestoreSave.futureMetric,
        noForeignVer: withoutForeign.schemaVersion, ownVer: DATA_SCHEMA_VERSION,
      };
    }, { restoreFn: restore });
    ok('save() keeps Math.max(DATA_SCHEMA_VERSION, loadedSchemaVersion) when FOREIGN fields exist and stamps DATA_SCHEMA_VERSION otherwise',
       schemaRes.loadVer === 4 && !!schemaRes.loadForeign &&
       schemaRes.restoreVer === 5 && Array.isArray(schemaRes.restoreForeign) &&
       schemaRes.noForeignVer === schemaRes.ownVer,
       JSON.stringify(schemaRes));

    const seenRes = await sp.evaluate(() => {
      save();
      const validBefore = SEEN[KEY];
      takeShared(KEY, '{"missed":"not-an-array"}');
      const afterInvalidRecord = SEEN[KEY];
      takeShared(KEY, '{malformed-json');
      const afterBadJson = SEEN[KEY];

      /* Transient refusal on a valid payload must not mark it SEEN and block retry. */
      const nextValid = JSON.stringify(Object.assign(JSON.parse(validBefore), { sessionCorrect: 11, sessionTotal: 12 }));
      const realAdopt = adoptProgress;
      let calls = 0;
      adoptProgress = function (t) {
        calls++;
        if (calls === 1) return false;
        return realAdopt.call(this, t);
      };
      try {
        takeShared(KEY, nextValid);
        const seenAfterRefusal = SEEN[KEY];
        takeShared(KEY, nextValid);
        return {
          unchangedInvalid: afterInvalidRecord === validBefore && afterBadJson === validBefore,
          notMarkedOnRefusal: seenAfterRefusal === validBefore,
          adoptedOnRetry: calls === 2 && S.sessionCorrect === 11 && SEEN[KEY] === nextValid,
        };
      } finally { adoptProgress = realAdopt; }
    });
    ok('takeShared() updates SEEN[KEY] only after adoptProgress() succeeds',
       seenRes.unchangedInvalid && seenRes.notMarkedOnRefusal && seenRes.adoptedOnRetry,
       JSON.stringify(seenRes));
    await context.close();
  }

  head('Store closes its IndexedDB connection on versionchange instead of blocking upgrades');
  {
    const context = await browser.newContext();
    const vp = watch(await context.newPage(), events, 'store-versionchange');
    /* An upgrade also completes when nothing holds the database open, so the
       upgrade alone does not show that Store's close ran. Record every
       connection the page opens, and whether each one saw versionchange and
       was closed. */
    await vp.addInitScript(() => {
      const conns = window.__idbConns = [];
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name) {
        const req = open.apply(this, arguments);
        req.addEventListener('success', () => {
          const d = req.result, rec = { name, closed: false, versionchange: false };
          conns.push(rec);
          d.addEventListener('versionchange', () => { rec.versionchange = true; });
          const close = d.close;
          d.close = function () { rec.closed = true; return close.apply(this, arguments); };
        });
        return req;
      };
    });
    await boot(vp);
    await vp.evaluate(() => new Promise(resolve => {
      if (window.requestIdleCallback) window.requestIdleCallback(() => resolve(), { timeout: 2000 });
      else requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));
    const held = await vp.evaluate(() => {
      window.__heldBefore = window.__idbConns.filter(c => c.name === Store.DB_NAME && !c.closed);
      return window.__heldBefore.length;
    });
    ok('Store holds an open IndexedDB connection before the upgrade', held >= 1, `open connections: ${held}`);
    const upgrade = await vp.evaluate(() => new Promise(resolve => {
      const timer = setTimeout(() => resolve({ status: 'not measured: no upgrade event' }), 10000);
      function finish(result) {
        clearTimeout(timer);
        resolve(result);
      }
      const req = indexedDB.open(Store.DB_NAME, 2);
      req.onblocked = () => finish({ status: 'blocked' });
      req.onsuccess = () => {
        const version = req.result.version;
        req.result.close();
        finish({ status: 'upgraded', version });
      };
      req.onerror = () => finish({ status: 'error', err: String(req.error) });
    }));
    ok('Store closes db on versionchange so an IndexedDB upgrade completes without blocking',
       upgrade.status === 'upgraded' && upgrade.version === 2,
       JSON.stringify(upgrade));
    const closedHeld = await vp.evaluate(() => window.__heldBefore.map(c => ({ versionchange: c.versionchange, closed: c.closed })));
    ok('the connection Store held saw versionchange and was closed',
       closedHeld.length >= 1 && closedHeld.every(c => c.versionchange && c.closed),
       JSON.stringify(closedHeld));
    await context.close();
  }

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed ? 1 : 0);
})();
