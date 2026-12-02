/* ═════════════════════════════════════════════
   geminifetch.js — one request to Gemini, asked again when the refusal says it is worth asking again.

   Only an HTTP refusal that arrives before a stream starts is retried: a partial answer is never
   replayed, and neither is a network failure, whose outcome at the server is unknown. At most two
   retries. A daily or billing quota, and a refusal from this site's relay about its own settings, go
   back to the caller at once: waiting would not change them. A wait is read from Retry-After (seconds
   or a date), then from Google's RetryInfo; a 429 with neither is returned, since a quota without a
   retry time may need a plan change rather than another request; a wait over eight seconds is returned
   rather than slept. Otherwise the wait doubles from one second, with up to a quarter-second of jitter.

     geminiFetch(env, url, init, onRetry)   the response the caller should read
     pause(env, ms, signal)                 a wait that ends early, as an AbortError, when signal aborts
       env.fetch(url, init)                 the request; the page hands over its own fetch, looked up when called
       env.setTimeout / env.clearTimeout    the clock's timers
       env.now()                            the time in ms, to turn a Retry-After date into a wait
       env.random()                         0 ≤ x < 1, the jitter
       env.abortError()                     the error a stop is thrown as (the page's DOMException 'AbortError')
       onRetry(n)                           told before the nth retry's wait, so the panel can say so

   It was the page's geminiPause() and geminiFetch() (roadmap E1). tests/verify-geminifetch-pure.js
   holds it, and holds the page's line to handing over the right things.
   ═════════════════════════════════════════════ */
(function(root){
'use strict';

function pause(env,ms,signal){
  return new Promise((resolve,reject)=>{
    const abort=()=>{ env.clearTimeout(timer); if(signal) signal.removeEventListener('abort',abort); reject(env.abortError()); };
    const timer=env.setTimeout(()=>{ if(signal) signal.removeEventListener('abort',abort); resolve(); },ms);
    if(signal){ signal.addEventListener('abort',abort,{once:true}); if(signal.aborted) abort(); }
  });
}
/* Retry only HTTP refusals before a stream starts. Never replay a partial answer
   or a network failure whose server-side outcome is unknown. */
async function geminiFetch(env,url,init={},onRetry){
  for(let attempt=0;;attempt++){
    if(init.signal&&init.signal.aborted) throw env.abortError();
    const r=await env.fetch(url,init);
    if(attempt>=2||![429,500,502,503,504].includes(r.status)) return r;
    let j=null; try{ j=await r.clone().json(); }catch(_){}
    const detail=JSON.stringify(j||{});
    if(/per.?day|daily|billing|GEMINI_API_KEY|ACCESS_AUD|ACCESS_TEAM_DOMAIN/i.test(detail)) return r;
    const h=r.headers.get('retry-after');
    let delay=null;
    if(h!==null){ const n=Number(h); delay=Number.isFinite(n)?Math.max(0,n*1000):Math.max(0,Date.parse(h)-env.now()); }
    if(delay===null){
      const info=j&&j.error&&Array.isArray(j.error.details)&&j.error.details.find(x=>x&&/RetryInfo$/.test(x['@type']||''));
      const m=info&&String(info.retryDelay||'').match(/^(\d+(?:\.\d+)?)s$/);
      if(m) delay=Number(m[1])*1000;
    }
    // A quota without a retry time may require a plan change, not another request.
    if(r.status===429&&delay===null) return r;
    if(delay!==null&&(!Number.isFinite(delay)||delay>8000)) return r;
    if(delay===null) delay=1000*Math.pow(2,attempt)+Math.floor(env.random()*250);
    if(r.body) await r.body.cancel().catch(()=>{});
    if(onRetry) onRetry(attempt+1);
    await pause(env,delay,init.signal);
  }
}

root.GeminiFetch = { fetch: geminiFetch, pause };

})(typeof window !== 'undefined' ? window : this);
