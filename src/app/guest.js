/* ═════════════════════════════════════════════
   guest.js — what a guest sees: the questions, their answers, a pearl a day, and Apex on an answered question.

   The owner's ask (1 January 2027): the people the app is shared with do the questions and nothing else. No Echo Studio,
   Sessions, Labs, notes, review queue or ratings; pearls and Apex are limited.

   WHO IS A GUEST. The Worker says so, from the identity Access signed: with APEX_OWNER_EMAIL set it puts the caller's role in
   a cookie (systole_role) on the page itself, so it is known before anything is drawn, offline too, with no request of its
   own. No cookie means "not known", as in the single file and on a plain server, and the whole app is there.

   WHAT THIS IS NOT. It is the page's side only. A guest who deletes the cookie gets the other screens back, and finds the
   owner's notes refused by the Worker and Apex still held to the guest allowance, both of which src/worker/apex.js decides
   from the signed identity. Nothing here is a lock; what must be kept from a guest is kept there.

     on                     whether this is a guest's page; settled once, as the script loads
     role(cookie)           the role in a cookie string: 'guest', 'owner' or ''
     hold(S, doc)           before every draw: a screen or a deck a guest does not have becomes the guest's own screen
                            ('guest'), and Apex is put away unless the question on screen is answered
     mayAsk(S)              whether Apex may be asked now: an answered question of the quiz is on screen
     cut(table)             the guest's buttons alone left in the page's table of them, which its one listener reads
     trim(html)             the markup without the buttons that name any other action, and without the parts in CUT
     chips(list)            Apex's suggested prompts, each kept in its place, those that need the reader's record or a tool hidden
     screenHtml(env)        the guest's own screen: the pearl of the day, every question, the missed, the flagged, the chapters
     loadPearls(url, draw)  the short list the build made for guests (scripts/guest-pearls.js), fetched once
     pearlOf(list, iso)     the one for a day

   Who asks: Page.render() and Page.buildScreen() (src/app/page.js), GNav.buildNav() (gnav.js), ApexPanel's markup, build(),
   fire() and toggle() (apexpanel.js), SessionBrain.panelHtml(), ApexSummary.run(), the page, and the split build's two fetches.

   For everyone else hold() and mayAsk() change nothing, and cut() leaves the table, and trim() and chips() hand back what they were given.
   Held by tests/verify-guest-pure.js and, in a browser, tests/verify-guest.js. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const SCREENS=['guest','quiz','results'];
const ALLOWED=['goHome','startAll','startChapter','startFlagged','retryMissed','retrySession','restartQuiz','quizStartOver',
  'setConfidence','setMissReason','toggleFlag','prevQ','nextQ','peekMiss','peekReveal','closePeek','jumpTo',
  'openQuestionFigures','openFigureFrom','toggleFocusMode','toggleLightDark','askApexWhy','toggleAI','toggleApexFull'];
/* No action of their own to be known by: the header's capsule, and the panel's local actions. */
const CUT='#gnav,[data-apex-local-actions],[data-chip="explain"]';
/* The prompts that need only the question on screen. */
const PROMPTS=['Why is this the answer?','Kill the distractors','Go deeper on mechanism','Trials & guidelines','Memory hook'];
const FIRST='Answer the question first. Then you can ask Apex about it.';

function role(cookie){ const m=/(?:^|;\s*)systole_role=(guest|owner)(?:;|$)/.exec(String(cookie||'')); return m?m[1]:''; }
let cookie=''; try{ cookie=root.document?root.document.cookie:''; }catch(_){}
const G={ on:role(cookie)==='guest' };

function mayAsk(S){ return !G.on||(S.screen==='quiz'&&!!S.answered); }
function hold(S,doc){
  if(!G.on) return;
  if(SCREENS.indexOf(S.screen)<0||(S.screen==='quiz'&&S.mode==='due')) S.screen='guest';
  const ask=mayAsk(S), body=doc.body, shell=doc.getElementById('shell');
  body.classList.add('guest'); body.classList.toggle('guest-ask',ask);
  if(!ask&&shell&&shell.classList.contains('ai-open')){
    shell.classList.remove('ai-open','ai-full');
    const fab=doc.getElementById('aiFab'); if(fab) fab.style.display='flex';
  }
}
function cut(table){ if(G.on) Object.keys(table).forEach(k=>{ if(ALLOWED.indexOf(k)<0) delete table[k]; }); }
function trim(html){
  if(!G.on) return html;
  const t=root.document.createElement('template'); t.innerHTML=html;
  t.content.querySelectorAll(CUT).forEach(el=>el.remove());
  t.content.querySelectorAll('[data-action]').forEach(el=>{ if(ALLOWED.indexOf(el.getAttribute('data-action'))<0) el.remove(); });
  return t.innerHTML;
}
function chips(list){ return G.on?list.map(c=>PROMPTS.indexOf(c[0])<0?[c[0],c[1],()=>false]:c):list; }

let pearls=[];
function pearlOf(list,iso){
  if(!Array.isArray(list)||!list.length) return null;
  const at=/^(\d{4})-(\d\d)-(\d\d)$/.exec(String(iso||'')); if(!at) return list[0];
  return list[Math.floor(Date.UTC(+at[1],+at[2]-1,+at[3])/864e5)%list.length];
}
function loadPearls(url,draw){
  return root.fetch(url).then(r=>r.ok?r.json():[]).then(list=>{
    pearls=(Array.isArray(list)?list:[]).filter(p=>p&&typeof p.text==='string'&&typeof p.concept==='string');
    if(pearls.length) draw();
  }).catch(()=>{ /* the questions do not wait for a pearl */ });
}

function screenHtml(env){
  const {POOL,CHAPTERS,CH_COLORS,chIcon,chInk,e,icon,todayISO}=env, S=env.S(), flagged=env.flaggedQs().length, dark=env.themeIsDark();
  const seen=S.practice||{}, done=list=>list.filter(q=>seen[q.id]).length, p=pearlOf(pearls,todayISO());
  const go=(action,name,label)=>`<button class="btn" type="button" data-action="${action}">${icon(name,'icon-sm')} ${label}</button>`;
  return `<div class="home-wrap anim-fade study-wrap guest-home">
    <header class="page-head"><span class="page-eyebrow">Guest</span><h1 class="page-title">Questions</h1>
      <p class="page-sub">${POOL.length} questions, ${done(POOL)} answered on this device.</p></header>
    ${p?`<section class="guest-pearl" aria-labelledby="guestPearl"><h2 id="guestPearl">Pearl of the day: ${e(p.concept)}</h2><p>${e(p.text)}</p></section>`:''}
    <div class="results-btns"><button class="btn btn-next" type="button" data-action="startAll">All questions ${icon('arrow-right','icon-sm')}</button>
      ${S.missed.size?go('retryMissed','repeat','Missed ('+S.missed.size+')'):''}
      ${flagged?go('startFlagged','flag','Flagged ('+flagged+')'):''}
      ${go('toggleLightDark',dark?'nav-sun':'nav-moon',dark?'Light theme':'Dark theme')}</div>
    <div class="section-label">Chapters</div>
    <div class="ch-tiles">${CHAPTERS.map(ch=>{
      const qs=POOL.filter(q=>q.ch===ch), col=CH_COLORS[ch]||'var(--chapter-default)';
      return `<button class="ch-tile" type="button" data-action="startChapter" data-ch="${e(ch)}" style="--accent:${col};--ch-ink:${chInk(col)}">
        <span class="ct-ico">${chIcon(ch)}</span><span class="ct-name">${e(ch)}</span>
        <span class="ct-meta">${done(qs)} of ${qs.length} answered</span></button>`; }).join('')}</div>
  </div>`;
}

root.Guest=Object.assign(G,{ SCREENS, ALLOWED, PROMPTS, FIRST, role, mayAsk, hold, cut, trim, chips, screenHtml, loadPearls, pearlOf });
})(typeof window !== 'undefined' ? window : this);
