/* ═════════════════════════════════════════════
   accessgate.js — telling a reply from the sign-in page an expired session gets instead (docs/ROADMAP.md, E1).

     lapsed(r)        an HTML reply where data was asked for: Access's sign-in page, so the session has lapsed
     probeLapsed(r)   the reply to the page's ?signin probe says the session has lapsed: a redirect, kept opaque or
                      not, or the sign-in page itself
     isImage(res)     a reply that is a figure: ok, and an image by its content type
     check(r, msg)    throws Error(msg) when lapsed(r), and returns nothing otherwise: what the Claude adapter is handed to
                      stop at the sign-in page before it reads a body

   r and res are fetch Responses, or what caches.match() resolves to (undefined when nothing is cached); all that is
   read of them is ok, status, type and the content-type header.

   They were app/systole.html's apexSessionLapsed(), offlineIsImage(), the test inside signinLapsed() and
   checkClaudeSession(), moved unchanged; the page keeps its names, and hands check() its APEX_LAPSED. tests/verify-accessgate-pure.js holds them over replies of its own, and
   verify-pwa a gated reply in a browser.

   Pure: no DOM, no network, no storage, but for the sign-in bar below (E1 part 7q). ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

/* Cloudflare Access answers a lapsed session with 200 OK and a sign-in page.
   Checked before anything reads the body, because apiError() parses it as JSON
   and would report the login page as an empty error. */
function lapsed(r){
  if(!r) return false;
  const ct=(r.headers&&r.headers.get('content-type')||'').toLowerCase();
  return ct.indexOf('text/html')===0;
}
/* The probe is sent with redirect:'manual', so a lapsed session is an opaque
   redirect rather than the sign-in page followed to its end; a plain 3xx, or
   the page itself, says the same. */
function probeLapsed(r){
  return r.type==='opaqueredirect'||(r.status>=300&&r.status<400)||lapsed(r);
}
/* IS THIS ACTUALLY A FIGURE? Behind an authenticating proxy — Cloudflare
   Access, an SSO gateway, a captive portal on hospital wifi — an expired
   session does not answer with an error. It answers 200 OK with a login page.
   r.ok is true, the fetch resolves, and without this check the downloader
   would count four hundred sign-in forms as four hundred figures and cache
   every one of them, leaving the fellow with a bank of broken images and a
   progress bar that said everything was fine.

   The content type is the whole test: a figure is an image and a login page is
   not, whatever the status code says. */
function isImage(res){
  if(!res||!res.ok) return false;
  const ct=(res.headers.get('content-type')||'').toLowerCase();
  return ct.indexOf('image/')===0;
}

/* The adapter calls this on every reply it is about to read. */
function check(r,msg){ if(lapsed(r)) throw new Error(msg); }

/* A LAPSED SIGN-IN, SAID AND RENEWED: moved from the page in E1, part 7q, as they stood, with when it was last asked, which
   nothing else reads. Unlike the tests above these touch the browser, and say so here.
     signinLapsed(env)   online, over http(s), and at most once in thirty seconds: a probe that the service worker never
                         answers, which resolves true and shows the bar when the session has lapsed, and false otherwise
                         (also when the probe could not be made); the bar is shown through env.showSigninBar, the page's name
     showBar()           the bar that says so, once, with the button that opens the app at ?signin (the page's showSigninBar) */
let signinAsked=0;
function signinLapsed(env){
  if(location.protocol!=='https:'&&location.protocol!=='http:') return Promise.resolve(false);
  if(navigator.onLine===false||Date.now()-signinAsked<30000) return Promise.resolve(false);
  signinAsked=Date.now();
  return fetch('manifest.webmanifest?signin=probe',{cache:'no-store',redirect:'manual',credentials:'same-origin'})
    .then(r=>{ const lapsed=probeLapsed(r);
      if(lapsed) env.showSigninBar(); return lapsed; },()=>false);
}
function showBar(){
  if(document.getElementById('signinBar')) return;
  /* Styled in place, as toast() is: a stylesheet rule would weigh on the shell's budget for a bar most launches never show. */
  const bar=document.createElement('div'); bar.id='signinBar'; bar.setAttribute('role','alert');
  bar.style.cssText='position:fixed;left:calc(12px + max(var(--sal,0px),env(safe-area-inset-left,0px)));right:calc(12px + max(var(--sar,0px),env(safe-area-inset-right,0px)));top:calc(12px + max(var(--sat,0px),env(safe-area-inset-top,0px)));z-index:400;padding:12px 16px;border-radius:14px;background:var(--recovery-bg);color:var(--ink-on-dark)';
  bar.innerHTML='Your sign-in has expired, so figures cannot load. <button type="button" class="signin-go" style="min-height:44px">Sign in again</button>';
  bar.querySelector('button').onclick=()=>{ location.href=location.pathname+'?signin='+Date.now(); };
  document.body.appendChild(bar);
}

root.AccessGate = { lapsed, probeLapsed, isImage, check, signinLapsed, showBar };

})(typeof window !== 'undefined' ? window : this);
