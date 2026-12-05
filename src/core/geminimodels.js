/* ═════════════════════════════════════════════
   geminimodels.js — what a Gemini key can reach: its ListModels pages, asked and read (docs/ROADMAP.md, E1).

   Connecting a key asks Google which models it can use; a key that can list models is a key that works, and the list
   is the only trustworthy source of model ids. Which models on a page can chat is ApexWire.gemini.models(); asking for
   the pages, and saying what went wrong, is here. It was app/systole.html's geminiModels(); the page keeps that name,
   one line handing GEMINI_MODELS_ENV over. Held by tests/verify-geminimodels-pure.js.

     list(env, key) → { models, raw } or { error, models: [], raw: [] }
       at most five pages, each asked with the key and the last page's token, and no more once a page has no token;
       models are the pages' chat models in order, and raw every id Google returned, so an empty result can say
       what came back. A fetch that fails says why (env.networkError), the sign-in page is env.LAPSED, and a reply
       that is not ok is what the provider said (env.apiError); nothing from the pages before it is kept. A reply
       that is ok is told to the page as the relay's, and one that is not JSON is read as an empty page.

     env (GEMINI_MODELS_ENV): fetch(url, init) the browser's, url(…) gemUrl(), headers(…) gemHeaders(), lapsed(r)
     apexSessionLapsed(), LAPSED APEX_LAPSED, apiError(r, provider), networkError(err, name), relayAnswered(r),
     wire() ApexWire.

   Pure: no DOM, no clock, no storage. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const PAGES = 5;

async function list(env, key){
  const out=[], raw=[]; let pageToken='';
  for(let page=0; page<PAGES; page++){
    let r;
    try{
      r=await env.fetch(env.url('models','',key,pageToken),{headers:env.headers(key,false)});
    }catch(err){ return {error:env.networkError(err,'Gemini'), models:[], raw:[]}; }
    if(env.lapsed(r)) return {error:env.LAPSED, models:[], raw:[]};
    if(!r.ok) return {error:await env.apiError(r,'gemini'), models:[], raw:[]};
    env.relayAnswered(r);
    let j={}; try{ j=await r.json(); }catch(_){}
    const got=env.wire().gemini.models(j);
    out.push(...got.models); raw.push(...got.raw);
    pageToken=j.nextPageToken||'';
    if(!pageToken) break;
  }
  return {models:out, raw};
}

root.GeminiModels = { list, PAGES };

})(typeof window !== 'undefined' ? window : this);
