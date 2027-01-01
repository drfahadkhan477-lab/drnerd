// node tests/controlled-update.js [chromium|webkit] — synthetic origin only
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const {DatabaseSync}=require('node:sqlite');
const browserType=require('playwright')[process.argv[2]||'chromium'];
const source=require('../scripts/private-worker')();
const db=new DatabaseSync(':memory:');
db.exec(fs.readFileSync('scripts/migration.sql','utf8'));
db.exec("INSERT INTO systole_learners(email) VALUES ('learner@example.invalid')");
const env={APEX_OWNER_EMAIL:'owner@example.invalid', APEX_DB:{
  prepare(sql){return {bind(...args){return {first:()=>db.prepare(sql).get(...args),run:()=>db.prepare(sql).run(...args)};},
    all:()=>({results:db.prepare(sql).all()})};}
},ASSETS:{fetch(url){
  if(String(url).endsWith('/content/questions.json')) return Response.json([
    {id:'hidden',bad:true,s:'Blocked',ex:'Example',ci:0,o:['One','Two']},
    {id:'missing',flag:require('../scripts/content-flags').NO_PANELS,s:'No panel',ex:'Example',ci:0,o:['One','Two']},
    {id:'blank',s:'No option',ex:'Example',ci:0,o:['One','']},
    {id:'one',ch:'Example',s:'Two plus two?',o:[{t:'Four',p:100},'Six'],ci:0,ex:'Four is correct.',figs:[]}
  ]);
  return new Response('owner asset');
}}};
(async()=>{
  const bundle=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  let role='learner',old=true;
  const verify=async()=>role?{email:role+'@example.invalid'}:{status:403};
  const server=http.createServer(async(req,res)=>{
    try{
      if(old){
        if(req.url==='/sw.js'){
          res.setHeader('Content-Type','application/javascript');
          return res.end("self.addEventListener('activate',e=>e.waitUntil(self.clients.claim())); self.addEventListener('fetch', e=>{if(e.request.mode==='navigate'&&!new URL(e.request.url).searchParams.has('signin')) e.respondWith(new Response('old cached page'));});");
        }
        res.setHeader('Content-Type','text/html');return res.end('<title>Prior version</title>');
      }
      const request=new Request('http://'+req.headers.host+req.url,{method:req.method,headers:req.headers});
      const reply=await bundle.controlled(request,env,verify);
      res.writeHead(reply.status,Object.fromEntries(reply.headers));
      res.end(Buffer.from(await reply.arrayBuffer()));
    }catch(e){console.error(e.message);res.writeHead(500);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  let browser;
  try {
    const req=new Request(origin);
    assert.equal((await bundle.default.fetch(req,env)).status,403);
    assert.equal((await bundle.controlled(req,{},verify)).status,503);
    browser=await browserType.launch(browserType.name()==='webkit'?{executablePath:browserType.executablePath()}:{});
    const page=await browser.newPage();
    page.setDefaultTimeout(45000);
    page.on('pageerror',e=>console.error(e.message));
    await page.goto(origin);
    await page.evaluate(async()=>{
      localStorage.setItem('accsap12.v2',JSON.stringify({flagged:['one'],missed:['one'],chStats:{saved:1}}));
      for(const name of ['accsap-content-old','accsap-shell-old','other']) await caches.open(name);
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
    });
    old=false;
    for(const path of ['/app.js','/content/questions.json','/content/refs-seed.json','/api/apex/identity','/api/session/receipts','/echo/data']){
      assert.equal((await fetch(origin+path,{headers:{cookie:'systole_role=owner'}})).status,403);
    }
    const ask=id=>fetch(origin+'/api/session/quiz?id='+id,{method:'POST',headers:{Origin:origin,'X-Systole-Edition':'quiz-2'}});
    assert.deepEqual(await (await ask('')).json(),[{id:'one',ch:'Example'}]);
    for(const id of ['hidden','missing','blank']) assert.equal((await ask(id)).status,404);
    const quiz=await fetch(origin+'/api/session/quiz?id=one',{method:'POST',headers:{Origin:origin,'X-Systole-Edition':'quiz-2'}});
    assert.deepEqual(await quiz.json(),{id:'one',ch:'Example',s:'Two plus two?',figures:[],o:['Four','Six']});
    // Simulate Chromium deferring an extra update() after register() has
    // already initiated an upgrade. Activation must still finish the flow.
    await page.addInitScript(()=>{
      ServiceWorkerRegistration.prototype.update=()=>new Promise(()=>{});
    });
    await page.goto(origin+'/?signin=update-v2');
    const click=text=>page.getByText(text,{exact:true}).click();
    await click('🔒 Echo Studio');
    await click('Back to quiz');
    assert.deepEqual(await page.evaluate(()=>caches.keys()),['other']);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('accsap12.v2')).chStats.saved),1);
    assert.equal(db.prepare('SELECT count(*) AS n FROM systole_migrations').get().n,1);
    await click('Flagged · 1');
    await click('A. Four');
    await page.getByText('Result · 1 of 1').waitFor();
    await page.context().setOffline(true);
    await page.getByText('Reconnect to continue').waitFor();
    await page.context().setOffline(false);
    role='other';
    assert.equal((await fetch(origin+'/')).status,403);
    role='learner';
    db.exec('UPDATE systole_learners SET enabled=0');
    assert.equal((await fetch(origin+'/api/session/status')).status,403);
    role='';
    assert.equal((await fetch(origin+'/api/session/status')).status,403);
    role='owner';
    assert.equal((await (await fetch(origin+'/api/session/receipts')).json())[0].email,'learner@example.invalid');
    assert.equal(await (await fetch(origin+'/app.js')).text(),'owner asset');
    console.log(browserType.name()+' controlled migration passed');
  }finally{if(browser) await browser.close();server.close();}
})().catch(e=>{console.error(e.message.slice(0,1000));process.exitCode=1;});
