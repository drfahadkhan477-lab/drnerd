/* ═════════════════════════════════════════════
   geminiturn.js — one turn of Apex's conversation with Gemini: one request, streamed, read into a turn.

   The thread is made into Gemini's contents, the request is asked of the model this turn's tier names
   (or of the model a tool continuation began on, whose thought signatures only it accepts), and the
   streamed reply is read into the turn the loop acts on (src/core/apexturn.js). An explanation without
   tools is kept for fifteen minutes under the identity explanationKey() gives it and reused when the
   same explanation is asked again; only a complete answer is kept, eight at most.

     oneTurnGemini(env, q, wire, extra, explainOnly)
       env                       GEMINI_TURN_ENV in the page: a getter for each of the page's names the turn
                                 reads, so each is read when the turn runs; aiAbort is read at each use, since
                                 the page replaces it for every turn
       env.abortError()          the error a stop is thrown as (the page's DOMException 'AbortError')
       env.now()                 the time in ms, for the cache's fifteen minutes
       env.byId(id)              the page's element, for the retry notice in the panel

     identity(idEnv, body, model, key)
                                 the name an explanation is kept under: a SHA-256, as 64 hex digits, of the request
                                 body with the fence's nonce written as SESSION (so the same request is the same
                                 explanation after the fence rolls), whether Apex is grounded, the provider, the
                                 model, the key, whether the app is hosted, and a SHA-256 of the whole notes library.
                                 All of those are read before the first await, so a key removed while hashing cannot
                                 change the name. Null with no SubtleCrypto, past a million characters of context, or
                                 on any failure. The library's hash is kept while the library is unchanged.
       idEnv (EXPLANATION_ID_ENV)
                                 subtle() the page's crypto.subtle, fence() its refFence(), grounded() AI_GROUNDED,
                                 provider() AI.provider, hosted() apexHosted(), notes() REF

   The continuation's model is remembered here (a WeakMap keyed by the wire), since nothing else reads it.
   It was the page's oneTurnGemini() (roadmap E1). tests/verify-geminiturn-pure.js holds it, and holds
   the page's line to handing over the right things.
   ═════════════════════════════════════════════ */
(function(root){
'use strict';

// A Gemini tool continuation carries thought signatures from its original model.
const geminiToolModels=new WeakMap();
async function oneTurnGemini(env,q,wire,extra,explainOnly=false){
  const {cur,apexMessages,ApexWire,APEX_ASK,TOOLS,apexInstruction,explanationKey,apexExplanationCache,geminiFetch,gemUrl,gemHeaders,apexSessionLapsed,APEX_LAPSED,apiError,relayAnswered,readApexStream}=env;
  const connection=cur();
  // Settings may replace a key while cache hashing yields. Keep the request
  // on the credential whose identity was hashed for this turn.
  const requestKey=connection.key, messages=await apexMessages(wire,q);
  const tierName=ApexWire.tier(messages,APEX_ASK.why);
  const model=geminiToolModels.get(wire)||(!requestKey&&connection.tiers?.[tierName])||connection.model;
  const contents=ApexWire.gemini.contents(messages);
  const thinking=ApexWire.gemini.thinking(tierName,model);
  const requestBody=ApexWire.gemini.request(apexInstruction(q,extra,explainOnly),
      explainOnly?null:TOOLS, contents, 4096, thinking);
  const cacheKey=explainOnly?await explanationKey(requestBody,model,requestKey):null;
  if(env.aiAbort.signal.aborted) throw env.abortError();
  const cached=cacheKey&&apexExplanationCache.get(cacheKey);
  if(cached&&env.now()-cached.at<15*60*1000){
    return {text:cached.text,raw:[],calls:[],outcome:'answer',reused:true};
  }
  const r=await geminiFetch(gemUrl('stream',model,requestKey),{
    method:'POST', signal:env.aiAbort.signal,
    headers:gemHeaders(requestKey,true),body:requestBody
  },attempt=>{
    const live=env.byId('aiLive');
    if(live) live.textContent='Gemini is busy. Retrying ('+attempt+'/2)…';
  });
  if(apexSessionLapsed(r)) throw new Error(APEX_LAPSED);
  if(!r.ok) throw new Error(await apiError(r,'gemini'));
  relayAnswered(r);
  const stream=await readApexStream(r,ApexWire.gemini.reader);
  const turn=ApexWire.gemini.finish(stream), text=turn.text;
  if(turn.outcome==='tool_calls') geminiToolModels.set(wire,model);
  if(cacheKey&&turn.outcome==='answer'&&turn.finishReason==='STOP'&&text.length<=50000&&text.trim()&&!env.aiAbort.signal.aborted){
    apexExplanationCache.delete(cacheKey);
    while(apexExplanationCache.size>=8) apexExplanationCache.delete(apexExplanationCache.keys().next().value);
    apexExplanationCache.set(cacheKey,{text,at:env.now()});
  }
  return turn;
}

/* An explanation's identity. It was the page's explanationKey() (roadmap E1); the page keeps that name, which the
   turn reads through its env and verify-gemini replaces in a browser. */
let libraryMemo={sources:'',hash:''};
const hex=buf=>Array.from(new Uint8Array(buf),x=>x.toString(16).padStart(2,'0')).join('');
async function identity(idEnv,body,model,key){
  try{
    const subtle=idEnv.subtle();
    if(!subtle) return null;
    let normalized=body;
    const fence=idEnv.fence();
    for(const label of ['NOTE','MEMORY']) for(const close of ['', '/']){
      normalized=normalized.split('<<<'+close+label+'-'+fence+'>>>').join('<<<'+close+label+'-SESSION>>>');
    }
    // Capture mutable context before hashing yields; preserve every source
    // byte without charging the whole library against the request-size cap.
    const context=[normalized,idEnv.grounded(),idEnv.provider(),model,key,idEnv.hosted()];
    if(JSON.stringify(context).length>1000000) return null;
    const sources=JSON.stringify(idEnv.notes());
    let library=libraryMemo.sources===sources?libraryMemo.hash:'';
    if(!library){
      library=hex(await subtle.digest('SHA-256',new TextEncoder().encode(sources)));
      libraryMemo={sources,hash:library};
    }
    const name=JSON.stringify([...context,library]);
    return hex(await subtle.digest('SHA-256',new TextEncoder().encode(name)));
  }catch(_){return null;}
}

root.GeminiTurn = { run: oneTurnGemini, identity };

})(typeof window !== 'undefined' ? window : this);
