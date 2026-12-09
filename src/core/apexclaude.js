/* Claude Messages adapter. Model IDs come from this deployment's model list,
   ordered newest first. Conversation history and vision already use Messages blocks. */
(function(root){
'use strict';
function pick(models,tier){
  const tiers={small:['haiku','sonnet','opus'], tutor:['sonnet','haiku','opus'], deep:['opus','sonnet','haiku']};
  for(const name of tiers[tier]){
    const found=models.find(id=>id.split('-').includes(name));
    if(found) return found;
  }
  return models[0];
}
function systemBlocks(prefix,context){
  // Claude caches through the marked block, including preceding tool definitions.
  return [
    {type:'text',text:prefix,cache_control:{type:'ephemeral'}},
    {type:'text',text:context}
  ];
}
function exchange(wire,turn,results){
  wire.push({role:'assistant',content:turn.raw},
    {role:'user',content:results.map(r=>({type:'tool_result',tool_use_id:r.id,content:r.content}))});
}
function outcome(reason,raw){
  const text=raw.filter(b=>b.type==='text').map(b=>b.text).join('');
  const uses=raw.filter(b=>b.type==='tool_use');
  let status='stopped';
  if(reason==='max_tokens'||reason==='model_context_window_exceeded') status='output_limit';
  if(reason==='end_turn'||reason==='stop_sequence') status='answer';
  if(reason==='tool_use'&&uses.length) status='tool_calls';
  /* finishReason names the stop for the turn loop: a refusal's words, if any came first, are not an answer. */
  return {text,raw,outcome:status,finishReason:reason||'',calls:status==='tool_calls'?uses.map(b=>({id:b.id,name:b.name,input:b.input})):[]};
}
function reader(on){
  let buf='',reason='',ended=false,open=null,json='',invalidTool=false;
  const raw=[];
  const st={text:'',push(chunk){
    buf+=chunk;
    const lines=buf.split('\n'); buf=lines.pop();
    for(const line of lines){
      if(!line.startsWith('data:')) continue;
      const event=JSON.parse(line.slice(5));
      if(event.type==='error') throw new Error('Claude interrupted this reply. Try again.');
      if(event.type==='content_block_start'){
        if(open!==null||event.index!==raw.length) throw new Error('Incomplete Claude content block.');
        open=event.index; json='';
        const block=event.content_block;
        /* The current models think by default, and Opus 5.5 always does: a thinking block (its text empty unless asked
           for) or a redacted one may come first. It is kept, signature and all, only to go back unchanged in this
           reply's tool exchange; it is never shown. Hosted tools are not requested by this adapter. */
        if(!['text','tool_use','thinking','redacted_thinking'].includes(block.type)) throw new Error('Unsupported Claude content block.');
        raw.push(block);
        if(block.type==='thinking'||block.type==='redacted_thinking') continue;
        if(block.type==='tool_use') on.tool();
        else if(block.text){st.text+=block.text;on.speaking();on.words();}
      }else if(event.type==='content_block_delta'){
        if(open===null||open!==event.index) throw new Error('Incomplete Claude content block.');
        const block=raw[open], delta=event.delta;
        if(delta.type==='text_delta'&&block.type==='text'){
          if(!st.text) on.speaking();
          block.text+=delta.text; st.text+=delta.text; on.words();
        }else if(delta.type==='input_json_delta'&&block.type==='tool_use') json+=delta.partial_json;
        else if(delta.type==='thinking_delta'&&block.type==='thinking') block.thinking=(block.thinking||'')+delta.thinking;
        else if(delta.type==='signature_delta'&&block.type==='thinking') block.signature=(block.signature||'')+delta.signature;
        else throw new Error('Unsupported Claude content change.');
      }else if(event.type==='content_block_stop'){
        if(open===null||open!==event.index) throw new Error('Incomplete Claude content block.');
        if(raw[open].type==='tool_use'){
          const block=raw[open];
          // A token limit may cut off the JSON. Wait for the stop reason before
          // deciding whether this is a tool failure or a partial explanation.
          try{ if(json) block.input=JSON.parse(json); }catch(_){ invalidTool=true; }
          if(!block.id||!block.name||!block.input||typeof block.input!=='object'||Array.isArray(block.input)) invalidTool=true;
        }
        open=null;
      }else if(event.type==='message_delta') reason=event.delta.stop_reason;
      else if(event.type==='message_stop') ended=true;
    }
  },finish(){return outcome(ended&&open===null&&!(reason==='tool_use'&&invalidTool)?reason:'',raw);}};
  return st;
}
async function request(checkSession,op,model,body,signal){
  const path='/api/apex/claude/'+op+(model?'?model='+encodeURIComponent(model):'');
  const r=await fetch(path,body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal}:{});
  checkSession(r);
  if(!r.ok) throw new Error('Hosted Claude request failed ('+r.status+'). '+(r.status===429?'Wait before trying again.':'Check the site connection and model access.'));
  return r;
}
async function connect(checkSession){
  const models=[], seen=new Set(); let cursor='';
  do{
    const route='models'+(cursor?'?pageToken='+encodeURIComponent(cursor):'');
    const page=await (await request(checkSession,route)).json();
    models.push(...page.models);
    cursor=page.nextPageToken;
    if(cursor&&seen.has(cursor)) throw new Error('Claude model discovery returned a repeated page.');
    seen.add(cursor);
  }while(cursor);
  if(!models.length) throw new Error('This site has no available Claude models. Check its model settings.');
  return {small:pick(models,'small'),tutor:pick(models,'tutor'),deep:pick(models,'deep')};
}
/* Moved from the page in E1, part 7p, as it stood (undoing the renames gives back the shell's text exactly), handed
   APEX_WIRE_ENV: turn(q, wire, extra, explainOnly, env) is one streamed turn with Claude through this site's relay, the
   model chosen by the tier of what is asked, the stream read by the page's readApexStream (the page's oneTurnClaude). */
async function turn(q,wire,extra,explainOnly,env){
  const models=env.cur().models, signal=env.aiAbort().signal;
  const adapter=await env.loadClaude(), messages=await env.apexMessages(wire,q);
  const model=models[ApexWire.tier(messages,env.APEX_ASK().why)];
  if(!model||!env.apexHosted()) throw new Error('Connect Claude in Apex settings first.');
  const r=await adapter.request(env.checkClaudeSession,'stream',model,{messages,
    system:env.apexInstruction(q,extra,explainOnly,adapter.systemBlocks),tools:explainOnly?undefined:env.TOOLS(),max_tokens:2000},signal);
  env.relayAnswered(r);
  const stream=await env.readApexStream(r,adapter.reader);
  return {...stream.finish(),provider:'claude'};
}
root.ApexClaude={pick,systemBlocks,exchange,reader,outcome,connect,request,turn};
})(typeof window!=='undefined'?window:this);
