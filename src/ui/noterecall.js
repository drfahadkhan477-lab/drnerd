/* One offline recall round for the note the reader chose. The rendered note
   supplies the exact wording, including its units. No bank answer is recorded. */
(function(root){
'use strict';

function exercises(body){
  const cards=[], seen=new Set();
  for(const mark of body.querySelectorAll('p strong, li strong')){
    const block=mark.closest('p,li');
    const source=block.textContent.trim();
    const answer=mark.textContent.trim();
    const at=source.indexOf(answer);
    if(!answer||at<0||source.indexOf(answer,at+answer.length)!==-1) continue;
    const before=source.slice(0,at), after=source.slice(at+answer.length);
    if(!/[a-z0-9]/i.test(before+after)) continue;
    const key=root.NoteReviews.key(source,answer), identity=key||JSON.stringify([source,answer]);
    if(seen.has(identity)) continue;
    seen.add(identity);
    cards.push({prompt:before+'____'+after,answer,source,key});
  }
  return cards;
}
function normalized(value){
  return value.normalize('NFC').trim().replace(/\s+/g,' ').replace(/>=/g,'≥').replace(/<=/g,'≤');
}
function keys(html){
  const template=document.createElement('template'); template.innerHTML=html;
  return exercises(template.content).map(card=>card.key).filter(Boolean);
}
function open(trigger,env){
  const body=trigger.closest('.ref-card').querySelector('.ref-body');
  const schedule=env.schedule(), today=env.today();
  const isDue=card=>card.key&&(!schedule[card.key]||root.FSRS.isDue(schedule[card.key],today));
  const cards=exercises(body).sort((a,b)=>Number(!!isDue(b))-Number(!!isDue(a)));
  const doc=trigger.ownerDocument, form=doc.createElement('form');
  form.className='ref-recall';
  form.setAttribute('aria-label','Typed recall');
  form.innerHTML='<p class="recall-prompt"></p><label>Your answer <input type="text" autocomplete="off" spellcheck="false" autocapitalize="off"></label>'+
    '<p class="recall-result" role="status"></p><div class="ref-btns"><button class="chip" type="submit">Check answer</button>'+
    '<span class="recall-rating" hidden><button class="chip" type="button" data-grade="1">Review again sooner</button>'+
    '<button class="chip" type="button" data-grade="3">Remembered</button></span>'+
    '<button class="chip recall-next" type="button" hidden>Next phrase</button><button class="chip recall-done" type="button">Back to note</button></div>';
  body.before(form);
  const actions=trigger.parentElement;
  actions.hidden=true;
  body.hidden=true;
  const input=form.querySelector('input'), prompt=form.querySelector('.recall-prompt');
  const result=form.querySelector('.recall-result'), check=form.querySelector('[type="submit"]');
  const next=form.querySelector('.recall-next'), done=form.querySelector('.recall-done');
  const ratings=form.querySelector('.recall-rating');
  ratings.onclick=event=>{
    const grade=Number(event.target.dataset.grade);
    if(!grade||ratings.hidden) return;
    const due=env.rate(cards[index].key,grade);
    result.textContent+=due?' Next review '+due+'.':' The schedule was not saved. Open the note again to check its current review.';
    ratings.hidden=true;
    (next.hidden?done:next).focus();
  };
  let index=0;
  function show(){
    prompt.textContent=cards[index].prompt;
    input.setAttribute('aria-label','Your answer. '+cards[index].prompt);
    input.value=''; input.readOnly=false; input.required=true;
    result.textContent=''; next.hidden=true; ratings.hidden=true; check.hidden=false; input.focus();
  }
  done.addEventListener('click',()=>{
    form.remove(); body.hidden=false; actions.hidden=false; trigger.focus();
  });
  if(!cards.length){
    prompt.textContent='To practise, bold a word or phrase within a sentence in this note.';
    input.parentElement.hidden=true; check.hidden=true; done.focus();
    form.addEventListener('submit',event=>event.preventDefault());
    return;
  }
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if(input.readOnly||!input.value.trim()) return;
    const card=cards[index];
    result.textContent=(normalized(input.value)===normalized(card.answer)?'Matches the note. ':'Compare with the note. ')+card.source;
    input.readOnly=true; ratings.hidden=!isDue(card); check.hidden=true; next.hidden=index+1>=cards.length;
    (next.hidden?done:next).focus();
  });
  next.addEventListener('click',()=>{ index++; show(); });
  show();
}
root.NoteRecall={open,keys};
})(typeof window!=='undefined'?window:this);
