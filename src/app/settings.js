/* ═════════════════════════════════════════════
   settings.js — the Settings sheet (docs/ROADMAP.md, E1 part 7h; docs/ARCHITECTURE.md, "What is left (E1 part 7)").

   The sheet a fellow opens from the gear: reading, appearance, the Home heart, Apex, and this device. It was
   app/systole.html's openSettings() and closeSettings() with what they draw and what its controls do, moved as they stood:
   undoing the renames (env.NAME() back to NAME, env.f( back to f() gives back the page's text exactly, but for the two
   locals each markup-drawing function keeps (const icon=env.icon, const e=env.e) so its markup still reads ${icon(...)}.
   The page keeps every name as one line, so its actions, its handlers and the suites that call them from inside the page
   are unchanged; this module reaches each of them through SETTINGS_ENV's arrow, never a call of its own, so a suite that
   replaces one is still the one reached.

     openSettings(env, section)       the sheet drawn, filled and opened, focus moved into it; a second open focuses it
     closeSettings(env)               the sheet taken down, what it made inert given back, Apex redrawn, focus returned
     readSizeHtml(env), readWidthHtml(env)   the two rows of steps; syncSettingsControls(env) sets each select to what holds
     updateDisplaySetting(key, value, env), resetDisplaySettings(env)   a display choice kept and applied; all of it reset
     setHeartModel, setHomeWallpaper, setHeartMotion (v, env)   the Home heart's choices
     setApexOpens(v, env), setApexGrounded(want, env), apexOpensFull(env), aiSettings(env)   Apex's choices
     settingsApex(env, p), settingsDevice(env), refreshSettingsThemes(env)   the sheet's Apex, device and theme parts
     buildStamp(), settingsSpy(box), settingsJump(id)   the build's stamp, the section in view, a jump to a section

   Where the sheet's focus returns, and which provider it shows, are this module's. Each function reads the browser's
   own names (document, window, navigator, localStorage) as the page did. ES2015 and Safari 13.4 are the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

let settingsReturnFocus=null, settingsProvider=null;

function readWidthHtml(env){
  const cur=env.readWidth();
  return `<div class="theme-menu-h" id="readWidthH">Reading width</div>
    <div class="read-row" role="group" aria-labelledby="readWidthH">${env.READ_WIDTHS().map((label,i)=>
      `<button class="width-opt${i===cur?' on':''}" type="button" role="menuitemradio" tabindex="${i===cur?0:-1}" aria-checked="${i===cur}" data-width="${i}"
        aria-label="${label}" title="${label}" data-action="setReadWidth"><span class="width-glyph" style="width:${[8,12,16,20][i]}px"></span></button>`).join('')}</div>`;
}

function readSizeHtml(env){
  const cur=env.readSize();
  return `<div class="theme-menu-h" id="readSizeH">Text size</div>
    <div class="read-row" role="group" aria-labelledby="readSizeH">${env.READ_SIZES().map((label,i)=>
      `<button class="read-opt${i===cur?' on':''}" type="button" role="menuitemradio" tabindex="${i===cur?0:-1}" aria-checked="${i===cur}" data-read="${i}"
        aria-label="${label}" title="${label}" data-action="setReadSize"><span style="font-size:${[13,16,19,23][i]}px">A</span></button>`).join('')}</div>`;
}

function updateDisplaySetting(key,value,env){
  if(key==='width'){env.setReadWidth(['narrow','standard','wide','full'].indexOf(value));return;}
  const restore=env.readingAnchor(),v=env.displaySettings();v[key]=value;delete v.width;
  try{localStorage.setItem(env.DISPLAY_KEY(),JSON.stringify(v));}catch(_){}
  env.applyDisplaySettings();restore();env.syncSettingsControls();
}

function syncSettingsControls(env){
  const box=document.getElementById('generalSettings');if(!box)return;
  const v=env.displaySettings();
  box.querySelector('[name="layout"]').value=v.layout;
  const pen=box.querySelector('[name="pencil"]'); if(pen) pen.value=v.pencil;
  const gr=box.querySelector('[name="apexGrounded"]'); if(gr) gr.value=env.AI_GROUNDED()?'grounded':'open';
  const op=box.querySelector('[name="apexOpens"]'); if(op) op.value=env.apexOpensFull()?'full':'side';
  const hm=box.querySelector('[name="heartModel"]'); if(hm) hm.value=env.prefersSteampunk()?'steampunk':'anatomical';
  const mo=box.querySelector('[name="heartMotion"]'); if(mo) mo.value=env.atlasPaused()?'paused':'on';
  const hw=box.querySelector('[name="homeWallpaper"]'); if(hw) hw.value=env.homeWallpaper();
}

function setHeartModel(v,env){
  try { localStorage.setItem('systole.heartModel',v==='anatomical'?'anatomical':'steampunk'); } catch(_) {}
  env.syncHomeMotion();env.syncSettingsControls();
}

function setHomeWallpaper(v,env){
  try { localStorage.setItem('systole.wallpaper',env.Wallpaper().KINDS.indexOf(v)>0?v:'none'); } catch(_) {}
  env.syncHomeMotion();env.syncSettingsControls();
}

function setHeartMotion(v,env){ if((v==='paused')!==env.atlasPaused()) env.toggleAtlasMotion(); env.syncSettingsControls(); }

function buildStamp(){
  const w=document.createTreeWalker(document.head||document.documentElement,NodeFilter.SHOW_COMMENT);
  for(let n=w.nextNode();n;n=w.nextNode()){const m=/systole-build ([0-9a-f]+) commit (\S+)(?: release (\S+))?/.exec(n.data);if(m)return {build:m[1],commit:m[2],release:m[3]||''};}
  return window.SYSTOLE_BUILD||null;
}

function settingsDevice(env){
  const e=env.e;
  const box=document.getElementById('settingsDevice');if(!box)return;
  const st=env.buildStamp(), installed=document.documentElement.classList.contains('installed');
  const kind=navigator.serviceWorker?.controller?(installed?'Home Screen app, offline':'Web app in a browser tab, offline'):(location.protocol==='file:'?'Single file':(installed?'Home Screen app':'Browser tab'));
  const row=(k,v,id)=>`<div><dt>${k}</dt><dd${id?` id="${id}"`:''}>${e(String(v))}</dd></div>`;
  box.innerHTML=row('Systole',st?(st.release?'Release '+st.release:'Build '+st.build):'Development build')+
    (st?row('Build',st.build+' · commit '+st.commit):'')+row('Running as',kind)+
    row('Question bank',(env.BANK()&&env.BANK().name?env.BANK().name+' · ':'')+env.TOTAL_Q()+' questions in '+env.CHAPTERS().length+' chapters')+
    row('Storage',env.storageLine())+row('Space used','measuring…','settingsSpace')+
    row('Screen',Math.round(innerWidth)+' × '+Math.round(innerHeight)+' points at '+(devicePixelRatio||1)+'×'+(navigator.onLine===false?' · offline now':''));
  const mb=n=>n>=1e9?(n/1e9).toFixed(1)+' GB':Math.max(0.1,n/1e6).toFixed(1)+' MB';
  const space=document.getElementById('settingsSpace');
  if(navigator.storage?.estimate) navigator.storage.estimate().then(x=>{ if(space?.isConnected) space.textContent=mb(x.usage||0)+' of '+mb(x.quota||0)+' this browser allows'; }).catch(()=>{ if(space) space.textContent='not reported by this browser'; });
  else if(space) space.textContent='not reported by this browser';
}

function settingsSpy(box){
  const nav=[...box.querySelectorAll('.set-nav button')];
  const mark=()=>{ const head=box.querySelector('header'), y=box.scrollTop+(head?head.offsetHeight:0)+24; let cur=nav[0];
    for(const b of nav){ const h=document.getElementById(b.dataset.to), sec=h&&(h.closest('section')||h); if(sec&&sec.offsetTop<=y) cur=b; }
    // Scrolled to the foot, the last section is the one in view even when it is too short to reach the top.
    if(box.scrollTop>0&&box.scrollTop+box.clientHeight>=box.scrollHeight-2) cur=nav[nav.length-1];
    nav.forEach(b=>b===cur?b.setAttribute('aria-current','true'):b.removeAttribute('aria-current')); };
  // Marked once the dialog is open and laid out: before showModal() every height here is 0.
  box.addEventListener('scroll',mark,{passive:true}); requestAnimationFrame(mark);
}

function refreshSettingsThemes(env){
  const box=document.getElementById('settingsThemes');if(!box)return;
  const focused=box.contains(document.activeElement);
  /* One radiogroup, its themes on Themes.SHELVES (D3): a heading and a group per shelf, so the arrows still walk every
     theme in turn. */
  const all=env.THEMES(), T=window.Themes;
  box.innerHTML=T.SHELVES.map(([k,name])=>{ const on=all.filter(t=>T.shelf(t)===k); return on.length?`<div class="theme-shelf-h" id="themeShelf-${k}">${name}</div>
    <div class="theme-shelf" role="group" aria-labelledby="themeShelf-${k}">${on.map(t=>env.themeOptHtml(t).replace('role="menuitemradio"','role="radio"')).join('')}</div>`:''; }).join('');
  /* Auto's pairs (D4): one radio each, the pair Auto draws with checked. Choosing one chooses Auto too. */
  const pairs=document.getElementById('settingsAutoPair'), cur=env.autoPair(), pf=pairs&&pairs.contains(document.activeElement);
  if(pairs) pairs.innerHTML=T.PAIRS.map(([k,name,lt,dk])=>{ const on=k===cur, n=id=>env.THEMES().find(t=>t.id===id).name;
    return `<button type="button" class="pair-opt${on?' on':''}" role="radio" tabindex="${on?0:-1}" aria-checked="${on}" data-pair="${k}" data-action="setAutoPair"
      aria-label="${name}: ${n(lt)} by day, ${n(dk)} by night"><span class="pair-sw" aria-hidden="true"><i class="pair-half" data-swatch="${lt}"></i><i class="pair-half" data-swatch="${dk}"></i></span>${name}</button>`; }).join('');
  if(pf)pairs.querySelector('[aria-checked="true"]')?.focus();
  /* Auto's tile draws its pair: Home halved, the light theme's day on the left and the dark one's night on the right. */
  const [,,day,night]=T.pairOf(cur), sw=box.querySelector('[data-theme-id="auto"] .theme-sw'), home=sw&&sw.innerHTML;
  if(sw) sw.innerHTML=[day,night].map(id=>`<span class="pv-half pair-half" data-swatch="${id}"><span class="pv-full">${home}</span></span>`).join('');
  if(focused)box.querySelector('[aria-checked="true"]')?.focus();
}

function closeSettings(env){
  const box=document.getElementById('generalSettings');if(!box)return;
  if(typeof box.close==='function')box.close();box.remove();document.getElementById('settingsBackdrop')?.remove();
  document.querySelectorAll('[data-settings-inert]').forEach(el=>{env.setInert(el,false);el.removeAttribute('data-settings-inert');const hidden=el.getAttribute('data-settings-hidden');if(hidden==='missing')el.removeAttribute('aria-hidden');else if(hidden!==null)el.setAttribute('aria-hidden',hidden);el.removeAttribute('data-settings-hidden');});settingsProvider=null;
  if(env.buildAI)env.buildAI();  // a key connected or removed in Settings changes what the Apex panel shows
  const target=settingsReturnFocus?.isConnected&&settingsReturnFocus!==document.body?settingsReturnFocus:document.getElementById('settingsBtn');target?.focus();
}

function settingsApex(env,p=env.AI().provider){
  const box=document.getElementById('settingsApex');if(!box)return;
  settingsProvider=p;
  if(p==='claude'){
    box.innerHTML=env.setupHtml(p)+'<button type="button" class="btn" data-action="settingsMemory">Apex memory</button>';
    env.bindSetup(box,()=>settingsProvider,env.settingsApex,()=>env.settingsApex(env.AI().provider),true); return;
  }
  box.innerHTML=env.setupHtml(p)+`<p role="status">${env.AI()[p].key?'A personal key is saved on this device.':p==='gemini'&&env.apexHosted()?'Using the site connection.':'No personal key saved.'}</p>
    <button type="button" class="btn" id="removeApexKey">Remove saved key</button>
    <div id="removeApexConfirm" hidden><p>Remove this provider's saved key from this device?</p>
      <button type="button" class="btn" id="confirmRemoveApexKey">Remove key</button>
      <button type="button" class="btn" id="cancelRemoveApexKey">Cancel</button></div>
    <button type="button" class="btn" data-action="settingsMemory">Apex memory</button>`;
  env.bindSetup(box,()=>settingsProvider,env.settingsApex,()=>{if(document.getElementById('settingsApex'))env.settingsApex(env.AI().provider);},true);
  const remove=box.querySelector('#removeApexKey'),confirmation=box.querySelector('#removeApexConfirm');
  const cancel=box.querySelector('#cancelRemoveApexKey');
  remove.onclick=()=>{confirmation.hidden=false;cancel.focus();};
  cancel.onclick=()=>{confirmation.hidden=true;remove.focus();};
  box.querySelector('#confirmRemoveApexKey').onclick=()=>{
    env.AI()[p].key='';env.saveJSON(env.AI_CFG(),env.AI());env.settingsApex(p);
    document.getElementById('removeApexKey')?.focus();
  };
}

function resetDisplaySettings(env){
  try{localStorage.removeItem(env.DISPLAY_KEY());localStorage.removeItem(env.READ_KEY());}catch(_){}
  try{localStorage.removeItem(window.Themes.PAIR_KEY);}catch(_){}
  env.S().theme='auto';env.applyTheme();env.save();env.notifyThemeRenderers();env.setReadSize(0);env.setReadWidth(env.WIDTH_DEFAULT());env.applyDisplaySettings();env.syncSettingsControls();env.refreshSettingsThemes();env.render();
}

function settingsJump(id){
  const box=document.getElementById('generalSettings'), h=document.getElementById(id); if(!box||!h) return;
  const head=box.querySelector('header'), sec=h.closest('section')||h;
  box.scrollTop=Math.max(0,sec.offsetTop-(head?head.offsetHeight:0)-8);
  h.focus({preventScroll:true});
}

function openSettings(env,section='reading'){
  const icon=env.icon;
  if(document.getElementById('generalSettings')){document.getElementById(section==='apex'?'apexSettingsHeading':'settingsTitle')?.focus();return;}
  settingsReturnFocus=document.activeElement;
  const box=document.createElement('dialog');box.id='generalSettings';box.setAttribute('aria-labelledby','settingsTitle');box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');
  /* A head with the way to each section, and each section a card with its own icon and a line saying what it holds
     (the owner's choice of November 2026). Drawn, not blurred: gradients and borders, no filter over what is behind. */
  box.innerHTML=`<header><div class="set-brand"><span class="set-mark" aria-hidden="true">${icon('nav-settings')}</span><div><h2 id="settingsTitle" tabindex="-1">Settings</h2><p class="set-sub">Kept on this iPad</p></div></div><button type="button" class="icon-btn" data-action="closeSettings" aria-label="Close settings">${icon('x')}</button></header>
      <nav class="set-nav" aria-label="Settings sections"><button type="button" data-action="settingsJump" data-to="readingSettingsHeading">${icon('set-reading')}Reading</button><button type="button" data-action="settingsJump" data-to="appearanceSettingsHeading">${icon('set-appearance')}Appearance</button><button type="button" data-action="settingsJump" data-to="heartSettingsHeading">${icon('set-heart')}Home heart</button><button type="button" data-action="settingsJump" data-to="apexSettingsHeading">${icon('set-apex')}Apex</button><button type="button" data-action="settingsJump" data-to="deviceSettingsHeading">${icon('set-device')}This device</button></nav>
    <section aria-labelledby="readingSettingsHeading"><h3 id="readingSettingsHeading" tabindex="-1"><span class="set-ico" aria-hidden="true">${icon('set-reading')}</span>Reading</h3><p class="set-lede">How a question sits on the screen, and the tools on it.</p>
      <label>Question layout<select name="layout" data-action="setLayout"><option value="focused">Focused</option><option value="split">Side by side</option></select></label>
      <p>Side by side appears after answering when both columns have room to read comfortably.</p>
      <label>Pencil tools on questions<select name="pencil" data-action="setPencil"><option value="off">Off</option><option value="on">On</option></select></label>
      <p>On shows the pencil button on each question, for writing and highlighting with an Apple Pencil or a finger.</p>
      ${env.readSizeHtml().split('role="menuitemradio"').join('role="radio"').replace('role="group"','role="radiogroup"')}
      ${env.readWidthHtml().split('role="menuitemradio"').join('role="radio"').replace('role="group"','role="radiogroup"')}</section>
    <section aria-labelledby="appearanceSettingsHeading"><h3 id="appearanceSettingsHeading" tabindex="-1"><span class="set-ico" aria-hidden="true">${icon('set-appearance')}</span>Appearance</h3><p class="set-lede">The theme Systole is drawn in.</p><div id="settingsThemes" role="radiogroup" aria-label="Theme"></div>
      <div class="theme-shelf-h" id="autoPairH">Auto follows your device between</div><div id="settingsAutoPair" role="radiogroup" aria-labelledby="autoPairH"></div>
      <button type="button" class="btn" data-action="resetDisplaySettings">Reset display settings</button></section>
    <section aria-labelledby="heartSettingsHeading"><h3 id="heartSettingsHeading" tabindex="-1"><span class="set-ico" aria-hidden="true">${icon('set-heart')}</span>Home heart</h3><p class="set-lede">The heart that beats on Home, and whether it moves. A tap on the heart pauses it too.</p>
      ${window.HERO_MEDICAL_ASSET?`<label>Heart model<select name="heartModel" data-action="setHeartModel"><option value="steampunk">Mechanical (steampunk)</option><option value="anatomical">Anatomical</option></select></label>`:''}
      <label>Motion<select name="heartMotion" data-action="setHeartMotion"><option value="on">Beating</option><option value="paused">Paused</option></select></label>
      <label>Home wallpaper<select name="homeWallpaper" data-action="setHomeWallpaper"><option value="none">None</option><option value="dusk">Dusk landscape</option><option value="aurora">Aurora night</option><option value="fireflies">Fireflies</option></select></label>
      <p>A live scene behind Home's cards, at up to 30 frames a second, and still while motion is paused. The dusk sky follows your clock. While one is on, the cards are solid, so no words sit on it.</p>
      <p>With Reduce Motion on in iPadOS, the heart stays still whatever is chosen here.</p>
      ${window.HERO_MEDICAL_ASSET?`<button type="button" class="btn" data-action="inspectEngine" aria-haspopup="dialog">Inspect the engine</button>`:''}
      ${window.HERO_MEDICAL_ASSET?`<p class="set-credit">The mechanical heart is <a href="https://sketchfab.com/3d-models/heart-of-the-problem-medical-ed0017ddb16b41dc87b8746e1759d2d1" target="_blank" rel="noopener noreferrer">Heart of the Problem – medical</a> by Brian Trepanier, licensed CC BY 4.0; its mesh is simplified, and the pump and steam are added.</p>`:''}</section>
    <section aria-labelledby="apexSettingsHeading"><h3 id="apexSettingsHeading" tabindex="-1"><span class="set-ico" aria-hidden="true">${icon('set-apex')}</span>Apex AI</h3><p class="set-lede">Where the tutor answers from, how it opens, and its connection.</p>
      <label>Apex answers from<select name="apexGrounded" data-action="setApexGrounded"><option value="open">Its own knowledge</option><option value="grounded">Your reference notes only</option></select></label>
      <label>Apex opens<select name="apexOpens" data-action="setApexOpens"><option value="side">Beside the question</option><option value="full">Full screen</option></select></label>
      <p>Close Apex by its name at the top of its panel, or with Escape.</p>
      <div id="settingsApex"></div></section>
    <section aria-labelledby="deviceSettingsHeading"><h3 id="deviceSettingsHeading" tabindex="-1"><span class="set-ico" aria-hidden="true">${icon('set-device')}</span>This device</h3><p class="set-lede">What is installed here, what it keeps, and its backup.</p>
      <dl class="set-facts" id="settingsDevice"></dl>
      <div class="set-actions"><button type="button" class="btn" data-action="exportMarkup">Export everything</button><button type="button" class="btn" data-action="exportMarkup" data-encrypted="true">Export encrypted backup</button><button type="button" class="btn" data-action="importMarkup">Import backup</button></div>
      <p>Progress, ink, notes and the review schedule live only on this device. Export a backup before clearing Safari's data or changing iPad. Reset progress is in Brain, under Progress.</p></section>
    <footer><p>© 2026 Dr Fahad Khan, FCPS Cardiology. All rights reserved in the Systole app.</p></footer>`;
  document.body.append(box);env.syncSettingsControls();env.refreshSettingsThemes();env.settingsApex();env.settingsDevice();env.settingsSpy(box);
  box.addEventListener('cancel',ev=>{ev.preventDefault();env.closeSettings();});
  box.addEventListener('click',ev=>{if(ev.target===box){const r=box.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)env.closeSettings();}});
  box.addEventListener('keydown',ev=>{
    // Settings owns its keys; quiz shortcuts must never receive them.
    ev.stopPropagation();
    if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();env.closeSettings();return;}
    if(ev.key==='Tab'){
      const items=[...box.querySelectorAll('button,input,select,[tabindex="0"]')].filter(el=>!el.disabled&&el.getClientRects().length);
      const first=items[0],last=items[items.length-1];
      if(ev.shiftKey&&(document.activeElement===first||!items.includes(document.activeElement))){ev.preventDefault();last?.focus();}
      else if(!ev.shiftKey&&document.activeElement===last){ev.preventDefault();first?.focus();}
    }
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(ev.key)||ev.target.getAttribute('role')!=='radio')return;
    const group=ev.target.closest('[role="radiogroup"]');if(!group)return;
    const radios=[...group.querySelectorAll('[role="radio"]')],i=radios.indexOf(ev.target);
    const n=ev.key==='Home'?0:ev.key==='End'?radios.length-1:(i+(['ArrowLeft','ArrowUp'].includes(ev.key)?-1:1)+radios.length)%radios.length;
    ev.preventDefault();radios[n].click();group.querySelectorAll('[role="radio"]')[n]?.focus();
  });
  if(typeof box.showModal==='function')box.showModal();
  else {
    const backdrop=document.createElement('div');backdrop.id='settingsBackdrop';backdrop.onclick=env.closeSettings;document.body.insertBefore(backdrop,box);
    for(const el of document.body.children){if(el!==box&&el!==backdrop&&!el.hasAttribute('inert')&&!el.inert){env.setInert(el,true);el.setAttribute('data-settings-inert','');el.setAttribute('data-settings-hidden',el.getAttribute('aria-hidden')??'missing');el.setAttribute('aria-hidden','true');}}
    box.setAttribute('open','');
  }
  document.getElementById(section==='apex'?'apexSettingsHeading':'settingsTitle').focus();
}

function aiSettings(env){ env.openSettings('apex'); }

function setApexOpens(v,env){
  try{ localStorage.setItem(env.APEX_OPENS(),v==='full'?'full':'side'); }catch(_){}
  const sh=document.getElementById('shell');
  if(sh&&sh.classList.contains('ai-open')&&env.apexIsFull()!==(v==='full')) env.toggleApexFull();
}

function setApexGrounded(want,env){
  if(want!==env.AI_GROUNDED()) env.toggleGrounded();
  env.syncSettingsControls();
}

function apexOpensFull(env){ try{ return localStorage.getItem(env.APEX_OPENS())==='full'; }catch(_){ return false; } }

root.SettingsScreen = { readWidthHtml, readSizeHtml, updateDisplaySetting, syncSettingsControls, setHeartModel, setHomeWallpaper, setHeartMotion, buildStamp, settingsDevice, settingsSpy, refreshSettingsThemes, closeSettings, settingsApex, resetDisplaySettings, settingsJump, openSettings, aiSettings, setApexOpens, setApexGrounded, apexOpensFull };
})(typeof window !== 'undefined' ? window : this);
