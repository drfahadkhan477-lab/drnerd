/* ═════════════════════════════════════════════
   ranker.js — the search index and its BM25 ranking (docs/ROADMAP.md, E1).

   What the Search screen finds and what Apex is handed from the fellow's notes are ranked here: a question and a
   reference note are each a document, tokenized by src/core/terms.js (Terms.tok), and a query is scored against
   them with BM25, a prefix for a word the index has never seen, a boost for the fellow's own notes and a credit for
   the query's words in the query's order. Clinical tokens from src/core/medicalterms.js, when that module is loaded,
   sit beside tok()'s terms: an unambiguous abbreviation and its full name, a comparator with its number, and a
   negated word. Terms.tok itself is unchanged, and phrase pairs stay on tok()'s output. These were app/systole.html's indexAdd(), indexStep()'s body, stubTerms()
   and search(); the page keeps those names as one line each, and keeps the state they read and write (IDX, the index;
   VOCAB, its sorted vocabulary; the jobs that build it a slice at a time), handing it in:

     job(qs, refs)                       a new index job over the bank's questions and the notes
     add(job, key, text, meta)           one document into a job: its term counts, postings and adjacent pairs
     step(job, until, now)               documents added until now() passes until (all of them for until 0); the
                                         whole index when the job is done, else null
     stubTerms(idx, vocab, t)            the vocabulary terms a stub t prefixes, or null; vocab() is the sorted
                                         vocabulary, asked for only once a stub needs it
     search(idx, query, opts, stubs)     the ranked hits, { score, meta }, best first, weak tails cut;
                                         opts { exclude, limit, kind }; stubs is the page's stubTerms
     PREFIX_MIN                          the shortest token that may stand for the words it begins

   And, since E1 part 7n, the page's own index over its state, each handed env (the page's INDEX_ENV):
     indexStep(job, until, env)          step() with the page's clock; the whole index into env.IDX, true when done
     build(env)                          the job found (or a new one) finished at once; the index
     warm(env)                           the index built a slice of INDEX_SLICE_MS at a time, yielding between slices
     invalidate(env)                     the index, its vocabulary, the job and the pearl's cache thrown away
     find(query, opts, env)              search() over the page's index, built first if there is none;
                                         kind 'r' ranks a notes-only index, so bank documents cannot
                                         change grounded scores, prefixes or the weak-tail cut

   No DOM, no storage: the pure part reads only the clock it is handed, the page's index the browser's performance.now(). ES2015; Safari 13.4 is the floor (README).
   tests/verify-ranker-pure.js holds the ranking rules; tests/verify-phrase-pure.js and verify-indexwarm-pure.js run
   this file, as the page includes it, in a sandbox.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const tok = s => root.Terms.tok(s);
/* tok() drops numbers and "not", and leaves an abbreviation apart from its full name. MedicalTerms, loaded by the
   page after Terms, adds the tokens that keep those distinctions. Absent, ranking is tok() alone. */
function clinical(s){ return root.MedicalTerms ? root.MedicalTerms.tokens(s) : []; }
/* The query, plus the other form of an unambiguous alias. A note keeps its own words; the alias token on both
   sides is what lets the full name and the acronym meet, and the added words lift the shorter note over the weak tail. */
function queryWords(query){
  const more=root.MedicalTerms&&root.MedicalTerms.expand?root.MedicalTerms.expand(query):'';
  return tok(more?String(query||'')+' '+more:query);
}

function job(qs, refs) {
  return {i:0, qs, refs, docs:[], df:Object.create(null), post:Object.create(null), bgdf:Object.create(null)};
}

function add(job, key, text, meta) {
  const docs=job.docs, df=job.df, post=job.post, bgdf=job.bgdf;
  const ts=tok(text), extra=clinical(text); if(!ts.length&&!extra.length) return;
  const all=ts.concat(extra);
  const tf=Object.create(null);
  for(const t of all) tf[t]=(tf[t]||0)+1;
  /* POSTINGS. df already needs a pass over the document's distinct terms;
     recording WHICH document, in the same pass, is what lets a prefix be
     scored from the postings of the terms it covers rather than by walking
     the whole collection once per stub. */
  const di=docs.length;
  for(const t in tf){ df[t]=(df[t]||0)+1; (post[t]||(post[t]=[])).push(di); }
  /* ADJACENT PAIRS, over tok()'s own output, so a pair is two scored terms
     side by side. Presence only: order is the evidence, not repetition.
     Clinical tokens are not words in that order, so they stay out of the pairs. */
  const bg=Object.create(null);
  for(let i=0;i+1<ts.length;i++) bg[ts[i]+'\u0001'+ts[i+1]]=1;
  for(const k in bg) bgdf[k]=(bgdf[k]||0)+1;
  docs.push({key,len:all.length,tf,meta,bg});
}

/* Adds documents to the job until the time `until` has passed, or all of them when it is 0. The index when it is whole. */
function step(job, until, now) {
  const nq=job.qs.length, n=nq+job.refs.length;
  while(job.i<n){
    if(until&&now()>=until) return null;
    const k=job.i++;
    if(k<nq){
      const q=job.qs[k], correct=q.o[q.ci]?q.o[q.ci].t:'';
      add(job,'q:'+q.id, q.s+' '+q.o.map(o=>o.t).join(' ')+' '+correct+' '+q.ex,
          {kind:'q',id:q.id,ch:q.ch,n:q.n});
    } else {
      const r=job.refs[k-nq];
      /* The source is part of the note a fellow searches for. Left out, a query that names only the publication matches nothing. */
      add(job,'r:'+r.id, (r.title||'')+' '+(r.tags||'')+' '+(r.body||'')+' '+(r.source||''),
          {kind:'r',id:r.id,title:r.title||'Untitled note'});
    }
  }
  const docs=job.docs, df=job.df, post=job.post, bgdf=job.bgdf;
  const avg=docs.reduce((a,d)=>a+d.len,0)/Math.max(docs.length,1);
  return {df,docs,avg,N:docs.length,post,bgdf};
}

/* A query token the index has never seen is a STUB, and a stub stands for
   every vocabulary term it prefixes — not for two of them chosen by length.
   Only a token with no df of its own qualifies: a token the index knows is a
   word, and prefix-matching a word would rewrite queries that work today. On
   this shelf that guard is load-bearing rather than theoretical — "as" is
   aortic stenosis, and treating it as a prefix would pull in aspirin, assess
   and asystole on every search that mentions it. */
const PREFIX_MIN=4;
function stubTerms(idx, vocab, t) {
  if(!idx||idx.df[t]||t.length<PREFIX_MIN) return null;
  const V=vocab();
  /* Binary search to the first term at or after the stub, then walk while the
     prefix holds. The slice is contiguous because the vocabulary is sorted. */
  let lo=0,hi=V.length;
  while(lo<hi){ const m=(lo+hi)>>1; if(V[m]<t) lo=m+1; else hi=m; }
  let end=lo;
  while(end<V.length&&V[end].startsWith(t)) end++;
  return end>lo?V.slice(lo,end):null;
}

/* kind: rank only that kind of document ('q' questions, 'r' notes). Ranked together, the notes' boost and the weak-tail
   cut below decided a questions-only search: when the notes held the word, every question fell under 32% of the top
   note and was cut before runSearch could keep it (verify-stage0, once the synthetic notes grew to the real ones' size). */
function search(IDX, query, opt, stubTerms) {
  /* As the page's search(query, {exclude=null, limit=5, kind=null}={}) had them: a default only where the option is absent. */
  const o=opt||{}, exclude=o.exclude===undefined?null:o.exclude, limit=o.limit===undefined?5:o.limit, kind=o.kind===undefined?null:o.kind;
  const words=queryWords(query), qt=words.concat(clinical(query)); if(!qt.length) return [];
  const k1=1.5,b=0.75, seen=Object.create(null), stubs=[];
  /* Split what was typed into terms the index knows and stubs it does not. A
     stub with nothing to prefix falls through to seen, where it scores zero —
     the same nothing it scored before, and not an error. */
  for(const t of qt){
    /* A clinical token is one measurement, alias or negated word. Prefixing it would let 0.8 stand for 0.85. */
    if(t.charAt(0)==='~'){ seen[t]=(seen[t]||0)+1; continue; }
    const terms=stubTerms(t);
    /* Once, however often it was typed, as a known word is: grounded() repeats the fellow's words, and a half-typed one
       counted three times outweighed the finished ones (found by review, #30). */
    if(terms){ if(!stubs.some(st=>st.t===t)) stubs.push({t,terms}); }
    else seen[t]=(seen[t]||0)+1;
  }
  const docs=IDX.docs, ND=docs.length;
  /* Each stub's per-document frequency, and the document frequency of the
     prefix itself — counted over documents, not summed over completions, so a
     document holding three terms that share the prefix raises tf and not df.
     Walked through the postings of the covered terms: the cost is the number
     of postings that can match, not the size of the collection. */
  for(const st of stubs){
    const f=new Float64Array(ND); let n=0;
    for(const term of st.terms){
      const ps=IDX.post[term]; if(!ps) continue;
      for(let i=0;i<ps.length;i++){
        const di=ps[i], v=docs[di].tf[term];
        if(!v) continue;
        if(!f[di]) n++;
        f[di]+=v;
      }
    }
    st.f=f;
    st.idf=Math.log(1+(IDX.N-n+0.5)/(n+0.5));
  }
  const nq=Object.keys(seen).length+stubs.length;
  /* The alias the query named. Expansion adds the other spelling as ordinary words, which can lift the full-name
     note so far that the acronym note falls under the weak-tail cut. A note that carries the named alias stays. */
  const alias=[];
  for(const t of qt) if(t.indexOf('~alias~')===0&&alias.indexOf(t)<0) alias.push(t);
  /* The query's adjacent pairs of KNOWN terms — a stub is in no document's
     pairs, so a pair with one would only dilute the fraction. */
  const qb=[];
  for(let i=0;i+1<words.length;i++){
    if(!(words[i] in seen)||!(words[i+1] in seen)) continue;
    const k=words[i]+'\u0001'+words[i+1]; if(!qb.includes(k)) qb.push(k);
  }
  /* Each pair weighed by its rarity, as BM25 weighs a term: "heart failure"
     is in hundreds of notes and says little about which one was meant; a
     pair in three says a great deal. Unweighted, the owner's run left 23
     misses whose winners were shorter neighbours earning the common pairs. */
  const qbw=qb.map(k=>{ const n=(IDX.bgdf&&IDX.bgdf[k])||0; return Math.log(1+(IDX.N-n+0.5)/(n+0.5)); });
  const qbW=qbw.reduce((a,b)=>a+b,0);
  const PHRASE_W=6;
  const out=[];
  for(let di=0;di<ND;di++){
    const d=docs[di];
    if(exclude&&d.key==='q:'+exclude) continue;
    if(kind&&d.meta.kind!==kind) continue;
    /* STEMI and NSTEMI share words once an acronym query is expanded. A note that names only the other one is not a hit. */
    if(root.MedicalTerms&&root.MedicalTerms.conflicts&&root.MedicalTerms.conflicts(qt,d.tf)) continue;
    const norm=k1*(1-b+b*d.len/IDX.avg);
    let s=0, covered=0;
    for(const t in seen){
      const f=d.tf[t]; if(!f) continue;
      const n=IDX.df[t]||0;
      const idf=Math.log(1+(IDX.N-n+0.5)/(n+0.5));
      s += idf * (f*(k1+1))/(f + norm);
      covered++;
    }
    for(const st of stubs){
      const f=st.f[di]; if(!f) continue;
      s += st.idf * (f*(k1+1))/(f + norm);
      covered++;
    }
    if(s>0){
      if(d.meta.kind==='r'){
        // The fellow's own notes are short by nature; BM25 length-normalisation would
        // bury them under 1,500-char commentaries. Boost, and credit query coverage.
        // A matched stub counts towards coverage exactly as a matched term does:
        // half a typed word found is half the query answered.
        s = s*2.1 + (covered/nq)*6;
        /* The query's words in the query's order: the right note holds the
           phrase, a neighbour on the same topic only its words. */
        if(qb.length&&qbW>0&&d.bg){ let h=0; for(let j=0;j<qb.length;j++) if(d.bg[qb[j]]) h+=qbw[j]; s += (h/qbW)*PHRASE_W; }
      }
      let hold=false;
      if(alias.length){ for(let i=0;i<alias.length;i++) if(d.tf[alias[i]]){ hold=true; break; } }
      out.push({score:s,meta:d.meta,hold});
    }
  }
  out.sort((a,b)=>b.score-a.score);
  const top=out.slice(0,limit);
  const cut=top.length?top[0].score*0.32:0;      // drop weak tails
  return top.filter(r=>r.score>=cut||r.hold).map(r=>({score:r.score,meta:r.meta}));
}

/* ── the page's index, built, warmed, thrown away and searched (roadmap E1, part 7n) ──────────────────────────────
   app/systole.html's indexStep(), buildIndex(), warmIndex(), invalidateIndex() and search(), each body as it stood, the
   page's names reached through env (INDEX_ENV): IDX, IDXJOB and IDXWARM by getter and setter, VOCAB and pearlCache by
   setter, INDEX_SLICE_MS by getter, and indexJob, indexStep, buildIndex, indexYield and stubTerms as arrows into the
   page's names. The state stays the page's: browser suites read IDX and IDXJOB from inside it. performance is the
   browser's. Ranker.step and Ranker.search are this file's own step and search. */
function indexStep(job,until,env){ const idx=step(job,until,()=>performance.now()); if(!idx) return false; env.IDX=idx; return true; }
function build(env){
  const job=env.IDXJOB||env.indexJob(); env.IDXJOB=null;
  env.indexStep(job,0);
  return env.IDX;
}
function warm(env){
  if(env.IDX||(env.IDXJOB&&env.IDXWARM===env.IDXJOB)) return;
  const job=env.IDXJOB||(env.IDXJOB=env.indexJob());
  env.IDXWARM=job;
  const slice=()=>{
    /* Thrown away since (a note was changed), or finished by a search that could not wait: it is not this job's turn. */
    if(env.IDXJOB!==job){ if(env.IDXWARM===job) env.IDXWARM=null; return; }
    if(env.indexStep(job,performance.now()+env.INDEX_SLICE_MS)){ env.IDXJOB=null; env.IDXWARM=null; }
    else env.indexYield(slice);
  };
  env.indexYield(slice);
}
/* Grounded retrieval asks for kind 'r'. Filtering the mixed index after scoring
   still lets bank documents set IDF, average length, pair rarity and prefixes,
   so changing commentary can change which notes survive. The notes-only index
   is built from the same job's refs and thrown away with the mixed one. */
const referenceIndexes=new WeakMap();
function referenceIndex(env){
  let entry=referenceIndexes.get(env);
  if(!entry){
    const refs=((env.indexJob&&env.indexJob())||{}).refs||[];
    const idx=step(job([],refs),0,()=>0);
    entry={idx,vocab:null};
    referenceIndexes.set(env,entry);
  }
  return entry;
}
function invalidate(env){
  referenceIndexes.delete(env);
  env.pearlCache=null; env.IDX=null; env.VOCAB=null; env.IDXJOB=null; }
function find(query,opts,env){
  if(opts&&opts.kind==='r'){
    const entry=referenceIndex(env);
    const vocab=()=>entry.vocab||(entry.vocab=Object.keys(entry.idx.df).sort());
    return search(entry.idx,query,opts,t=>stubTerms(entry.idx,vocab,t));
  }
  if(!env.IDX) env.buildIndex();
  return search(env.IDX,query,opts,env.stubTerms);
}

root.Ranker = { job, add, step, stubTerms, search, PREFIX_MIN, indexStep, build, warm, invalidate, find };

})(typeof window !== 'undefined' ? window : this);
