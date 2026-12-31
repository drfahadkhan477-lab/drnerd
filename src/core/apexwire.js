/* ═════════════════════════════════════════════
   apexwire.js — what Apex sends the model and what it reads back: the wire, and nothing else.

   A turn with the tutor is a thread cut to a window, turned into one provider's request, sent, and a
   stream read back into text, tool calls and the reason the model stopped. All of that is shape: which
   messages ride, which key a field goes under, what a streamed part means. It was spread through
   app/systole.html beside the code that draws the panel and runs the tools. It is here so that the shape
   can be held without a browser, and so that a second provider is a second object beside `gemini` rather
   than a second copy of the panel (docs/ROADMAP.md, A1).

   For any provider:
     SEND, KEEP           how many messages a request carries, and how many a thread keeps
     history(hist, origin)  eligible messages for this approval, before windowing or summarising
     wire(hist)           the thread as a request carries it: no failed turns, the last SEND, opening on a user turn
     trim(hist)           the thread as it is kept: cut in place to the last KEEP, on a user turn
     key(v)               a key as pasted, cleaned: surrounding quotes, a leading "Bearer ", and all space taken off

   Gemini's shapes, as ApexWire.gemini:
     url(base, relay, op, model, key, page)   where a request goes: Google's, with a key; this site's relay, without
     headers(key, post)                       and what it carries: the key only when there is one
     models(j, personal)                      one page of ListModels: { raw: every id named, models: [id, name]
                                              of those that can chat, Google still serves and, on a personal
                                              key, the free tier allows }
     usable(id, personal)                     that rule for one id
     repair(connection, models, placeholder)  a saved connection and cached menu, with what usable() refuses
                                              taken out or replaced: { connection, models, changed }
     pick(models)                             the model to choose when the one asked for is not on the key
     tools(tools)                             the tool list (Anthropic's input_schema shape) as functionDeclarations
     parts(content), contents(wire)           a thread's messages as Gemini's contents; images as inlineData
     request(system, tools, contents, max)    the body of a streamed turn, as the JSON text that is sent
     plain(prompt, max)                       the body of a one-message request with no tools
     text(j)                                  the words of a reply that was not streamed
     reader(on)                               the stream, read a decoded chunk at a time: .push(chunk), then
                                              .text, .raw (each part as it arrived, signatures kept), .finishReason.
                                              on.speaking() before the first words, on.words() after each text
                                              part, on.tool() before a call is kept; all three optional
     finish(stream)                           the outcome and its separate completion status for the turn loop
     calls(raw)                               the tool calls among the parts, each with an id of its own
     exchange(wire, turn, results)            the model's parts and the tools' answers, pushed onto the wire

   THE RULES, because each was a request that failed or a thread that died:

     1. A failed turn is the panel's record, not something Apex said. It is never sent back.
     2. The window opens on a user turn, and says once, inside that turn, that earlier messages are missing.
     3. A streamed part goes back exactly as it came, with the signature that arrived beside it; a
        signature that arrives alone belongs to the part before it. A first call with no signature is
        given Google's opt-out token rather than a request that is refused.
     4. A hosted request carries no secret: without a key, no key header is written at all.
     5. An error inside the stream is thrown, with the provider's words. A line that is not JSON is skipped.

   What is not here: fetch, the retry, the panel, the tools themselves, the prompt's words, and the loop
   that runs a turn (run() in src/core/apexturn.js, with the state a turn changes).
   These were the page's gemUrl(), gemHeaders(), apexWire(), apexTrim(), pushToolExchange(),
   toGeminiTools(), geminiParts(), toGeminiContents() and the inside of oneTurnGemini() and oneShot() until
   they moved here (docs/ROADMAP.md, E1 step 2). cleanKey(), geminiDefaultModel(), GEM_NOT_CHAT and the reading of a
   ListModels page in geminiModels() followed (E1); the page keeps the fetch, the pages and the errors. tests/verify-apexwire-pure.js holds them.

   No DOM, no clock, no storage, no network: bare Node can test it. calls() uses Math.random for ids. The page's own side of
   a turn, moved here in E1 parts 7p and 7q (turn, read, painter, viaRelay, relayAnswered, relayKnown, error, switchProvider), is
   the exception, and
   says so where it stands: it is handed its world, and the suite hands it a stand-in one.
   ES2018 for object spread (Safari 11.1); Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

/* ═══════════ how much of a thread rides on a request ═══════════
   Every turn used to carry every message ever sent about this question, so a
   long conversation grew slower and more expensive with each exchange and had
   no ceiling at all. APEX_SEND is the window; APEX_KEEP is what is written to
   storage, which is larger because reading back a thread is free and re-sending
   it is not.

   TWO THINGS THIS DOES CAREFULLY.

   err turns are dropped: they are the panel's record of a failed request — an
   expired session, a dropped connection — kept in the thread so you can see
   what happened, but they are not things Apex said, and sending them back as
   assistant turns wrote every network blip permanently into the context.

   And the window starts on a USER turn. Anthropic rejects two assistant turns
   in a row, so a window that happened to open on a reply would turn a long
   conversation into an HTTP 400 — arriving precisely when this was working. */
const APEX_SEND=16, APEX_KEEP=60;
// Restored labels may look identical, but they are not the in-memory
// object for this approval. Filter before either history limit is applied.
function history(hist,origin){
  if(!origin||!Array.isArray(hist))return [];
  return hist.filter(m=>m&&!m.err&&!m.incomplete&&m.apexOrigin===origin&&(m.role==='user'||m.role==='assistant'));
}
function apexWire(hist){
  const live=(hist||[]).filter(m=>!m.err&&!m.unconfirmed).map(m=>({role:m.role,content:m.content}));
  if(live.length<=APEX_SEND) return live;
  let from=live.length-APEX_SEND;
  while(from<live.length && live[from].role!=='user') from++;
  if(from>=live.length) return live.slice(-1);
  const kept=live.slice(from);
  /* Said inside the first message kept rather than as a message of its own —
     an extra turn would be the very assistant-adjacency this avoids. */
  kept[0]=Object.assign({},kept[0],{content:
    '[Earlier messages in this thread are not included — it is longer than one '+
    'request carries. Ask me to recap if you need something from before this.]\n\n'+
    kept[0].content});
  return kept;
}
/* Storage has a ceiling too: accsap12.chat held every exchange about all 639
   questions, forever, in a 5 MB budget. Trimmed on the same user-turn boundary
   so what is kept is always a whole exchange. */
function apexTrim(hist){
  if(!hist || hist.length<=APEX_KEEP) return hist;
  let from=hist.length-APEX_KEEP;
  while(from<hist.length && hist[from].role!=='user') from++;
  if(from>=hist.length) return hist;
  hist.splice(0,from);
  return hist;
}

/* ═══════════ Gemini ═══════════ */
/* BYOK → Google directly, exactly as before. Hosted → the Worker, which
   attaches the secret. op is 'stream' | 'generate' | 'models'. base is Google's
   models address and relay this site's own; both are the page's to name. */
function gemUrl(base,relay,op,model,key,page){
  /* The page token belongs in here rather than at the call site. It used to be
     concatenated on by the caller as '&pageToken=…', which is right for
     Google's URL — that one already carries ?pageSize=200 — and wrong for the
     hosted one, which had no query string at all, so the '&' started nothing
     and every page after the first silently re-fetched page one. */
  const pt=page?'&pageToken='+encodeURIComponent(page):'';
  if(key) return op==='models'
    ? `${base}?pageSize=200${pt}`
    : `${base}/${model}:${op==='stream'?'streamGenerateContent?alt=sse':'generateContent'}`;
  return op==='models' ? `${relay}/models?pageSize=200${pt}`
                       : `${relay}/${op}?model=${encodeURIComponent(model||'')}`;
}
function gemHeaders(key,post){
  const h=post?{'content-type':'application/json'}:{};
  if(key) h['x-goog-api-key']=key;      // hosted requests carry no secret at all
  return h;
}
/* Gemini's function-declaration schema is the same OpenAPI-flavoured JSON
   Schema our TOOLS already speak (type/properties/items/required, all
   lowercase) — no translation needed beyond the field name. */
function toGeminiTools(tools){
  return tools.map(t=>({name:t.name,description:t.description,parameters:t.input_schema}));
}
/* The one block shape Vision.withFigures/withImages ever produces —
   {type:'text',text} and {type:'image',source:{media_type,data}} — becomes
   Gemini's inlineData part. A wire entry already shaped {role,parts} (a
   tool exchange pushToolExchange added this turn) rides through untouched. */
function geminiParts(content){
  if(content==null||typeof content==='string') return [{text:String(content||'')}];
  if(Array.isArray(content)) return content.map(b=>
    b.type==='image' ? {inlineData:{mimeType:b.source.media_type,data:b.source.data}}
                      : {text:b.text||''});
  return [{text:String(content)}];
}
function toGeminiContents(wire){
  return wire.map(m=>m.parts ? {role:m.role,parts:m.parts}
                              : {role:m.role==='assistant'?'model':'user',parts:geminiParts(m.content)});
}
/* How much a turn may think, by its tier and the model it goes to. Thinking
   tokens count against maxOutputTokens, so a small turn asks for little.
   Only values every model of a family takes are sent: Gemini 3 and later take
   thinkingLevel 'low' and 'high' ('minimal' and 'medium' are refused by some);
   2.5 takes a thinkingBudget, and 2.5 Pro cannot turn thinking off, so its
   floor is 128. A deep 2.5 turn may think with half of the 4,096 tokens that
   geminiturn.js asks for, which leaves the answer the rest. A middle-tier
   turn, or a model not named here, sends nothing and keeps the model's own
   default. */
function geminiThinking(tierName,model){
  const id=String(model||'').toLowerCase(), m=/^gemini-(\d+)(?:\.(\d+))?/.exec(id);
  if(!m||(tierName!=='small'&&tierName!=='deep')) return null;
  const major=Number(m[1]), minor=Number(m[2]||0);
  if(major>=3) return {thinkingLevel:tierName==='small'?'low':'high'};
  if(major===2&&minor===5){
    if(tierName==='deep') return {thinkingBudget:2048};
    return {thinkingBudget:/-pro/.test(id)?128:0};
  }
  return null;
}
/* The body of a streamed turn, as the text that is sent. tools is the page's
   list, or nothing for a turn that may not use any: then the request carries no
   tools key at all, rather than an empty list. The keys are written in this
   order, which the Worker's checks and the explanation cache's identity read. */
function geminiRequest(system,tools,contents,maxOutputTokens,thinkingConfig){
  const generationConfig=Object.assign({maxOutputTokens},thinkingConfig?{thinkingConfig}:{});
  return JSON.stringify({
      systemInstruction:{parts:[{text:system}]},
      ...(tools?{tools:[{functionDeclarations:toGeminiTools(tools)}]}:{}),
      generationConfig,
      contents});
}
/* One message, no tools, not streamed: the key check and the session summary. */
function geminiPlain(prompt,maxTokens){
  return JSON.stringify({generationConfig:{maxOutputTokens:maxTokens},
    contents:[{role:'user',parts:[{text:prompt}]}]});
}
/* And the words of its reply. */
function geminiText(j){
  const parts=((j.candidates||[])[0]||{}).content;
  return ((parts&&parts.parts)||[]).map(x=>x.text||'').join('');
}
/* Gemini streams whole parts, not token deltas inside a block envelope: a
   text part is the next chunk of prose, a functionCall part arrives
   complete in one piece (structured args are not assembled incrementally
   the way oneTurnGroq's callMap has to). raw keeps every part in the order
   it arrived, so a turn that starts talking and then calls a tool pushes
   back exactly what it did, not a reconstruction of it.

   The stream is server-sent events. push() is given each chunk as text, in
   order; a line cut in two by a chunk boundary is kept until its end arrives. */
function geminiReader(on){
  on=on||{};
  const st={buf:'', text:'', raw:[], finishReason:'', blocked:false, usage:null, invalid:false};
  let ended=false;
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  function consumeLine(ln){
    if(!ln.startsWith('data:')){
      if(ln.trim()&&!/^(?:event:|id:|retry:|:)/.test(ln)) st.invalid=true;
      return;
    }
    const p=ln.slice(5).trim(); if(!p)return;
    // [DONE] closes the transport. It says nothing about why generation ended.
    if(ended) st.invalid=true;
    if(p==='[DONE]'){ ended=true; return; }
    let j; try{ j=JSON.parse(p); }catch(_){ st.invalid=true; return; }
    if(!object(j)){ st.invalid=true; return; }
    if(j.error) throw new Error(j.error.message||'stream error');
    if(j.usageMetadata&&typeof j.usageMetadata==='object') st.usage=j.usageMetadata;
    const block=j.promptFeedback?.blockReason;
    if(block&&block!=='BLOCK_REASON_UNSPECIFIED') st.blocked=true;
    if(j.candidates===undefined||(Array.isArray(j.candidates)&&!j.candidates.length)){
      if(!object(j.usageMetadata)&&!object(j.promptFeedback)) st.invalid=true;
      return;
    }
    if(!Array.isArray(j.candidates)||!object(j.candidates[0])){ st.invalid=true; return; }
    const cand=j.candidates[0];
    // The request asks for one candidate. A later candidate must never
    // overwrite a safety stop or append actions to an already closed turn.
    if(st.finishReason||j.candidates.length!==1) st.invalid=true;
    if(cand.finishReason!==undefined){
      if(typeof cand.finishReason!=='string'||!cand.finishReason) st.invalid=true;
      else st.finishReason=cand.finishReason;
    }
    if(cand.finishReason&&(cand.content===undefined||
       (object(cand.content)&&cand.content.role==='model'&&cand.content.parts===undefined)))return;
    if(!object(cand.content)||!Array.isArray(cand.content.parts)){ st.invalid=true; return; }
    for(const part of cand.content.parts){
      if(!object(part)){ st.invalid=true; continue; }
      const call=part.functionCall;
      if((part.text!==undefined&&typeof part.text!=='string')||
         (part.thought!==undefined&&typeof part.thought!=='boolean')||
         (part.thoughtSignature!==undefined&&typeof part.thoughtSignature!=='string')||
         (call!==undefined&&(!object(call)||typeof call.name!=='string'||!call.name.trim()||
           (call.args!==undefined&&!object(call.args))||part.thought||part.text!==undefined))){
        st.invalid=true; continue;
      }
      /* THE SIGNATURE TRAVELS WITH THE PART, AND HAS TO GO BACK WITH IT.
         Gemini 3 signs the parts of a turn that involved thinking, and
         validates on the next request that the signature came back exactly
         as issued. Thought parts (part.thought === true) stay in st.raw for
         replay but are never streamed into visible clinical prose. */
      if(part.thought){
        const kept={thought:true};
        if(part.text) kept.text=part.text;
        if(part.thoughtSignature) kept.thoughtSignature=part.thoughtSignature;
        st.raw.push(kept);
      } else if(part.text){
        if(!st.text&&on.speaking) on.speaking();
        st.text+=part.text;
        st.raw.push(part.thoughtSignature?{text:part.text,thoughtSignature:part.thoughtSignature}
                                         :{text:part.text});
        if(on.words) on.words();
      } else if(part.functionCall&&typeof part.functionCall.name==='string'&&part.functionCall.name){
        if(on.tool) on.tool();
        st.raw.push(part.thoughtSignature?{functionCall:part.functionCall,thoughtSignature:part.thoughtSignature}
                                         :{functionCall:part.functionCall});
      } else if(part.thoughtSignature&&st.raw.length){
        /* A signature can arrive in a chunk of its own, with neither text nor
           a call attached. It belongs to the part before it. */
        st.raw[st.raw.length-1].thoughtSignature=part.thoughtSignature;
      } else if(part.text!=='') st.invalid=true;
    }
  }
  st.push=function(chunk){
    st.buf+=chunk;
    const lines=st.buf.split('\n'); st.buf=lines.pop();
    for(const ln of lines) consumeLine(ln);
  };
  st.flush=function(){
    if(st.buf){ const tail=st.buf; st.buf=''; consumeLine(tail); }
  };
  return st;
}
/* The calls among the parts, in order. Preserve Gemini's call id when supplied;
   otherwise assign a synthetic one for the turn loop. */
function geminiCalls(raw){
  return raw.filter(p=>p.functionCall).map(p=>({
    id:p.functionCall.id||('call_'+Math.random().toString(36).slice(2)),
    name:p.functionCall.name, input:p.functionCall.args||{}}));
}
/* Keep the legacy outcome and parts for callers that parse older streams.
   Completion is a separate decision. Only an intact, explicit STOP can
   authorize a Gemini tool, a cached answer or a replacement model. */
function geminiFinish(stream){
  const {text,raw,finishReason,usage}=stream;
  const stopped=stream.blocked||(finishReason&&finishReason!=='STOP'&&finishReason!=='MAX_TOKENS');
  const limited=finishReason==='MAX_TOKENS';
  const calls=stopped||limited?[]:geminiCalls(raw);
  const outcome=stopped?'stopped':limited?'output_limit':calls.length?'tool_calls':'answer';
  const completion=stream.invalid?'invalid':stopped||limited?'stopped':
    !text.trim()&&!calls.length?'empty':finishReason==='STOP'?'confirmed':'unconfirmed';
  return {text,raw,calls,outcome,completion,finishReason,usage:usage||null};
}

/* Gemini correlates a tool result to its call by name and position rather
   than by an id, so this pushes the model's own parts back verbatim and
   answers with functionResponse parts. The OpenAI-shaped alternative — an
   assistant message carrying tool_calls, then one role:'tool' message per
   call — left with the second provider. */
function pushToolExchange(wire,turn,results){
  {
    /* Gemini correlates a functionResponse to its call by name and by
       position, not by an id — there is nothing here to carry one. */
    /* A floor under the signature rule. Gemini 3 validates that the FIRST
       functionCall part of a step carries its signature; if one never arrived
       — an older model on the same key, a part reassembled oddly, a thread
       resumed from somewhere this app did not see — the request 400s and the
       conversation dies mid-tool-call. Google publishes an explicit opt-out
       token for calls it did not generate. It costs some model performance and
       is documented as a last resort, which is exactly what this is: a wrong
       signature is refused, a missing one is fatal, and a slightly worse
       answer beats a dead thread. */
    const parts=turn.raw.slice();
    const firstCall=parts.findIndex(p=>p.functionCall);
    if(firstCall>=0&&!parts[firstCall].thoughtSignature){
      parts[firstCall]=Object.assign({},parts[firstCall],
        {thoughtSignature:'skip_thought_signature_validator'});
    }
    wire.push({role:'model',parts});
    wire.push({role:'user',parts:results.map(r=>({functionResponse:Object.assign({name:r.name,response:{content:r.content}},r.id&&!/^call_/.test(r.id)?{id:r.id}:{})}))});
  }
}

/* ═══════════ a key, and which models it can reach ═══════════ */
/* A key as it is pasted: quotes a notes app or a mail added round it, a
   "Bearer " copied from a curl line, and any space or line break inside it,
   taken off. */
function cleanKey(v){
  return String(v||'').trim().replace(/^["'\u201c\u2018]|["'\u201d\u2019]$/g,'')
    .replace(/^Bearer\s+/i,'').replace(/\s+/g,'');
}
/* What ListModels lists that cannot hold a conversation, by name. */
const GEM_NOT_CHAT=/embedding|embed-|aqa|imagen|veo|image-generation|-image|-tts|tts-|audio-native|native-audio|robotics|learnlm-.*-audio|^gemma|deep-research|computer-use|-live|lyria|chirp/i;
/* What Google no longer serves, by name, as its deprecations page stood in
   December 2026: Gemini 2.5 Flash and Pro shut down on 1 December 2026, and
   every generation below 3 is retired or going, so an id below gemini-3 is not
   offered. Dated previews (-preview-05-20) and experiments are withdrawn
   within months. An alias with no number (gemini-flash-latest) is kept. */
const GEM_RETIRED=/^gemini-[0-2](?:[.-]|$)|-exp(?:-|$)|experimental|-preview-\d/i;
/* What a free-tier key has no allowance for at all (Google's pricing page,
   December 2026: "Not available" on the free tier): every Pro, and Gemini 4
   Carbon, Neon and Argon. A key typed on this device is the fellow's own, and
   on the free tier each request to these is a 429 with a limit of 0, so they
   are not offered on one. This site's own key may be billed, and keeps them. */
const GEM_PAID_ONLY=/-pro(?:-|$)|^gemini-4-(?:carbon|neon|argon)(?:-|$)/i;
/* Whether a model id can be offered: it can chat, Google still serves it, and
   (on a personal key) the free tier allows it. */
function geminiUsable(id,personal){
  id=String(id||'');
  return !!id&&!GEM_NOT_CHAT.test(id)&&!GEM_RETIRED.test(id)&&!(personal&&GEM_PAID_ONLY.test(id));
}
/* One page of ListModels: every id it named (raw, the evidence shown when none
   is usable) and the ones that can chat, as [id, displayName]. personal is
   whether the key is one typed on this device, which drops the paid-only. */
function geminiModels(j,personal){
  const models=[], raw=[];
  for(const m of (j&&j.models||[])){
    const id=String(m.name||'').replace(/^models\//,'');
    if(!id) continue;
    raw.push(id);
    const methods=m.supportedGenerationMethods;
    /* A model that does not report its methods is not therefore useless —
       judge it by name rather than dropping it silently. */
    if(Array.isArray(methods)&&methods.length&&!methods.includes('generateContent')) continue;
    if(!geminiUsable(id,personal)) continue;
    models.push([id, m.displayName||id]);
  }
  models.sort((a,b)=>{
    const ver=id=>{ const m=id.match(/gemini-(\d+)(?:\.(\d+))?/i); return m?Number(m[1])*100+Number(m[2]||0):0; };
    const pre=id=>/(preview|experimental|exp)/i.test(id)?1:0;
    return (ver(b[0])-ver(a[0])) || (pre(a[0])-pre(b[0]));
  });
  return {models, raw};
}
/* Prefer a plain Flash: fastest, and the one the free tier is most generous
   with. The exclusions are the variants that are Flash in name but not a
   general chat model. Asked only of a list with something in it. */
function geminiPick(models){
  const plain=models.find(m=>/flash/i.test(m[0])&&!/lite|image|tts|audio|native|preview|thinking|robotics/i.test(m[0]));
  const anyFlash=models.find(m=>/flash/i.test(m[0]));
  return (plain||anyFlash||models[0])[0];
}

function tier(messages,missPrompt){
  if(messages.some(m=>m.parts?.some(b=>b.functionResponse)||
      (Array.isArray(m.content)&&m.content.some(b=>b.type==='image'||b.type==='tool_result')))) return 'deep';
  const last=messages[messages.length-1]?.content;
  const prompt=Array.isArray(last)?last.filter(b=>b.type==='text').map(b=>b.text).join(' '):last;
  if(prompt===missPrompt) return 'small';
  return /multi[- ]step|step[- ]by[- ]step|walk me through the reasoning/i.test(prompt||'')?'deep':'tutor';
}
/* The fellow's selected model handles ordinary tutoring. Other tiers may only
   draw from chat models returned by this connection's discovery. */
function geminiTiers(models,tutor){
  const ids=models.map(m=>m[0]);
  const prefer=re=>ids.find(id=>re.test(id)&&!/(preview|experimental)/i.test(id))||ids.find(id=>re.test(id));
  return {small:prefer(/flash-lite/i)||prefer(/flash/i)||tutor,tutor,deep:prefer(/-pro(?:-|$)/i)||tutor};
}

/* A connection saved, and a menu cached, before Google retired a model or
   before this build knew which models a free key cannot use: Connect would
   not keep them today, so neither does a reload. The menu keeps what is still
   usable; a saved model that is not is replaced by the pick of what is left
   (or of placeholder, the build's own menu, when nothing is), and so is a
   hosted connection's tier. Pure: what changed is returned, and the page
   saves it.
     repair(connection, models, placeholder) → { connection, models, changed } */
function geminiRepair(conn,models,placeholder){
  conn=conn&&typeof conn==='object'?conn:{};
  const personal=!!conn.key, list=Array.isArray(models)?models:[];
  const kept=list.filter(m=>Array.isArray(m)&&geminiUsable(m[0],personal));
  const menu=kept.length?kept:placeholder;
  let changed=kept.length!==list.length, next=conn;
  if(!geminiUsable(conn.model,personal)){
    next=Object.assign({},next,{model:geminiPick(menu)}); changed=true;
  }
  const tiers=conn.tiers;
  if(tiers&&typeof tiers==='object'&&Object.keys(tiers).some(k=>!geminiUsable(tiers[k],personal))){
    next=Object.assign({},next,{tiers:geminiTiers(menu,next.model)}); changed=true;
  }
  return {connection:next, models:kept, changed};
}

/* The connection in use: the settings kept for the provider chosen (AI[AI.provider]), the very object, so a write to its key
   or model is a write to AI. It was the page's cur(), one line now handing over AI. */
function connection(AI){ return AI[AI.provider]; }
/* Whether this copy has no relay behind it, so Apex can only use a key typed on this device: a file:// page, where no
   server can exist, or the public build (scripts/build-pwa.js --public, docs/PUBLIC-APP.md), which ships no Worker and
   whose host holds no key of the owner's. The build sets window.SYSTOLE_PUBLIC; pub is that flag, handed in by suites. */
function noRelay(location,pub=root.SYSTOLE_PUBLIC===true){
  return location.protocol==='file:'||pub===true||!!root.ApexLocal;
}
/* Whether Apex goes through the hosted Worker: never from a file:// page, where no server can exist; for Claude, when a
   tutor model is set; for Gemini, when no key was typed, since a key you typed always wins. Anything that throws is no.
   It was the page's apexHosted(), which stays its name as one line, handed the page's AI and location: suites replace
   the page's apexHosted from inside the page, so every caller still reaches it by that name. */
function hosted(AI,location,pub){
  try{
    if(noRelay(location,pub)) return false;
    if(AI.provider==='claude') return !!AI.claude.models.tutor;
    return AI.provider==='gemini'&&!(AI.gemini&&AI.gemini.key);
  }catch(_){ return false; }
}

/* Moved from the page in E1, part 7p, each as it stood (undoing the renames gives back the shell's text exactly), handed
   APEX_WIRE_ENV: the page's names, each asked for when used, and an arrow into each page function called, so a suite that
   replaces makeStreamPainter from inside the page (verify-flushguard) still reaches the one it put there. Unlike the shapes
   above, these are the page's side of a turn and touch the browser: read() reads the panel's two elements and a response's
   body, painter() paints on animation frames, relayAnswered() and relayKnown() keep a flag in localStorage.
     turn(q, wire, extra, explainOnly, env)   one streamed request, to the provider in use (the page's oneTurn)
     read(r, reader, env)                      a response's stream, read through the provider's reader, the avatar told
                                               and the reply painted as it arrives (readApexStream)
     painter(live, body, getText, env)         a streaming reply's repaints coalesced onto animation frames: schedule()
                                               on every delta, flush() once the stream ends (makeStreamPainter)
     viaRelay(r, env)                          whether a response came from this site's own relay
     relayAnswered(r, env), relayKnown(env)    that flag, set by a relay's answer and read for the provider in use
     error(r, provider, env)                   a refused request said in words (apiError) */
function turn(q,wire,extra,explainOnly,env){
  return env.AI().provider==='claude'?env.oneTurnClaude(q,wire,extra,explainOnly):env.oneTurnGemini(q,wire,extra,explainOnly);
}

async function read(r,reader,env){
  if(!r.body)throw new Error('The model returned no reply. Try again.');
  const rd=r.body.getReader(), dec=new TextDecoder('utf-8',{fatal:true});
  const live=document.getElementById('aiLive'), body=document.getElementById('aiBody');
  /* The stream is read by the reader above, which holds the text, the parts in
     the order they arrived and the reason the model stopped. What the panel does
     as they arrive is the page's: the avatar's state, its pulse, the paint. */
  const stream=reader({
    speaking(){ env.apexSetState('speaking'); },
    words(){ env.apexPulse(); painter.schedule(); },
    tool(){ env.apexSetState('tool'); }});
  const painter=env.makeStreamPainter(live,body,()=>stream.text);
  try{
    while(true){
      const {done,value}=await rd.read(); if(done)break;
      stream.push(dec.decode(value,{stream:true}));
    }
    stream.push(dec.decode());
    if(stream.flush) stream.flush();
  } finally { painter.flush(); }
  return stream;
}

/* Coalesces repeated paints of a streaming reply onto animation frames
   instead of network chunks. schedule() is cheap to call on every delta —
   it only ever queues one frame at a time, no matter how many deltas arrive
   before it fires. flush() is the correctness guarantee: called once after
   the stream ends, it cancels any pending frame and paints text's CURRENT
   value synchronously, so the very last chunk is never left unpainted
   waiting on a frame that may not come before the caller moves on. */
function painter(live,body,getText,env){
  let raf=0;
  /* The panel may be drawn again while the reply streams (a tap on the question, a tool step), and the element handed
     here is then gone from the page: painting it painted nothing, and the reply looked stalled until it ended. So the
     reply's place is found again; when the thread on screen is another one, there is none, and nothing is painted. */
  const paint=()=>{ raf=0;
    if((!live||live.isConnected===false)&&typeof document!=='undefined'){ live=document.getElementById('aiLive'); body=document.getElementById('aiBody'); }
    if(live){ live.innerHTML=env.md(getText())+env.toolStrip(); env.apexStick(body); } };
  return {
    schedule(){ if(!raf) raf=requestAnimationFrame(paint); },
    flush(){ if(raf){ cancelAnimationFrame(raf); raf=0; } paint(); },
  };
}

/* A refusal from this site's own relay (hosted: no key typed) is not about a
   key the fellow can re-enter. It is the Worker's gate (Access not set up, or
   its token refused) or the site's key, and the Worker's message says which,
   in words for whoever deployed the site. Told apart by where the response
   came from, not by what is typed now: that is the request that failed. */
function viaRelay(r,env){
  try{ const path=new URL(r.url,location.href).pathname; return path.indexOf(env.APEX_API()+'/')===0||path.indexOf('/api/apex/claude/')===0; }catch(_){ return false; }
}
/* Whether this site's relay has ever answered: set by a hosted call that came
   back ok and was not Access's sign-in page. The summary of a sitting reads it. */
function relayAnswered(r,env){ if(r&&r.ok&&env.viaRelay(r)){ try{ localStorage.setItem(env.RELAY_OK_KEY()+(new URL(r.url,location.href).pathname.startsWith('/api/apex/claude/')?'.claude':''),'1'); }catch(_){} } }
function relayKnown(env){ try{ return localStorage.getItem(env.RELAY_OK_KEY()+(env.AI().provider==='claude'?'.claude':''))==='1'; }catch(_){ return false; } }
async function error(r,provider,env){
  let j=null; try{ j=await r.json(); }catch(_){}
  return ProviderError.message(r,provider,j,env.viaRelay,env.e,Date.now);
}

/* Moved from the page in E1, part 7q, as they stood, handed APEX_CHAT_ENV:
     switchProvider(p, env)   another provider chosen: a reply on its way stopped, the choice saved, and the settings or the
                              panel drawn again, whichever was open (it reads the panel's title)
     ready(env)               whether a model can be called: a key typed, or the hosted relay (the page's apexReady) */
function switchProvider(p,env){
  if(env.AI().provider===p)return;
  if(env.aiAbort()) env.aiAbort().abort();
  env.APEX_SHARING().revoke();
  env.AI().provider=p; env.saveJSON(env.AI_CFG(),env.AI());
  const inSettings=document.querySelector('#ai .ai-title')?.textContent==='Tutor settings';
  if(inSettings) env.aiSettings(); else env.buildAI();
}
function ready(env){ return !!(env.cur().key||env.apexHosted()); }

root.ApexWire = { tier, SEND: APEX_SEND, KEEP: APEX_KEEP, history, wire: apexWire, trim: apexTrim, key: cleanKey, connection, hosted, noRelay,
  turn, read, painter, viaRelay, relayAnswered, relayKnown, error, switchProvider, ready,
  gemini: { url: gemUrl, headers: gemHeaders, models: geminiModels, usable: geminiUsable, repair: geminiRepair, tiers: geminiTiers, pick: geminiPick, tools: toGeminiTools, parts: geminiParts, contents: toGeminiContents,
            request: geminiRequest, thinking: geminiThinking, plain: geminiPlain, text: geminiText, reader: geminiReader, finish: geminiFinish, calls: geminiCalls,
            exchange: pushToolExchange } };

})(typeof window !== 'undefined' ? window : this);
