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
  if(root.Guest) root.Guest.hold(S,document);   // a screen a guest does not have becomes theirs (src/app/guest.js)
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

function focusFirst(els){
  const el=Array.from(els).find(x=>!x.closest('[inert]'));
  if(!el) return;
  if(!el.hasAttribute('tabindex')) el.setAttribute('tabindex','-1');
  el.focus({preventScroll:true});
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
  const again=view===env.lastView, moved=!!env.lastView&&env.lastView.split(':')[0]!==S.screen; env.lastView=view;
  /* The bar is painted into its own fixed header rather than into the screen:
     inside #app it could never be wider than the reading column. */
  const bar=document.getElementById('navbar');
  /* on-home is set before the bar is drawn: gnavSync measures the bar's room, and Home's rules for it (a wider padding,
     the italic subtitle) still applied when leaving Home, so an inner screen kept a capsule judged by Home's bar. */
  document.body.classList.toggle('on-home',S.screen==='home');
  document.body.classList.toggle('on-report',S.screen==='results'||S.screen==='mockreport');
  if(moved) document.body.classList.remove('fab-aside');
  document.body.classList.toggle('on-echo',S.screen==='echo');   /* the Apex button is a circle there (echo.css) */
  if(bar){ bar.innerHTML=env.buildNav(); env.gnavSync(); }
  /* Which screen is up, readable from CSS. The home screen is cards and wants
     the whole iPad; every other screen is prose and keeps its measure. */
  app.dataset.screen=S.screen;
  /* And the day it was drawn for: an iPad keeps the app overnight, and what a screen says of today is then yesterday's
     (Shared.newDay, src/app/shared.js, asks when the app is seen again). */
  app.dataset.day=env.todayISO();
  app.innerHTML=env.withScreenTitle(env.buildScreen());
  if(env.offlineJob.counted||env.offlineJob.busy) env.offlinePaint();
  app.classList.toggle('again',again);
  env.display();
  /* The Apex button is outside #app; on Home it shares the foot of the screen with the pages' tab bar (home.css); on-home
     is set above, before the bar. */
  env.syncApexBrain();
  document.body.classList.toggle('rating-active',
    S.screen==='quiz'&&S.answered&&S.mode==='due');
  const zone=app.querySelector('.fig-zone');
  if(zone&&q){
    if(reuse){ zone.replaceWith(env.figCache.node); }   // keeps ink canvases alive
    else { zone.innerHTML=env.buildFigures(q); env.figCache={id:q.id,node:zone}; }
  } else if(!q){ env.figCache={id:null,node:null}; }
  /* The commentary's figures, under it once the question is answered (src/app/quiz.js): kept beside the question's own, for
     the same reason. */
  const late=app.querySelector('.fig-after');
  if(late&&q){
    if(reuse&&env.figCache.after) late.replaceWith(env.figCache.after);
    else { late.innerHTML=env.buildFigures(q,true); env.figCache.after=late; }
  }
  env.attachEvents();
  if(typeof env.mountHero==='function') env.mountHero();
  if(typeof env.mountHomePager==='function') env.mountHomePager();
  if(typeof env.mountBrainLive==='function') env.mountBrainLive();
  if(typeof env.mountPhysio==='function') env.mountPhysio();
  if(typeof env.mountLab==='function') env.mountLab();
  if(typeof env.mountPractice==='function') env.mountPractice();
  if(typeof env.mountEcho==='function') env.mountEcho();
  if(S.screen==='book') env.mountBook();   // its module may not be here yet on another screen (loadBook)
  if(typeof env.mountInk==='function') env.mountInk();
  if(typeof env.mockMount==='function') env.mockMount();
  if(typeof env.mountChapterBars==='function') env.mountChapterBars();
  if(typeof env.mountRefPager==='function') env.mountRefPager();
  env.mountScrollReveal();
  if(typeof env.applyFocus==='function') env.applyFocus();
  if(typeof env.buildAI==='function' && document.getElementById('shell').classList.contains('ai-open')) env.buildAI();
  document.querySelectorAll('[inert]').forEach(el=>env.setInert(el,true));
  /* The control that opened this screen went with the last one, and focus with it: a screen reader was left on nothing,
     told nothing. The question or the heading takes it, unless something still has it. A caller that focuses a control
     of its own does so after this. */
  if(moved&&document.activeElement===document.body)
    focusFirst(document.querySelectorAll(S.screen==='quiz'||S.screen==='mock'?'#app .q-card':'#app h1'));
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

/* Moved from the page in E1, part 7g, each body as it stood (undoing the renames gives back the shell's text exactly).
   Each reads the browser's own names (document, window, localStorage, the timers) as the page did, and the page's names
   through its env, an arrow or getter for each:
     readSize, applyReadSize, setReadSize, readWidth, applyReadWidth, setReadWidth, displaySettings, scheduleDisplay
                                    the text size, the reading width and the display settings, over READING_ENV
     readingAnchor, clearTune       where the reader is, held across a change of size; brightness and contrast cleared
     applyFocus, toggleFocusMode, notifyThemeRenderers, themeSystemChanged, watchSystemTheme, setTheme, chInk
                                    focus mode, the theme and the system's, and a chapter's ink, over THEME_ENV
     autoPair(Themes), setAutoPair(key, Themes, env)
                                    Auto's pair, kept on the device (D4), and choosing one, which chooses Auto
     glassSync                      the glass card's colour, from the theme's own --card, over GLASS_ENV
     inert, keysSeen, dismissSplash a part of the page made inert, the keyboard hints offered, the splash taken down
   scheduleDisplay keeps whether a frame is already asked for; nothing else here keeps state. */
let displayRaf=0;
function readSize(env){
  try{ const v=Number(localStorage.getItem(env.READ_KEY())); return Number.isInteger(v)&&v>=0&&v<env.READ_SIZES().length?v:0; }
  catch(_){ return 0; }
}

function applyReadSize(env){
  const n=env.readSize(), h=document.documentElement;
  if(n) h.setAttribute('data-read',String(n)); else h.removeAttribute('data-read');
}

function setReadSize(n,env){
  if(!(Number.isInteger(n)&&n>=0&&n<env.READ_SIZES().length)) return;
  const restore=env.readingAnchor();
  try{ if(n) localStorage.setItem(env.READ_KEY(),String(n)); else localStorage.removeItem(env.READ_KEY()); }catch(_){}
  env.applyReadSize(); env.applyDisplaySettings();restore();
  /* What is shown is what was kept: storage that refused the write leaves the size, and the menu, as they were. */
  const kept=env.readSize();
  /* Painted in place: a render would close the menu the fellow is choosing in, and the question would move under them. */
  document.querySelectorAll('.read-opt').forEach(b=>{ const on=+b.dataset.read===kept; b.classList.toggle('on',on); b.setAttribute('aria-checked',on?'true':'false');b.tabIndex=on?0:-1; });
  const live=document.getElementById('srLive');
  if(live){ live.textContent=''; live.textContent='Text size: '+env.READ_SIZES()[kept]+'.'; }
}

function readWidth(env){
  try{ const r=localStorage.getItem(env.WIDTH_KEY()); if(r===null||r.trim()==='') return env.WIDTH_DEFAULT();
    const v=Number(r); return Number.isInteger(v)&&v>=0&&v<env.READ_WIDTHS().length?v:env.WIDTH_DEFAULT(); }
  catch(_){ return env.WIDTH_DEFAULT(); }
}

function applyReadWidth(env){ document.documentElement.setAttribute('data-width',String(env.readWidth())); }

function setReadWidth(n,env){
  if(!(Number.isInteger(n)&&n>=0&&n<env.READ_WIDTHS().length)) return;
  const restore=env.readingAnchor();
  try{ if(n===env.WIDTH_DEFAULT()) localStorage.removeItem(env.WIDTH_KEY()); else localStorage.setItem(env.WIDTH_KEY(),String(n)); }catch(_){}
  env.applyReadWidth();env.applyDisplaySettings();restore();
  const kept=env.readWidth();
  document.querySelectorAll('.width-opt').forEach(b=>{ const on=+b.dataset.width===kept; b.classList.toggle('on',on); b.setAttribute('aria-checked',on?'true':'false');b.tabIndex=on?0:-1; });
  const live=document.getElementById('srLive');
  if(live){ live.textContent=''; live.textContent='Reading width: '+env.READ_WIDTHS()[kept]+'.'; }
}

function clearTune(){
  try{
    localStorage.removeItem('systole.tune');
    const legacy=JSON.parse(localStorage.getItem('systole.display')||'{}');
    if(legacy&&typeof legacy==='object'&&'brightness' in legacy){delete legacy.brightness;localStorage.setItem('systole.display',JSON.stringify(legacy));}
  }catch(_){}
  document.documentElement.style.removeProperty('filter');
}

function readingAnchor(){
  const candidates=[...document.querySelectorAll('.q-card,.opt,.exp-text p,.exp-text,.msg,.pearl-step')];
  const el=candidates.find(x=>{const r=x.getBoundingClientRect();return r.bottom>80&&r.top<innerHeight;});
  if(!el)return ()=>{};
  const top=el.getBoundingClientRect().top;
  let parent=el.parentElement;
  while(parent&&parent!==document.body){if(/auto|scroll/.test(getComputedStyle(parent).overflowY)&&parent.scrollHeight>parent.clientHeight)break;parent=parent.parentElement;}
  return ()=>{if(!el.isConnected)return;const delta=el.getBoundingClientRect().top-top;if(parent&&parent!==document.body)parent.scrollTop+=delta;else window.scrollBy(0,delta);};
}

function displaySettings(env){
  let v={};try{v=JSON.parse(localStorage.getItem(env.DISPLAY_KEY())||'{}')||{};}catch(_){}
  return {layout:v.layout==='split'?'split':'focused',width:['narrow','standard','wide','full'][env.readWidth()],
    pencil:v.pencil==='on'?'on':'off'};
}

function scheduleDisplay(env){ if(!displayRaf) displayRaf=requestAnimationFrame(()=>{ displayRaf=0; env.applyDisplaySettings(); }); }

function applyFocus(env){
  const h=document.documentElement;
  if(env.S().focusMode && env.S().screen==='quiz') h.setAttribute('data-focus','1');
  else h.removeAttribute('data-focus');
}

function toggleFocusMode(env){
  env.S().focusMode=!env.S().focusMode; env.save(); env.render();
}

function notifyThemeRenderers(env){
  const d=env.themeIsDark();
  if(env.heroHeart3d()) env.heroHeart3d().setDark(d);
  if(env.twelve()) env.twelve().setDark(d);
  if(env.physio()) env.physio().setDark(d);
}

function themeSystemChanged(env){
  if(!env.themeFollowsSystem()) return;
  env.preview=null;
  env.applyTheme();
  try{ env.render(); }catch(_){}
  env.notifyThemeRenderers();
}

/* A paired fixed theme switches to its partner. For Auto and unpaired themes the opposite
   appearance is temporary. Only the preference in S is saved, so reload restores it. */
function toggleLightDark(T,env){
  const choice=T.def(env.S().theme), dark=env.themeIsDark();
  const fixed=T.PAIRS.find(p=>p[2]===choice.id||p[3]===choice.id);
  const pair=fixed||T.pairOf(autoPair(T));
  const target=pair[dark?2:3];
  const focused=document.activeElement?.dataset?.action==='toggleLightDark';
  let message;
  if(fixed){
    setTheme(target,env);
    message=T.byId[target].name+' selected';
  } else {
    env.preview=env.preview?null:T.byId[target];
    env.applyTheme(); env.render(); env.notifyThemeRenderers();
    message=env.preview?env.preview.name+' preview. Switch back or reload to restore '+choice.name+'.':choice.name+' restored';
    toast(message,document,window);
  }
  const live=document.getElementById('srLive');
  if(live) live.textContent=message;
  if(focused) document.querySelector('#navbar [data-action="toggleLightDark"]')?.focus({preventScroll:true});
}

function watchSystemTheme(env){
  if(!window.matchMedia) return null;
  const mq=window.matchMedia('(prefers-color-scheme: dark)');
  if(!mq) return null;
  /* addEventListener on a MediaQueryList landed in Safari 14; addListener is
     the deprecated spelling that works before it. Trying both costs a line. */
  if(mq.addEventListener) mq.addEventListener('change',env.themeSystemChanged);
  else if(mq.addListener) mq.addListener(env.themeSystemChanged);
  return mq;
}

function setTheme(id,env){
  env.preview=null;
  env.S().theme=id; env.applyTheme(); env.save();
  /* The page under Settings is redrawn too: its chapter inks and the Home theme button were drawn for the old theme. */
  if(document.getElementById('generalSettings')) env.refreshSettingsThemes();
  env.render();
  env.notifyThemeRenderers();
}

/* Auto's pair (docs/DESIGN-PLAN.md, D4): the key on the device, Systole's when there is none or storage refuses. Choosing
   one keeps it and chooses Auto, by setTheme(), so the page is drawn, saved and told as for any theme. */
function autoPair(T){ try{ return T.pairOf(localStorage.getItem(T.PAIR_KEY))[0]; }catch(_){ return 'systole'; } }
function setAutoPair(key,T,env){ try{ localStorage.setItem(T.PAIR_KEY,T.pairOf(key)[0]); }catch(_){} setTheme('auto',env); }

function glassSync(env){
  var h = document.documentElement;
  var c = getComputedStyle(h).getPropertyValue('--card').trim(), r, g, b, m;
  if((m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c))){
    var x = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
    r = parseInt(x.slice(0, 2), 16); g = parseInt(x.slice(2, 4), 16); b = parseInt(x.slice(4, 6), 16);
  } else if((m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(c))){
    r = +m[1]; g = +m[2]; b = +m[3];
  }
  if(r === undefined){ h.style.removeProperty('--card-glass'); return; }
  h.style.setProperty('--card-glass', 'rgba(' + r + ',' + g + ',' + b + ',' + env.GLASS_ALPHA() + ')');
}

function inert(el,on){
  if(!el)return;
  const d=typeof HTMLElement!=='undefined'&&Object.getOwnPropertyDescriptor(HTMLElement.prototype,'inert');
  if(on){
    el.inert=true;el.setAttribute('inert','');
    if(!d||typeof d.set!=='function'){
      el.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex],[contenteditable]:not([contenteditable="false"])').forEach(n=>{
        if(!n.hasAttribute('data-inert-tab'))n.setAttribute('data-inert-tab',n.hasAttribute('tabindex')?n.getAttribute('tabindex'):'none');
        n.setAttribute('tabindex','-1');
      });
    }
  }else{
    el.inert=false;el.removeAttribute('inert');
    el.querySelectorAll('[data-inert-tab]').forEach(n=>{
      if(n.closest('[inert]'))return;
      const was=n.getAttribute('data-inert-tab');n.removeAttribute('data-inert-tab');
      if(was==='none')n.removeAttribute('tabindex');else n.setAttribute('tabindex',was);
    });
  }
}

function keysSeen(ev){
  const h=document.documentElement;
  if(h.hasAttribute('data-keys')||!ev.isTrusted||ev.metaKey||ev.ctrlKey||ev.altKey) return;
  if(/^(Shift|Meta|Control|Alt|AltGraph|CapsLock|Unidentified|Process|Dead)$/.test(ev.key)) return;
  const t=ev.target; if(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName||''))) return;
  h.setAttribute('data-keys','1');
  try{localStorage.setItem('systole.keys','1');}catch(_){}
}

function chInk(hex,env){
  const token=/^var\((--chapter-[a-z-]+)\)$/.exec(hex||'');
  const color=token ? getComputedStyle(document.documentElement).getPropertyValue(token[1]).trim() : hex;
  const m=/^#([0-9a-f]{6})$/i.exec(color||''); if(!m) return 'var(--teal-ink)';
  const to=env.themeIsDark()?[255,255,255]:[15,23,42], n=parseInt(m[1],16), c=[n>>16&255,n>>8&255,n&255];
  return '#'+c.map((v,k)=>Math.round(v+(to[k]-v)*0.45).toString(16).padStart(2,'0')).join('');
}

function dismissSplash(){
  const sp=document.getElementById('splash');
  if(!sp) return;
  requestAnimationFrame(()=>{
    sp.classList.add('gone');
    setTimeout(()=>{ if(sp.parentNode) sp.remove(); },520);
  });
}

/* Moved from the page in E1, part 7j, each body as it stood (undoing the renames gives back the shell's text exactly, but for
   crash's local const e=env.e): crash(err, env) the screen drawn when a screen fails, with its own Reload; settle(root) a
   redrawn screen's entrances put at their end; mountScrollReveal() the cards below the fold revealed once each; buildScreen(env)
   the screen S says, from its builder; mountChapterBars() the chapter bars given their width two frames on; attachEvents(env)
   the figure cards' and options' taps. DRAW_ENV hands S, the page's escaper and an arrow into each builder and handler. Which
   cards the reveal is watching is this module's. */
let surfaceRevealObserver=null;
function crash(err,env){
  const e=env.e;
  try{ console.error('Systole: a screen failed to render —', err); }catch(_){}
  try{
    const app=document.getElementById('app');
    if(!app) return;
    const msg=err&&err.message?err.message:String(err);
    const stack=err&&err.stack?err.stack:'';
    app.innerHTML=
      '<div style="max-width:26rem;margin:18vh auto 0;padding:0 1.5rem;text-align:center;'+
      'font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',sans-serif;">'+
      '<div style="font-size:2.25rem;margin-bottom:.6rem;">\u26A0\uFE0F</div>'+
      '<h2 style="margin:0 0 .4rem;font-size:1.1rem;">Something went wrong</h2>'+
      '<p style="opacity:.7;margin:0 0 1.1rem;font-size:.9rem;line-height:1.4;">'+
      'This screen could not draw itself. Nothing already answered or saved is lost — '+
      'reloading should bring it back.</p>'+
      '<button id="crashReload" type="button" style="padding:.55rem 1.3rem;border:none;'+
      'border-radius:.6rem;background:var(--reload-action-bg);color:var(--ink-on-dark);font-size:.9rem;font-weight:600;'+
      'cursor:pointer;">Reload</button>'+
      '<details style="margin-top:1.1rem;text-align:left;opacity:.55;font-size:.72rem;">'+
      '<summary style="cursor:pointer;">Details</summary>'+
      '<pre style="white-space:pre-wrap;word-break:break-word;margin:.5rem 0 0;">'+e(msg)+'\n'+e(stack)+'</pre>'+
      '</details></div>';
    /* Its own listener, not an action: this screen is drawn when something has already failed, perhaps before the
       page's one listener was installed. A listener added by script is no inline handler (docs/ROADMAP.md, E2). */
    app.querySelector('#crashReload').addEventListener('click',()=>location.reload());
  }catch(_){
    /* A link to this page itself: following it loads the page again, with no script in the markup. */
    try{ document.body.innerHTML='<p style="padding:2rem;font-family:sans-serif;">Something went wrong. <a href="">Reload</a></p>'; }catch(__){}
  }
}

function settle(root){
  try{
    if(!document.getAnimations) return;
    for(let pass=0;pass<4;pass++){
      const ending=document.getAnimations().filter(a=>{
        const fx=a.effect, t=fx&&fx.target;
        return a.playState==='running'&&t&&root.contains(t)&&fx.getComputedTiming().iterations!==Infinity;
      });
      if(!ending.length) break;
      for(const a of ending){ try{ a.finish(); }catch(_){} }
    }
  }catch(_){}   // a screen that has been drawn is drawn: an engine that cannot list its animations does not take the draw down with it
}

function mountScrollReveal(){
  if(surfaceRevealObserver){surfaceRevealObserver.disconnect();surfaceRevealObserver=null;}
  if(!window.IntersectionObserver||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const app=document.getElementById('app');
  const scrolls=/auto|scroll/.test(getComputedStyle(app).overflowY);
  const root=scrolls?app:null;
  const bottom=root?root.getBoundingClientRect().bottom:window.innerHeight;
  const cards=Array.from(app.querySelectorAll('.ch-tile,.feed-card,.ref-card,.door'))
    .filter(el=>el.getBoundingClientRect().top>=bottom);
  if(!cards.length)return;
  surfaceRevealObserver=new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting){
      entry.target.classList.add('is-visible');surfaceRevealObserver?.unobserve(entry.target);
    }
  },{root,threshold:0.08});
  for(const card of cards){
    card.classList.add('scroll-reveal');surfaceRevealObserver.observe(card);
    card.addEventListener('focusin',()=>card.classList.add('is-visible'),{once:true});
  }
}

function buildScreen(env){
  const G=root.Guest;
  return G&&G.on?G.trim(env.S().screen==='guest'?env.buildGuest():screenOf(env)):screenOf(env);
}
function screenOf(env){
  return env.S().screen==='home'?env.buildHome():env.S().screen==='quiz'?env.buildQuiz()
    :env.S().screen==='results'?env.buildResults():env.S().screen==='refs'?env.buildRefs()
    :env.S().screen==='notesearch'?env.buildNoteSearch():env.S().screen==='book'?env.buildBook()
    :env.S().screen==='echo'?env.buildEchoScreen()
    :env.S().screen==='memory'?env.buildMemory():env.S().screen==='study'?env.buildStudy()
    :env.S().screen==='search'?env.buildSearch()
    :env.S().screen==='annotations'?env.buildAnnotations()
    :env.S().screen==='mock'?env.buildMock():env.S().screen==='mockreport'?env.buildMockReport()
    :env.S().screen==='stats'?env.buildStats():env.S().screen==='lab'?env.buildLab()
    :env.S().screen==='practice'?env.buildPractice():env.S().screen==='sessions'?env.buildSessions():'';
}

function mountChapterBars(){
  const bars=document.querySelectorAll('.ct-bar i[data-w]');
  if(!bars.length)return;
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    bars.forEach(b=>{ b.style.width=(b.dataset.w||'0')+'%'; });
  }));
}

function attachEvents(env){
  document.querySelectorAll('[data-fig]').forEach(fc=>{
    if(fc.__bound)return; fc.__bound=true;
    fc.addEventListener('click',()=>env.toggleZoom(parseInt(fc.dataset.fig,10)));
  });
  document.querySelectorAll('[data-idx]').forEach(b=>{
    b.addEventListener('click',()=>{if(!env.S().answered)env.selectOpt(parseInt(b.dataset.idx,10));});
  });
}

/* Moved from the page in E1, part 7m, each as it stood (undoing the renames gives back the shell's text exactly). */
function focusEl(sel){
  const el=document.querySelector(sel);
  if(el){ try{ el.focus({preventScroll:true}); }catch(_){ el.focus(); } }
}

/* The Apex button floats over the end of a list, where its numbers are (design review, December 2026). Scrolled down it steps
   aside, and a scroll up, or the top, brings it back; so does the keyboard reaching it (gnav.css). Not where a question is
   read, where it says the place, nor on Home's first page and the instruments, which do not run under it; and Results and the mock
   report do without it (body.on-report, below), since their numbers start at the top and Results has its own way to Apex. One listener, capturing, since #app scrolls an iPad held upright and .home-page its own page. */
const LISTS=['stats','study','search','refs','notesearch','annotations','memory','sessions','book'];
function fabAside(doc,env){
  let last=0,on=null,was='';
  doc.addEventListener('scroll',ev=>{
    const t=ev.target===doc?doc.scrollingElement:ev.target, S=env.S();
    if(!t) return;
    const list=t.id==='homePage1'||t.id==='homePage2'||((t===doc.scrollingElement||t.id==='app')&&LISTS.includes(S.screen));
    if(!list){ if(t.id==='homePager') doc.body.classList.remove('fab-aside'); return; }
    const y=t.scrollTop; if(t!==on||was!==S.screen){ on=t; was=S.screen; last=0; }   // a new screen starts from its top
    if(y<8||y<last-6) doc.body.classList.remove('fab-aside');
    else if(y>last+6) doc.body.classList.add('fab-aside');
    else return;
    last=y;
  },{capture:true,passive:true});
}

function goHome(env){if(typeof env.closePeek==='function')env.closePeek();
  Object.assign(env.S(),{screen:'home',selected:null,answered:false,zoomed:-1});env.render();env.toTop();}

root.Page = { focusEl, fabAside, goHome, toast, top, applyTheme, render, renderNow, display, TOAST_MS,
  readSize, applyReadSize, setReadSize, readWidth, applyReadWidth, setReadWidth, clearTune, readingAnchor, displaySettings, scheduleDisplay, applyFocus, toggleFocusMode, notifyThemeRenderers, themeSystemChanged, watchSystemTheme, setTheme, toggleLightDark, autoPair, setAutoPair, glassSync, inert, keysSeen, chInk, dismissSplash, crash, settle, mountScrollReveal, buildScreen, mountChapterBars, attachEvents };
})(typeof window !== 'undefined' ? window : this);
