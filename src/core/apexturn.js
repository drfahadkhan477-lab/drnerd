/* ═════════════════════════════════════════════
   apexturn.js — one turn with the tutor: the state it changes, in one place.

   A turn is the fellow's question going out and Apex's reply coming back, with whatever tools the reply
   calls in between. While it runs it changes seven things, and until now each was a script-level `let`
   in app/systole.html, declared in four places and rebound by whichever function got there: the loop,
   the tools, the send button, the panel. A function that rebinds a script-level name cannot leave the
   script. So the seven are one object now, made here, and the page holds the one copy as APEX_TURN:

     state()   a turn's state, as it stands before any turn has run

       busy          a reply is on its way: nothing else may be sent, and the send button stops it
       abort         the reply's AbortController while it runs, otherwise null
       trace         what the reply's tools did, for the chips under it: { kind: 'call' | 'mem' | 'note', … }
       groundedLeft  the characters of notes grounded searches may still add to this reply; Infinity
                     outside a turn, so a tool run on its own is not held to a budget no turn set
       hits          the notes this reply drew on: the "cited from" row, and the figures sent with it
       hitsKey       which conversation those notes belong to (a question's id, or '_general')
       nav           what opens when the reply is over: { kind: 'open' | 'due' | 'plan' | 'quiz', … } or null

   THE OLD NAMES ARE VIEWS. The page still says aiBusy, aiAbort, toolTrace, groundedTurnLeft, lastHits,
   lastHitsKey and pendingNav, in the panel's functions and in fourteen browser suites that set and read
   them from inside the page. Each is now an accessor on window over one field of APEX_TURN, so every one
   of those lines reads and writes the owner, unchanged. A function switches to the owner when it leaves
   the shell; the views go when nothing says the old names (docs/SHELL-MAP.md lists who still does).

   run() is the loop that runs a turn over that state (below). It reaches the page only through what it is
   handed, so bare Node can test it: no DOM, no clock, no storage of its own (tests/verify-apexturn-pure.js,
   tests/verify-apexloop-pure.js). ES2017 for async functions (Safari 10.1); Safari 13.4 is the floor
   (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function state(){
  return { busy:false, abort:null, trace:[], groundedLeft:Infinity, hits:[], hitsKey:null, nav:null };
}

/* ═══════════ the loop that runs a turn ═══════════
   run(st, d, q, hist, extra, explainOnly) asks the model, runs the tools its reply calls, hands the
   results back, and asks again, up to six steps; then it ends the turn. It was streamReply() in the
   page, and moved here unchanged but for what it reaches: the state is st, and everything of the
   page's is d, looked up by the page each time it is called (the page's streamReply() builds d):

     d.AbortController   the constructor, for the turn's stop button
     d.groundedBudget    the characters of notes grounded searches may add to this reply
     d.wire(hist)        the window of the thread the request carries (ApexWire.wire)
     d.oneTurn(q, wire, extra, explainOnly)   one request to the model → { text, raw, calls, outcome, reused }
     d.runTool(name, input)                   one tool → { result, cite }, { review } or a local search failure
     d.exchange(wire, turn, results)          the model's parts and the tools' answers, onto the wire
     d.grounded()        whether grounded mode is on, asked as each result is cut
     d.away()            whether a mock block has opened, asked after each step
     d.save()            write the threads to storage
     d.render()          draw the panel again
     d.setState(s)       the avatar's state: 'thinking', then 'idle'
     d.flush()           open what a tool queued, once the turn is over

   THE RULES the loop keeps, each a way a turn once went wrong:

     1. A reply that arrives as Stop is pressed is neither kept nor acted on: no words saved, no tool run.
     2. Explain-only mode runs no tool; a reply that calls one is an error, said in the thread.
     3. A reply cut off by the output limit is kept and marked incomplete. Other stops add a notice.
        Gemini also requires confirmed completion before a tool can run or a follow-up can start.
     4. A mock block opened while the reply was at the model: its words are kept, its calls are not run.
     5. A tool's answer is cut at 9,000 characters, except a grounded search, whose notes are already
        budgeted whole: a second cut could take off a qualification and leave its fence open.
     6. Six steps at most; calls still pending on the sixth are said to have been stopped.
     7. However it ends, the turn is over: not busy, nothing to stop, the panel drawn, the avatar idle,
        and what a tool queued opened. An error in opening it does not escape.

   tests/verify-apexloop-pure.js holds it, with tests/verify-apex-cancel.js for rule 1. */
async function run(st, d, q, hist, extra, explainOnly=false){
  const controller=st.abort=new d.AbortController();
  const seen=new Set();
  st.trace=[]; st.groundedLeft=d.groundedBudget;
  // All replies in this tool loop belong to the original user turn.
  const origin=hist[hist.length-1]?.apexOrigin;
  // The six live chips are a navigation aid. Keep a separate local record
  // for this reply, including initial hits that a later search displaces.
  // Replace entries instead of editing objects already saved with a message.
  const sources=new Map();
  function record(hits){
    for(const h of hits||[]){
      if(!h||!['r','q'].includes(h.kind)||typeof h.id!=='string'||!h.id)continue;
      const passage=h.kind==='r'&&typeof h.passage==='string'?h.passage.slice(0,80):'';
      // A publication can change while a reply is in flight. Keep both
      // attributions even if the note ID and passage stayed the same.
      // RefSeed's 32-bit fingerprint fits in seven base-36 digits.
      const metadata=h.kind==='r'&&typeof h.publication==='string'&&typeof h.attribution==='string'
        ? {publication:h.publication.slice(0,160),attribution:h.attribution.slice(0,7)}:{};
      const key=JSON.stringify([h.kind,h.id,passage,metadata.attribution,metadata.publication]);
      const label=h.kind==='r'?h.title||'Untitled note':h.ch+' · '+h.n;
      sources.set(key,{kind:h.kind,id:h.id,label:String(label).slice(0,160),...metadata,...(passage?{passage}:{}),
        clipped:h.clipped===true||sources.get(key)?.clipped===true});
    }
  }
  record(st.hits);
  /* A save can bring another window's exchange into this thread while the turn runs (store.js, joinMap), so a reply goes
     after what this turn said last, not at the thread's end. */
  let last=hist[hist.length-1];
  const say=m=>{ const at=hist.lastIndexOf(last); if(at<0)hist.push(m); else hist.splice(at+1,0,m); last=m; };
  const wire=d.wire(hist);
  let guard=0, truncated=false;
  try{
    while(guard++ < 6){                       // bounded agent loop
      d.setState('thinking');
      const turn=await d.oneTurn(q,wire,extra,explainOnly);
      // A response can finish as Stop is pressed. Never commit or execute it.
      if(st.abort!==controller||controller.signal.aborted) break;
      // A legacy Gemini tool frame is parseable even when the final event
      // never arrived. Keep partial words for local reading only.
      if(turn.completion==='invalid')throw new Error('The reply was damaged in transit. Try again.');
      const uncertain=turn.completion==='unconfirmed';
      if(turn.completion==='empty'||(turn.outcome==='answer'&&!turn.text.trim()))
        throw new Error('The model returned no usable reply. Try again.');
      if(uncertain&&!turn.text.trim())throw new Error('The reply ended before the tool call was confirmed. Try again.');
      const outcome=turn.outcome, limited=outcome==='output_limit';
      const tools=outcome==='tool_calls'&&(turn.completion===undefined||turn.completion==='confirmed');
      if(!['answer','tool_calls','output_limit','stopped'].includes(outcome))
        throw new Error('The model returned an unreadable reply. Try again.');
      if(explainOnly&&tools) throw new Error('Explain-only mode cannot run study tools. Use Send if you want Apex to take an action.');
      /* A refusal can come after some words; Anthropic's guidance is to discard them, so they are not kept as an answer. */
      const refused=turn.finishReason==='refusal';
      const hasText=!refused&&!!turn.text.trim();
      if(hasText||tools){
        const partial=uncertain||outcome==='stopped';
        if(hasText) say({role:'assistant',content:turn.text,...(origin?{apexOrigin:origin,sources:Array.from(sources.values())}:{}),
          ...(turn.reused?{reused:true}:{}),...(partial?{incomplete:true,unconfirmed:true}:limited?{incomplete:true}:{})});
        d.save();
      }
      if(outcome==='stopped'||(limited&&!hasText)){
        const reason=turn.finishReason||'';
        const stoppedMsg=reason==='refusal'
          ?'Claude declined to answer this. Ask it again as a study question about the topic, or check your reference notes directly.'
          :reason==='SAFETY'
          ?'Gemini’s safety filter stopped this clinical reply. Rephrase the prompt in neutral educational terms or check your reference notes directly.'
          :reason==='RECITATION'
          ?'Gemini stopped this reply to avoid verbatim recitation of copyrighted text. Ask Apex to summarize the mechanism in its own words.'
          :reason==='MALFORMED_FUNCTION_CALL'
          ?'Gemini returned a malformed study-tool call. Try sending the question again, or use Explain draft · no tools.'
          :'The model stopped without confirming a complete explanation. Check the sources or rephrase your question.';
        say({role:'assistant',err:true,content:limited
          ?'This explanation reached the model’s output limit and may be incomplete. Ask a follow-up to continue; check the sources before relying on it.'
          :stoppedMsg});
        d.save();
      }
      /* A mock block opened while this turn was at the model: its words are kept, its calls are not run, and nothing more is asked. */
      if(!tools||d.away()) break;
      if(guard>=6){ truncated=true; break; } // do not execute side-effecting calls on an abandoned step
      // Resolve proposals in order. Stop must settle the review without
      // running another call or sending a follow-up to the provider.
      const results=[];
      for(const c of turn.calls){
        const tool=d.runTool(c.name,c.input);
        if(tool.searchFailed) throw new Error(tool.result);
        const out=tool.review?await tool.review({controller,origin,q,hist,seen,id:c.id}):tool;
        if(st.abort!==controller||controller.signal.aborted||(tool.review&&d.away()))return;
        st.trace.push({kind:'call',name:c.name,input:tool.review?{}:c.input});
        // Grounded search already budgets whole fenced notes. A second character
        // cut here could remove a qualification and leave its fence unclosed.
        const result=String(out.result);
        const content=d.grounded()&&c.name==='search_question_bank'?result:result.slice(0,9000);
        if(out.cite){
          const delivered=[];
          out.cite.forEach((hit,i)=>{
            const span=out.ranges?.[i];
            if(span&&span.start>=content.length)return;
            delivered.push(span?{...hit,clipped:span.clipped||span.end>content.length}:hit);
          });
          record(delivered);
          st.hits=(st.hits||[]).concat(delivered).slice(-6);
        }
        results.push({id:c.id,name:c.name,content});
      }
      d.exchange(wire,turn,results);            // provider-shaped (src/core/apexwire.js)
      d.render();                               // show the tool chips as they run
    }
    /* Marked err:true so it renders as a notice rather than as teaching, and
       so rule 3 above keeps it out of the next request. */
    if(truncated){
      say({role:'assistant',err:true,
        content:'That needed more tool steps than one turn allows, so I stopped there. Ask again and I will carry on from where this left off.'});
      d.save();
    }
  }catch(err){
    if(err.name!=='AbortError'){
      say({role:'assistant',err:true,content:err.message||'Request failed. Check the connection.'});
      d.save();
    }
  }finally{
    if(st.abort===controller){
      st.busy=false; st.abort=null; d.render();
      d.setState('idle');
      try{ d.flush(); }catch(_){}
    }
  }
}

/* Moved from the page in E1, part 7q, as it stood (undoing the renames gives back the shell's text exactly), handed
   APEX_CHAT_ENV: flushNav(env) opens what a tool queued once the reply is in (a question, the due cards, a planned session or
   a quiz of the questions named, those it finds), and nothing while a mock block is open; pendingNav is read and emptied by
   getter and setter, a view of this state's nav. */
function flushNav(env){
  if(!env.pendingNav) return;
  const nav=env.pendingNav; env.pendingNav=null;
  if(env.apexAway()) return;
  if(nav.kind==='open'){ env.jumpTo(nav.id); }
  else if(nav.kind==='due'){ env.startQuiz(null,'due'); }
  else if(nav.kind==='plan'){ env.startPlan(nav.minutes); }
  else if(nav.kind==='quiz'){
    const qs=nav.ids.map(id=>env.ALL_Q().find(q=>q.id===id)).filter(Boolean);
    if(!qs.length)return;
    env.startAdhocQuiz(env.shuf(qs),null);
  }
}

root.ApexTurn = { state, run, flushNav };

})(typeof window !== 'undefined' ? window : this);
