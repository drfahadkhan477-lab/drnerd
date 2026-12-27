#!/usr/bin/env node
/*
 * Behavioural checks for figures appearing in Apex's answers.
 *
 *   NODE_PATH=$(npm root -g) node tests/verify-chatfigs.js /path/to/patched.html
 *
 * The claim: when Apex answers from a note that carries a figure, the fellow
 * sees the figure. Every part of that already existed — the note cites it, the
 * library renders it, a vision model receives it — and the one place it never
 * appeared was the answer, which is the only place it was needed.
 *
 * Two failure modes this guards, both of which produce a silent nothing rather
 * than an error. The strip must be built by the app from the notes actually
 * retrieved, so it does not depend on the model emitting markup it would have
 * to reproduce byte-perfect. And it must not be gated on grounded mode, which
 * is what hid it before: sending an image and showing one are different
 * decisions with different costs, and only the first should be rationed.
 */
'use strict';
const path = require('path');
const { launch, isEngineNoise, routablePage } = require('./_engine');
const { booted, watchTransitions, resized } = require('./_render.js');
const { onDeath } = require('./_deathnote.js');
const { heldRoom, keptRoom, roomSaid, ownSize } = require('./_figroom.js');

const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-chatfigs.js <patched.html>'); process.exit(1); }
const URL = /^https?:\/\//.test(target) ? target : 'file://' + path.resolve(target);

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
let section = '';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };

const sse = text => [
  'data: ' + JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: text }] } }] }),
  'data: [DONE]',
  '',
].join('\n\n');

(async () => {
  const browser = await launch();
  const page = await routablePage(browser, { viewport: { width: 1280, height: 1000 } });
  await watchTransitions(page);   /* before goto: see _render.js */
  const errors = [];
  const events = [];
  page.on('crash', () => events.push('the browser CRASHED the page'));
  page.on('close', () => events.push('the page closed'));
  page.on('requestfailed', r => {
    const why = (r.failure() || {}).errorText || '';
    if (why) events.push(`request failed: ${String(r.url()).slice(-50)} — ${why}`);
  });
  /* A crash and a close are different diagnoses; Playwright reports both
     as "Target page, context or browser has been closed" on the next call,
     so only the event says which. See tests/_deathnote.js. */
  onDeath(() => ({ section, checks: passed + failed, errors,
                   events: events.length ? events.join(', ') : 'none' }));
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !isEngineNoise(m.text())) errors.push(m.text()); });

  const sent = [];
  let reply = 'Pressure overload adds sarcomeres in parallel.';
  await page.route('**/generativelanguage.googleapis.com/**', route => {
    try { sent.push(JSON.parse(route.request().postData() || '{}')); } catch (_) {}
    route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: sse(reply) });
  });

  await require('./_apex-sharing').approveMockSharing(page);
  await page.goto(URL, { waitUntil: 'load', timeout: 250000 });
  await booted(page, { timeout: 150000 });
  // The Home heading can appear before the store has restored the chat map.
  await page.evaluate(() => Store.ready().then(() => true));

  /* Ask a question, then pin lastHits to a note that definitely has a figure —
     rather than hoping retrieval picks one — and re-render. */
  const ask = async grounded => {
    sent.length = 0;
    return page.evaluate(async grounded => {
      AI.provider = 'gemini';
      AI.gemini = { key: 'test-gemini-key', model: 'gemini-2.5-flash' };
      AI_GROUNDED = grounded;
      const note = REF.find(x => /refimg:\/\//.test(x.body || ''));
      /* The SHAPE matters, not just the flag. A bare { err } made the checks
         below read .caption.length off undefined and the suite died at check
         three instead of reporting five honest failures — the same death,
         three checks later. So the refusal carries every field the real
         return does.
         noteTitle is a sentinel rather than '', because the attribution check
         asks whether caption.includes(noteTitle.slice(0, 18)) and '' contains
         '' — two empty strings would make it PASS while measuring nothing,
         which is the failure this project is named after. */
      if (!note) return { err: 'no reference notes cite a figure',
                          noteTitle: '(no note cites a figure)',
                          figs: 0, src: '', caption: '', label: '' };
      const sh = document.getElementById('shell');
      if (!sh.classList.contains('ai-open')) toggleAI();
      buildAI();
      /* ASKED ABOUT THE NOTE, BY ITS TITLE. What is SENT is decided by
         retrieval when the question goes out; lastHits is pinned only after,
         for what is SHOWN. Asked as a bare "explain this", the request carried
         whatever notes those two words matched, which on the real library
         happened to include one with a figure and on a library without the
         word "explain" included none: the grounded check below measured the
         library's vocabulary. Naming the note makes it the note both modes
         retrieve, so grounded must send its figure and open must not. */
      fire('explain this: ' + note.title);
      if (!aiBusy) throw new Error('Apex did not start the mocked turn');
      const deadline = performance.now() + 30000;
      while (aiBusy) {
        if (performance.now() >= deadline) throw new Error('Apex still busy after 30 seconds');
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      lastHits = [{ kind: 'r', id: note.id, title: note.title }];
      buildAI();
      const img = document.querySelector('.fig-strip .ai-fig img');
      return {
        noteTitle: note.title,
        diagnostic: img ? null : {
          general: lastHitsKey === '_general',
          messages: chatFor(null).length,
          sources: document.querySelectorAll('#ai .src-strip .src-pill').length,
          available: refFiguresForHits(lastHits, 3).length,
          busy: aiBusy,
        },
        figs: document.querySelectorAll('.fig-strip .ai-fig').length,
        src: (img && img.getAttribute('src') || '').slice(0, 22),
        caption: (document.querySelector('.fig-strip figcaption') || {}).textContent || '',
        label: (document.querySelector('.fig-strip .src-lbl') || {}).textContent || '',
      };
    }, grounded);
  };

  head('open mode — where the figure used to be invisible');
  const open = await ask(false);
  /* The whole suite pins lastHits to a note that cites a figure, so a corpus
     with none is not a failure of anything below — it is the absence of the
     fixture. Said once, here, before the checks that would otherwise report
     "undefined figure(s)" four times and bury the reason. verify-figsharp.js
     says the same sentence for the same reason. Without this the suite did
     not fail at all: it died on note.id at check zero. */
  ok('a note citing a figure was found to pin the answer to', !open.err, open.err || 'found');
  ok('a figure from the cited note is shown', open.figs >= 1, open.diagnostic ? JSON.stringify(open.diagnostic) : open.figs + ' figure(s)');
  ok('it is a real decoded image, not a dead reference', /^data:image\//.test(open.src), open.src);
  ok('it is captioned', open.caption.length > 20, open.caption.slice(0, 60));
  ok('and attributed to the note it came from',
     open.caption.includes(open.noteTitle.slice(0, 18)), open.caption.slice(-40));
  ok('the strip says what it is', /figure/i.test(open.label), open.label);

  /* A figure written without a size has no room until it decodes, so the strip grew under the thread as each one
     arrived (tests/_figroom.js). Measured with the strip open: shut, its figures are not drawn at all. */
  await page.evaluate(() => { apexFigsOpen = true; buildAI(); });
  await page.waitForFunction(() => [...document.querySelectorAll('.fig-strip .ai-fig img')].some(x => x.complete && x.naturalWidth), null, { timeout: 10000 }).catch(() => {});
  const stripRoom = await heldRoom(page, '.fig-strip .ai-fig img');
  ok('a figure in the strip is written with its own width and height', ownSize(stripRoom), stripRoom.found ? stripRoom.attrs.join(' ') : 'no loaded figure');
  ok('and has the room while it is loading that it takes once it has loaded', keptRoom(stripRoom), roomSaid(stripRoom));
  await page.evaluate(() => { apexFigsOpen = false; buildAI(); });

  head('the vision attachment stays rationed, though the display is not');
  const openSys = (sent.find(Boolean) || {});
  /* In the wire's own spelling. This looked for {"type":"image_url"}, the
     OpenAI shape, while the suite drives Gemini, which sends an image as
     inlineData: an open mode that sent every figure passed it. The grounded
     check below already spoke Gemini; this one now uses the same pattern. */
  const IMAGE_PART = /"inlineData"\s*:\s*\{[^}]*"mimeType"\s*:\s*"image\//;
  ok('a request went out in open mode, so the check below has one to read', sent.some(Boolean), sent.length + ' request(s)');
  ok('open mode still does not spend tokens sending note figures', !IMAGE_PART.test(JSON.stringify(openSys)));

  head('grounded mode — shown and sent');
  const grounded = await ask(true);
  ok('the figure is still shown', grounded.figs >= 1, grounded.figs + ' figure(s)');
  const gReq = sent.find(Boolean) || {};
  /* Gemini carries an image as an inlineData part with its own mimeType, where
     the OpenAI shape used {type:'image_url'}. Same claim, this wire's spelling. */
  // Use only invented text and a synthetic pixel. The second link starts
  // before the raw cut, but the word-boundary clip removes it completely.
  const bounded = await page.evaluate(async () => {
    const saved = REF.slice(), oldHits = lastHits, allowance = groundedTurnLeft;
    const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const src = window.refImgSrc;
    try {
      window.refImgSrc = key => key.startsWith('invented/') ? pixel : '';
      const note = { id:'invented', title:'Synthetic amber tracing', source:'Atlas 2020',
        body:'![Visible tracing](refimg://invented/one.png) '.padEnd(3980, 'x') +
          ' ![Hidden tracing](refimg://invented/two.png) ![Late](refimg://invented/three.png)' };
      REF.splice(0, REF.length, note);
      invalidateIndex();
      const initial = retrievedContext('amber tracing', null);
      const follow = runTool('search_question_bank', {query:'amber tracing', limit:1});
      async function imageCount(hits) {
        lastHits = hits;
        const wire = await apexMessages([{role:'user', content:'amber'}], null);
        const parts = wire[0].content;
        return Array.isArray(parts) ? parts.filter(p => p.type === 'image').length : 0;
      }
      const first = await imageCount(initial.hits);
      const second = await imageCount(follow.cite);
      const local = refFiguresForHits(initial.hits, 4).length;
      note.source='Birch 2024';
      const relabelled=[await imageCount(initial.hits),await imageCount(follow.cite)];
      note.source='Atlas 2020';
      note.body='![Earlier](refimg://invented/one.png) '+'Background. '.repeat(510)+
        '\nViolet lantern. ![Late tracing](refimg://invented/three.png)';
      invalidateIndex();
      const late=retrievedContext('violet lantern',null);
      const selected=await imageCount(late.hits)===1 && late.hits[0].figures.length===1 &&
        late.hits[0].figures[0].key==='invented/three.png' && !late.text.includes('Earlier');
      const original=note.body;
      note.body=original.replace('Violet lantern','Silver lantern');
      const edited=await imageCount(late.hits);
      const localAfterEdit=refFiguresForHits(late.hits,4).length;
      note.body=original.replace('Earlier','Outside');
      const outside=await imageCount(late.hits);
      note.body = '![Changed caption](refimg://invented/one.png)';
      return {first, second, local, selected, relabelled, edited, localAfterEdit, outside, changed:await imageCount(initial.hits),
        visible: initial.text.includes('Visible tracing') && !initial.text.includes('Hidden tracing')};
    } finally {
      window.refImgSrc = src;
      REF.splice(0, REF.length, ...saved);
      lastHits = oldHits;
      groundedTurnLeft = allowance;
      invalidateIndex();
    }
  });
  ok('Grounded sends only intact figure links from the supplied initial and tool passages',
    IMAGE_PART.test(JSON.stringify(gReq)) && bounded.visible && bounded.first === 1 && bounded.second === 1 &&
    bounded.local === 3 && bounded.changed === 0, JSON.stringify(bounded));

  ok('only the figure in the selected late passage reaches Grounded vision', bounded.selected);

  ok('a publication change blocks the same figure from initial and tool hits',
    bounded.relabelled.length===2 && bounded.relabelled.every(count=>count===0));
  ok('an edit in the supplied passage blocks its figure while an edit outside it leaves the figure eligible',
    bounded.edited===0 && bounded.outside===1 && bounded.localAfterEdit===2);

  head('the model may place one inline, and then it is not shown twice');
  const inline = await page.evaluate(async () => {
    const note = REF.find(x => /refimg:\/\//.test(x.body || ''));
    if (!note) return { err: 'no reference notes cite a figure' };
    const key = /refimg:\/\/([^)\s]+)/.exec(note.body)[1];
    const q = null;
    CHATS['_general'] = [
      { role: 'user', content: 'explain' },
      { role: 'assistant', content: 'Look here: ![the figure](refimg://' + key + ') — note the branch points.' },
    ];
    saveJSON(AI_CHAT, CHATS);
    S.screen = 'home';
    lastHits = [{ kind: 'r', id: note.id, title: note.title }];
    buildAI();
    return {
      inBody: document.querySelectorAll('.msg.bot .ref-fig img').length,
      inStrip: document.querySelectorAll('.fig-strip .ai-fig').length,
    };
  });
  ok('a citation the model copied renders inside the reply', inline.inBody === 1, inline.inBody + ' inline');
  ok('and the strip does not repeat it underneath', inline.inStrip === 0, inline.inStrip + ' in strip');

  /* AND IT MUST FIT. Every .ref-fig rule was scoped to .ref-body — the Notes
     panel — so a figure the model placed in a reply had no styles at all and
     took its natural size: 824px inside a 430px panel. The conversation then
     scrolled sideways, which on a touch device reads as the app being stuck:
     you cannot swipe back to the thread, and the composer is off the edge.
     Checked at phone width, where the panel is narrowest. */
  await resized(page, 430, 932);
  await page.waitForTimeout(400);
  const fits = await page.evaluate(() => {
    buildAI();
    return new Promise(r => setTimeout(() => {
      const body = document.querySelector('.ai-body');
      const img = document.querySelector('.msg.bot .ref-fig img');
      r({ bodyW: body.clientWidth, bodyScrollW: body.scrollWidth,
          imgW: img ? Math.round(img.getBoundingClientRect().width) : 0,
          natural: img ? img.naturalWidth : 0,
          maxW: img ? getComputedStyle(img).maxWidth : '' });
    }, 700));
  });
  ok('the figure is scaled down to the panel, not shown at its own size',
     fits.imgW > 0 && fits.imgW <= fits.bodyW && fits.natural > fits.bodyW,
     `${fits.imgW}px in ${fits.bodyW}px, natural ${fits.natural}px`);
  ok('so the conversation never scrolls sideways',
     fits.bodyScrollW <= fits.bodyW + 1, `scrollWidth ${fits.bodyScrollW} vs ${fits.bodyW}`);
  /* And while it loads it has the room it will take, scaled to the panel: a reply does not grow under the reader. */
  const replyRoom = await heldRoom(page, '.msg.bot .ref-fig img');
  ok('a figure in a reply is written with its own width and height', ownSize(replyRoom), replyRoom.found ? replyRoom.attrs.join(' ') : 'no loaded figure');
  ok('and has the room while it is loading that it takes once it has loaded, at the panel\'s width', keptRoom(replyRoom), roomSaid(replyRoom));
  await resized(page, 1280, 1000);
  await page.waitForTimeout(300);

  head('the evidence belongs to one conversation');
  /* lastHits is a single global. Before it was tagged with its thread, asking
     about one question and then opening another that already had a chat showed
     the first question's notes — and, once figures were added, printed the
     first question's diagram as the evidence for the second. */
  const leak = await page.evaluate(async () => {
    const note = REF.find(x => /refimg:\/\//.test(x.body || ''));
    if (!note) return { err: 'no reference notes cite a figure' };
    const [a, b] = ALL_Q.filter(x => !x.bad).slice(0, 2);
    /* A conversation exists on B, but the retrieval that produced lastHits
       happened on A. */
    CHATS[b.id] = [{ role: 'user', content: 'unrelated' },
                   { role: 'assistant', content: 'An answer with no figure in it.' }];
    saveJSON(AI_CHAT, CHATS);
    lastHits = [{ kind: 'r', id: note.id, title: note.title }];
    lastHitsKey = a.id;
    jumpTo(b.id); buildAI();
    const strayFigs = document.querySelectorAll('.fig-strip .ai-fig').length;
    const strayPills = document.querySelectorAll('[data-apex-sources] .src-pill').length;
    /* The actions on this device are in the tray under the conversation (a clean chat window), opened to be measured. */
    apexChipsOpen = true; buildAI();
    const local=document.querySelector('#aiChips [data-apex-local-actions]');
    const localVisible=!!local && local.getBoundingClientRect().height>0 && local.querySelectorAll('button').length>0;
    /* And when the hits do belong to this thread, they draw as normal. */
    apexChipsOpen = false; lastHitsKey = b.id; buildAI();
    return { strayFigs, strayPills, localVisible, ownPills:document.querySelectorAll('[data-apex-sources] .src-pill').length,
             ownFigs: document.querySelectorAll('.fig-strip .ai-fig').length };
  });
  ok('another thread\'s figure is not printed as this one\'s evidence',
     leak.strayFigs === 0, leak.strayFigs + ' stray figure(s)');
  ok('nor are its "drawing on" pills', leak.strayPills === 0, leak.strayPills + ' stray pill(s)');
  ok('the thread\'s own reference pills are measured by the provenance selector', leak.ownPills === 1, leak.ownPills + ' own pill(s)');
  ok('local study actions remain in the tray when another thread\'s evidence is hidden', leak.localVisible);
  ok('while the thread\'s own figure still shows', leak.ownFigs === 1, leak.ownFigs + ' figure(s)');

  head('a figure opens, and closes four ways');
  /* The complaint that started this was an image with no way out. A figure in
     a reply is a 982px diagram whose legend is six-point type; scaled into the
     panel it is legible as a shape and not as a document. */
  /* At desktop width the figure already fits at its natural size, so "bigger
     in the viewer" and "magnifies" have nothing to say. The claims are about a
     panel narrower than the picture, which is the phone and the iPad. */
  await resized(page, 430, 932);
  await page.waitForTimeout(300);
  const view = await page.evaluate(async () => {
    /* Its own fixture: the thread state a few checks ago is not this check's
       business, and depending on it is how a suite starts failing for reasons
       that have nothing to do with what it tests. */
    const note = REF.find(x => /refimg:\/\//.test(x.body || ''));
    if (!note) return { err: 'no reference notes cite a figure' };
    const key = /refimg:\/\/([^)\s]+)/.exec(note.body)[1];
    CHATS['_general'] = [
      { role: 'user', content: 'explain' },
      { role: 'assistant', content: 'Look: ![Troponin triage algorithm](refimg://' + key + ')' },
    ];
    S.screen = 'home';
    buildAI();
    await new Promise(r => setTimeout(r, 500));
    const fig = document.querySelector('.msg.bot .ref-fig');
    if (!fig) return { none: true };
    const wait = ms => new Promise(r => setTimeout(r, ms));
    /* At rest: the viewer opened and its opening animation over. */
    const rest = async () => {
      for (let t = 0; t < 120 && !(typeof figPs !== 'undefined' && figPs && figPs.currSlide); t++) await wait(25);
      const ps = figPs;
      if (!ps || !ps.currSlide) return null;
      await new Promise(r => { if (ps.opener && ps.opener.isOpen) return r(); ps.on('openingAnimationEnd', r); setTimeout(r, 4000); });
      await wait(60);
      return ps;
    };
    const gone = async () => { for (let t = 0; t < 120 && document.querySelector('.pswp'); t++) await wait(25); return !document.querySelector('.pswp'); };
    fig.click();
    const ps = await rest();
    const img = ps && ps.currSlide.content.element;
    const out = {
      opened: !!ps && !!document.querySelector('.pswp'),
      locked: document.body.classList.contains('peek-locked'),
      hasClose: !!document.querySelector('.pswp__button--close'),
      fitW: img ? Math.round(img.getBoundingClientRect().width) : 0,
      natural: img ? img.naturalWidth : 0,
      viewW: innerWidth,
    };
    if (img) { const r = img.getBoundingClientRect(); out.at = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    return out;
  });
  /* PhotoSwipe reads a click from the pointer, so these are the mouse's, at the
     picture and off it, as a person's would be. */
  if (view.at) {
    await page.mouse.click(view.at.x, view.at.y);
    await page.waitForTimeout(700);
    Object.assign(view, await page.evaluate(() => ({ stillOpen: !!document.querySelector('.pswp'),
      zoomW: figPs && figPs.currSlide ? Math.round(figPs.currSlide.content.element.getBoundingClientRect().width) : 0 })));
    await page.keyboard.press('Escape');
    view.afterEsc = await page.waitForFunction(() => !document.querySelector('.pswp'), null, { timeout: 3000 }).then(() => true, () => false);
    view.unlocked = await page.evaluate(() => !document.body.classList.contains('peek-locked'));
    await page.evaluate(() => document.querySelector('.msg.bot .ref-fig').click());
    await page.waitForFunction(() => typeof figPs !== 'undefined' && figPs && figPs.opener && figPs.opener.isOpen, null, { timeout: 4000 }).catch(() => {});
    await page.mouse.click(4, Math.round(view.at.y));
    view.afterBackdrop = await page.waitForFunction(() => !document.querySelector('.pswp'), null, { timeout: 3000 }).then(() => true, () => false);
  }
  ok('tapping a figure opens it full size', !view.none && view.opened && view.hasClose && view.locked, JSON.stringify({ opened: view.opened, close: view.hasClose, locked: view.locked }));
  ok('and it is bigger there than it was in the panel',
     view.fitW > 0 && view.natural > view.fitW, `${view.fitW}px shown, ${view.natural}px source`);
  /* To its own pixels at least, and wider than the screen, so it pans. */
  ok('tapping the picture magnifies instead of dismissing',
     view.stillOpen && view.zoomW >= view.natural - 1 && view.zoomW > view.viewW,
     `${view.zoomW}px of a ${view.natural}px figure on a ${view.viewW}px screen`);
  ok('Escape closes it and gives the page back',
     view.afterEsc === true && view.unlocked, JSON.stringify({ closed: view.afterEsc, unlocked: view.unlocked }));
  ok('and so does a tap outside the picture', view.afterBackdrop === true, JSON.stringify(view.afterBackdrop));
  /* The same figure from the keyboard. The checks above open it with fig.click(), which is not what a keyboard does: Enter
     and Space on a focused figure are key presses, and they have to reach a handler. The figures in a reply are drawn after
     the render pass that bound the page's key handlers, and had none. */
  const keyed = {};
  for (const key of ['Enter', 'Space']) {
    await page.evaluate(() => { closePeek(); document.querySelector('.msg.bot .ref-fig').focus(); });
    await page.keyboard.press(key);
    keyed[key] = await page.waitForFunction(() => !!document.querySelector('.pswp'), null, { timeout: 3000 }).then(() => true, () => false);
  }
  await page.evaluate(() => closePeek());
  ok('Enter on a focused figure in a reply opens it, as a tap does', keyed.Enter === true, JSON.stringify(keyed));
  ok('and so does Space', keyed.Space === true, JSON.stringify(keyed));
  await resized(page, 1280, 1000);
  await page.waitForTimeout(250);

  head('the figures can be put away — they arrive shut and fold back');
  {
    /* Reported from an iPad: the figures appeared with the reply, took a third
       of the panel, and had no control of any kind. On a landscape split the
       answer you asked for sat four lines above pictures you did not. */
    await page.evaluate(() => { S.screen = 'home'; });
    const shut = await ask(false);
    const start = await page.evaluate(() => {
      const wrap = document.querySelector('.fig-strip');
      const btn = document.getElementById('aiFigs');
      const list = document.getElementById('aiFigList');
      if (!wrap || !btn || !list) return null;
      return {
        open: wrap.classList.contains('open'),
        display: getComputedStyle(list).display,
        tag: btn.tagName, expanded: btn.getAttribute('aria-expanded'),
        controls: btn.getAttribute('aria-controls'),
        label: btn.textContent.trim(),
        listH: Math.round(list.getBoundingClientRect().height),
      };
    });
    ok('the strip has a control at all', start !== null);
    ok('and it is a button, not a label somebody has to guess is tappable',
       !!start && start.tag === 'BUTTON', start ? start.tag : '—');
    ok('it arrives shut', !!start && start.open === false);
    ok('so the figures take no height until asked for',
       !!start && start.display === 'none' && start.listH === 0,
       start ? `${start.display}, ${start.listH}px` : '—');
    ok('the collapsed row still says how many are behind it',
       !!start && /^\d+ figures? from those notes$/.test(start.label), start ? start.label : '—');
    ok('and it is wired to the list it controls, for a screen reader',
       !!start && start.expanded === 'false' && start.controls === 'aiFigList',
       start ? `${start.expanded} / ${start.controls}` : '—');
    ok('the figures are really there, just folded', shut.figs >= 1, `${shut.figs} figure(s)`);

    /* Guarded, not dereferenced. On a build without this step every one of
       these throws out of page.evaluate and takes the rest of the FILE with
       it — the six honest failures above became a crash the first time this
       was pointed at the pre-step build. */
    const noCtl = { open: null, display: null, listH: -1, expanded: null };
    const opened = await page.evaluate(() => {
      const b = document.getElementById('aiFigs');
      if (!b) return { open: null, display: null, listH: -1, expanded: null };
      b.click();
      const list = document.getElementById('aiFigList');
      return {
        open: document.querySelector('.fig-strip').classList.contains('open'),
        display: getComputedStyle(list).display,
        listH: Math.round(list.getBoundingClientRect().height),
        expanded: document.getElementById('aiFigs').getAttribute('aria-expanded'),
      };
    });
    ok('one tap opens them', opened.open === true && opened.display !== 'none', String(opened.display));
    ok('and they occupy real height once open', opened.listH > 40, `${opened.listH}px`);
    ok('with aria-expanded following', opened.expanded === 'true');

    /* The whole reason this is a class toggle rather than a buildAI(): the
       panel re-renders from scratch, and a rebuild here would throw away a
       half-written question. The chips control already avoids it this way. */
    const draft = await page.evaluate(() => {
      const ta = document.getElementById('aiIn');
      if (!ta) return null;
      ta.value = 'half-typed question';
      const b = document.getElementById('aiFigs');
      if (b) { b.click(); b.click(); }
      return document.getElementById('aiIn').value;
    });
    ok('toggling does not discard what you were typing', draft === 'half-typed question', String(draft));

    const closed = await page.evaluate(() => {
      const btn = document.getElementById('aiFigs');
      const wrap = document.querySelector('.fig-strip');
      const list = document.getElementById('aiFigList');
      if (!btn || !wrap || !list) return { open: null, display: null };
      if (wrap.classList.contains('open')) btn.click();
      return { open: wrap.classList.contains('open'), display: getComputedStyle(list).display };
    });
    ok('and tapping again folds them away', closed.open === false && closed.display === 'none');

    /* buildAI() runs several times per exchange. A flag held in the DOM would
       be reset by every one of them, so opening the figures would not survive
       the next token of the next answer. */
    const survives = await page.evaluate(() => {
      const b = document.getElementById('aiFigs');
      if (!b) return { open: null, expanded: null };
      b.click();
      buildAI();
      const after = document.getElementById('aiFigs');
      return {
        open: !!document.querySelector('.fig-strip.open'),
        expanded: after ? after.getAttribute('aria-expanded') : null,
      };
    });
    ok('once opened, a panel re-render leaves them open', survives.open === true);
    ok('and the control re-renders in the state it was left in', survives.expanded === 'true');
  }

  head('the strip is evidence, not furniture');
  const empty = await page.evaluate(() => {
    delete CHATS['_general']; saveJSON(AI_CHAT, CHATS);
    lastHits = [];
    S.screen = 'home';
    buildAI();
    return document.querySelectorAll('.fig-strip').length;
  });
  ok('an empty thread shows no figure strip', empty === 0, String(empty));

  head('the system prompt tells the model how to place one safely');
  const prompt = await page.evaluate(() => SYSTEM);
  ok('it explains the citation form', /refimg:\/\/KEY/.test(prompt));
  ok('it insists the key be copied verbatim', /EXACTLY|character for character/.test(prompt));
  ok('it forbids inventing one, which would render as nothing',
     /Never invent, guess or abbreviate/i.test(prompt));

  head('regression');
  ok('no console or page errors across the run', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
