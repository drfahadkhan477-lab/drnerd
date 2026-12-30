/* ═════════════════════════════════════════════
   apex_local.js — Apex answering from the owner's own computer: questions typed here go to POST /ask on the server that
   served this page, and come back as an answer with its references, or as nothing found.

   No build carries this file. tools/apex_api.py --app puts it into the one copy it serves, beside
   <meta name="apex-local">, so the PWA and the single file neither hold it nor look for a server. The page asks whether
   window.ApexLocal is there at five places: ApexPanel.build, fire and ask, OneShot.ask, and SettingsScreen. While it is on,
   nothing typed here reaches Gemini or Claude, and a failure is shown, never sent on to them.

     on()                    whether questions go to the local references now (Settings can choose Gemini instead)
     request(question)       the fetch options of one question: the typed words only, same origin, no redirect
     parse(data)             {answer, sources, pictures} of a reply that keeps the contract, or null
     html(state, kit)        the panel; everything from the server or the reader is escaped
     build(wrap, env)        draws the panel, true where it did; env is APEX_BUILD_ENV
     ask(value, env)         one question. The draft stays until its answer is on screen
     picture(p, el, env)     one picture of the book fetched from the server that served this page, and opened. It is kept
                             with its answer, so it opens again without the server
     status(env)             asks GET /ready whether the index and the model can answer
     settings(box, env)      the choice of provider at the head of Settings' Apex section

   Nothing is stored: the turns are this page's, twenty at most, and a reload or a change of provider clears them.
   ES2015 with optional catch; Safari 13.4 is the floor. Held by tests/verify-apexlocal-pure.js and, against the real
   server, tests/apex-local-browser.js.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const WAIT=280000;
const state={enabled:true,turns:[],draft:'',error:'',busy:false,open:false,link:'checking'};
let controller=null, asked=false;

function on(){ return state.enabled; }

function request(question){
  return {method:'POST',mode:'same-origin',credentials:'omit',redirect:'error',cache:'no-store',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({question:question.trim()})};
}

function parse(data){
  const label=v=>typeof v==='string' && !!v.trim();
  if(!data || !Array.isArray(data.citations)) return null;
  if(data.status==='insufficient_evidence' && !data.citations.length)
    return {answer:'The indexed references do not establish an answer.',sources:[]};
  if(data.status!=='answered' || !label(data.answer) || !data.citations.length || data.citations.length>5) return null;
  const sources=[];
  for(const c of data.citations){
    if(!c || c.ref!==sources.length+1 || ![c.source,c.chapter,c.section].every(label) ||
       !Number.isSafeInteger(c.page) || c.page<1 || !['text','table','figure'].includes(c.content_type)) return null;
    /* An electronic page is its printed page and .e1, .e2: any other label is not this page's. */
    const page=c.page_label==null?String(c.page):c.page_label;
    if(page!==String(c.page) && !(label(page) && page.indexOf(c.page+'.e')===0 && /^\d+\.e[1-9]\d{0,2}$/.test(page))) return null;
    /* The page its last sentence ends on, from a server that says so. */
    const end=c.page_end==null?'':c.page_end;
    if(end && !(label(end) && /^[1-9]\d*(\.e[1-9]\d{0,2})?$/.test(end) && parseInt(end,10)>=c.page && end!==page)) return null;
    let detail='';
    for(const kind of ['figure','table']){
      const id=c[kind+'_id'], name=kind==='figure'?'Figure':'Table';
      if(id!=null && (c.content_type!==kind || !label(id))) return null;
      if(c.content_type===kind) detail=' · '+(id?(id.indexOf(name)<0?name+' ':'')+id:name);
    }
    sources.push('['+c.ref+'] '+c.source+' · Ch. '+c.chapter+' · p. '+page+(end?'–'+end:'')+' · '+c.section+detail+
      (c.verification==='machine_corroborated'?' · page read by machine, not yet confirmed by you':''));
  }
  const used=new Set();
  for(const line of data.answer.split('\n')){
    const match=/^[^\[\]]+ \[([1-5])\]$/.exec(line);
    if(!match || +match[1]>sources.length) return null;
    used.add(match[1]);
  }
  /* A picture the reply names badly is left out: the answer and its references stand without it. */
  const pictures=(Array.isArray(data.pictures)?data.pictures:[]).filter(p=>p&&label(p.name)&&label(p.page)&&
    Number.isSafeInteger(p.number)&&p.number>=0&&used.has(String(p.ref))).map(p=>({ref:p.ref,name:p.name,page:p.page,number:p.number}));
  return used.size===sources.length ? {answer:data.answer,sources,pictures} : null;
}

const LINK={checking:'Local references · checking…',ready:'Local references · ready',
  model:'Local references · the model is not running',down:'Local references · server unreachable'};

function html(s, kit){
  const {e,icon}=kit;
  const shown=(turn,t,ref)=>(turn.pictures||[]).map((p,i)=>p.ref!==ref?'':
    `<button type="button" class="chip local-pic" data-turn="${t}" data-pic="${i}">View ${e(p.name)}</button>`).join('');
  const turns=s.turns.map((turn,t)=>
    `<div class="msg user">${e(turn.question)}</div><div class="msg bot">
       ${turn.answer.split('\n').map(line=>`<p>${e(line)}</p>`).join('')}
       ${turn.sources.length?'<h3>References</h3>':''}
       ${turn.sources.map((source,i)=>`<p class="ref-src">${e(source)}</p>${shown(turn,t,i+1)}`).join('')}
     </div>`).join('');
  return `${kit.head}
    <div class="ai-body" id="aiBody" role="log" aria-label="Local reference answers" tabindex="0">
      ${turns||'<div class="msg bot ai-hello"><p>Ask a complete study question. Only what you type goes to your local index. Each question stands alone.</p></div>'}
      ${s.busy?`<div class="msg user">${e(s.draft.trim())}</div><div class="msg bot" role="status">Checking local references…</div>`:''}
      ${s.error?`<div class="msg err" role="alert">${e(s.error)}</div>`:''}
    </div>
    <div class="chips${s.open?' open':''}" id="aiChips">
      ${kit.apexLocalHtml()}
      ${turns?`<button type="button" class="chip" id="localClear" ${s.busy?'disabled':''}>Clear local chat</button>`:''}
    </div>
    <div class="ai-foot">
      <div class="ai-input">
        <button class="ai-more${s.open?' on':''}" type="button" id="localMore" aria-label="Study shortcuts"
          aria-controls="aiChips" aria-expanded="${s.open?'true':'false'}">${icon('zap','icon-sm')}</button>
        <textarea id="localQuestion" rows="1" maxlength="2000" autocomplete="off" aria-label="Ask local references" placeholder="Ask local references…" ${s.busy?'readonly':''}>${e(s.draft||'')}</textarea>
        <button class="ai-send${s.busy?' stopping':''}" id="localSend" type="button" aria-label="${s.busy?'Stop generating':'Send to local index'}">${s.busy?icon('stop'):icon('send','icon-sm')}</button>
      </div>
      <div class="ai-disclaim"><span id="localLink" role="status">${e(LINK[s.link])}</span> · Unsaved · Study aid, not clinical advice</div>
    </div>`;
}

function showLink(){ const el=document.getElementById('localLink'); if(el) el.textContent=LINK[state.link]; }

async function status(){
  let link='down';
  try{
    const r=await fetch('/ready',{mode:'same-origin',credentials:'omit',redirect:'error',cache:'no-store'});
    link=r.status===503?'model':r.ok&&(await r.json()).status==='ready'?'ready':'down';
  }catch(_){}
  state.link=link; showLink();
  return link;
}

function build(wrap, env){
  if(!state.enabled) return false;
  const body=wrap.querySelector('#aiBody'), old=wrap.querySelector('#localQuestion');
  const focused=!!old && old===document.activeElement;
  const pinned=!old || env.apexAtBottom(body), top=body?body.scrollTop:0;
  const page=env.apexKit(); page.full=env.apexIsFull();
  wrap.classList.remove('has-session');
  wrap.innerHTML=html(state,{e:page.e,icon:page.icon,apexLocalHtml:page.apexLocalHtml,head:root.ApexPanel.headHtml(null,Object.assign(page,{AI_GROUNDED:false}),'')});
  const q=s=>wrap.querySelector(s), input=q('#localQuestion'), clear=q('#localClear'), more=q('#localMore');
  more.onclick=()=>{
    state.open=!state.open;
    q('#aiChips').classList.toggle('open',state.open);
    more.classList.toggle('on',state.open);
    more.setAttribute('aria-expanded',state.open?'true':'false');
  };
  input.oninput=()=>{
    state.draft=input.value;
    input.style.height='auto'; input.style.height=Math.min(input.scrollHeight,120)+'px';
  };
  if(state.draft) input.oninput();
  input.onkeydown=ev=>{
    if(ev.key==='Enter'&&!ev.shiftKey&&!ev.isComposing){ ev.preventDefault(); ask(input.value,env); }
  };
  q('#localSend').onclick=()=>{ if(state.busy){ if(controller) controller.abort(); } else ask(input.value,env); };
  if(clear) clear.onclick=()=>{
    state.turns=[]; state.error=''; state.open=false; env.buildAI();
    const next=document.getElementById('localQuestion'); if(next) next.focus();
  };
  wrap.querySelectorAll('.local-pic').forEach(b=>{ b.onclick=()=>picture(state.turns[+b.dataset.turn].pictures[+b.dataset.pic],b,env); });
  if(focused&&!state.busy) input.focus();
  root.ApexPanel.keepPlace(q('#aiBody'),{pinned,top});
  env.mountApexAvatar();
  if(!asked){ asked=true; status(); }
  return true;
}

async function picture(p, el, env){
  try{
    if(!p.blob){
      const r=await fetch('/picture?name='+encodeURIComponent(p.name)+'&number='+p.number,{mode:'same-origin',credentials:'omit',redirect:'error',cache:'no-store'});
      if(!r.ok) throw new Error();
      p.blob=await r.blob();
    }
    const src=URL.createObjectURL(p.blob);
    setTimeout(()=>URL.revokeObjectURL(src),60000);
    await root.openFigures([{src,caption:p.name+' · p. '+p.page,source:'Cut from your copy by machine.'}],0,el);
  }catch(_){
    state.error='The picture could not be opened. Check that the server is running, then try again.';
    if(!env.apexAway()) env.buildAI();
  }
}

async function ask(value, env){
  const question=value.trim();
  if(!question || !state.enabled || env.aiBusy || env.apexAway()) return;
  const mine=controller=new AbortController();
  let late=false;
  env.aiBusy=true; state.busy=true; state.draft=value; state.error='';
  env.buildAI();
  const timer=setTimeout(()=>{ late=true; mine.abort(); },WAIT);
  try{
    const response=await fetch('/ask',Object.assign(request(question),{signal:mine.signal}));
    if(!response.ok){ const err=new Error(); err.status=response.status; throw err; }
    const reply=parse(await response.json());
    if(!reply) throw new Error();
    if(mine.signal.aborted) throw new Error();
    if(!env.apexAway()&&state.enabled){
      state.turns=state.turns.slice(-19).concat({question,answer:reply.answer,sources:reply.sources,pictures:reply.pictures});
      state.draft='';
    }
    state.link='ready';
  }catch(err){
    state.error=late?'The local model took too long. Your question is still here.':
      mine.signal.aborted?'Stopped. Your question is still here.':
      err.status===403?'This device is not allowed to use the local server. Check its address and your Tailscale account. Your question stayed local.':
      'Local answer unavailable. Check that the server and model are running, then try again. Your question stayed local.';
    if(!mine.signal.aborted) status();
  }finally{
    clearTimeout(timer);
    state.busy=false; env.aiBusy=false; controller=null;
    if(!env.apexAway()) env.buildAI();
  }
}

/* The provider's choice, drawn at the head of the section each time it is. True while the local references are chosen:
   the keys and models below it are Gemini's, and are not shown. */
function settings(box, env){
  let at=document.getElementById('apexProviderBox');
  if(!at){ at=document.createElement('div'); at.id='apexProviderBox'; box.parentNode.insertBefore(at,box); }
  const grounded=document.querySelector('#generalSettings [name="apexGrounded"]');
  if(grounded) grounded.parentNode.style.display=state.enabled?'none':'';
  if(state.enabled) box.innerHTML='';
  at.innerHTML=`<label>Conversation provider<select id="apexProvider"><option value="local">Local references</option><option value="cloud">Gemini · personal key</option></select></label>`+
    (state.enabled?'<p>Only typed questions go to the local index. No question bank, chat history or figures are attached. The local chat clears on switching or reloading.</p>':'');
  const choice=at.querySelector('#apexProvider');
  choice.value=state.enabled?'local':'cloud';
  choice.disabled=state.busy;
  choice.onchange=()=>{
    if(state.busy) return;
    state.enabled=choice.value==='local';
    state.turns=[]; state.draft=''; state.error='';
    env.settingsApex(); if(env.buildAI) env.buildAI();
    const again=document.getElementById('apexProvider'); if(again) again.focus();
  };
  return state.enabled;
}

root.ApexLocal={on,request,parse,html,build,ask,picture,status,settings,state};
})(typeof window !== 'undefined' ? window : this);
