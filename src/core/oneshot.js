/* ═════════════════════════════════════════════
   oneshot.js — one non-streaming completion for Apex: no tools, no question context (docs/ROADMAP.md, E1).

   The turns cannot serve this, since they are bound to the question and the tools, so this carries the two wire
   shapes in the smallest form that works. It never throws: every caller is best-effort (the end-of-sitting summary,
   src/core/apexsummary.js), so a refusal, a lapsed sign-in, a stop and a failure are each ''. It was app/systole.html's
   oneShot(); the page keeps that name, one line handing ONE_SHOT_ENV over. Held by tests/verify-oneshot-pure.js.
   validateKey() is the page's too, kept as one line in the same way.

     ask(env, prompt, maxTokens)
       Claude: only through this site (env.hosted()), and only with the connection's small model; the adapter
               (env.claude()) asks once, and only an answer is kept.
       Gemini: with the reader's key, the connection's model; with none, only through this site, and then its small
               tier where it has one. A reply that is not ok, or is the sign-in page, is ''; one that is ok is told to
               the page as the relay's (env.relayAnswered) and read by ApexWire.gemini.text.

     validateKey(env, key, model)
       the throwaway call that proves a Gemini key can generate with a model: POST to its generate address, the key
       in the posting headers, a one-word prompt of at most 16 tokens, through the page's retrying fetch. Unlike
       ask(), it hands back the reply or the failure as they come, because Apex's setup panel reads both.

     env (ONE_SHOT_ENV): provider() AI.provider, cur() the connection, hosted() apexHosted(), claude() loadClaude(),
     checkSession the page's checkClaudeSession, fetch(url, init) geminiFetch(), url(…) gemUrl(), headers(…)
     gemHeaders(), lapsed(r) apexSessionLapsed(), relayAnswered(r), wire() ApexWire.

   Pure: no DOM, no clock, no storage of its own. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

async function ask(env, prompt, maxTokens){
  if(root.ApexLocal&&root.ApexLocal.on()) return '';
  if(env.provider()==='claude'){
    try{
      const model=env.cur().models.small;
      if(!model||!env.hosted()) return '';
      const checkSharing=env.APEX_SHARING().guard('claude','hosted',null,['summary']);
      const adapter=await env.claude();
      checkSharing();
      const r=await adapter.request(env.checkSession,'generate',model,{messages:[{role:'user',content:prompt}],max_tokens:maxTokens});
      const data=await r.json(), turn=adapter.outcome(data.stop_reason,data.content);
      checkSharing();
      return turn.outcome==='answer'?turn.text:'';
    }catch(_){return '';}
  }
  const p=env.provider(), c=env.cur(), k=c.key, model=(!k&&c.tiers&&c.tiers.small)||c.model;
  /* No key is not the end of it when the build is hosted: the URL and the
     headers already send a keyless call through this site. The same
     condition buildAI opens the panel on. */
  if(!k && !(p==='gemini' && env.hosted())) return '';
  try{
    const checkSharing=env.APEX_SHARING().guard(p,k?'direct':'hosted',null,['summary']);
    const W=env.wire();
    const r=await env.fetch(env.url('generate',model,k),{method:'POST',
      checkSharing,headers:env.headers(k,true),
      body:W.gemini.plain(prompt,maxTokens)});
    if(!r.ok || env.lapsed(r)) return '';
    env.relayAnswered(r);
    const j=await r.json();
    checkSharing();
    return W.gemini.text(j);
  }catch(_){ return ''; }
}

function validateKey(env, key, model){
  return env.fetch(env.url('generate',model,key),{method:'POST',
    headers:env.headers(key,true),
    body:env.wire().gemini.plain('hi',16)});
}

root.OneShot = { ask, validateKey };

})(typeof window !== 'undefined' ? window : this);
