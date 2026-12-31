/* ═════════════════════════════════════════════
   gnav.js — the glass capsule in the header that moves between Home, Brain, Labs and Chapters.

   docs/UI-REVAMP.md, C. Brain and Labs are pages of Home's pager and the study screens are reached from Labs' doors, so
   until this the only way across was a lone Home button on each page. The capsule sits in the header band, between the
   brand and the header's buttons: it costs no height and covers nothing (a capsule floating under the header would cover
   each page's heading, and no fit test would see it, because a fixed element never changes a page's scroll height).

     ITEMS                  the four destinations, in order: [{ key, label }]
     gnavActive(screen, page)    which item is lit for a screen and a Home pager page, or null
     gnavShown(screen, page, focus)    whether the capsule is drawn there at all
     gnavHtml(screen, page, kit)       its markup (kit: { icon }), drawn whether shown or not, so a move along Home's pager,
                                       which redraws nothing, can show or hide it (the page's gnavSync does)

   WHERE IT SHOWS. Not on Home's first page: that page is the calm one, with nothing added to it (docs/ROADMAP.md: no new
   element on Home). Not on a guest's (src/app/guest.js), nor on the screens where a question is read or a block sat (quiz, results, mock, mockreport), nor in
   focus mode, where the header itself is gone. Everywhere else: Brain and Labs, and every screen a Labs door or the header
   opens. A phone has no room for it in the header (measured: 0-73 px free at 390 px wide), so the stylesheet hides it below
   700 px; that is the stylesheet's business, not this module's.

   WHICH ITEM IS LIT. Home's pages light Brain or Labs. The screens reached from the Labs page (its labs and its study
   tools) light Labs, and Chapters lights its own (the design review of December 2026: nothing lit there, and it is the
   screen a day's review starts from). The two searches light nothing: search is the header's own button.

   THE BACK BUTTONS IT TAKES OVER (T3.6). While the capsule is up, Brain's and Labs' own Home button is set aside by
   app/css/gnav.css, under body.has-gnav, which the page's gnavSync sets only when the capsule is drawn and fits; so a phone,
   focus mode and a header with no room keep it. The screens a Labs tile opens keep their way back beside their heading,
   capsule or none (the owner's choice, December 2026), and the lit item goes back to its section's root, as a tab bar's
   selected tab does. tests/verify-gnav-pure.js holds the list to the buttons in the source.

   The buttons name one action, gnavGo, with the destination as data; the page's ACTIONS table holds what it does. No
   role="tab" and no .home-tabs: the owner's "no tab bar" stands for Home (verify-homepager), and this is a labelled group
   of buttons, the current one marked with aria-current, not a tab list. It is a group, not a nav of its own, because the
   header it sits in is already the page's nav landmark.
   tests/verify-gnav-pure.js holds what follows.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const ITEMS = [
  { key: 'home', label: 'Home' },
  { key: 'brain', label: 'Brain' },
  { key: 'labs', label: 'Labs' },
  { key: 'chapters', label: 'Chapters' },
];
const LABS = ['lab', 'echo', 'practice', 'sessions', 'refs', 'memory', 'annotations'];
const READING = ['guest', 'quiz', 'results', 'mock', 'mockreport'];

function gnavActive(screen, page){
  if (screen === 'home') return page === 1 ? 'brain' : page === 2 ? 'labs' : null;
  if (screen === 'stats') return 'brain';
  if (screen === 'study') return 'chapters';
  if (LABS.includes(screen)) return 'labs';
  return null;
}
function gnavShown(screen, page, focus){
  if (focus) return false;
  if (READING.includes(screen)) return false;
  if (screen === 'home') return page === 1 || page === 2;
  return true;
}
function gnavHtml(screen, page, kit){
  const { icon } = kit;
  /* Each icon named where it is drawn, so tests/verify-icons-pure.js can read every name against the sprite. */
  const glyph = { home: icon('home', 'icon-sm'), brain: icon('brain', 'icon-sm'), labs: icon('activity', 'icon-sm'), chapters: icon('book', 'icon-sm') };
  const on = gnavActive(screen, page);
  return `<div class="gnav" id="gnav" role="group" aria-label="Sections"${gnavShown(screen, page, false) ? '' : ' hidden'}>`
    + `<span class="gnav-ind" aria-hidden="true"></span>`
    + ITEMS.map(it => `<button class="gnav-it" type="button" data-action="gnavGo" data-go="${it.key}" aria-label="${it.label}"`
      + `${it.key === on ? ' aria-current="page"' : ''}>${glyph[it.key]}<span>${it.label}</span></button>`).join('')
    + `</div>`;
}

/* Moved from the page in E1, part 7j, each body as it stood (undoing the renames gives back the shell's text exactly, but for
   buildNav's local const icon=env.icon): buildNav(env) the header with the capsule between the brand and the buttons;
   gnavSync(env) the capsule shown, lit and slid to where it belongs; gnavGo(k, env) a capsule item pressed. GNAV_ENV hands S,
   the bank's count, icon, homePage by getter and setter, and an arrow into each page name called. Where the lit capsule last
   stood is this module's. */
let gnavLast=null;
function gnavSync(env){
  const nav=document.getElementById('gnav'); if(!nav) return;
  const page=typeof env.homePage==='number'?env.homePage:0;
  const want=GNav.gnavShown(env.S().screen,page,!!env.S().focusMode)&&!(window.matchMedia&&matchMedia('(max-width:699px)').matches);
  document.body.classList.toggle('has-gnav',want);
  nav.hidden=!want;
  const on=GNav.gnavActive(env.S().screen,page);
  nav.querySelectorAll('.gnav-it').forEach(b=>{ if(b.dataset.go===on) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current'); });
  if(!want){ gnavLast=null; return; }
  const bar=nav.parentNode, brand=bar.querySelector('.nav-brand'), right=bar.querySelector('.nav-right');
  const cs=getComputedStyle(bar), room=bar.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight)
    -(brand?brand.offsetWidth:0)-(right?right.offsetWidth:0)-32;
  /* With less room the icons go first and the words stay; with less still, the icons alone. */
  nav.classList.remove('compact','words');
  if(nav.offsetWidth>room) nav.classList.add('words');
  if(nav.offsetWidth>room){ nav.classList.remove('words'); nav.classList.add('compact'); }
  if(nav.offsetWidth>room){ nav.hidden=true; document.body.classList.remove('has-gnav'); gnavLast=null; return; }
  const ind=nav.querySelector('.gnav-ind'), btn=nav.querySelector('.gnav-it[aria-current="page"]');
  if(!btn){ ind.classList.remove('on'); gnavLast=null; return; }
  const to={x:btn.offsetLeft,w:btn.offsetWidth};
  /* buildNav draws a fresh indicator on every render, at width 0 and unlit, so it is placed with its transition off: lit
     where it last stood when it is to slide (motion allowed, and the lit item moved), else straight where it belongs. Set
     with the transition on, a fresh one grew in from the capsule's left edge on every render, the lit item unmoved. */
  const slide=!!gnavLast&&env.homeMotionOK()&&(gnavLast.x!==to.x||gnavLast.w!==to.w), from=slide?gnavLast:to;
  ind.style.transition='none'; ind.style.width=from.w+'px'; ind.style.transform='translateX('+from.x+'px)'; ind.classList.add('on');
  void ind.offsetWidth; ind.style.transition='';
  if(slide){ ind.style.width=to.w+'px'; ind.style.transform='translateX('+to.x+'px)'; }
  gnavLast=to;
}

function gnavGo(k,env){
  /* Chapters is a screen of its own, not a page of Home's pager; its new header's item is focused as the others' are. */
  const p={home:0,brain:1,labs:2,chapters:-1}[k]; if(p===undefined) return;
  /* On Home's pager the page glides and focus stays on the capsule; from any other screen Home opens on that page. */
  /* Home's first page has no capsule, so a press of its Home item would leave focus on a button that is gone: env.homeOpen(0)
     glides there and hands focus to the door of the page that was left, as Brain's and Labs' own Home button did. */
  /* Read before navigating: goHome sets S.screen to 'home' at once, but the header is redrawn later, inside the view
     transition, so a check made after it focused the old capsule's button, which the redraw then removed. */
  const onHome=env.S().screen==='home'&&p>=0;
  const was=document.querySelector('#gnav [data-go="'+k+'"]');
  if(onHome){ if(p===0) env.homeOpen(0); else env.homeGo(p); } else if(p<0) env.goStudy(); else { env.homePage=p; env.goHome(); }
  /* Kept, not assumed: WebKit (Safari, so the iPad) gives a clicked button no focus, so the pressed item is focused here. */
  if(onHome&&p!==0){ const b=document.querySelector('#gnav [data-go="'+k+'"]'); if(b&&document.activeElement!==b) b.focus({preventScroll:true}); }
  /* From another screen the new header's item is focused once the redraw has drawn it (a frame at a time, two seconds at
     most), so the keyboard stays on the capsule rather than falling to the page. */
  if(!onHome&&p!==0){ let n=0; const offer=()=>{ const b=document.querySelector('#gnav [data-go="'+k+'"]');
    if(b&&b!==was&&!b.closest('[hidden]')){ if(document.activeElement!==b) b.focus({preventScroll:true}); } else if(++n<120) requestAnimationFrame(offer); };
    requestAnimationFrame(offer); }
}

function buildNav(env){ const html=barHtml(env); return root.Guest?root.Guest.trim(html):html; }   // a guest's bar has their buttons alone
function barHtml(env){
  const icon=env.icon;
  const p=env.S().sessionTotal>0?Math.round(env.S().sessionCorrect/env.S().sessionTotal*100):null;
  const col=env.S().screen==='home'?(p===null?'var(--teal-ink)':p>=70?'var(--green-ink)':p>=50?'var(--amber-ink)':'var(--red-ink)'):(p===null?'var(--nav-session-idle)':p>=70?'var(--nav-session-good)':p>=50?'var(--nav-session-mid)':'var(--nav-session-low)');
  return `<nav class="nav" data-score="${p===null?'none':'shown'}">
    <div class="nav-brand" data-action="goHome" role="button" tabindex="0">
      <div class="nav-logo">${icon("heart-pulse")}</div>
      <div>
        <div class="nav-title">Systole</div>
        <div class="nav-sub">${env.S().screen==='home'?'© 2026 Dr Fahad Khan<span class="nav-cred"> · FCPS Cardiology</span>':`<span>Board review</span><b class="nav-count">${env.TOTAL_Q()} Q</b>`}<span class="sr-only">, home</span></div>

      </div>
    </div>
    ${GNav.gnavHtml(env.S().screen,typeof env.homePage==='number'?env.homePage:0,{icon})}
    <div class="nav-right">
      ${p!==null?`<div class="score-pill" role="img" aria-label="This session: ${env.S().sessionCorrect} of ${env.S().sessionTotal} correct, ${p}%" title="This session: ${env.S().sessionCorrect} of ${env.S().sessionTotal} correct">
        <span class="score-dot" style="background:${col};box-shadow:0 0 6px ${col}"></span>
        <span>${env.S().sessionCorrect}/${env.S().sessionTotal}</span>
        <span style="opacity:.6">·</span>
        <span style="color:${col}">${p}%</span>
      </div>`:''}
      <button class="icon-btn${env.S().screen==='home'?' atlas-search':''}" data-action="openSearch" title="Search questions by topic" aria-label="Search questions, topics, or figures">${icon('nav-search')}${env.S().screen==='home'?'<span>Search questions, topics, or figures…</span>':''}</button>
      ${env.S().screen==='quiz'?`<button class="icon-btn" data-action="toggleFocusMode" title="Focus mode"
        aria-label="Focus mode — hide the top bar while answering"
        aria-pressed="${env.S().focusMode?'true':'false'}">${icon('nav-focus')}</button>`:''}
      ${env.S().screen!=='home'?`
      <button class="icon-btn" data-action="goNoteSearch" title="Search your notes"
        aria-label="Search your notes">${icon('nav-notes')}</button>
      <!-- Study shortcuts end -->
      `:''}
      ${env.S().screen==='home'?`<button class="icon-btn" data-action="toggleLightDark" aria-label="${env.themeIsDark()?'Switch to light theme':'Switch to dark theme'}">${icon(env.themeIsDark()?'nav-sun':'nav-moon')}</button>`:''}
      <button class="icon-btn" data-action="openSettings" title="Settings" aria-label="Settings"
        aria-haspopup="dialog" id="settingsBtn">${icon('nav-settings')}</button>
    </div>
  </nav>`;
}

/* The bar alone, drawn again for a change made in place on the screen under it: the question of the day answered on Home
   counts in the session's score, which the bar shows. */
function paintBar(env){
  const bar=document.getElementById('navbar'); if(!bar) return;
  bar.innerHTML=buildNav(env); gnavSync(env);
}

/* Home's page by its number, as its capsule item names it: what a button that goes back to Home says it goes to. */
function pageName(page){ return (page===1||page===2?ITEMS[page]:ITEMS[0]).label; }   // Home's pager has three pages; Chapters is not one

root.GNav = { ITEMS, pageName, gnavActive, gnavShown, gnavHtml, gnavSync, gnavGo, buildNav, paintBar };
})(typeof window !== 'undefined' ? window : this);
