/* ═════════════════════════════════════════════
   apexsetup.js — connecting Apex to a model: the setup panel's controls, wherever the panel is drawn (docs/ROADMAP.md, E1).

   This was app/systole.html's bindSetup(root, provider, switched, connected, detachCancels); the page keeps that name as one
   line, handing in APEX_SETUP_ENV. The Apex panel binds it with the defaults; Settings binds its own copy with its
   provider, and detachCancels, so that closing Settings mid-check cancels what a redrawn Apex panel would not:

     bind(env, root, provider, switched, connected, detachCancels)

   What it binds: the test of the saved connection (one generation, thirty seconds at most, its error with the key
   redacted); the key's field (a paste cleaned, Enter connects), Show/Hide, Paste (and what to do when Safari blocks the
   clipboard); the provider buttons; Connect Claude; and Connect, which refuses a key of another vendor's shape, asks the
   vendor which models the key can use where it can be asked (DISCOVER), keeps them, keeps the model asked for or picks
   one, saves, and says so. A key never appears in a message it writes: every one of them goes through keyMsg, which
   redacts the key being typed and every key saved, raw and escaped.

   env: AI() (the provider settings, written in place), PROVIDERS(), KEY_PREFIX(), MODELS() (written in place), DISCOVER(),
   aiAbort() (the reply in flight, or null), APEX_LAPSED(), AI_CFG(), ApexWire(), and the page's gemUrl, gemHeaders,
   apexSessionLapsed, apiError, e, loadClaude, checkClaudeSession, saveJSON, cleanKey, validateKey, networkErrorMsg, icon,
   switchProvider and buildAI.

   document, location, fetch, navigator.clipboard, localStorage, setTimeout and AbortController are the browser's. ES2015
   with async functions and optional chaining, as the page uses; Safari 13.4 is the floor (README). Held by
   tests/verify-apexsetup-pure.js, over a panel and a vendor written there.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function bind(env, root=document, provider=()=>env.AI().provider, switched=env.switchProvider, connected=()=>env.buildAI(), detachCancels=false){
  const find=id=>root.querySelector('#'+id);
  const test=find('aiTestGeneration');
  if(test) test.onclick=async()=>{
    const p=provider(), saved={...env.AI()[p]}, output=find('aiTestResult');
    if(!saved.key&&location.protocol==='file:'){output.textContent='Save a key before testing.';return;}
    test.disabled=true;output.textContent='Testing saved connection…';
    const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),30000);
    try{
      const response=await fetch(env.gemUrl('generate',saved.model,saved.key),{method:'POST',signal:controller.signal,headers:env.gemHeaders(saved.key,true),body:JSON.stringify({generationConfig:{maxOutputTokens:128},contents:[{role:'user',parts:[{text:'Reply with OK.'}]}]})});
      if(!test.isConnected)return;
      if(env.apexSessionLapsed(response)){output.textContent=env.APEX_LAPSED();return;}
      if(!response.ok){let message=await env.apiError(response,p);if(saved.key)message=message.split(saved.key).join('[redacted]').split(env.e(saved.key)).join('[redacted]');output.innerHTML=message;return;}
      const data=await response.json();
      const candidate=data.candidates&&data.candidates[0];
      output.textContent=candidate&&candidate.content&&candidate.content.parts&&candidate.content.parts.some(part=>part.text)
        ?'Generation succeeded with the saved connection. Quota and availability can change.'
        :'Google responded, but returned no generated text. Generation is not confirmed.';
    }catch(_){if(test.isConnected)output.textContent='Connection test could not reach the service. Check your network and try again.';}
    finally{clearTimeout(timeout);if(test.isConnected)test.disabled=false;}
  };
  const btn=find('aiSave'), inp=find('aiKey'), paste=find('aiPaste');
  const keyMsg=(text,cls)=>{const el=find('keyMsg');if(el){for(const key of [inp?.value,...Object.values(env.AI()).map(v=>v&&v.key)].filter(k=>typeof k==='string'&&k.length>4)){text=String(text).split(key).join('[redacted]').split(env.e(key)).join('[redacted]');}el.className='key-msg '+(cls||'');el.innerHTML=text;}};
  const visibility=find('aiKeyVisibility');
  if(visibility) visibility.onclick=()=>{const show=inp.type==='password';inp.type=show?'text':'password';visibility.textContent=show?'Hide key':'Show key';visibility.setAttribute('aria-pressed',String(show));};
  root.querySelectorAll('[data-prov]').forEach(b=>b.onclick=()=>switched(b.dataset.prov));
  const claude=find('claudeConnect');
  if(claude) claude.onclick=async()=>{
    claude.disabled=true;
    try{
      const adapter=await env.loadClaude(), models=await adapter.connect(env.checkClaudeSession);
      if(!claude.isConnected)return;
      if(env.aiAbort()) env.aiAbort().abort();
      env.AI().claude={models}; env.AI().provider='claude'; env.saveJSON(env.AI_CFG(),env.AI()); connected();
    }catch(err){ if(claude.isConnected) keyMsg(env.e(err.message),'bad'); }
    finally{claude.disabled=false;}
  };
  if(inp){
    inp.addEventListener('paste',()=>setTimeout(()=>{ inp.value=env.cleanKey(inp.value); },0));
    inp.addEventListener('keydown',ev=>{ if(ev.key==='Enter'){ev.preventDefault();btn.click();} });
  }
  if(paste) paste.onclick=async()=>{
    try{ const t=await navigator.clipboard.readText(); inp.value=env.cleanKey(t); keyMsg('Pasted — tap Connect.',''); }
    catch(_){ keyMsg('Clipboard blocked by Safari — paste into the field by hand.','warn'); }
  };
  if(!btn)return;
  btn.onclick=async()=>{
    const p=provider(), name=(env.PROVIDERS().find(x=>x[0]===p)||['',p])[1];
    const k=env.cleanKey(inp.value);
    if(!k&&location.protocol==='file:'){ keyMsg('Paste your key first.','warn'); return; }
    const validPrefixes=[].concat(env.KEY_PREFIX()[p]);
    if(k&&!validPrefixes.some(pfx=>k.startsWith(pfx))){
      keyMsg(`A ${name} key starts with <b>${validPrefixes.join('</b> or <b>')}</b>. That looks like a different kind of key.`,'warn');
      return;
    }
    btn.disabled=true; btn.textContent='Checking…'; keyMsg(`Verifying with ${name}…`,'');
    let model=find('aiModel').value;
    try{
      if(env.DISCOVER()[p]){
        const d=env.DISCOVER()[p];
        keyMsg(d.askMsg,'');
        const found=await d.fn(k);
        if(found.error){ keyMsg(found.error,'bad'); btn.disabled=false; btn.textContent='Connect'; return; }
        if(!found.models.length){
          /* Say what the provider actually returned. The first version of
             this asserted the project had no chat model and sent the fellow
             to a billing page they did not need — when the real fault was
             this app's own filter. A dead end that cannot show its evidence
             costs a day. */
          const saw=(found.raw||[]).slice(0,8).join(', ');
          keyMsg(`That key reached ${d.vendor}, but nothing it returned can hold a conversation.`
                +(saw?` ${d.vendor} listed: <span class="err-raw">${env.e(saw)}${found.raw.length>8?' …':''}</span>.`:` ${d.vendor} listed no models at all.`)
                +' '+d.hint,'bad');
          btn.disabled=false; btn.textContent='Connect'; return;
        }
        if(detachCancels&&!btn.isConnected)return;  // closing Settings cancels; a redrawn Apex panel does not
        env.MODELS()[p]=found.models;
        try{ localStorage.setItem(d.cacheKey,JSON.stringify(found.models)); }catch(_){}
        const asked=model, have=found.models.some(m=>m[0]===asked);
        if(!have) model=d.pickDefault(found.models);
        if(env.aiAbort()) env.aiAbort().abort();
        env.AI().provider=p; env.AI()[p]=k?{key:k,model}:{key:'',model,tiers:env.ApexWire().gemini.tiers(found.models,model)}; env.saveJSON(env.AI_CFG(),env.AI());
        const label=(found.models.find(m=>m[0]===model)||[model,model])[1];
        keyMsg(env.icon('check','icon-sm')+' Connected — '+env.e(label)
              +(have?'':' <span class="err-raw">(the model you picked is not on this key)</span>'),'good');
        setTimeout(()=>{if(!detachCancels||btn.isConnected)connected();},700);
        return;
      }
      const r=await env.validateKey(p,k,model);
      if(!r.ok){ keyMsg(await env.apiError(r,p),'bad'); btn.disabled=false; btn.textContent='Connect'; return; }
      if(detachCancels&&!btn.isConnected)return;
      env.AI().provider=p; env.AI()[p]={key:k,model}; env.saveJSON(env.AI_CFG(),env.AI());
      keyMsg(env.icon('check','icon-sm')+' Connected','good');
      setTimeout(()=>{if(!detachCancels||btn.isConnected)connected();},450);
    }catch(err){
      keyMsg(env.networkErrorMsg(err,name),'bad');
      btn.disabled=false; btn.textContent='Connect';
    }
  };
}

root.ApexSetup = { bind };

})(typeof window !== 'undefined' ? window : this);
