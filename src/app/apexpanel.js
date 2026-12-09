/* ═════════════════════════════════════════════
   apexpanel.js — the Apex panel's markup: its head, the setup it shows where there is no key, and the
   conversation, with what Apex drew on, the figures from those notes, the suggested prompts and the box
   to write in.

   It was the markup of buildAI() in app/systole.html (docs/ROADMAP.md, E1 step 3). It is here as functions
   of what they are given, so what the panel says can be held without a page:

     headHtml(q, kit, session)           the head: Apex, what it is answering from or about, as one
                                         button that closes the panel; then, on a question, the session
                                         the page draws (its pill, which opens below the head)
     setupPanelHtml(head, kit)           where there is no key to call with: the head, the actions that
                                         need no AI request, the provider settings and the caution
     panelHtml(head, q, hist, kit)       the conversation panel

       q           the question open, or null away from a question
       hist        that question's thread (or the general one): {role, content, reused, err, incomplete}
       head        what headHtml() drew. buildAI() draws the head first and then asks whether there is a
                   key, as it always did, so each panel is handed the head already drawn
       kit         what the panel uses of the page, under the page's names:
                     AI_GROUNDED, REF            whether Apex answers only from the notes, and the notes
                                                 (their count)
                     CHIPS                       the suggested prompts; a prompt with a third element shows
                                                 when that says so
                     aiBusy                      whether a reply is being written
                     lastHits, lastHitsKey       the notes and questions the last reply drew on, and which
                                                 thread that was
                     apexChipsOpen, apexFigsOpen whether the prompts and the figures are open
                     apexFigsFor(hits, lastBot, hist)
                                                 the figures from those notes not already in the reply; the
                                                 page keeps the last answer (apexFigMemo), because finding
                                                 them is the costly part and buildAI() runs after every step
                     refImgAttrs(key, src)       a figure's width and height as attributes, so it keeps its
                                                 room while it loads (src/core/imagesize.js), or ''
                     apexLocalHtml(inTray), setupHtml(), visionBadge(q)
                                                 the page's own pieces: the actions on this device (in the
                                                 tray, with the session's asks first), the provider settings,
                                                 and what the model can see of the figures
                     clip, md, e, icon           the page's helpers
                   The values are handed as they stand when the panel is drawn: the page changes them as
                   a reply arrives, as the panel opens and closes, and as settings are saved, and draws again.

   The parameters carry the names the page uses for the same things, so the markup below moved as it stood.
   tests/verify-apexpanel-pure.js holds what follows, and the page's lines that hand these over.

   WHAT THE PANEL SAYS:

     1. The head: Apex, and under it the notes it is grounded in, or the question's number with whether the
        model can see its figures (it changes what the answers can be trusted with), or "Cardiology tutor";
        the whole of it closes the panel. Grounding, full screen and the connection are Settings'.
     2. With no key, and not Gemini through this site: the actions on this device, the provider settings,
        and that Apex is a study aid that can be wrong.
     3. Otherwise the thread: what was asked, escaped; each reply as markdown, marked where it reused an
        explanation, as an error where it failed, and as cut short where it reached its output limit. With
        no thread, one line asking for a question. While a reply is being written, the dots.
     4. What it drew on, for this thread only: a note by its title, a question by its chapter's first word
        and number, which opens it. Then, once a reply is on screen and none is being written, the figures
        from those notes, open or shut.
     5. The tray, open or shut (shut until the ⚡ opens it): the session's asks and the actions on this
        device, then the suggested prompts that apply to the question; Explain draft; Clear thread once there
        is one. The box to write in, Send or Stop, and the caution. Nothing else: the owner asked for a clean
        chat window (November 2026), so the model and provider are Settings' to say.

   The buttons name toggleAI (the head, which closes the panel) and openFigureFrom, and
   apexLocalHtml()'s apexLocalAction: an inline handler is read where it is tapped, so those stay the
   page's. The prompts, the questions drawn on, the figures' toggle and Send are wired by the page
   (bindChat(), and buildAI() for the questions) once the markup is in.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function headHtml(q, kit, session){
  const {AI_GROUNDED,REF,visionBadge,icon}=kit;
  /* One control, the owner's choice of November 2026: the mark and the name close the panel, as the master Apex Brain
     opened it. Grounding, full screen and the connection are Settings' (its Apex section), not buttons here. */
  const head=`<div class="ai-head">
      <button class="ai-mark" type="button" data-action="toggleAI" title="Close Apex">
        <span class="ai-avatar"><canvas id="apexAvatar" aria-hidden="true"></canvas></span>
        <span class="ai-mark-text"><span class="ai-title">Apex</span>
        <span class="ai-sub">${AI_GROUNDED
          ? `<span class="grounded-tag">grounded · ${REF.length} note${REF.length===1?'':'s'}</span>`
          : (q?'Item '+q.n+visionBadge(q):'Cardiology tutor')}</span></span>
        <span class="ai-mark-close" aria-hidden="true">${icon('chevron-down','icon-sm')}</span><span class="sr-only">, close</span>
      </button>${session||''}
    </div>`;
  return head;
}

function setupPanelHtml(head, kit){
  const {apexLocalHtml,setupHtml}=kit;
  return head+apexLocalHtml()+setupHtml()+`<div class="ai-disclaim">Study aid, not clinical advice — Apex can be wrong; check anything that changes care.</div>`;
}

function panelHtml(head, q, hist, kit){
  const {CHIPS,aiBusy,lastHits,lastHitsKey,apexChipsOpen,apexFigsOpen,apexFigsFor,refImgAttrs,apexLocalHtml,clip,md,e,icon}=kit;
  const msgs=hist.length
    ? hist.map(m=>m.role==='user'
        ? `<div class="msg user">${e(m.content)}</div>`
        : `<div class="msg bot">${m.reused?'<p class="src-lbl">Reused explanation · matching context</p>':''}${m.err?icon('alert','icon-sm')+' '+e(m.content):md(m.content)}${m.incomplete?'<p class="src-lbl">Response reached its output limit and may be incomplete. Ask Apex to continue.</p>':''}</div>`).join('')
    : `<div class="msg bot ai-hello"><p>${q?'Ask about this question, or anything in cardiology.':'Ask anything in cardiology.'}</p></div>`;
  /* Only the notes retrieved for THIS conversation — see lastHitsKey. */
  const hits=(lastHitsKey===(q?q.id:'_general'))?lastHits:[];
  const srcStrip=hits.length?`<div class="src-strip" data-apex-sources><span class="src-lbl">drawing on</span>${
    hits.map(h=>h.kind==='r'
      ? `<span class="src-pill ref">${icon('folder','icon-sm')} ${e(clip(h.title,26))}</span>`
      : `<button class="src-pill" data-jump="${h.id}">${e(h.ch.split(' ')[0])} · ${h.n}</button>`).join('')}</div>`:'';
  /* Only while a reply is on screen: a figure hanging under an empty thread,
     or under the setup screen, is furniture rather than evidence. Suppressed
     when the model already placed the same figure inline, so it is never shown
     twice in one answer. */
  const lastBot=hist.length&&hist[hist.length-1].role!=='user'?String(hist[hist.length-1].content||''):'';
  const figs=apexFigsFor(hits,lastBot,hist);
  const figStrip=figs.length?`<div class="fig-strip${apexFigsOpen?' open':''}" id="aiFigWrap">
    <button class="src-lbl fig-toggle" type="button" id="aiFigs" aria-controls="aiFigList"
      aria-expanded="${apexFigsOpen?'true':'false'}">${icon('chevron-down','icon-sm')}${figs.length} figure${figs.length===1?'':'s'} from those notes</button>
    <div class="fig-list" id="aiFigList">
    ${figs.map(f=>`<figure class="ai-fig" data-action="openFigureFrom" role="button" tabindex="0"
      title="Open this figure full size"><img src="${f.dataUrl}" alt="${e(f.caption)}"${refImgAttrs(f.key,f.dataUrl)} loading="lazy">
      <figcaption>${e(clip(f.caption,150))}<span class="ai-fig-src">${e(clip(f.noteTitle,44))}</span></figcaption></figure>`).join('')}</div></div>`:'';
  return head+
    `<div class="ai-body" id="aiBody" role="region" aria-label="Apex conversation" tabindex="0">${msgs}${aiBusy?'<div class="msg bot" id="aiLive"><span class="typing"><i></i><i></i><i></i></span></div>':''}</div>
     ${srcStrip}
     ${figStrip}
     <div class="chips${apexChipsOpen?' open':''}" id="aiChips">${apexLocalHtml(true)}${CHIPS.map((c,i)=>(!c[2]||c[2](q))?`<button class="chip${i<2?' hot':''}" data-chip="${i}">${e(c[0])}</button>`:'').join('')}
       <button class="chip" data-chip="explain" title="Explain your draft using supplied context, without study tools">Explain draft · no tools</button>
       ${hist.length?'<button class="chip" data-chip="clear">Clear thread</button>':''}</div>
     <div class="ai-foot"><div class="ai-input">
       <button class="ai-more${apexChipsOpen?' on':''}" id="aiMore" type="button"
         aria-controls="aiChips" aria-expanded="${apexChipsOpen?'true':'false'}"
         title="Prompts and shortcuts" aria-label="Prompts and shortcuts">${icon('zap','icon-sm')}</button>
       <textarea id="aiIn" rows="1" placeholder="Ask about this question…"></textarea>
       <button class="ai-send${aiBusy?' stopping':''}" id="aiSend" type="button"
         title="${aiBusy?'Stop':'Send'}" aria-label="${aiBusy?'Stop generating':'Send'}"
         >${aiBusy?'■':icon('send','icon-sm')}</button>
     </div><div class="ai-disclaim">Study aid, not clinical advice — Apex can be wrong; check anything that changes care.</div></div>`;
}

/* ── the place you had scrolled to ──
   They were the page's APEX_STICK, apexAtBottom(), apexStick() and the place apexPanelRestore() put the
   conversation back to; the page keeps apexAtBottom() and apexStick() as one line each, and what is read of the
   panel and put back into it.

     STICK                  px of slack: "at the bottom" is not an exact number
     atBottom(el)           whether el is scrolled to within STICK of its end; no element counts as at the bottom
     stick(body)            a reply arriving keeps you at the bottom if you were there, and never moves you otherwise
     keepPlace(body, st)    after a rebuild: the bottom if you were there (st.pinned), else where you were (st.top) */
const STICK=40;
function atBottom(el){
  return !el || (el.scrollHeight - el.scrollTop - el.clientHeight) < STICK;
}
/* Used by every streaming tick as well: a reply arriving is not a reason to
   move someone who is reading something further up. */
function stick(body){ if(body && atBottom(body)) body.scrollTop=body.scrollHeight; }
/* Only when it differs. Writing scrollTop is a no-op in principle when the
   value is unchanged, but on iOS writing it AT ALL during a momentum scroll
   stops the momentum — and this runs on every rebuild, which is after every
   tool step. */
function keepPlace(body,st){
  const want = st.pinned ? body.scrollHeight : st.top;
  if(Math.abs(body.scrollTop - want) > 1) body.scrollTop = want;
}

/* THE ACTIONS ON THIS DEVICE, which need no AI request: on the setup screen, and in the tray under the conversation (inTray),
   where on a question the session's asks of Apex come first. It was the page's apexLocalHtml(), one line now handing over
   APEX_LOCAL_ENV: due() how many cards are due, onSession(), asks() the session's asks as SessionBrain draws them, busy()
   whether a reply is being written (every pill is disabled then), and e, the page's escape. */
function localHtml(inTray, env){
  const e=env.e, due=env.due();
  return (inTray&&env.onSession()?env.asks():'')+`<div class="src-strip" data-apex-local-actions role="group" aria-label="On this device — no AI request">
    <span class="src-lbl">On this device · no AI request</span>
    ${[['notes','Find notes'],['bank','Find questions'],['progress','My progress'],['review',due?'Review due cards ('+due+')':'No cards due']].map(([action,label])=>
      `<button type="button" class="src-pill" data-action="apexLocalAction" data-local="${action}" ${env.busy()||(action==='review'&&!due)?'disabled':''}>${e(label)}</button>`).join('')}
  </div>`;
}
/* WHAT APEX DID THIS TURN, as chips over the reply: each tool it called, by its label (labels[name], else the name), the results
   left out. It was the page's toolStrip(), one line now handing over toolTrace, TOOL_LABEL and its icon and escape. */
function toolStripHtml(trace, labels, kit){
  const icon=kit.icon, e=kit.e;
  const calls=trace.filter(t=>t.kind==='call');
  if(!calls.length)return '';
  return `<div class="tool-run">${calls.map(c=>
    `<span class="tool-chip">${icon('zap','icon-sm')} ${e(labels[c.name]||c.name)}</span>`).join('')}</div>`;
}

/* THE CONVERSATION, moved from the page in E1, part 7q, each as it stood (undoing the renames gives back the shell's text
   exactly), handed APEX_CHAT_ENV: the page's names, each asked for when used; aiBusy, lastHits, lastHitsKey, AI_GROUNDED,
   apexChipsOpen and apexFigsOpen by getter and setter (browser suites read them from inside the page); and an arrow into each
   page name called, so verify-quiznav's replacement of fire is still the one a tap and askApex reach.
     chatFor(q, env)             the thread of the question open, or the general one, made the first time it is asked for
     bindChat(q, env)            the panel's box, send button, prompts, figures and chips wired to what they do
     fire(text, explainOnly, env)   a message sent: the box emptied if it holds it, the thread trimmed and saved, the fence
                                 rolled, the library searched, the panel drawn busy, and the reply asked for
     ask(prompt, env)            the panel opened if shut and the prompt sent, unless a mock block is open, there is no way to
                                 call a model, or a reply is still on its way; true when sent (the page's askApex)
     askWhy(env), askMisses(env) the two asks a question and the results offer
     toggleGrounded(env)         Apex answers from the notes alone, or not; refused while there are no notes */
function chatFor(q,env){ const k=q?q.id:'_general'; return env.CHATS()[k]||(env.CHATS()[k]=[]); }

function bindChat(q,env){
  const ta=document.getElementById('aiIn'), send=document.getElementById('aiSend');
  if(ta){
    ta.oninput=()=>{
      ta.style.height='auto';ta.style.height=Math.min(ta.scrollHeight,120)+'px';
      if(!env.aiBusy) env.apexSetState(ta.value.trim()?'listening':'idle');
    };
    ta.onkeydown=ev=>{ if(ev.key==='Enter'&&!ev.shiftKey){ev.preventDefault();env.fire(ta.value);} };
  }
  if(send) send.onclick=()=>{ if(env.aiBusy){ if(env.aiAbort())env.aiAbort().abort(); } else env.fire(ta.value); };
  const panel=document.getElementById('ai')||document;
  const more=document.getElementById('aiMore');
  if(more) more.onclick=()=>{
    env.apexChipsOpen=!env.apexChipsOpen;
    const strip=document.getElementById('aiChips');
    if(strip) strip.classList.toggle('open',env.apexChipsOpen);
    more.classList.toggle('on',env.apexChipsOpen);
    more.setAttribute('aria-expanded',env.apexChipsOpen?'true':'false');
  };
  /* Class toggle, not buildAI(): a rebuild here would discard whatever is
     half-typed in the textarea, which is the bug the chips control already
     avoids this way. */
  const figsBtn=document.getElementById('aiFigs');
  if(figsBtn) figsBtn.onclick=()=>{
    env.apexFigsOpen=!env.apexFigsOpen;
    const fw=document.getElementById('aiFigWrap');
    if(fw) fw.classList.toggle('open',env.apexFigsOpen);
    figsBtn.setAttribute('aria-expanded',env.apexFigsOpen?'true':'false');
  };
  panel.querySelectorAll('[data-chip]').forEach(b=>b.onclick=()=>{
    if(b.dataset.chip==='explain'){ const draft=document.getElementById('aiIn'); if(draft&&draft.value.trim()) env.fire(draft.value,true); else if(draft) draft.focus(); return; }
    if(b.dataset.chip==='clear'){ delete env.CHATS()[q?q.id:'_general']; env.saveJSON(env.AI_CHAT(),env.CHATS()); env.buildAI(); return; }
    env.fire(env.CHIPS()[+b.dataset.chip][1]);
  });
  /* Scroll is restored by apexPanelRestore, which knows whether you were at
     the bottom. Forcing it here would undo that on every rebuild. */
}

function fire(text,explainOnly,env){
  text=(text||'').trim(); if(!text||env.aiBusy||env.apexAway())return;
  /* Empty the composer BEFORE buildAI(). buildAI() reads the panel through
     apexPanelState() and writes it back through apexPanelRestore(), so a draft
     survives a rebuild that happens mid-typing — which is right, and is also
     why the question you had just sent came back into the box and sat there
     under the next one. Only when the composer holds exactly what is going:
     a chip fires its own text, and a half-typed draft beside it is not ours
     to throw away. */
  const ta=document.getElementById('aiIn');
  if(ta && ta.value.trim()===text){ ta.value=''; ta.style.height='auto'; }
  const q=(env.S().screen==='quiz'&&env.S().questions.length)?env.S().questions[env.S().qIdx]:null;
  const hist=env.apexTrim(env.chatFor(q));
  hist.push({role:'user',content:text});
  env.saveJSON(env.AI_CHAT(),env.CHATS());
  env.refFenceRoll();
  let extra={text:'',hits:[]};
  try{ extra=env.retrievedContext(text,q); }catch(_){}
  env.lastHits=extra.hits; env.lastHitsKey=q?q.id:'_general';
  env.aiBusy=true; env.buildAI();
  env.streamReply(q,hist,extra.text,explainOnly);
}

function ask(prompt,env){
  if(env.apexAway()) return false;
  const sh=document.getElementById('shell'); if(!sh) return false;
  if(!sh.classList.contains('ai-open')) env.toggleAI();
  if(!env.apexReady()||env.aiBusy) return false;      // a reply still on its way: the panel is open, and the prompt is not sent over it
  env.fire(prompt);
  return true;
}
function askWhy(env){ return env.askApex(env.APEX_ASK().why); }
function askMisses(env){ return env.askApex(env.APEX_ASK().misses); }

function toggleGrounded(env){
  if(!env.AI_GROUNDED && !env.REF().length){ env.toast('Import your reference notes first — grounded mode has nothing to read yet.'); return; }
  env.AI_GROUNDED=!env.AI_GROUNDED;
  try{localStorage.setItem('accsap12.grounded',env.AI_GROUNDED?'1':'0');}catch(_){}
  env.buildAI();
  env.toast(env.AI_GROUNDED?'Grounded: Apex will answer only from your reference library.'
                   :'Open mode: Apex will use its own knowledge again.');
}

/* THE PANEL ITSELF, moved from the page in E1, part 7r, each as it stood (undoing the renames gives back the shell's text
   exactly), handed APEX_BUILD_ENV: the page's names, each asked for when used; aiBusy, apexAv and fabAvatar by getter and
   setter (verify-apex reads the avatars from inside the page); and an arrow into each page name called, so verify-apexpage's
   replacement of buildAI, and a pure suite's of the page's parts, are still the ones reached. The figures' memo is this
   module's alone (figMemo), since nothing else reads it.
     panelState(env), panelRestore(st, env)   what is read of the panel before a rebuild (the draft and its selection,
                                 focus, the scroll and whether it was at the bottom), and put back after
     localAction(action, env)    an action on this device, which needs no AI request: notes, questions, progress, or the due
                                 cards when there are any; none while a reply is on its way or a mock block is open
     build(env)                  the panel drawn: the head, then the setup where there is no way to call a model, or the
                                 conversation, put in around the thread, wired, restored and the avatar started (buildAI)
     putPanel(wrap, html)        the conversation kept across a redraw, only what it says put in, and only when it changed
     figsFor(hits, lastBot, hist, env)   the figures from the notes drawn on, not already in the reply, three at most, none
                                 while a reply is being written; remembered for the same notes, reply and state
     mountAvatar(env), setState(s, env), pulse(n, env), mountFab(env)   the panel's avatar made again with the panel, both
                                 avatars told one state, the panel's pulsed, and the floating button's made once
     isFull(), toggleFull(env), openHome(env), toggle(env)   whether the panel fills the screen; full screen and back; Home's
                                 door into it; and the panel opened or shut, remembered, as Settings says it opens */
function panelState(env){
  const ta=document.getElementById('aiIn'), body=document.getElementById('aiBody');
  return { text: ta?ta.value:'', start: ta?ta.selectionStart:0, end: ta?ta.selectionEnd:0,
           focus: !!ta && document.activeElement===ta,
           reading: !!body && document.activeElement===body,
           top: body?body.scrollTop:0, pinned: env.apexAtBottom(body) };
}
function panelRestore(st,env){
  if(!st) return;
  const ta=document.getElementById('aiIn'), body=document.getElementById('aiBody');
  if(ta && st.text){
    ta.value=st.text;
    /* Height is grown by the input handler, which has not run on this element
       yet — set it here or a multi-line draft comes back one line tall. */
    ta.style.height='auto'; ta.style.height=Math.min(ta.scrollHeight,120)+'px';
    if(st.focus){ try{ ta.focus(); ta.setSelectionRange(st.start,st.end); }catch(_){} }
  }
  if(body){
    if(st.reading){ try{body.focus({preventScroll:true});}catch(_){body.focus();} }
    keepPlace(body,st);
  }
}

function localAction(action,env){
  if(env.aiBusy||env.apexAway()) return;
  if(action==='notes') env.goNoteSearch();
  else if(action==='bank') env.openSearch();
  else if(action==='progress') env.goStats();
  else if(action==='review'&&env.dueQuestions().length) env.startQuiz(null,'due');
}

function build(env){
  const wrap=document.getElementById('ai'); if(!wrap)return;
  const panelWas=env.apexPanelState();
  const q=(env.S().screen==='quiz'&&env.S().questions.length)?env.S().questions[env.S().qIdx]:null;
  const hist=env.chatFor(q);
  const session=env.apexSessionHtml(), kit=env.apexKit(), head=headHtml(q,kit,session);
  wrap.classList.toggle('has-session',!!session);
  /* Hosted Gemini needs nothing typed, so the setup screen would be a door
     with no lock on it. Every other provider still asks. */
  if(!env.cur().key && !env.apexHosted()) {
    wrap.innerHTML=setupPanelHtml(head,kit); env.bindSetup(); env.mountApexAvatar(); return; }
  env.apexPutPanel(wrap,panelHtml(head,q,hist,kit));
  wrap.querySelectorAll('[data-jump]').forEach(b=>b.onclick=()=>env.peekQuestion(b.dataset.jump));
  env.bindChat(q);
  env.apexPanelRestore(panelWas);
  env.mountApexAvatar();
}
/* The conversation is kept across a redraw, and only what it says is put in: everything around it is new. A scroll is
   the element's, so a new conversation in its place drops one under way. A Page Down has not begun when its key is
   handled (it scrolls smoothly), and a finger's momentum on iOS goes on after it lifts, so a redraw then, after a tool
   step, lost the key press or stopped the scroll. What it says is put in only when it changed. */
function putPanel(wrap,html){
  const body=p=>Array.prototype.find.call(p.children,n=>n.id==='aiBody');
  const was=body(wrap);
  if(!was){ wrap.innerHTML=html; return; }
  const t=document.createElement('template'); t.innerHTML=html;
  const now=body(t.content);
  if(!now){ wrap.innerHTML=html; return; }
  while(wrap.firstChild!==was) wrap.firstChild.remove();
  while(was.nextSibling) was.nextSibling.remove();
  while(t.content.firstChild!==now) wrap.insertBefore(t.content.firstChild,was);
  now.remove(); wrap.append(t.content);
  if(was.innerHTML!==now.innerHTML) was.innerHTML=now.innerHTML;
}
let figMemo={key:null,figs:[]};
function figsFor(hits,lastBot,hist,env){
  /* refFiguresForHits walks REF and resolves a data: URL per figure, and the
     strip it feeds is several hundred KB of base64 in the HTML string. buildAI
     runs after every tool step, so all of that was being redone to show a chip.
     Memoised on the only things it depends on. */
  const figKey=hits.map(h=>h.id).join(',')+'|'+lastBot.length+'|'+(env.aiBusy?1:0);
  if(figMemo.key!==figKey){
    figMemo={ key:figKey, figs:(hist.length&&!env.aiBusy)
      ? env.refFiguresForHits(hits,3).filter(f=>lastBot.indexOf('refimg://'+f.key)<0)
      : [] };
  }
  return figMemo.figs;
}

function mountAvatar(env){
  const cv=document.getElementById('apexAvatar');
  if(env.apexAv){ env.apexAv.destroy(); env.apexAv=null; }
  if(!cv) return;
  env.apexAv=env.Apex().avatar(cv, { state: env.aiBusy?'thinking':'idle' });
}
/* The panel's mark and the floating button's run the same states, so the button still says Apex is thinking, working
   or speaking once the panel is closed. ApexTurn.run() always ends on 'idle', in its finally, so neither is left mid-state. */
function setState(s,env){ if(env.apexAv) env.apexAv.setState(s); if(env.fabAvatar) env.fabAvatar.setState(s); }
function pulse(n,env){ if(env.apexAv) env.apexAv.pulse(n); }
/* The avatar was already built and already state-driven; the button just
   never used it. Mounting it here means the mark on screen is the same
   creature as the one in the panel header, running the same states. */
function mountFab(env){
  const cv=document.getElementById('apexFabAvatar');
  if(!cv||typeof env.Apex()==='undefined') return;
  if(env.fabAvatar) return;
  env.fabAvatar=env.Apex().avatar(cv,{size:26,badge:true});
  const fab=document.getElementById('aiFab');
  if(!fab) return;
  /* It should feel alive to the touch, not just animate at you. */
  fab.addEventListener('pointerenter',()=>env.fabAvatar&&env.fabAvatar.pulse(2));
  fab.addEventListener('pointerdown', ()=>env.fabAvatar&&env.fabAvatar.pulse(4));
}

function isFull(){
  const sh=document.getElementById('shell');
  return !!sh && sh.classList.contains('ai-full');
}
/* Expanding an unopened panel opens it — the button is only reachable from
   inside the panel today, but a keyboard shortcut or a deep link would not
   be, and a toggle that silently does nothing is worse than one that does the
   obvious thing. */
function toggleFull(env){
  const sh=document.getElementById('shell'); if(!sh) return;
  sh.classList.add('ai-open');
  const full=sh.classList.toggle('ai-full');
  try{ localStorage.setItem('accsap12.aifull',full?'1':'0'); }catch(_){}
  try{ localStorage.setItem('accsap12.aiopen','1'); }catch(_){}
  const fab=document.getElementById('aiFab'); if(fab) fab.style.display='none';
  env.buildAI();
  env.syncHomeMotion();
}
function openHome(env){
  if(!env.apexIsFull()) env.toggleApexFull();
  document.querySelector('#ai .ai-mark')?.focus({preventScroll:true});
}
function toggle(env){
  const sh=document.getElementById('shell');
  sh.classList.toggle('ai-open');
  const open=sh.classList.contains('ai-open');
  if(open&&env.apexOpensFull()) sh.classList.add('ai-full');
  if(!open){ sh.classList.remove('ai-full'); try{localStorage.setItem('accsap12.aifull','0');}catch(_){} }
  try{localStorage.setItem('accsap12.aiopen',open?'1':'0');}catch(_){}
  const fab=document.getElementById('aiFab'); if(fab)fab.style.display=open?'none':'flex';
  if(open)env.buildAI();
  else if(env.S().screen==='home'&&env.homePage===0) document.querySelector('.home-door-apex')?.focus({preventScroll:true});
  env.syncHomeMotion();
}

root.ApexPanel = { headHtml, setupPanelHtml, panelHtml, STICK, atBottom, stick, keepPlace, localHtml, toolStripHtml,
  chatFor, bindChat, fire, ask, askWhy, askMisses, toggleGrounded,
  panelState, panelRestore, localAction, build, putPanel, figsFor, mountAvatar, setState, pulse, mountFab, isFull, toggleFull, openHome, toggle };
})(typeof window !== 'undefined' ? window : this);
