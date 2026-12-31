/* ═════════════════════════════════════════════
   apexsummary.js — what Apex keeps from a study session, at the end of it (docs/ROADMAP.md, E1).

   This was app/systole.html's summariseSession(); the page keeps that name as one line, handing in APEX_SUMMARY_ENV:

     run(env)   once a sitting, and only where a model can be asked (a key, or a hosted relay already known to answer)
                and the sitting said something (five answers or four turns of conversation): asks for at most three lines
                worth remembering in a month, and keeps each as a memory of Apex's own reading (said: false). A summary
                that cannot be made never breaks the results screen.

   env: summarised() and setSummarised() (the page's sessionSummarised), memory() (Memory, or undefined), key(), hosted(),
   relayKnown(), state() (S), chats() (CHATS), profile() (Profile, or undefined) and oneShot().

   Pure but for the model it is handed: no DOM, no storage of its own. ES2015 and async; Safari 13.4 is the floor
   (README). Held by tests/verify-apexsummary-pure.js.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

async function run(env){
  if(root.Guest&&root.Guest.on) return;   // a guest's sitting is not summarised: it would spend their allowance (src/app/guest.js)
  if(env.summarised()) return;
  if(!env.memory()) return;
  env.setSummarised(true);
  try{
    /* Hosted needs no key, as in buildAI and oneShot. But a summary is a call
       nobody asked for, so hosted it waits until this site's relay has
       answered one that was asked for (relayKnown): served with no Worker
       behind it (scripts/serve.js on a LAN, IPAD.md), the relay is a 404 that
       every sitting would otherwise send, and the browser log. */
    if(!env.key() && !(env.hosted() && env.relayKnown())) return;
    const answered=env.state().sessionTotal||0;
    const threads=Object.values(env.chats()||{});
    const turns=threads.reduce((n,t)=>n+(t?t.length:0),0);
    if(answered<5 && turns<4) return;
    const weak=(env.profile()?env.profile().weakChapters(3,3):[])
      .map(w=>`${w.ch} ${w.pct}%`).join(', ');
    const talk=threads.flat().slice(-14)
      .map(m=>`${m.role==='user'?'FELLOW':'YOU'}: ${String(m.content||'').slice(0,320)}`).join('\n');
    const known=env.memory().all().slice(0,20).map(m=>'- '+m.text).join('\n');
    const out=await env.oneShot(
`You are keeping notes on a cardiology fellow you tutor, for your own use next time.
This study session: ${env.state().sessionCorrect||0}/${answered} correct${weak?`, weakest ${weak}`:''}.

${talk?`What was said:\n${talk}`:'There was no conversation this session.'}

${known?`You already know, and must NOT repeat:\n${known}`:''}

Write AT MOST three short lines worth remembering in a month — a persistent
confusion, a stated goal or deadline, a teaching preference they showed. One
sentence each, third person, no bullets, no preamble. Skip anything that is
just this session's score, anything you already know, and anything that will
not still matter in a month. If there is nothing worth keeping, reply with the
single word NOTHING.`, 220);
    if(!out || /^\s*NOTHING\s*$/i.test(out)) return;
    out.split('\n').map(l=>l.replace(/^[-•*\d.\s]+/,'').trim())
      .filter(l=>l.length>12 && !/^NOTHING$/i.test(l))
      /* A summary is always Apex's own reading of a sitting, never the
         fellow's words, so said stays false and the model is told so. */
      .slice(0,3).forEach(l=>env.memory().add(l,'session',{src:'summary',said:false}));
  }catch(_){ /* a broken summariser must never break the results screen */ }
}

root.ApexSummary = { run };

})(typeof window !== 'undefined' ? window : this);
