'use strict';
const path=require('path');
const {launch}=require('./_engine');
const {booted,quiet}=require('./_render');
const {onDeath,watch}=require('./_deathnote');
const target=process.argv[2];
if(!target){console.error('usage: node tests/verify-settings.js <build.html | URL>');process.exit(1);}
const URL=/^https?:\/\//.test(target)?target:'file://'+path.resolve(target);
let failed=0,passed=0,section='startup';const errors=[],events=[];
const die=onDeath(()=>({section,checks:passed+failed,errors,events}));
let browser;
const negative=process.env.NEGATIVE_CHECK||'';
(async()=>{
 browser=await launch();const page=watch(await browser.newPage({viewport:{width:1194,height:834}}),events,'settings');
 /* Ten seconds is for a control to answer. Loading the app is not that: the build from the licensed bank is
    about 98 MB, and the private gate of 23 November 2026 failed this suite at its first goto under the ten
    seconds, then passed it alone with the load wait every other suite gives (200 s). The page load is a
    precondition, so navigation gets that wait and everything else keeps ten seconds. */
 page.setDefaultTimeout(10000);page.setDefaultNavigationTimeout(200000);page.on('pageerror',e=>errors.push(e.message));

 const ok=(name,value)=>{console.log((value?'PASS ':'FAIL ')+name);value?passed++:failed++;};
 // Capture live nodes rather than HTML: restoring a deliberately broken control
 // must retain its listeners, pending request handlers and the surrounding app.
 const check=async(name,measure,defect,index)=>{
   section=name;ok(name,await measure());
   if(negative!=='all'&&negative!==String(index))return;
   await page.evaluate(()=>{
     window.__settingsProbe={nodes:[...document.querySelectorAll('*')].map(el=>({el,attrs:[...el.attributes].map(a=>[a.name,a.value]),children:[...el.childNodes],value:el.value})),storage:{...localStorage},key:AI.gemini.key,qIdx:S.qIdx,focus:document.activeElement};
   });
   const errorCount=errors.length;
   try{
     await defect();const caught=!(await measure());
     console.log((caught?'FAIL ':'MISSED ')+name+' [injected negative control]');
     if(!caught)failed++;
   }finally{
     errors.length=errorCount;
     await page.evaluate(()=>{
       const s=window.__settingsProbe;
       for(const n of s.nodes){
         const now=[...n.el.childNodes];if(now.length!==n.children.length||now.some((x,i)=>x!==n.children[i]))n.el.replaceChildren(...n.children);
         for(const a of [...n.el.attributes])if(!n.attrs.some(([k])=>k===a.name))n.el.removeAttribute(a.name);
         for(const [k,v] of n.attrs)if(n.el.getAttribute(k)!==v)n.el.setAttribute(k,v);
         if(n.value!==undefined)n.el.value=n.value;
       }
       localStorage.clear();for(const [k,v] of Object.entries(s.storage))localStorage.setItem(k,v);
       AI.gemini.key=s.key;S.qIdx=s.qIdx;s.focus?.focus();delete window.__settingsProbe;
     });
   }
 };

 await page.goto(URL);await booted(page);await quiet(page);
 await page.evaluate(()=>{startAdhocQuiz([POOL.find(q=>!q.bad)],null);});await quiet(page);
 await page.click('#settingsBtn');
 await check('Settings opens with reading, appearance, Home heart, Apex and This device sections',async()=>await page.evaluate(()=>{const d=document.querySelector('#generalSettings');return !!d&&d.open&&[...d.querySelectorAll('section h3')].map(h=>h.id).join()==='readingSettingsHeading,appearanceSettingsHeading,heartSettingsHeading,apexSettingsHeading,deviceSettingsHeading';}),async()=>{await page.evaluate(()=>{document.querySelector('#generalSettings section').remove()});},1);
 await page.selectOption('[name="layout"]','split');
 await check('layout preference does not reveal an unanswered explanation',async()=>await page.evaluate(()=>!S.answered&&!document.querySelector('.reveal-card')&&!document.querySelector('.reading-split')),async()=>{await page.evaluate(()=>{document.querySelector('.reading-question').insertAdjacentHTML('beforeend','<div class="reveal-card">Premature answer</div>')});},2);
 await page.evaluate(()=>closeSettings());await page.evaluate(()=>selectOpt(S.questions[S.qIdx].ci));await quiet(page);
 await check('answered landscape question uses two real columns',async()=>await page.evaluate(()=>{const a=document.querySelector('.reading-question').getBoundingClientRect(),b=document.querySelector('.reading-explanation').getBoundingClientRect();return b.left>=a.right&&Math.abs(a.top-b.top)<2;}),async()=>{await page.evaluate(()=>{document.querySelector('.reading-columns').style.display='block'});},3);
 await page.setViewportSize({width:390,height:844});await quiet(page);
 await check('phone falls back without losing split preference',async()=>await page.evaluate(()=>!document.querySelector('.reading-split')&&displaySettings().layout==='split'),async()=>{await page.evaluate(()=>{document.querySelector('#app').classList.add('reading-split')});},4);
 await page.evaluate(()=>openSettings());await page.click('.read-opt[data-read="3"]');
 await check('text size applies without replacing the answered question',async()=>await page.evaluate(()=>S.answered&&document.documentElement.dataset.read==='3'&&document.querySelector('#generalSettings').open),async()=>{await page.evaluate(()=>{document.documentElement.removeAttribute('data-read')});},5);
 /* Brightness and contrast were sliders here until the owner removed them (December 2026). */
 await check('Settings offers no brightness or contrast slider',async()=>await page.evaluate(()=>{const box=document.querySelector('#generalSettings');return !!box&&!box.querySelector('input[type="range"]')&&!/brightness/i.test(box.textContent);}),async()=>{await page.evaluate(()=>document.querySelector('#appearanceSettingsHeading').closest('section').insertAdjacentHTML('beforeend','<label>Brightness<input type="range"></label>'));},6);
 /* A device that saved a brightness or contrast before the sliders went has it cleared at boot, and nothing is left
    filtering the page with no control to undo it. */
 await page.evaluate(()=>{localStorage.setItem('systole.tune',JSON.stringify({b:50,c:120}));const d=JSON.parse(localStorage.getItem('systole.display')||'{}');d.brightness=50;localStorage.setItem('systole.display',JSON.stringify(d));});
 await page.locator('.width-opt[data-width="0"]').click({noWaitAfter:true});await page.reload();await booted(page);await quiet(page);
 await check('display preferences survive reload',async()=>await page.evaluate(()=>displaySettings().width==='narrow'&&readSize()===3),async()=>{await page.evaluate(()=>{localStorage.removeItem(READ_KEY)});},7);
 await check('a brightness or contrast saved before the sliders went is cleared at boot, and the page is unfiltered',async()=>await page.evaluate(()=>document.documentElement.style.filter===''&&getComputedStyle(document.documentElement).filter==='none'&&localStorage.getItem('systole.tune')===null&&!('brightness' in JSON.parse(localStorage.getItem('systole.display')||'{}'))),async()=>{await page.evaluate(()=>{document.documentElement.style.filter='brightness(0.5)'});},33);
 await page.evaluate(()=>{AI.provider='gemini';AI.gemini={...AI.gemini,key:'AIza-original'};openSettings('apex');});
 await page.locator('#generalSettings [data-prov="gemini"]').click({noWaitAfter:true});
 await check('opening the saved provider preserves its credential',async()=>await page.evaluate(()=>AI.provider==='gemini'&&AI.gemini.key==='AIza-original'),async()=>{await page.evaluate(()=>{AI.gemini.key=''});},8);
 await page.locator('#generalSettings #aiKey').fill('invalid');await page.locator('#generalSettings #aiSave').click({noWaitAfter:true});
 await check('failed validation retains the working credential',async()=>await page.evaluate(()=>AI.provider==='gemini'&&AI.gemini.key==='AIza-original'),async()=>{await page.evaluate(()=>{AI.gemini.key=''});},9);
 await page.locator('#generalSettings #aiKeyVisibility').click({noWaitAfter:true});
 await check('key visibility is explicit and reversible',async()=>await page.locator('#generalSettings #aiKey').getAttribute('type')==='text',async()=>{await page.evaluate(()=>{document.querySelector('#generalSettings #aiKey').type='password'});},10);
 await page.locator('#generalSettings #aiKeyVisibility').click({noWaitAfter:true});
 await page.evaluate(()=>{DISCOVER.gemini.fn=async()=>({models:[['gemini-test','Test model']]});});
 await page.locator('#generalSettings [data-prov="gemini"]').click({noWaitAfter:true});
 await page.locator('#generalSettings #aiKey').fill('AIza-synthetic-replacement');await page.locator('#generalSettings #aiSave').click({noWaitAfter:true});
 await page.waitForFunction(()=>AI.gemini.key==='AIza-synthetic-replacement');
 await check('successful mocked connection saves the chosen credential',async()=>await page.evaluate(()=>AI.provider==='gemini'&&AI.gemini.key==='AIza-synthetic-replacement'),async()=>{await page.evaluate(()=>{AI.gemini.key=''});},11);
 await page.locator('#generalSettings [data-action="resetDisplaySettings"]').click({noWaitAfter:true});
 await check('display reset preserves Apex credentials',async()=>await page.evaluate(()=>readSize()===0&&displaySettings().layout==='focused'&&AI.gemini.key==='AIza-synthetic-replacement'&&document.documentElement.style.filter===''),async()=>{await page.evaluate(()=>{AI.gemini.key=''});},12);
 await page.keyboard.press('Escape');
 await check('Escape closes Settings and restores focus',async()=>await page.evaluate(()=>!document.querySelector('#generalSettings')&&document.activeElement.id==='settingsBtn'),async()=>{await page.evaluate(()=>{document.activeElement.blur()});},13);
 await check('no browser errors',async()=>errors.length===0,async()=>{errors.push('Injected settings error');},14);

 await page.evaluate(()=>{openSettings('apex');DISCOVER.gemini.fn=async()=>({error:'Rejected AIza-failed-test'});});
 await page.locator('#generalSettings #aiKey').fill('AIza-failed-test');
 await page.locator('#generalSettings #aiSave').click({noWaitAfter:true});
 await page.waitForFunction(()=>document.querySelector('#generalSettings #keyMsg').classList.contains('bad'));
 await check('provider rejection preserves the key and redacts echoed credentials',async()=>await page.evaluate(()=>AI.gemini.key==='AIza-synthetic-replacement'&&!document.querySelector('#generalSettings #keyMsg').textContent.includes('AIza-failed-test')),async()=>{await page.evaluate(()=>document.querySelector('#generalSettings #keyMsg').textContent='Rejected AIza-failed-test');},15);
 await page.locator('#removeApexKey').click({noWaitAfter:true});await page.locator('#cancelRemoveApexKey').click({noWaitAfter:true});
 await check('cancelling key removal preserves the credential',async()=>await page.evaluate(()=>AI.gemini.key==='AIza-synthetic-replacement'),async()=>{await page.evaluate(()=>AI.gemini.key='');},16);
 // By keyboard: the button pressed goes with the key, and focus fell out of the sheet to the page's body.
 await page.focus('#removeApexKey');await page.keyboard.press('Enter');await page.focus('#confirmRemoveApexKey');await page.keyboard.press('Enter');
 await check('after a key is removed the keyboard is on the line that says what is connected now',async()=>await page.evaluate(()=>{const on=document.activeElement;return on.id==='apexKeyStatus'&&document.querySelector('#generalSettings').contains(on)&&/No personal key saved|site connection/.test(on.textContent);}),async()=>{await page.evaluate(()=>document.activeElement.blur());},41);
 await check('confirmed removal clears the saved credential',async()=>await page.evaluate(()=>AI.gemini.key===''&&JSON.parse(localStorage.getItem(AI_CFG)).gemini.key===''),async()=>{await page.evaluate(()=>AI.gemini.key='retained');},17);
 await page.evaluate(()=>{const save=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw Error('blocked');};try{updateDisplaySetting('layout','split');}finally{Storage.prototype.setItem=save;}});
 await check('blocked storage does not claim a display preference was saved',async()=>await page.evaluate(()=>displaySettings().layout==='focused'&&document.querySelector('[name="layout"]').value==='focused'),async()=>{await page.evaluate(()=>document.querySelector('[name="layout"]').value='split');},18);
 await page.evaluate(()=>{closeSettings();AI.gemini.key='AIza-draft-test';if(!document.querySelector('#shell').classList.contains('ai-open'))toggleAI();else buildAI();});await quiet(page);
 await page.locator('#aiIn').fill('My unsent question');
 await page.evaluate(()=>{openSettings();setReadSize(1);setTheme('midnight');updateDisplaySetting('width','wide');closeSettings();});
 await check('display changes preserve an unsent Apex draft',async()=>await page.locator('#aiIn').inputValue()==='My unsent question',async()=>{await page.locator('#aiIn').fill('');},19);
 await page.evaluate(()=>{openSettings('apex');DISCOVER.gemini.fn=()=>new Promise(resolve=>window.resolveSettingsRequest=resolve);});
 await page.locator('#generalSettings #aiKey').fill('AIza-cancelled-test');await page.locator('#generalSettings #aiSave').click({noWaitAfter:true});
 await page.waitForFunction(()=>typeof window.resolveSettingsRequest==='function');
 await page.evaluate(async()=>{closeSettings();window.resolveSettingsRequest({models:[['gemini-test','Test']]});await Promise.resolve();});
 await check('closing Settings cancels pending credential replacement',async()=>await page.evaluate(()=>AI.gemini.key==='AIza-draft-test'),async()=>{await page.evaluate(()=>AI.gemini.key='AIza-cancelled-test');},20);
 // The Apex panel's own setup keeps an accepted key when the panel is redrawn mid-check; only Settings cancels on close.
 await page.evaluate(()=>{AI.provider='gemini';AI.gemini.key='';saveJSON(AI_CFG,AI);if(!document.querySelector('#shell').classList.contains('ai-open'))toggleAI();else buildAI();DISCOVER.gemini.fn=()=>new Promise(resolve=>window.resolvePanelRequest=resolve);});await quiet(page);
 await page.locator('#ai #aiKey').fill('AIza-panel-test');await page.locator('#ai #aiSave').click({noWaitAfter:true});
 await page.waitForFunction(()=>typeof window.resolvePanelRequest==='function');
 await page.evaluate(async()=>{buildAI();window.resolvePanelRequest({models:[['gemini-test','Test']]});await new Promise(r=>setTimeout(r,50));});
 await check('a key accepted in the Apex panel is kept when the panel is redrawn during the check',async()=>await page.evaluate(()=>AI.gemini.key==='AIza-panel-test'),async()=>{await page.evaluate(()=>AI.gemini.key='');},24);
 // Removing the key in Settings shows the panel's setup again once Settings closes.
 await page.evaluate(async()=>{await new Promise(r=>setTimeout(r,800));AI.provider='gemini';AI.gemini.key='AIza-panel-chat';saveJSON(AI_CFG,AI);buildAI();window.__panelChat=!document.querySelector('#ai #aiSave');openSettings('apex');});
 await page.locator('#removeApexKey').click({noWaitAfter:true});await page.locator('#confirmRemoveApexKey').click({noWaitAfter:true});
 await page.evaluate(()=>closeSettings());
 await check('a key removed in Settings returns the Apex panel to its setup form',async()=>await page.evaluate(()=>window.__panelChat&&AI.gemini.key===''&&!!document.querySelector('#ai #aiSave')),async()=>{await page.evaluate(()=>document.querySelector('#ai #aiSave')?.remove());},25);
 await page.evaluate(()=>openSettings());await page.addScriptTag({content:require('axe-core').source});
 await check('Settings passes accessibility checks',async()=>(await page.evaluate(()=>axe.run('#generalSettings',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','best-practice']}}))).violations.length===0,async()=>{await page.evaluate(()=>{const x=document.querySelector('#generalSettings #aiKey');x.removeAttribute('aria-label');x.removeAttribute('placeholder');});},21);
 await page.evaluate(()=>{closeSettings();HTMLDialogElement.prototype.showModal=undefined;openSettings();});
 await page.keyboard.press('Shift+Tab');
 await check('legacy dialog fallback contains keyboard focus',async()=>await page.evaluate(()=>document.querySelector('#settingsBackdrop')&&document.querySelector('#generalSettings').contains(document.activeElement)),async()=>{await page.evaluate(()=>document.activeElement.blur());},22);
 await page.keyboard.press('Escape');
 await page.evaluate(()=>{startAdhocQuiz(POOL.filter(q=>!q.bad).slice(0,2),null);});await quiet(page);
 await page.evaluate(()=>selectOpt(S.questions[0].ci));await quiet(page);
 await page.evaluate(()=>{openSettings();window.settingsQuizBefore={index:S.qIdx,flagged:S.flagged.has(S.questions[S.qIdx].id)};});
 await page.keyboard.press('f');await page.keyboard.press('ArrowRight');await page.keyboard.press('Space');await quiet(page);
 await check('Settings owns keyboard shortcuts without changing the quiz',async()=>await page.evaluate(()=>S.qIdx===window.settingsQuizBefore.index&&S.answered&&S.flagged.has(S.questions[S.qIdx].id)===window.settingsQuizBefore.flagged),async()=>{await page.evaluate(()=>S.qIdx++);},23);
 // docs/ROADMAP.md, E2: Settings names actions (data-action) and carries no inline handler, so each control is tapped
 // here through the page's one listener on the document; the text size, width and layout above are too.
 await page.evaluate(()=>{closeSettings();openSettings();});
 /* The floor was 20 controls naming an action, nine of them the theme options; D6 kept four themes. It is the same
    floor in two parts now: one option per theme, and at least 11 of the rest (20 less the nine). */
 await check('Settings carries no inline handler, and its controls name actions',async()=>await page.evaluate(()=>{const box=document.querySelector('#generalSettings');const all=[box,...box.querySelectorAll('*')];return all.every(el=>![...el.attributes].some(a=>/^on/i.test(a.name)))&&box.querySelectorAll('[data-action="setTheme"]').length===THEMES.length&&box.querySelectorAll('[data-action]:not([data-action="setTheme"])').length>=11;}),async()=>{await page.evaluate(()=>document.querySelector('#generalSettings [data-action="resetDisplaySettings"]').setAttribute('onclick','resetDisplaySettings()'));},26);
 await page.locator('#generalSettings .theme-opt[data-theme-id="contrast"]').click({noWaitAfter:true});
 await check('a theme tapped in Settings applies that theme',async()=>await page.evaluate(()=>S.theme==='contrast'&&document.documentElement.getAttribute('data-palette')==='contrast'&&document.querySelector('#generalSettings .theme-opt[data-theme-id="contrast"]').getAttribute('aria-checked')==='true'),async()=>{await page.evaluate(()=>setTheme('midnight'));},29);
 /* The picker (docs/DESIGN-PLAN.md, D3): the themes on Light, Dark, Night reading and Accessibility, each theme once, and
    each tile a drawing of Home a finger can take, its doors drawn. The defect puts every theme back on one shelf. */
 await check('Settings sets every theme once on four shelves, each a tile with a drawing of Home',async()=>await page.evaluate(()=>{
   const box=document.getElementById('settingsThemes'), shelves=[...box.querySelectorAll('.theme-shelf[role="group"]')];
   const names=shelves.map(g=>document.getElementById(g.getAttribute('aria-labelledby'))?.textContent.trim());
   const ids=[...box.querySelectorAll('.theme-opt')].map(b=>b.dataset.themeId);
   const tiles=[...box.querySelectorAll('.theme-opt')].every(b=>{ const r=b.getBoundingClientRect(), d=b.querySelector('.pv-l')?.getBoundingClientRect();
     return r.height>=44&&r.width>=44&&!!d&&d.width>0&&d.height>0; });
   return names.join('|')==='Light|Dark|Night reading|Accessibility'&&ids.length===THEMES.length&&new Set(ids).size===ids.length&&
     THEMES.every(t=>ids.includes(t.id))&&tiles&&box.getAttribute('role')==='radiogroup';
 }),async()=>{await page.evaluate(()=>{const box=document.getElementById('settingsThemes');box.innerHTML=`<div class="theme-shelf" role="group">${THEMES.map(themeOptHtml).join('')}</div>`;});},40);
 await page.locator('#generalSettings [aria-label="Close settings"]').click({noWaitAfter:true});
 await check('the close button closes Settings',async()=>await page.evaluate(()=>!document.querySelector('#generalSettings')),async()=>{await page.evaluate(()=>openSettings());},30);
 /* The ways to the sections in Settings' head (the owner's choice, November 2026): Apex's, tapped, brings its section up
    under the head, which stays, and gives it the keyboard. */
 await page.evaluate(()=>openSettings());
 await page.locator('#generalSettings .set-nav [data-to="apexSettingsHeading"]').click({noWaitAfter:true});
 await check('a way to a section, in the head, brings it up under the head and gives it the keyboard',async()=>await page.evaluate(()=>{const box=document.getElementById('generalSettings'),h=document.getElementById('apexSettingsHeading'),head=box&&box.querySelector('header');if(!box||!h||!head)return false;const hb=h.getBoundingClientRect(),eb=head.getBoundingClientRect(),bb=box.getBoundingClientRect();return document.activeElement===h&&box.scrollTop>0&&hb.top>=eb.bottom-1&&hb.bottom<=bb.bottom;}),async()=>{await page.evaluate(()=>{const box=document.getElementById('generalSettings');box.scrollTop=0;document.getElementById('settingsTitle').focus();document.querySelector('.set-nav [data-to="apexSettingsHeading"]').setAttribute('data-to','nowhere');});await page.locator('#generalSettings .set-nav [data-to="nowhere"]').click({noWaitAfter:true});},32);
 await page.evaluate(()=>closeSettings());
 await page.evaluate(()=>openSettings('apex'));
 await page.locator('#generalSettings [data-action="settingsMemory"]').click({noWaitAfter:true});await quiet(page);
 await check('Apex memory closes Settings and opens the Memory screen',async()=>await page.evaluate(()=>!document.querySelector('#generalSettings')&&S.screen==='memory'),async()=>{await page.evaluate(()=>{S.screen='home';});},31);
 /* Home heart and This device (the owner's choice, December 2026): the heart's model, motion and credit left the icons
    under it for Settings, and Settings says what is installed here and keeps the backup. */
 await page.evaluate(()=>{closeSettings();openSettings();});
 await page.waitForFunction(()=>document.querySelector('#generalSettings .set-nav [aria-current]'),null,{timeout:10000}).catch(()=>{});
 await check('the rail marks the section in view: Reading, on opening',async()=>await page.evaluate(()=>{const cur=[...document.querySelectorAll('#generalSettings .set-nav button')].filter(b=>b.hasAttribute('aria-current'));return cur.length===1&&cur[0].dataset.to==='readingSettingsHeading';}),async()=>{await page.evaluate(()=>{const n=[...document.querySelectorAll('#generalSettings .set-nav button')];n.forEach(b=>b.removeAttribute('aria-current'));n[n.length-1].setAttribute('aria-current','true');});},32);
 const hasMechanical=await page.evaluate(()=>!!window.HERO_MEDICAL_ASSET);
 if(hasMechanical){
   await page.selectOption('#generalSettings [name="heartModel"]','anatomical');
   await check('Heart model in Settings: Anatomical is saved, and Home follows it',async()=>await page.evaluate(()=>localStorage.getItem('systole.heartModel')==='anatomical'&&!prefersSteampunk()),async()=>{await page.evaluate(()=>localStorage.setItem('systole.heartModel','steampunk'));},33);
   await page.selectOption('#generalSettings [name="heartModel"]','steampunk');
   await check('and Mechanical brings the steampunk heart back',async()=>await page.evaluate(()=>localStorage.getItem('systole.heartModel')==='steampunk'&&prefersSteampunk()),async()=>{await page.evaluate(()=>localStorage.setItem('systole.heartModel','anatomical'));},34);
   await check('the mechanical heart\'s credit and licence are in Settings, linked to the model',async()=>await page.evaluate(()=>{const c=document.querySelector('#generalSettings .set-credit');return !!c&&/Brian Trepanier/.test(c.textContent)&&/CC BY 4\.0/.test(c.textContent)&&/^https:\/\/sketchfab\.com\//.test(c.querySelector('a')?.href||'');}),async()=>{await page.evaluate(()=>document.querySelector('#generalSettings .set-credit').remove());},35);
 } else ok('Heart model in Settings: this build has no mechanical heart, so it offers none',await page.evaluate(()=>!document.querySelector('#generalSettings [name="heartModel"]')&&!document.querySelector('#generalSettings .set-credit')));
 await page.selectOption('#generalSettings [name="heartMotion"]','paused');
 await check('Motion in Settings pauses the Home heart, and says so',async()=>await page.evaluate(()=>atlasPaused===true&&document.querySelector('#generalSettings [name="heartMotion"]').value==='paused'),async()=>{await page.evaluate(()=>toggleAtlasMotion());},36);
 await page.selectOption('#generalSettings [name="heartMotion"]','on');
 /* The live wallpaper's choice (December 2026): None and the three scenes, and the one chosen is kept. */
 await page.selectOption('#generalSettings [name="homeWallpaper"]','fireflies');
 await check('Home wallpaper in Settings offers None and three scenes, and keeps the one chosen',async()=>await page.evaluate(()=>{const sel=document.querySelector('#generalSettings [name="homeWallpaper"]');return !!sel&&[...sel.options].map(o=>o.value).join()==='none,dusk,aurora,fireflies'&&sel.value==='fireflies'&&localStorage.getItem('systole.wallpaper')==='fireflies'&&homeWallpaper()==='fireflies';}),async()=>{await page.evaluate(()=>localStorage.setItem('systole.wallpaper','none'));},39);
 await page.selectOption('#generalSettings [name="homeWallpaper"]','none');
 await check('This device names the build, how it runs, the bank and its size, the storage and the space used',async()=>await page.evaluate(()=>{const rows=Object.fromEntries([...document.querySelectorAll('#settingsDevice > div')].map(d=>[d.querySelector('dt').textContent,d.querySelector('dd').textContent]));
   return ['Systole','Running as','Question bank','Storage','Space used','Screen'].every(k=>rows[k]&&rows[k].trim())&&rows['Question bank'].includes(TOTAL_Q+' questions')&&rows['Storage']===storageLine();}),async()=>{await page.evaluate(()=>{document.getElementById('settingsDevice').innerHTML='';});},37);
 await check('and keeps the backup: export, encrypted export and import, by the same actions as Progress',async()=>await page.evaluate(()=>JSON.stringify([...document.querySelectorAll('#generalSettings .set-actions button')].map(b=>[b.dataset.action,b.dataset.encrypted||''])))==='[["exportMarkup",""],["exportMarkup","true"],["importMarkup",""]]',async()=>{await page.evaluate(()=>document.querySelector('#generalSettings .set-actions button').remove());},38);
 await page.evaluate(()=>{closeSettings();AI.provider='gemini';AI.gemini={key:'AIza-synthetic-health',model:'gemini-test',remember:true};openSettings('apex');});
 const health=await page.evaluate(async()=>{
   const button=document.querySelector('#aiTestGeneration');if(!button)return {present:false};
   const saved=window.fetch;let calls=0,request;
   window.fetch=async(url,init)=>{calls++;request={url,body:JSON.parse(init.body)};return new Response(JSON.stringify({candidates:[{content:{parts:[{text:'OK'}]}}]}),{headers:{'content-type':'application/json'}});};
   try{await button.onclick();return {present:true,calls,request,message:document.querySelector('#aiTestResult').textContent,key:AI.gemini.key};}finally{window.fetch=saved;}
 });
 ok('saved connection test sends one isolated prompt and confirms generated text',health.present&&health.calls===1&&health.request.body.contents[0].parts[0].text==='Reply with OK.'&&/Generation succeeded/.test(health.message)&&health.key==='AIza-synthetic-health');
 // Exercise a refused write in the real store, then retry and boot from the saved config.
 const refused=await page.evaluate(()=>{
   saveJSON(AI_CFG,AI);
   const before=localStorage.getItem(AI_CFG),set=Storage.prototype.setItem;
   Storage.prototype.setItem=function(k,v){if(k===AI_CFG)throw Error('blocked');return set.call(this,k,v);};
   try{
     document.getElementById('removeApexKey').click();
     document.getElementById('confirmRemoveApexKey').click();
     return !!AI.gemini.key&&AI.gemini.key===JSON.parse(before).gemini.key&&localStorage.getItem(AI_CFG)===before&&
       /could not confirm/i.test(document.getElementById('apexKeyStatus')?.textContent||'');
   }finally{Storage.prototype.setItem=set;}
 });
 ok('refused key removal leaves the saved connection active and reports the failure',refused);
 if(refused)await page.locator('#confirmRemoveApexKey').click({noWaitAfter:true});
 await page.reload();await booted(page);
 ok('a successful retry removes the key across reload',await page.evaluate(()=>AI.gemini.key===''&&JSON.parse(localStorage.getItem(AI_CFG)).gemini.key===''));
 console.log(`${passed} passed, ${failed} failed`);await browser.close();process.exitCode=failed?1:0;
})().finally(async()=>{if(browser)await browser.close();}).catch(die);
