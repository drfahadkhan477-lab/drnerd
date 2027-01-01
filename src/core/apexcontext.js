/* ═════════════════════════════════════════════
   apexcontext.js — what Apex is handed from the fellow's library with each question (docs/ROADMAP.md, E1).

   These were app/systole.html's groundedContext() and retrievedContext(); the page keeps those names as one line each,
   handing in its parts as APEX_CONTEXT_ENV:

     grounded(userText, q, limit, budget, env)   grounded mode: the notes alone, each in the fence, as many as fit the
                                                 budget; { text, hits, used, full }, or a plain refusal to teach from
                                                 anything else when the notes hold nothing
     readPassage(source, refs)                 recover the saved local span, or null when it no longer matches
     retrieved(userText, q, env)                 open mode (grounded mode goes to grounded()): the fellow's words lead
                                                 the search, their own notes lead the hits, and notes and related
                                                 questions are kept to the context budget; { text, hits }

     shared(q, hist, explainOnly, env)           the shared context (apexcontract.js), read from the page's own state beside a
     beside(q, hist, explainOnly, env)           request; and that context checked, with what of it the provider may be given

   env: search(), refs() (REF), bank() (ALL_Q), fence() (refBlock), safe() (refSafe), clip(), tok(), grounded()
   (AI_GROUNDED), bankBy() (BANK_BY) and ctxBudget() (CTX_BUDGET).

   Pure: no DOM, no storage, no clock. ES2015; Safari 13.4 is the floor (README). Held by tests/verify-apexcontext-pure.js.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

// Rank only within an already selected note. Overlap the scoring regions
// so a phrase or comparator across a cut can still match. Distinct medical
// tokens lead, then distinct query terms. A tie keeps the earlier region.
function passageAnchor(body,query,env){
  if(body.length<=4000||!env.tok) return 0;
  const words=new Set(env.tok(query));
  const medical=root.MedicalTerms;
  const clinical=medical?medical.tokens(query):[];
  if(!words.size&&!clinical.length) return 0;
  const maximum=clinical.length*(words.size+1)+words.size;
  let best=0, anchor=0;
  for(let i=0;i<body.length;i+=1600){
    // Discard partial words at artificial edges. Cutting NSTEMI to STEMI
    // or a decimal threshold to fewer digits could create a false match.
    let region=body.slice(i,i+1800);
    if(i) region=region.replace(/^\S+/,'');
    if(i+1800<body.length) region=region.replace(/\S+$/,'');
    let score=0;
    if(clinical.length){
      const terms=Object.create(null);
      for(const term of medical.tokens(region)) terms[term]=true;
      if(medical.conflicts(clinical,terms)) continue;
      for(const term of clinical) if(terms[term]) score+=words.size+1;
    }
    for(const term of new Set(env.tok(region))) if(words.has(term)) score++;
    if(score>best){ best=score; anchor=i; }
    if(score===maximum) break;
  }
  return anchor;
}

function passageStart(body,anchor){
  // The prefix already surrounds either of the first two regions. Later
  // matches get context on both sides, including adjacent qualifications.
  if(anchor<3200) return 0;
  const at=anchor-1000;
  const lead=body.slice(at,at+600);
  const boundary=/\r\n?|\n/.exec(lead)||/[.!?]\s+/.exec(lead)||/\s+/.exec(lead);
  if(boundary) return at+boundary.index+boundary[0].length;
  // A long unbroken token can fill the whole margin. Never start on
  // its suffix, which could turn a negative diagnosis into a positive.
  const space=/\s+/.exec(body.slice(at,anchor+1800));
  return space?at+space.index+space[0].length:0;
}

// A soft wrap or a word cut after "Do not" can turn a prohibition
// into an instruction. Restore the nearby clause, stopping at a sentence
// or paragraph break. CRLF is one break and a decimal is not a stop.
function keepNegation(body,start){
  if(!start) return start;
  const from=Math.max(0,start-160);
  const lead=body.slice(from,start);
  // The proposed start may sit between the two breaks of a paragraph.
  if(/[\r\n]$/.test(lead)&&/^[ \t]*[\r\n]/.test(body.slice(start,start+160))) return start;
  const stop=/[.!?]\s+|(?:\r\n|\n|\r(?!\n))[ \t]*[\r\n]\s*/g;
  let clause=0;
  while(stop.exec(lead)) clause=stop.lastIndex;
  const cue=/(?:^|\s)((?:(?:do|does|did|must|should|may|is|are)\s+)?not|no|never|cannot|avoid|without|unless|except|contraindicated)\b/i;
  // Don't turn the suffix of a word at the scan limit into a cue.
  if(clause||!from) return cue.test(lead.slice(clause))?from+clause:start;
  const offset=/\s/.test(body[from-1])?0:lead.search(/\s/);
  if(offset<0) return start;
  const match=cue.exec(lead.slice(offset));
  if(!match) return start;
  // No sentence start in range. Keep just the cue and what follows.
  return from+offset+match.index+match[0].length-match[1].length;
}

// Keep a short exception crossing the word cut, or immediately following
// it, with the preceding instruction. Move only into spare leading context,
// never into the winning region. Use a single original span for provenance.
function selectPassage(body,query,env){
  const anchor=passageAnchor(body,query,env);
  const start=keepNegation(body,passageStart(body,anchor));
  const excerpt=env.clip(body.slice(start),4000);
  const original={start,excerpt};
  if(start>=anchor||body.length-start<=4000) return original;

  const cut=start+excerpt.length-1; // exclude the added ellipsis
  const from=Math.max(start,cut-240);
  const edge=body.slice(from,cut+360);
  const cue=/\b(?:exceptions?|except|unless|contraindications?|contraindicated|do not|avoid)\b/gi;
  let match;
  while((match=cue.exec(edge))){
    const at=from+match.index;
    if(at>cut&&body.slice(cut,at).trim()) break;
    if(at===from&&at>0&&/\w/.test(body[at-1])) continue;
    const stop=/[.!?](?=\s)|[\r\n]/.exec(edge.slice(match.index));
    if(!stop&&from+edge.length<body.length) continue;
    const end=stop?at+stop.index+1:body.length;
    if(end<=cut) continue;
    // A clean new start must leave the full match and some lead-in.
    const next=Math.max(start,end-4000);
    const boundary=/[.!?]\s+|\r\n?|\n/.exec(body.slice(next,Math.min(start+600,anchor-160)));
    if(!boundary) break;
    const shifted=keepNegation(body,next+boundary.index+boundary[0].length);
    if(shifted<next) continue;
    const text=env.clip(body.slice(shifted),4000);
    const supplied=body.length-shifted>4000?text.length-1:text.length;
    if(shifted+supplied>=end) return {start:shifted,excerpt:text};
  }
  return original;
}

// Count original UTF-16 positions before sanitising the fence. Exclude
// only the ellipsis added by TextKit.clip, never one in the source.
function passageLabel(body,start,excerpt){
  const text=body.length-start>4000&&excerpt.endsWith('…')?excerpt.slice(0,-1):excerpt;
  return spanLabel(body,start,text);
}

function spanLabel(body,start,text){
  if(!text.length)return '';
  const breaks=/\r\n?|\n/g;
  let first=1, last=1, match;
  while((match=breaks.exec(body))&&match.index<start+text.length-1){
    if(match.index<start) first++;
    last++;
  }
  const marker=root.RefSeed?'P'+root.RefSeed.hash(text)+' · ':'';
  return marker+(first===last?'line '+first:'lines '+first+'–'+last)+' · chars '+(start+1)+'–'+(start+text.length);
}

// Keep the publication short in local history. An edit beyond either
// displayed label still matters, even when the passage itself is unchanged.
function attributionOf(note){
  const source=typeof note.source==='string'?note.source:'';
  const publication=source.length>160?source.slice(0,159).replace(/[\uD800-\uDBFF]$/,'')+'…':source;
  const attribution=root.RefSeed.hash(JSON.stringify([note.title||'Untitled note',source]));
  return {publication,attribution};
}

// A restored source row is untrusted. Recompute the full label on the
// current local span, including the original line numbers and fingerprint.
// A source ellipsis is real text here. Never clip it a second time.
function readPassage(source,refs){
  if(!source||source.kind!=='r'||typeof source.id!=='string'||!source.id||
     typeof source.passage!=='string'||source.passage.length>80||!root.RefSeed) return null;
  const range=/ · chars ([1-9]\d*)–([1-9]\d*)$/.exec(source.passage);
  if(!range) return null;
  const start=Number(range[1])-1,end=Number(range[2]);
  if(end<=start||end-start>4000) return null;
  const note=refs.find(r=>r.id===source.id);
  if(!note||typeof note.body!=='string'||end>note.body.length||
     String(note.title||'Untitled note').slice(0,160)!==source.label) return null;
  // Older answers recorded the passage alone. Never infer a saved
  // publication from the current copy of the note.
  if(source.attribution!==undefined||source.publication!==undefined){
    const current=attributionOf(note);
    if(current.attribution!==source.attribution||current.publication!==source.publication) return null;
  }
  const text=note.body.slice(start,end);
  return spanLabel(note.body,start,text)===source.passage?text:null;
}

function grounded(userText,q,limit,budget,env){
  const compare=comparisonWord.test(userText)&&sourceWord.test(userText);
  const ranked=env.search((userText+' ').repeat(3)+(q?env.clip(q.s,160):''),{kind:'r',limit:compare?24:limit});
  const {hits,namedLabels}=compare?comparisonHits(ranked,env.refs(),limit,userText):{hits:ranked};
  if(!hits.length){
    return {text:'\n\nTHE FELLOW\u2019S REFERENCE LIBRARY RETURNED NOTHING for this question. Tell them their notes do not cover it — do not answer from your own knowledge.\n', hits:[], used:0, full:false};
  }
  const {alreadySupplied}=env;
  const suppliedLabels=compare?new Set():null;
  const parts=[]; const kept=[]; let used=0, full=false;
  for(const h of hits){
    const r=env.refs().find(x=>x.id===h.meta.id); if(!r) continue;
    // Only comparisons continue after an overflow. Reserve the remaining
    // space for a missing side, within the original candidate limit.
    const label=compare?normalizedSource(r):'';
    if(full&&(!label||suppliedLabels.has(label)||(namedLabels&&!namedLabels.has(label)))) continue;
    const body=String(r.body||'');
    const {start,excerpt}=selectPassage(body,userText,env);
    const clipped=body.length>4000;
    // Only the selected passage can be a repeat. Another search may
    // reach a different section of this same note.
    if(alreadySupplied&&alreadySupplied(r,excerpt,clipped)) continue;
    const passage=passageLabel(body,start,excerpt);
    const block=env.fence('NOTE',
      `title: ${env.safe(r.title||'Untitled')}${r.source?'\n    source: '+env.safe(r.source):''}${r.tags?'\n    tags: '+env.safe(r.tags):''}${clipped?'\n    excerpt: truncated; additional text is not supplied':''}${passage?'\n    passage: '+passage:''}`,
      excerpt);
    if(used+block.length>budget){
      full=true;
      if(!compare||!kept.length) break;
      continue;
    }
    // A figure can accompany only the excerpt which actually fit. Keep
    // the cited keys and captions transient, out of the index and history.
    const figures=root.RefImport?root.RefImport.images(excerpt):[];
    const metadata=root.RefSeed?attributionOf(r):{};
    if(label) suppliedLabels.add(label);
    used+=block.length; parts.push(block);
    kept.push({...h.meta,title:r.title||'Untitled note',clipped,figures,...metadata,...(passage?{passage}:{})});
  }
  return {used,full,
    text:`\n\nTHE FELLOW'S REFERENCE LIBRARY — these notes are the ONLY material you may teach from in this reply. Cite each by title.${compare?comparisonRule(suppliedLabels,full):''}\n\n`+parts.join('\n\n'),
    hits:kept
  };
}

// A label is a grouping hint only. Never lift untrusted metadata out of its fence.
function normalizedSource(r){
  return r&&typeof r.source==='string'?r.source.trim().replace(/\s+/g,' ').toLowerCase():'';
}

const comparisonWord=/\b(compare|comparing|comparison|contrast|versus|vs|differences?|disagree(ment|s)?|conflict(ing|s)?)\b/i;
const sourceWord=/\b(sources?|guidelines?|recommendations?|statements?|publications?|textbooks?|study|studies|trials?|references?|notes?)\b/i;

// Match literal publication labels in the question alone. Consume the
// longest label at a position so "Atlas 2020" cannot name "Atlas" too.
// The comparison cues themselves are not publication names.
function requestedSources(query,leaders){
  const text=String(query).toLowerCase().replace(/\s+/g,' ');
  const labels=Array.from(leaders.keys()).filter(label=>
    label.includes(' ')||(!comparisonWord.test(label)&&!sourceWord.test(label)));
  labels.sort((a,b)=>b.length-a.length);
  const edge=i=>i<0||i>=text.length||/[\s,;:!?()"'“”‘’\[\]]/.test(text[i])||
    (text[i]==='.'&&(i+1===text.length||/\s/.test(text[i+1])));
  const requested=new Set();
  for(let i=0;i<text.length;i++){
    if(!edge(i-1)) continue;
    const label=labels.find(s=>text.startsWith(s,i)&&edge(i+s.length));
    if(!label) continue;
    requested.add(label);
    i+=label.length-1;
  }
  return requested;
}

// Prefer the best hit for each explicitly named publication when at
// least two survive retrieval. Keep BM25 order within each group.
function comparisonHits(ranked,refs,limit,query){
  const leaders=new Map(), first=[], rest=[];
  for(const h of ranked){
    const label=normalizedSource(refs.find(r=>r.id===h.meta.id));
    if(!first.length||(label&&!leaders.has(label))) first.push(h);
    else rest.push(h);
    if(label&&!leaders.has(label)) leaders.set(label,h);
  }
  if(leaders.size<2) return {hits:ranked.slice(0,limit)};
  const namedLabels=requestedSources(query,leaders);
  if(namedLabels.size>=2){
    const requested=new Set(Array.from(namedLabels,label=>leaders.get(label)));
    const named=first.filter(h=>requested.has(h));
    return {hits:named.concat(first.filter(h=>!requested.has(h)),rest).slice(0,limit),namedLabels};
  }
  return {hits:first.concat(rest).slice(0,limit)};
}

function comparisonRule(labels,full){
  const rule=labels.size<2
    ? ' Fewer than two distinct source labels in this batch. State any gaps. Do not infer a second position.'
    : ' Compare supplied statements, including populations, years and exceptions where given. Flag disagreements and gaps. Labels alone do not establish independence.';
  return full?rule+' Some matching notes did not fit. State that the comparison is incomplete. Do not infer omitted findings.':rule;
}

function retrieved(userText,q,env){
  if(env.grounded()) return grounded(userText,q,6,env.ctxBudget()*3,env);
  // The user's own words matter more than the stem they happen to be sitting on:
  // repeat them so they dominate, and fall back to the stem only for thin queries.
  const seedTerms = q ? (q.s+' '+(q.o[q.ci]?q.o[q.ci].t:'')) : '';
  const uTok=env.tok(userText);
  // the fellow's own words lead; the stem only supplements, never dominates
  const weighted = (userText+' ').repeat(4) + env.clip(seedTerms, uTok.length<3 ? 300 : 160);
  let hits=env.search(weighted,{exclude:q?q.id:null,limit:6});
  if(env.refs().length && !hits.some(h=>h.meta.kind==='r')){
    const own=env.search(userText,{exclude:q?q.id:null,limit:60})
              .filter(h=>h.meta.kind==='r').slice(0,2);
    if(own.length) hits=own.concat(hits).slice(0,6);      // own notes lead
  }
  if(!hits.length) return {text:'',hits:[]};
  const byId=Object.create(null); env.bank().forEach(x=>byId[x.id]=x);
  let used=0; const parts=[]; const kept=[];
  for(const h of hits){
    let block='', clipped=false;
    if(h.meta.kind==='r'){
      const r=env.refs().find(x=>x.id===h.meta.id); if(!r) continue;
      clipped=String(r.body||'').length>1500;
      block=env.fence('NOTE',
        `title: ${env.safe(r.title||'Untitled')}${r.tags?'\n    tags: '+env.safe(r.tags):''}`,
        env.clip(r.body,1500));
    } else {
      const o=byId[h.meta.id]; if(!o||o.bad) continue;
      clipped=String(o.s||'').length>320||String(o.ex||'').length>900;
      block=`--- RELATED ITEM ${o.ch}, question ${o.n}\nAsked: ${env.clip(o.s,320)}\nCorrect answer: ${o.o[o.ci].t}\n${env.bankBy()?env.bankBy()+'commentary':'Commentary'}: ${env.clip(o.ex,900)}`;
    }
    if(used+block.length>env.ctxBudget()) break;
    used+=block.length; parts.push(block); kept.push({...h.meta,clipped});
  }
  if(!parts.length) return {text:'',hits:[]};
  return {
    text:`\n\nFURTHER MATERIAL FROM THE FELLOW'S OWN LIBRARY (retrieved because it bears on this question — draw the concept across these items where it helps, and say which item you are drawing on):\n\n`+parts.join('\n\n'),
    hits:kept
  };
}

/* THE SYSTEM PROMPT: the prompt, and in grounded mode its grounding rule after it, nothing else and in that order. The prompt
   is the stable head of what is sent, which prompt caching depends on (roadmap A2), so this is concatenation and no more. It was
   the page's systemPrompt(), one line now handing over AI_GROUNDED, SYSTEM and GROUNDED. */
function system(isGrounded, base, groundedRule) { return isGrounded ? base + groundedRule : base; }

/* Moved from the page in E1, part 7p, each as it stood (undoing the renames gives back the shell's text exactly), handed
   APEX_CONTEXT_ENV, which lends for them Profile(), Memory(), NOTES(), BANK(), AI() and Vision() (each undefined where the
   page has none), apexStanding(), apexDid(q), systemPrompt(), aiCtx(q) and figsHeld(q),
   an arrow into each page name:
     ctx(q, env)                                  what Apex is told of the fellow and the question open: the fellow's
                                                  profile, standing and memory, then the question, its options and,
                                                  outside grounded mode, its key and commentary (the page's aiCtx)
     instruction(q, extra, explainOnly, format, env)   the system prompt, the explain-only rule, then that context and
                                                  extra, joined by format when one is given (apexInstruction) */
function ctx(q,env){
  const profileBlock = (typeof env.Profile()!=='undefined') ? env.Profile().build() : '';
  const memory = (typeof env.Memory()!=='undefined') ? env.Memory().build() : '';
  /* Put the fellow's profile before the turn-specific context. Memory stays
     fenced with the current turn's nonce because it can come from a note. */
  const memoryBlock = memory ? '\n\n'+env.fence('MEMORY','what you have learned about this fellow:',memory) : '';
  const personalization = (profileBlock+env.apexStanding()+memoryBlock).trimStart();
  const prefix = personalization ? personalization+'\n\n' : '';
  if(!q) return prefix+'The fellow is browsing the question index; no question is open.';
  /* The mark on the keyed option IS the answer key, and how many candidates
     chose each option hints at it, so grounded mode, which tells the model the
     key is withheld, sends each option as its letter and text alone. */
  const opts=q.o.map((o,i)=>`  ${o.l}. ${o.t}`+(env.grounded()?'':(typeof o.p==='number'?`  [${o.p}% of candidates chose this]`:'')+(i===q.ci?'  ← CORRECT':''))).join('\n');
  const own=(typeof env.NOTES()!=='undefined'&&env.NOTES()[q.id]||[]).map(n=>n.text).filter(Boolean);
  // Keep item annotations separate from retrieved NOTE evidence. Only
  // app-written guidance goes outside the turn's data fence.
  const ownBlock=own.length?"\n\nTHE FELLOW'S OWN NOTE ON THIS ITEM — Discuss it and correct errors when the evidence allows. Do not use these annotations as reference evidence.\n"+
    env.fence('MEMORY','Unverified study annotations:',own.map(t=>'• '+t).join('\n')):'';
  if(env.grounded()){
    return prefix+`CURRENT QUESTION — ${env.BANK().name}, ${q.ch}, item ${q.n}\n\nSTEM\n${q.s}\n\nOPTIONS\n${opts}\n\n(The official ${env.bankBy()}commentary for this item is withheld in grounded mode. You can see what is being asked; you may not read the answer key. Teach from the fellow's reference notes below, and if they do not cover it, say so.)\n\n${env.Vision().figureContextLine(q, env.AI().provider, env.figsHeld(q))}${ownBlock}${env.apexDid(q)}`;
  }
  return prefix+`CURRENT QUESTION — ${env.BANK().name}, ${q.ch}, item ${q.n}\n\nSTEM\n${q.s}\n\nOPTIONS\n${opts}\n\nOFFICIAL ${env.bankBy().toUpperCase()}COMMENTARY\n${q.ex}\n\n${env.Vision().figureContextLine(q, env.AI().provider, env.figsHeld(q))}Use this as the ground truth for the item. You may go well beyond it.${ownBlock}${env.apexDid(q)}`;
}

function instruction(q,extra,explainOnly,format,env){
  const explainInstruction=explainOnly?'\n\nExplain the supplied context concisely. No tools are available in this mode. Do not claim to search, save or change study state. If the supplied evidence is insufficient, say so.':'';
  const prefix=env.systemPrompt()+explainInstruction;
  const context='\n\n'+env.aiCtx(q)+(extra||'');
  return format?format(prefix,context):prefix+context;
}

/* THE SHARED CONTEXT, BESIDE A REQUEST (docs/APEX-ARCHITECTURE.md). shared() is the one function that builds it. The page calls
   beside() as a turn cuts its thread and uses nothing it returns: the request is built where it always was, from the same state, and is
   the same bytes with or without this. Nothing here is kept, logged or shown, and a throw costs the context and never the turn.

   It holds what this turn's first request tells of the thread, the fellow and the sources, and no more: the window of the thread,
   the memories that fit the prompt, the figures Profile states, and the rows ApexTurn keeps with the answer. A later step of the turn
   adds the model's calls and the tools' answers, which the contract has no part for. sharing repeats ApexSharing's live approval,
   whose words cover the notes, memory and study progress. With none the thread is empty and there is no provider, so outbound()
   gives nothing. It is a reading of that approval and never one itself.

   env, beside what ctx() is lent: origin() ApexSharing's live label, thread(hist) the window a request carries, hits() what
   retrieval put in front of Apex, record() S, due() how many cards are due, daysLeft() to the exam, standing() ApexSignals' lines. */
function source(h){
  const note=h.kind==='r', row={kind:h.kind,id:h.id,label:String(note?h.title||'Untitled note':h.ch+' · '+h.n).slice(0,160)};
  if(note&&typeof h.publication==='string'&&typeof h.attribution==='string'){
    row.publication=h.publication.slice(0,160); row.attribution=h.attribution.slice(0,7);
  }
  if(note&&typeof h.passage==='string'&&h.passage) row.passage=h.passage.slice(0,80);
  row.clipped=h.clipped===true;
  return row;
}
// Only what the prompt says of them. build() leaves out what does not fit,
// and tags each line it keeps with the memory's id.
function remembered(memory){
  const told=memory?memory.build():'';
  return told?memory.all().filter(m=>told.includes('['+m.id+']')).map(m=>({kind:m.kind,text:m.text,said:m.said===true})):[];
}
const orNull=o=>Object.keys(o).length?o:null;
function shared(q,hist,explainOnly,env){
  const origin=env.origin(), label=()=>({provider:origin.provider,route:origin.route,grounded:origin.grounded});
  const learner={}, performance={}, S=env.record(), profile=env.Profile();
  const days=env.daysLeft(), memories=remembered(env.Memory()), due=env.due(), standing=env.standing();
  const weak=profile?profile.weakChapters(6,3):[];
  if(Number.isInteger(days)&&days>=0&&days<=730) learner.examDaysLeft=days;
  if(memories.length) learner.memories=memories;
  if(profile&&S.sessionTotal>=5){ performance.answered=S.sessionTotal; performance.correct=S.sessionCorrect||0; }
  if(profile&&due>0) performance.due=due;
  if(weak.length) performance.weakChapters=weak;
  if(standing.length) performance.standing=standing;
  return {
    mode:explainOnly?'explain':'tutor', grounded:env.grounded(),
    conversation:{id:q?q.id:null,messages:env.thread(hist).map(m=>({role:m.role,content:m.content,...(origin?{apexOrigin:label()}:{})}))},
    learner:orNull(learner), performance:orNull(performance), evidence:(env.hits()||[]).map(source),
    provider:origin?{id:origin.provider,route:origin.route}:null,
    sharing:origin?{external:true,classes:root.ApexContract.CLASSES.slice(),learner:true,performance:true}:null
  };
}
function beside(q,hist,explainOnly,env){
  try{ return root.ApexContract.outbound(shared(q,hist,explainOnly,env)); }catch(_){ return null; }
}

root.ApexContext = { grounded, readPassage, retrieved, system, ctx, instruction, shared, beside };

})(typeof window !== 'undefined' ? window : this);
