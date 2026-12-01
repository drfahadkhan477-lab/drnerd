/* ═════════════════════════════════════════════
   apextools.js — what each of Apex's tools does when the model calls it (docs/ROADMAP.md, E1).

   This was app/systole.html's runTool(name, input). The page keeps that name as one line, and hands in what it reads and
   writes as APEX_TOOLS_ENV, beside it:

     run(name, input, env)   one tool call → { result } (and cite, for a search). Every tool refuses while a mock block is
                             open; an unknown tool is said to be unknown; a tool that throws says so, and the turn goes on.

   The tools: search_question_bank (in grounded mode, the notes alone, out of the reply's budget of notes), get_performance,
   get_misses, plan_session, start_review_session, start_quiz, open_question (these four set where the app goes once the
   reply ends), remember and forget (Apex's memory), and save_reference_note. Their declarations, what the model is told
   of them, are the page's TOOLS.

   env, the page's parts: away() (a mock block is open), state() (S), grounded(), bank() (ALL_Q), byId() (QBYID), pool(),
   chapters(), total() (TOTAL_Q), log() (LOG), refs() (REF), turn() (APEX_TURN: groundedLeft, nav and trace are written
   here), ctxBudget() (CTX_BUDGET), groundedContext(), search(), fence() (refBlock, or null), refSafe(), clip(),
   due() (dueQuestions()), standing() (apexStandingLines()), recentPerDay(), plan(), reviewQueue(), flagged() (flaggedQs()),
   refAdd(), signals() (ApexSignals), studyPlan() (StudyPlan), memory() (Memory, or undefined) and now().

   Pure: no DOM, no storage of its own; what it changes, it changes through env. ES2015; Safari 13.4 is the floor (README).
   Held by tests/verify-apextools-pure.js.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function run(name, input, env) {
  try{
    if(env.away()) return {result:'A mock exam block is open, so the tutor stays out of it until it is handed in. Say nothing about the questions in it.'};
    input=input||{};
    const S=env.state(), turn=env.turn(), ALL_Q=env.bank();
    if(name==='search_question_bank'){
      const n=Math.min(Math.max(input.limit||4,1),6);
      const query=String(input.query||'');
      /* Follow-up searches carry the same provenance, excerpt size, fences and
         total evidence budget as the initial grounded context. Cite only notes
         actually included within that budget. */
      if(env.grounded()){
        const spent={result:'This reply has already used its whole budget of notes. Answer from the notes returned above.',cite:[]};
        if(turn.groundedLeft<=0) return spent;
        const context=env.groundedContext(query,null,n,Math.min(env.ctxBudget()*3,turn.groundedLeft));
        turn.groundedLeft-=context.used;
        if(!context.hits.length&&context.full){ turn.groundedLeft=0; return spent; }
        return {result:context.hits.length?context.text:
          'No matching notes in the fellow\'s reference library. Grounded mode leaves the question bank out.',cite:context.hits};
      }
      const hits=env.search(query,{limit:n});
      if(!hits.length) return {result:'No matching items in the bank.'};
      const byId=Object.fromEntries(ALL_Q.map(x=>[x.id,x]));
      const REF=env.refs(), clip=env.clip, fence=env.fence();
      const rows=hits.map(h=>{
        if(h.meta.kind==='r'){
          const r=REF.find(x=>x.id===h.meta.id);
          if(!r) return '';
          /* Same fence, same nonce, same sanitiser as the notes already in the
             prompt — fire() rolls it before the turn is assembled, so a note
             that arrives through a tool call is indistinguishable in kind from
             one that arrived through retrieval. The fence is null for the
             single-file build being driven without the app's own scope. */
          return fence
            ? fence('NOTE','the fellow\'s own note: '+env.refSafe(r.title),clip(r.body,900))
            : `[OWN NOTE] ${r.title}\n${clip(r.body,900)}`;
        }
        const q=byId[h.meta.id];
        return `[${q.id}] ${q.ch} item ${q.n}\nStem: ${clip(q.s,300)}\nCorrect: ${q.o[q.ci].t}\nCommentary: ${clip(q.ex,800)}`;
      }).filter(Boolean);
      return {result:rows.join('\n\n---\n\n'),cite:hits.map(h=>h.meta)};
    }
    if(name==='get_performance'){
      const st=S.chStats||{};
      const rows=Object.entries(st).map(([ch,s])=>
        `${ch}: ${s.correct}/${s.total} (${s.total?Math.round(s.correct/s.total*100):0}%)`);
      const missed=[...S.missed].slice(0,40);
      const byId=Object.fromEntries(ALL_Q.map(x=>[x.id,x]));
      const mlist=missed.map(id=>byId[id]?`${id} — ${byId[id].ch} item ${byId[id].n}`:'').filter(Boolean);
      const dueN=env.due().length;
      const how=env.standing();
      let ready=''; try{ ready=env.studyPlan().readiness({pool:env.pool(),srs:S.srs,chStats:S.chStats,recentPerDay:env.recentPerDay(),examDate:S.examDate}).text; }catch(_){}
      return {result:
        `Answered overall: ${S.sessionCorrect}/${S.sessionTotal}\n`+
        `Spaced-repetition: ${dueN} due right now, ${Object.keys(S.srs).length}/${env.total()} cards ever reviewed, review streak ${S.reviewStreak||0} day(s).\n`+
        (rows.length?`Per chapter:\n${rows.join('\n')}`:'No chapter attempts recorded yet.')+
        (mlist.length?`\n\nMissed questions (${S.missed.size} total, first ${mlist.length}):\n${mlist.join('\n')}`
                     :'\n\nNo missed questions recorded.')+
        (how.length?`\n\nHow they answer:\n${how.join('\n')}`:'')+
        (ready?`\n\nOn track for the exam? ${ready}`:'')};
    }
    if(name==='get_misses'){
      const d=env.signals().digest({log:env.log(),missed:S.missed,byId:env.byId(),limit:input.limit,now:env.now(),grounded:env.grounded()});
      return {result:d.text||'No recent misses are recorded: either nothing is missed, or what is missed was answered before the review log kept it.'};
    }
    if(name==='plan_session'){
      const minutes=Math.max(5,Math.min(120,Number.isInteger(input.minutes)?input.minutes:20));
      const p=env.plan(minutes);
      if(!p.items.length) return {result:p.text};
      turn.nav={kind:'plan',minutes};
      return {result:p.text+' It will open as a review session as soon as this reply finishes; ratings there move the schedule as usual.'};
    }
    if(name==='start_review_session'){
      const due=env.due();
      const qs=env.reviewQueue(20);
      if(!qs.length) return {result:'Nothing due, and no new questions left to seed — the bank is fully reviewed. Nice work.'};
      turn.nav={kind:'due'};
      return {result:`Ready: ${due.length} due card${due.length===1?'':'s'}${qs.length>due.length?` plus ${qs.length-due.length} new (sampled across chapters)`:''} will open as soon as this reply finishes.`};
    }
    if(name==='start_quiz'){
      let ids=Array.isArray(input.question_ids)?input.question_ids.filter(id=>ALL_Q.some(q=>q.id===id&&!q.bad)):[];
      if(input.missed_only) ids=[...S.missed].filter(id=>ALL_Q.some(q=>q.id===id&&!q.bad));
      const narrowed=ids.length>0||!!input.missed_only||!!input.chapter||(Array.isArray(input.question_ids)&&input.question_ids.length>0);
      if(!ids.length&&input.chapter){
        const ch=env.chapters().find(c=>c.toLowerCase().includes(String(input.chapter).toLowerCase().split(' ')[0]));
        if(ch) ids=env.pool().filter(q=>q.ch===ch).map(q=>q.id);
      }
      /* Restricts whatever else was asked for (ids, missed, a chapter) to the flagged; asked alone, it is every flagged question. */
      if(input.flagged_only){ const f=env.flagged().map(q=>q.id); ids=narrowed?ids.filter(id=>f.includes(id)):f; }
      if(!ids.length) return {result:'No questions matched — nothing was launched.'};
      turn.nav={kind:'quiz',ids};
      return {result:`Ready: a ${ids.length}-question quiz will open as soon as this reply finishes.`};
    }
    if(name==='open_question'){
      const q=ALL_Q.find(x=>x.id===input.question_id&&!x.bad);
      if(!q) return {result:'That question ID does not exist in the bank.'};
      turn.nav={kind:'open',id:q.id};
      return {result:`Will open ${q.ch} item ${q.n} once this reply finishes.`};
    }
    if(name==='remember'){
      const Memory=env.memory();
      if(!Memory) return {result:'Memory is unavailable.'};
      const r=Memory.add(String(input.text||''),String(input.kind||'fact'),
        {src:'tool',said:input.said===true});
      if(!r) return {result:'Nothing to remember — the text was empty.'};
      turn.trace.push({kind:'mem',text:r.text});
      return {result:`Kept as [${r.id}]. You will see this at the top of every future conversation, so do not repeat it back to them now.`};
    }
    if(name==='forget'){
      const Memory=env.memory();
      if(!Memory) return {result:'Memory is unavailable.'};
      return {result:Memory.remove(String(input.id||''))
        ? 'Forgotten. It will not appear in future conversations.'
        : 'No memory has that id — it may already be gone.'};
    }
    if(name==='save_reference_note'){
      const r=env.refAdd(String(input.title||'Note'),String(input.body||''),String(input.tags||''));
      turn.trace.push({kind:'note',title:r.title});
      return {result:`Saved to the reference library as "${r.title}". It is now searchable and will be handed to you as context in future questions.`};
    }
  }catch(err){ return {result:'Tool error: '+err.message}; }
  return {result:'Unknown tool.'};
}

root.ApexTools = { run };

})(typeof window !== 'undefined' ? window : this);
