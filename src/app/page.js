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

   What it does not hold: render(), save() and saveJSON() wait for the page's state (E1, part 6); applyDisplaySettings()
   moves later, alone, because it measures the page inside the view transition.

   Pure but for what it is handed: no globals, no storage, no state of its own. ES2015; Safari 13.4 is the floor (README).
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

root.Page = { toast, top, applyTheme, TOAST_MS };
})(typeof window !== 'undefined' ? window : this);
