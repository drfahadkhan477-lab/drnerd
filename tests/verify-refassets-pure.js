#!/usr/bin/env node
/*
 * Figures that arrived with an imported chapter, and the one way to lose them.
 *
 *   node tests/verify-refassets-pure.js
 *
 * Pure Node, no browser, no build. refassets.js reaches for IndexedDB and
 * already handles not having it — `indexedDB.open` throws a ReferenceError
 * here, the try/catch resolves null, and the module falls back to its memory
 * mirror. That fallback is a supported mode (private browsing, file://), so
 * testing through it is testing a real path rather than a stub.
 *
 * WHAT IS AT STAKE. These are not the shipped corpus. content/refs-images is
 * baked into REF_IMGS at build time and can always be rebuilt from source;
 * this store holds figures from chapters the fellow imported themselves, which
 * cannot. Losing one is losing something they cannot get back by rebuilding.
 *
 * Which makes sweep() the function worth testing hardest. It exists because
 * import is content-addressed and deletion is not, so a deleted chapter would
 * otherwise leave its figures behind for ever — but it decides what to delete
 * from the note bodies it is handed, and its only caller is
 *
 *     RefAssets.sweep(REF.map(r => r.body))
 *
 * An empty REF — mid-restore, or the note store failing while the asset store
 * did not — used to mean every imported figure was reclaimed. Indistinguishable
 * from "the fellow deleted every note", and irreversible in one direction.
 */
'use strict';
const fs = require('fs');
const path = require('path');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'refassets.js'), 'utf8');
function fresh(root = {}) {
  new Function(SRC).call(root);
  return root.RefAssets;
}
const bytesOf = s => new Uint8Array(Buffer.from(s, 'utf8'));

head('it knows an image when it sees one');
{
  const R = fresh();
  ok('jpg, jpeg, png, webp, gif and avif are images',
     ['a.jpg', 'a.jpeg', 'a.png', 'a.webp', 'a.gif', 'a.avif'].every(n => R.isImageName(n)));
  ok('a note is not', !R.isImageName('chapter.md') && !R.isImageName('notes.txt'));
  ok('a bare name with no extension is not', !R.isImageName('README'));
  ok('the extension is matched case-insensitively', R.mimeFor('SCAN.JPG') === 'image/jpeg');
  ok('and an unknown extension has no mime', R.mimeFor('x.tiff') === '');
}

head('the same bytes are the same figure');
{
  const R = fresh();
  const a = R.add(bytesOf('pretend this is a PNG'), 'fig1.png');
  const b = R.add(bytesOf('pretend this is a PNG'), 'fig1.png');
  ok('adding an image returns a refimg key', typeof a === 'string' && a.startsWith('u/'), String(a));
  ok('identical bytes give the same key — importing twice stores one copy', a === b, `${a} / ${b}`);
  ok('and the store holds one entry, not two', R.count() === 1, String(R.count()));
  const c = R.add(bytesOf('a different picture entirely'), 'fig2.png');
  ok('different bytes give a different key', c !== a, `${c}`);
  ok('the key carries the extension so the mime survives a reload', /\.png$/.test(a));
  ok('what comes back is a usable data URL', /^data:image\/png;base64,/.test(R.get(a)));
  ok('and a key nobody stored gives an empty string, not undefined', R.get('u/nope.png') === '');
  ok('has() agrees with get()', R.has(a) === true && R.has('u/nope.png') === false);
  ok('a non-image is refused outright', R.add(bytesOf('# a chapter'), 'chapter.md') === null);
}

head('sweep reclaims what no surviving note cites');
{
  const R = fresh();
  const keep = R.add(bytesOf('kept figure'), 'keep.png');
  const lose = R.add(bytesOf('orphaned figure'), 'lose.png');
  ok('two figures are stored', R.count() === 2);
  const n = R.sweep([`Some prose.\n\n![a caption](refimg://${keep})\n\nMore prose.`]);
  ok('the uncited one is reclaimed', n === 1, String(n));
  ok('the cited one survives', R.has(keep) === true);
  ok('and the orphan is gone', R.has(lose) === false);
}

head('and refuses to reclaim against nothing — the irreversible direction');
{
  /* THE BUG THIS CLOSES. The only caller passes REF.map(r => r.body). An empty
     REF means either "every note was deleted" or "the notes have not loaded
     yet", and from in here those are the same value. Treating the second as
     the first deletes every figure the fellow ever imported — their own
     chapters, which unlike the shipped corpus cannot be rebuilt from source.
     Doing nothing costs a delayed reclaim the next sweep performs anyway. */
  const R = fresh();
  const a = R.add(bytesOf('an imported figure'), 'a.png');
  const b = R.add(bytesOf('another imported figure'), 'b.png');
  ok('two imported figures are in the store', R.count() === 2);

  ok('sweeping against an empty note list reclaims nothing', R.sweep([]) === 0);
  ok('and the figures are still there', R.has(a) && R.has(b), String(R.count()));
  ok('sweeping against undefined reclaims nothing', R.sweep(undefined) === 0);
  ok('sweeping against a non-array reclaims nothing', R.sweep('not a list') === 0);
  ok('the store is untouched by all three', R.count() === 2, String(R.count()));

  /* But a real list with real notes still works — the guard must not have
     turned sweep into a no-op. */
  const n = R.sweep([`![x](refimg://${a})`]);
  ok('while a genuine list still reclaims the orphan', n === 1 && R.has(a) && !R.has(b), String(n));
}

head('unless the caller vouches that the list is the whole set');
{
  /* THE OTHER HALF, AND IT WAS MISSING — the refusal above shipped without it
     and broke the case it did not think about. Deleting the LAST note that
     cites a figure produces a legitimately empty list, so a blanket refusal
     means that final figure is never reclaimed and the store only ever grows.

     verify-assets found it in a browser, three runs running:

         FAIL  and when the last citation goes, so does the figure  → 1

     which is the right suite to have caught it and the wrong place to have
     needed to: that one needs a build, a browser and the licensed export, so
     it runs on one machine when someone remembers. Everything the failure
     turns on is arithmetic over strings, and belongs here where it runs on a
     push. That is the whole argument for this file existing, made against it.

     refDelete has just rebuilt REF from the live array, so it knows. A future
     boot-time sweep would not, and would say nothing — which is why the
     assurance is opt-in and its absence keeps the safe refusal. */
  const R = fresh();
  const a = R.add(bytesOf('the last chapter'), 'a.png');
  const b = R.add(bytesOf('and its second figure'), 'b.png');
  ok('two imported figures are in the store', R.count() === 2);

  const n = R.sweep([], { authoritative: true });
  ok('an empty list the caller vouches for reclaims everything', n === 2, String(n));
  ok('and the store is empty afterwards', R.count() === 0 && !R.has(a) && !R.has(b),
     String(R.count()));

  /* The assurance must be exactly true, not merely truthy: a caller that
     passes an options object for some other reason must not reclaim the shelf
     by accident. */
  const R2 = fresh();
  R2.add(bytesOf('x'), 'x.png');
  ok('a bare options object does not vouch', R2.sweep([], {}) === 0 && R2.count() === 1);
  ok('and neither does a truthy non-true value',
     R2.sweep([], { authoritative: 'yes' }) === 0 && R2.count() === 1, String(R2.count()));
}

head('the citation pattern matches what md() actually writes');
{
  const R = fresh();
  const k = R.add(bytesOf('figure bytes'), 'f.png');
  R.add(bytesOf('other bytes'), 'g.png');
  /* An empty caption, and a caption containing brackets — both legal Markdown
     and both produced by importers in the wild. */
  ok('an empty caption still counts as a citation',
     R.sweep([`![](refimg://${k})`]) === 1 && R.has(k));
  const R2 = fresh();
  const k2 = R2.add(bytesOf('figure bytes'), 'f.png');
  R2.add(bytesOf('other bytes'), 'g.png');
  ok('a caption with punctuation still counts',
     R2.sweep([`![Fig. 1 — LV, apical](refimg://${k2})`]) === 1 && R2.has(k2));
}

head('what it reports about itself');
{
  const R = fresh();
  R.add(bytesOf('x'.repeat(300)), 'a.png');
  ok('keys are listed', R.keys().length === 1 && R.keys()[0].startsWith('u/'));
  ok('count agrees with keys', R.count() === R.keys().length);
  ok('bytes is a plausible decoded size, not the base64 length',
     R.bytes() > 200 && R.bytes() < 500, String(R.bytes()));
  ok('an empty store reports zero', fresh().count() === 0 && fresh().bytes() === 0);
}

head('moved from the page in E1, part 7p: the figures a turn\'s notes carry, and the ones that ride on a request');
{
  const root = {};
  for (const name of ['refseed', 'apexcontext']) {
    new Function(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', name+'.js'), 'utf8')).call(root);
  }
  const R = fresh(root), J = JSON.stringify, log = [];
  const REF = [{ id: 'r1', title: 'Valve note', body: 'B1' }, { id: 'r2', title: 'Second', body: 'B2' }, { id: 'r3', title: 'Empty', body: 'B3' }];
  const IMGS = { B1: [{ key: 'k1', caption: 'one' }, { key: 'k2', caption: 'two' }, { key: 'gone', caption: 'no bytes' }], B2: [{ key: 'k2', caption: 'two again' }, { key: 'k3', caption: 'three' }, { key: 'k4', caption: 'four' }, { key: 'k5', caption: 'five' }], B3: [] };
  const env = (over = {}) => Object.assign({ REF: () => REF, extractRefImages: b => IMGS[b] || [], refImgSrc: k => (k === 'gone' ? '' : 'data:' + k), AI_GROUNDED: () => false,
    refFiguresForHits: (h, c) => { log.push('figures ' + c); return R.figuresForHits(h, c, env(over)); } }, over);
  const hits = [{ kind: 'q', id: 'r1' }, null, { kind: 'r', id: 'missing' }, { kind: 'r', id: 'r1' }, { kind: 'r', id: 'r2' }, { kind: 'r', id: 'r3' }];
  const all = R.figuresForHits(hits, 10, env());
  ok('each note\'s figures in order, a figure two notes cite once, one with no bytes left out, and only notes found',
     J(all.map(f => f.key)) === J(['k1', 'k2', 'k3', 'k4', 'k5']) && J(all[0]) === J({ key: 'k1', caption: 'one', dataUrl: 'data:k1', noteTitle: 'Valve note' }) && all[1].noteTitle === 'Valve note', J(all.map(f => f.key)));
  ok('at most the cap asked for, and four when none is', R.figuresForHits(hits, 2, env()).length === 2 && R.figuresForHits(hits, undefined, env()).length === 4 && R.figuresForHits(null, 3, env()).length === 0);
  log.length = 0;
  ok('nothing rides on a request in open mode, and the page\'s refFiguresForHits is not asked', J(R.imagesForHits(hits, env())) === '[]' && log.length === 0, J(log));
  // Use the real selector's passage and attribution records. Only the
  // synthetic image lookup and the incoming rank order are fixed here.
  root.RefImport = {images:env().extractRefImages};
  const supplied = root.ApexContext.grounded('valve',null,3,15600,{
    search:()=>hits.slice(3).map(meta=>({meta})),refs:()=>REF,clip:s=>s,safe:s=>s,fence:(l,h,b)=>h+b
  });
  const snapshot = hits.slice(0,3).concat(supplied.hits);
  const grounded = env({ AI_GROUNDED: () => true });
  const g = R.imagesForHits(snapshot, grounded);
  const calls = log.slice();
  const eligible = {...snapshot[3], figures:[{ key:'k1', caption:'one' }]};
  const selected = R.imagesForHits([eligible], grounded);
  const changed = R.imagesForHits([{...eligible, title:'Different title'},
    {...eligible, figures:[{ key:'k1', caption:'obsolete' }]}, hits[4]], grounded);
  ok('only supplied and still matching figure links ride in grounded mode, four at most via the page',
    g.length === 4 && J(calls) === J(['figures 4']) && J(selected.map(f => f.key)) === '["k1"]' &&
    !changed.length && R.figuresForHits([eligible], 3, grounded).length === 2);
  const reads = [], scanned = [];
  const tracked = env({AI_GROUNDED:()=>true,
    refImgSrc:k=>{ reads.push(k); return k==='gone'?'':'data:'+k; },
    extractRefImages:b=>{ scanned.push(b); return IMGS.B1; }});
  const send=h=>R.imagesForHits([h],tracked);
  REF[0].source='Other edition';
  const reassigned=send(eligible);
  delete REF[0].source;
  REF[0].body='B9';
  const revised=send(eligible);
  REF[0].body='B1';
  ok('no image lookup under a changed publication or a same-length edit around an intact link',
    !reassigned.length && !revised.length && !reads.length && !scanned.length);
  reads.length=scanned.length=0;
  const {attribution,publication,...legacy}=eligible;
  ok('missing attribution or an invalid range cannot authorize vision',
    !send(legacy).length && !send({...eligible,passage:'invalid'}).length && !reads.length);
  reads.length=scanned.length=0;
  REF[0].body='B1 extra text';
  const valid=send(eligible);
  ok('only the matching span is scanned for sending, even when other material follows',
    valid.length===1 && valid[0].key==='k1' && J(scanned)==='["B1"]' && J(reads)==='["k1"]');
  const saved=root.ApexContext;
  delete root.ApexContext;
  ok('without the passage reader the provider gets no images and local viewing still works',
    !send(eligible).length && R.figuresForHits([eligible],3,tracked).length===2);
  root.ApexContext=saved;
  const app = require('./_source.js').blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const LINES = ['function refFiguresForHits(hits,cap){ return RefAssets.figuresForHits(hits,cap,APEX_WIRE_ENV); }', 'function refImagesForHits(hits){ return RefAssets.imagesForHits(hits,APEX_WIRE_ENV); }'];
  ok('the page keeps both as one line into the module', LINES.every(l => app.split(l).length === 2), LINES.filter(l => app.split(l).length !== 2).join(' | '));
}

(async()=>{
  head('backup includes cited images and rejects corrupt data before writing');
  const R=fresh(),key=R.add(bytesOf('synthetic image bytes'),'fig.png');
  R.add(bytesOf('uncited bytes'),'orphan.png');
  const {assets,missing:none}=await R.backup([`![Synthetic](refimg://${key})`]);
  ok('only the cited user image is backed up',Object.keys(assets).length===1&&assets[key]===R.get(key)&&none.length===0);
  const target=fresh(),stored=await target.restoreBackup(assets);
  ok('restoration retains the exact bytes even without IndexedDB',target.get(key)===R.get(key));
  ok('a fallback restore reports that the image is not durable',stored===false);
  let refused=false;try{await target.restoreBackup({...assets,[key]:assets[key].replace(/.$/,'!')});}catch(_){refused=true;}
  ok('corrupt image data is rejected without replacing the existing image',refused&&target.get(key)===R.get(key));
  const empty=fresh();let failedRestore=false;
  try{await empty.restoreBackup({...assets,'u/not-a-hash.png':'data:image/png;base64,QQ=='});}catch(_){failedRestore=true;}
  ok('every image is validated before the first write',failedRestore&&empty.count()===0);
  /* A cited image that is not here: the rest still exports, and the gap is
     reported once per image, however often it is cited. */
  const part=fresh(),kept=part.add(bytesOf('present bytes'),'here.png');
  const lost=`u/${part.hashBytes(bytesOf('absent bytes'))}.png`;
  let partial;try{partial=await part.backup([`![](refimg://${kept}) ![](refimg://${lost})`,`![](refimg://${lost})`]);}catch(e){partial=e;}
  ok('a missing cited image does not stop the export of the images that are here',
     !!partial&&!!partial.assets&&partial.assets[kept]===part.get(kept)&&!(lost in partial.assets),String(partial&&partial.message||''));
  ok('and the missing image is reported, once',
     !!partial&&Array.isArray(partial.missing)&&partial.missing.length===1&&partial.missing[0]===lost);
  head('a figure the database refused is written again, not taken as saved');
  {
    /* Storage full, the reader told so, room made, the same chapter imported again: the figure was still in memory, so
       nothing was written and the importer said it was saved. It was gone at the next launch. */
    const { makeWeb } = require('./_fakeweb.js');
    const options = { putFails: true }, web = makeWeb(options);
    const root = {}; new Function('indexedDB', SRC).call(root, web.indexedDB);
    const bytes = bytesOf('a figure from the chapter'), A = root.RefAssets;
    await A.ready();
    const k = A.add(bytes, 'fig.png');
    ok('the first import is told it was not stored, and the figure shows for now', await A.flush() === false && A.has(k));
    A.add(bytes, 'fig.png');
    ok('importing it again with no room is told so again', await A.flush() === false);
    options.putFails = false;
    ok('with room, the second import stores it', A.add(bytes, 'fig.png') === k && A.pending() === 1 && await A.flush() === true);
    ok('and the database holds it, for the next launch to read', web.db.get(k) === A.get(k) && !!A.get(k));
    A.add(bytes, 'fig.png');
    ok('once stored, importing it again writes nothing', A.pending() === 0);
    options.putFails = true;
    const twice = bytesOf('cited by two notes at once');
    A.add(twice, 'g.png'); A.add(twice, 'g.png');
    ok('nor while its first write is still on its way', A.pending() === 1);
    await A.flush();
  }

  head('a connection the browser dropped');
  {
    const { makeWeb } = require('./_fakeweb.js');
    const web = makeWeb({}), conns = [], open = web.indexedDB.open;
    web.indexedDB.open = (...a) => { const req = open(...a); let h = null;
      Object.defineProperty(req, 'onsuccess', { get: () => () => { const d = req.result, begin = d.transaction; d.transaction = (...b) => { if (d.gone) throw Object.assign(new Error('closing'), { name: 'InvalidStateError' });
        if (!d.cut) return begin(...b);
        const t = { error: { name: 'AbortError' }, objectStore: () => ({ put() {} }) };          // the connection goes with this one on its way
        setTimeout(() => { d.gone = true; if (d.onclose) d.onclose(); t.onabort({ target: t }); }, 0); return t; }; conns.push(d); if (h) h(); }, set: f => { h = f; } });
      return req; };
    const root = {}; new Function('indexedDB', SRC).call(root, web.indexedDB); const A = root.RefAssets;
    await A.ready();
    conns[0].gone = true; if (conns[0].onclose) conns[0].onclose();
    const one = A.add(bytesOf('imported after the loss was said'), 'a.png'), kept = await A.flush();
    ok('closed, and said so: the next figure is stored through another', kept === true && web.db.has(one) && conns.length === 2, `${kept}, ${conns.length} opened`);
    conns[1].gone = true;
    const two = A.add(bytesOf('imported before the loss was known'), 'b.png'), kept2 = await A.flush();
    ok('closed, and not said: it is asked once more on another', kept2 === true && web.db.has(two) && conns.length === 3, `${kept2}, ${conns.length} opened`);
    conns[2].cut = true;
    const three = A.add(bytesOf('on its way when the connection went'), 'c.png'), kept3 = await A.flush();
    ok('closed with a figure on its way: that one too', kept3 === true && web.db.has(three) && conns.length === 4, `${kept3}, ${conns.length} opened`);
  }

  head('a database whose open never answers');
  {
    /* Same failure as store.js: an open that fires none of success, error or
       blocked left ready(), backup() and every write waiting for ever, and
       Export awaits backup(). The module's setTimeout is swapped for one that
       runs its delay in a few milliseconds and records what it was asked for;
       the fake web keeps the real timers. */
    const { makeWeb } = require('./_fakeweb.js');
    const asked = [];
    const quick = (fn, ms) => { asked.push(ms); return setTimeout(fn, Math.min(ms, 30)); };
    const load = web => { const root = {}; new Function('indexedDB', 'setTimeout', SRC).call(root, web.indexedDB, quick); return root.RefAssets; };
    const HUNG = 'still waiting after 2 s';
    const within = p => Promise.race([p, new Promise(res => setTimeout(() => res(HUNG), 2000))]);
    const H = load(makeWeb({ openHangs: true }));
    const n = await within(H.ready());
    ok('ready() settles instead of waiting for ever', n === 0, String(n));
    /* 10-30 s. The floor is why this moved from 4 s: on a loaded machine an
       open that was fine took longer, and the images restored in that visit
       were lost at the next reload (src/core/refassets.js, OPEN_TIMEOUT_MS).
       The ceiling keeps a hung open a bounded wait. */
    ok('after giving the database 10-30 s, longer than a slow first open, not none',
       asked.some(ms => ms >= 10000 && ms <= 30000), asked.join(', ') || 'no timer was set');
    ok('and says it gave up', H.openInfo().state === 'gave up', JSON.stringify(H.openInfo()));
    const k = H.add(bytesOf('imported while the database hung'), 'h.png');
    const flushed = await within(H.flush());
    ok('a write settles, and reports it was not stored', flushed === false, String(flushed));
    ok('while the figure is still there for this session', !!k && H.has(k));
    const b = await within(H.backup([`![](refimg://${k})`]));
    ok('and a backup completes with it', b !== HUNG && !!b.assets && b.assets[k] === H.get(k));

    const options = {openHangs:true}, retry = load(makeWeb(options));
    await retry.ready();
    options.openHangs=false;
    ok('restore retries a timed-out image store and waits for durable writes',
       await within(retry.restoreBackup(assets))===true && retry.openInfo().state==='open' && retry.has(key));

    const lateWeb = makeWeb({ openAfter: 150 });
    const L = load(lateWeb);
    await L.ready();
    await new Promise(res => setTimeout(res, 250));
    ok('a connection that arrives after the give-up is closed', lateWeb.closed === 1, `${lateWeb.closed} closed`);
    /* And an open that answers in time says so, with how long it took. */
    const O = load(makeWeb({}));
    await O.ready();
    const info = O.openInfo();
    ok('an open that answers in time is reported open, with its time',
       info.state === 'open' && typeof info.ms === 'number' && info.ms >= 0 && info.ms < 10000, JSON.stringify(info));
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e=>{console.error(e);process.exit(1);});
