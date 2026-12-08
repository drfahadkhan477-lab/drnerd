/* ═════════════════════════════════════════════
   page.js — what every screen calls of the page itself (docs/ARCHITECTURE.md, "What every screen calls").

   The first of the shell's most-called functions to leave app/systole.html (roadmap E1, part 4b). Each was a function
   of the page reaching for `document` and `window` as globals; here each is handed the browser objects it touches,
   so tests/verify-page-pure.js can hold it on a stub document. The page keeps each old name as one line, so no
   caller, ENV, inline handler or browser suite changes:

     toast(msg, doc, win)          was toast(msg): one line of words at the foot of the screen for three seconds
       doc                         the page's document: finds #toast, or makes it once and puts it on the body
       win                         what keeps the time: setTimeout and clearTimeout, the page's window
       The bar is styled in place, not by a stylesheet rule: a rule would weigh on the shell's budget for a bar most
       launches never show. It sits above the home indicator, the safe-area inset read as --sab or env(), whichever is
       larger, and is shown again from the start when a second message comes before the first has gone.

     top(win, doc)                 was toTop(): to the top of the screen
       In a stacked split the document does not scroll, #app does; which one scrolls depends on a media query. Both are
       asked, so "to the top" never quietly does nothing and leaves the reader halfway down.

     applyTheme(doc, t, isDark, bar)   was applyTheme(): the page's theme, as the stylesheets and the browser read it
       t                           the theme (src/core/themes.js's def(S.theme)): { mode, palette, bar }
       isDark                      the page's themeIsDark, handed as the function and asked only for the bar's colour,
                                   since Auto asks the device each time
       bar                         the light theme's bar colour, for a theme that is light
       Auto removes data-theme, so the prefers-color-scheme rules decide; a palette sets data-palette or removes it;
       <meta name="theme-color"> takes the theme's bar where it is dark and the light bar where it is not.

     render(env)                   was render(): the screen drawn again, through a view transition when it changes
     renderNow(env)                was renderNow(): the draw itself (E1, part 6b; docs/ARCHITECTURE.md, "The state itself")
       env                         RENDER_ENV: the page's document, window and next frame; S; lastScreen, lastView and
                                   figCache by getter and setter, since the page's suites read and rewrite them; and every
                                   function of the page the draw calls, under the page's own name, each an arrow into it.
       render() asks env.renderNow(), never this file's own: verify-failsafe makes the page's renderNow throw to show the
       crash screen catches it, on the plain path and inside the transition. A screen change is the only redraw that takes
       the view transition; renderNow then runs in its callback, after render() has returned, so what follows a render()
       runs on the screen before (tests/_render.js waits for the new one). Nothing here waits or adds a frame: render()
       returns as it did. startViewTransition is looked up on the document at each call, never kept, because the WebKit
       harness deletes it and tests/_render.js wraps it.

     display(env)                  was applyDisplaySettings() (E1, part 4e): the reading settings on the screen as it is
       env                         DISPLAY_ENV: the page's document, getComputedStyle, displaySettings() and
                                   syncRailShown(), each an arrow into the page's own (they read storage, S and the pen)
       <html> takes the reading width. #app is laid out wide, and split with the explanation beside the question where
       the layout is split, an explanation is on screen and two columns of 28em fit (56em of the question's text size,
       16px without a question, and 24px, inside #app's padding). A figure question takes the figure beside its stem
       where the same width fits, but not while the explanation stands beside the question. Then the pen's rail is
       shown or put away, last. Measured where it is called: renderNow calls it as env.display() inside the view
       transition's callback, so it measures the new screen. Nothing waits or adds a frame.

   What it does not hold: save() and saveJSON() are src/core/progress.js's.

   Pure but for what it is handed: no globals, no storage, no state of its own. render and renderNow name `document`,
   `window` and `requestAnimationFrame` as locals taken from env, so their text is the page's. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const TOAST_MS = 3200;
const TOAST_STYLE = 'position:fixed;left:50%;bottom:calc(80px + max(var(--sab,0px),env(safe-area-inset-bottom,0px)));transform:translateX(-50%);'+
  'background:var(--toast-bg);color:var(--ink-on-dark);padding:10px 16px;border-radius:11px;font-size:13px;'+
  'z-index:200;box-shadow:0 8px 24px rgba(0,0,0,.3);max-width:80vw;text-align:center';

function toast(msg, doc, win){
  let t=doc.getElementById('toast');
  if(!t){ t=doc.createElement('div'); t.id='toast'; doc.body.appendChild(t); t.style.cssText=TOAST_STYLE; }
  t.textContent=msg; t.style.opacity='1';
  win.clearTimeout(t.__h); t.__h=win.setTimeout(()=>{t.style.opacity='0';},TOAST_MS);
}

function top(win, doc){
  try{ win.scrollTo(0,0); }catch(_){}
  const a=doc.getElementById('app');
  if(a&&a.scrollTop) a.scrollTop=0;
}

function applyTheme(doc, t, isDark, bar){
  const h=doc.documentElement;
  if(t.mode==='auto')h.removeAttribute('data-theme'); else h.setAttribute('data-theme',t.mode);
  if(t.palette)h.setAttribute('data-palette',t.palette); else h.removeAttribute('data-palette');
  const m=doc.querySelector('meta[name="theme-color"]');
  if(m)m.setAttribute('content', isDark(t)? t.bar : bar);
}

/* Only wrap actual screen-to-screen navigation in a view transition — not
   in-screen updates (answering, typing a search, toggling theme), which
   already have their own targeted CSS animations and would look wrong
   cross-fading the whole page on every keystroke. */
function render(env){
  const document=env.doc(), window=env.win(), S=env.state();
  const changingScreen = env.lastScreen!==null && env.lastScreen!==S.screen;
  env.lastScreen = S.screen;
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  try{
    if(changingScreen && document.startViewTransition && !reduced){
      const vt=document.startViewTransition(()=>env.renderNow());
      vt.updateCallbackDone.catch(env.showCrashScreen);
      /* A TRANSITION SKIPPED BY THE NEXT ONE IS NAVIGATION, NOT A FAILURE.
         startViewTransition hands back three promises. Only updateCallbackDone
         can carry a render throw, which is why it alone reaches the crash
         screen, and that must not be loosened: by the View Transitions spec it
         rejects only when the update callback itself throws, and renderNow()
         runs inside that callback after the try/catch around it has returned,
         so this catch is the only thing that can see a render throw on the
         transition path. Without it, a throw there is a blank screen. But
         ready and finished reject with AbortError whenever a newer transition
         starts before the current one settles, and a fellow tapping through
         screens faster than the animation does exactly that. Unhandled, those
         become unhandled promise rejections: harmless to the app, and enough
         to fail every "no console or page errors" check in the suite — which
         is how this was found, on a newer Chromium than it was written on.
         Swallowed, not reported: there is nothing here to tell anybody. */
      if(vt.ready) vt.ready.catch(()=>{});
      if(vt.finished) vt.finished.catch(()=>{});
    } else {
      env.renderNow();
    }
  }catch(err){
    env.showCrashScreen(err);
  }
}

function renderNow(env){
  const document=env.doc(), requestAnimationFrame=env.raf, S=env.state();
  const app=document.getElementById('app');
  const q=env.renderQ();
  const reuse=q&&env.figCache.id===q.id&&env.figCache.node&&S.zoomed===-1;
  /* A redraw that changes none of it (an answer chosen, a rating given) is the same view redrawn, and wears .again: the CSS
     does not let what was already on the screen make its entrance a second time. The question dropped to nothing and came
     back, and the options slid in again, on every answer. */
  const view=S.screen+(q?':'+q.id:'');
  const again=view===env.lastView; env.lastView=view;
  /* The bar is painted into its own fixed header rather than into the screen:
     inside #app it could never be wider than the reading column. */
  const bar=document.getElementById('navbar');
  if(bar){ bar.innerHTML=env.buildNav(); env.gnavSync(); }
  /* Which screen is up, readable from CSS. The home screen is cards and wants
     the whole iPad; every other screen is prose and keeps its measure. */
  app.dataset.screen=S.screen;
  app.innerHTML=env.withScreenTitle(env.buildScreen());
  if(env.offlineJob.counted||env.offlineJob.busy) env.offlinePaint();
  app.classList.toggle('again',again);
  env.display();
  /* The Apex button is outside #app; on Home it shares the foot of the screen with the pages' tab bar (home.css). */
  document.body.classList.toggle('on-home',S.screen==='home');
  env.syncApexBrain();
  document.body.classList.toggle('rating-active',
    S.screen==='quiz'&&S.answered&&S.mode==='due');
  const zone=app.querySelector('.fig-zone');
  if(zone&&q){
    if(reuse){ zone.replaceWith(env.figCache.node); }   // keeps ink canvases alive
    else { zone.innerHTML=env.buildFigures(q); env.figCache={id:q.id,node:zone}; }
  } else if(!q){ env.figCache={id:null,node:null}; }
  env.attachEvents();
  if(typeof env.mountHero==='function') env.mountHero();
  if(typeof env.mountHomePager==='function') env.mountHomePager();
  if(typeof env.mountBrainLive==='function') env.mountBrainLive();
  if(typeof env.mountPhysio==='function') env.mountPhysio();
  if(typeof env.mountLab==='function') env.mountLab();
  if(typeof env.mountPractice==='function') env.mountPractice();
  if(typeof env.mountInk==='function') env.mountInk();
  if(typeof env.mockMount==='function') env.mockMount();
  if(typeof env.mountChapterBars==='function') env.mountChapterBars();
  if(typeof env.mountRefPager==='function') env.mountRefPager();
  env.mountScrollReveal();
  if(typeof env.applyFocus==='function') env.applyFocus();
  if(typeof env.buildAI==='function' && document.getElementById('shell').classList.contains('ai-open')) env.buildAI();
  document.querySelectorAll('[inert]').forEach(el=>env.setInert(el,true));
  requestAnimationFrame(()=>{
    const pf=document.querySelector('.prog-fill');
    if(pf)pf.style.transition='width .4s cubic-bezier(.16,1,.3,1)';
  });
  /* A quiz and a mock block say what is new in a redraw (the verdict, the right option) and the style sheet lets only that arrive. */
  if(again&&S.screen!=='quiz'&&S.screen!=='mock') env.settleEntrances(app);
}

/* The reading settings, applied to the screen as it now stands: the page's applyDisplaySettings(), as it stood. The
   measurements are taken here, where the call is made, and nothing waits: inside render()'s view transition this runs
   in renderNow's callback, on the new screen. */
function display(env){
  const document=env.doc(),getComputedStyle=el=>env.getComputedStyle(el);
  const v=env.displaySettings(),h=document.documentElement;
  h.dataset.readingWidth=v.width;
  const app=document.getElementById('app'),card=document.querySelector('.q-card');
  const size=card?parseFloat(getComputedStyle(card).fontSize):16;
  if(app){app.classList.toggle('reading-wide-layout',v.layout==='split'&&!!document.querySelector('.reveal-card'));app.classList.toggle('reading-split',v.layout==='split'&&!!document.querySelector('.reveal-card')&&app.clientWidth-parseFloat(getComputedStyle(app).paddingLeft)-parseFloat(getComputedStyle(app).paddingRight)>=size*56+24);}
  /* A figure question, where two columns of 28em each fit: the figure on the left, the stem and the options beside it, so
     the question is read with the figure in view (D3). Measured as the split above is, so it follows the text size, the
     reading width, Split View and Apex's panel; not while the explanation stands beside the question, three columns. */
  if(app)app.classList.toggle('fig-split',!!app.querySelector('.reading-figs')&&!app.classList.contains('reading-split')
    &&app.clientWidth-parseFloat(getComputedStyle(app).paddingLeft)-parseFloat(getComputedStyle(app).paddingRight)>=size*56+24);
  env.syncRailShown();
}

root.Page = { toast, top, applyTheme, render, renderNow, display, TOAST_MS };
})(typeof window !== 'undefined' ? window : this);
