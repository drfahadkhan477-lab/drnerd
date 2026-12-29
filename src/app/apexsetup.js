/* ═════════════════════════════════════════════
   apexsetup.js — connecting Apex to a model: the setup panel's controls, wherever the panel is drawn (docs/ROADMAP.md, E1).

   This was app/systole.html's bindSetup(root, provider, switched, connected, detachCancels); the page keeps that name as one
   line, handing in APEX_SETUP_ENV. The Apex panel binds it with the defaults; Settings binds its own copy with its
   provider, and detachCancels, so that closing Settings mid-check cancels what a redrawn Apex panel would not:

     bind(env, root, provider, switched, connected, detachCancels)

     html(env, p)   the panel's markup for provider p (by default the one in use): the provider buttons (only Gemini where
                    the app is opened as a file), and for hosted Claude its connect button and the models it found; for a
                    key, the field (placeholder from the vendor's key shape, the saved key escaped), Paste and Connect; and once
                    there is a connection (a key, or this site's for Gemini) Show, the test and the model picker too.
                    Before one, the picker is there but hidden, since Connect reads it. icon and e are taken from env as locals, so its buttons read as the
                    page's did and verify-ui-pure's scan of icon-only buttons sees them. It was the page's setupHtml().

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

/* No relay behind this copy (ApexWire.noRelay: a file:// page, or the public build), so only a typed key works. Read
   here rather than through env.ApexWire(), which html()'s callers do not hand in; the rule is the same two clauses. */
const noRelay=()=>location.protocol==='file:'||root.SYSTOLE_PUBLIC===true||!!root.ApexLocal;

/* Said after Connect when the settings could not be stored (src/core/progress.js write() answered false): the connection
   works in this page, and a reload would not have it. */
const NOT_STORED=' <span class="err-raw">(but it could not be stored on this device or in this tab, so a reload will not keep it)</span>';
function bind(env, root=document, provider=()=>env.AI().provider, switched=env.switchProvider, connected=()=>env.buildAI(), detachCancels=false){
  const find=id=>root.querySelector('#'+id);
  const test=find('aiTestGeneration');
  if(test) test.onclick=async()=>{
    const p=provider(), saved={...env.AI()[p]}, output=find('aiTestResult');
    if(!saved.key&&noRelay()){output.textContent='Save a key before testing.';return;}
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
  // Provider errors already contain escaped text. Permit only the literal
  // formatting tokens used by the help copy. Keep the app icon separate.
  const helpTags=new Set(['<b>','</b>','<span class="err-raw">','</span>',
    '<details class="err-help">','</details>','<summary>','</summary>','<ul>','</ul>','<li>','</li>']);
  const keyMsg=(text,cls)=>{
    const el=find('keyMsg');
    if(!el)return;
    const keys=[inp?.value,...Object.values(env.AI()).map(v=>v&&v.key)]
      .filter(k=>typeof k==='string'&&k.length>4).sort((a,b)=>b.length-a.length);
    let message=String(text);
    for(const key of keys) message=message.split(env.e(key)).join('[redacted]').split(key).join('[redacted]');
    const safe=message.replace(/<[^<>]*>|</g,tag=>helpTags.has(tag)?tag:env.e(tag));
    el.className='key-msg '+(cls||'');
    el.innerHTML=(cls==='good'?env.icon('check','icon-sm')+' ':'')+safe;
  };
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
      env.APEX_SHARING().revoke();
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
    /* Remembered only when asked (src/core/aikeys.js): an unticked box keeps the key for this session alone. */
    const rememberBox=find('aiRemember'), remember=!!(k&&rememberBox&&rememberBox.checked);
    if(!k&&noRelay()){ keyMsg('Paste your key first.','warn'); return; }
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
        env.APEX_SHARING().revoke();
        env.AI().provider=p; env.AI()[p]=k?{key:k,model,remember}:{key:'',model,tiers:env.ApexWire().gemini.tiers(found.models,model)};
        const stored=env.saveJSON(env.AI_CFG(),env.AI());
        const label=(found.models.find(m=>m[0]===model)||[model,model])[1];
        keyMsg('Connected — '+env.e(label)
              +(have?'':' <span class="err-raw">(the model you picked is not on this key)</span>')+(stored===false?NOT_STORED:''),stored===false?'bad':'good');
        setTimeout(()=>{if(!detachCancels||btn.isConnected)connected();},700);
        return;
      }
      const r=await env.validateKey(p,k,model);
      if(!r.ok){ keyMsg(await env.apiError(r,p),'bad'); btn.disabled=false; btn.textContent='Connect'; return; }
      if(detachCancels&&!btn.isConnected)return;
      env.APEX_SHARING().revoke();
      env.AI().provider=p; env.AI()[p]={key:k,model,remember};
      const stored=env.saveJSON(env.AI_CFG(),env.AI());
      keyMsg('Connected'+(stored===false?NOT_STORED:''),stored===false?'bad':'good');
      setTimeout(()=>{if(!detachCancels||btn.isConnected)connected();},450);
    }catch(err){
      keyMsg(env.networkErrorMsg(err,name),'bad');
      btn.disabled=false; btn.textContent='Connect';
    }
  };
}

function html(env, p=env.AI().provider){
  const icon=env.icon, e=env.e;
  const meta=env.PROVIDERS().find(x=>x[0]===p);
  const models=env.MODELS()[p], active=env.AI()[p];
  const onSite=!noRelay();
  const connected=!!active.key||(onSite&&p==='gemini');   // there is something to test, show or choose a model for
  const buttons=env.PROVIDERS().filter(([id])=>onSite||id==='gemini').map(([id,name,tag])=>
    `<button class="prov-pick${id===p?' on':''}" data-prov="${id}"><span class="pp-name">${e(name)}</span><span class="pp-tag">${e(tag)}</span></button>`).join('');
  if(p==='claude') return `<div class="setup"><h2>Hosted Claude</h2><div class="prov-row">${buttons}</div>
    <p>Connect through this site to discover its models. Apex sends your prompt, relevant study context and attached figures to Anthropic when you ask Claude.</p>
    ${active.models.tutor?`<p>Summary · ${e(active.models.small)}<br>Tutoring · ${e(active.models.tutor)}<br>Figures and multi-step reasoning · ${e(active.models.deep)}</p>`:''}
    <button class="btn btn-next" id="claudeConnect">Connect Claude</button><div id="keyMsg" role="status"></div></div>`;
  return `<div class="setup">
    <div class="setup-hero">
      <div class="setup-mark">${icon("heart-pulse","icon-xl")}</div>
      <h2>${onSite?'Provider settings':'One-time setup'}</h2>
      <p>${onSite?'Gemini uses this site\'s connection when no personal Gemini key is saved. Add a key below to use your own account or another provider.':'Apex answers through a provider, with a key you own.'}</p>
    </div>
    <div class="prov-row">${buttons}</div>
    <div class="key-row">
      <input id="aiKey" aria-label="API key" type="password" placeholder="${env.KEY_PREFIX()[p]?(Array.isArray(env.KEY_PREFIX()[p])?env.KEY_PREFIX()[p][0]:env.KEY_PREFIX()[p])+'...':'Paste your key'}" autocomplete="off"
        spellcheck="false" autocapitalize="off" inputmode="text" value="${e(active.key)}">
      <button class="key-paste" id="aiPaste" title="Paste from clipboard">${icon("clipboard","icon-sm")}</button>
    </div>
    <label class="key-remember"><input type="checkbox" id="aiRemember"${active.remember===true?' checked':''}> Remember this key on this device</label>
    ${connected?'<button type="button" class="btn" id="aiKeyVisibility" aria-pressed="false">Show key</button>':''}
    <div id="keyMsg" class="key-msg" role="status"></div>
    ${connected?`    <p>Active connection: ${active.key?(active.remember===true?'This device’s saved key':'This session’s key'):onSite?'Hosted key':'No key configured'} · ${e(active.model||'No model selected')}</p>
    <button type="button" class="btn" id="aiTestGeneration">Test saved connection</button>
    <p class="note">Sends a small test prompt using the saved model. Uses API allowance; your notes and questions are not included.</p>
    <p id="aiTestResult" role="status">Generation has not been tested here.</p>`:''}
    <select id="aiModel" aria-label="Model"${connected?'':' hidden'}>${models.map(m=>`<option value="${e(m[0])}"${active.model===m[0]?' selected':''}>${e(m[1])}</option>`).join('')}</select>
    <button class="btn btn-next" id="aiSave" style="width:100%;margin-top:10px">Connect</button>
    <div class="note" id="setupNote">${meta[3]} Kept in this tab for this session, not on the device, unless you tick Remember. A browser that restores the tab may restore it too; sent only to the provider you picked, never written into this file.</div>
  </div>`;
}

root.ApexSetup = { bind, html };

})(typeof window !== 'undefined' ? window : this);
