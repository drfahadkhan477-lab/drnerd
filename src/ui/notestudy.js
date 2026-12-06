/* Offline exercises over the chosen note's rendered text. */
(function(root){
'use strict';

function text(element){ return element.textContent.trim(); }
function start(trigger,title){
  const card=trigger.closest('.ref-card');
  const body=card.querySelector('.ref-body'), actions=trigger.parentElement, doc=body.ownerDocument;
  const panel=doc.createElement('section');
  panel.className='ref-recall';
  panel.setAttribute('aria-label',title);
  body.before(panel);
  body.hidden=true; actions.hidden=true;
  function close(){
    panel.remove(); body.hidden=false; actions.hidden=false; trigger.focus();
  }
  return {body,panel,close};
}
function teach(trigger){
  const {body,panel,close}=start(trigger,'Teach back');
  const points=[...new Set(Array.from(body.querySelectorAll('p strong,li strong'),mark=>text(mark.closest('p,li'))))]
    .filter(point=>point.length>=20).slice(0,3);
  panel.innerHTML='<form><label>Explain the note in your own words<textarea rows="4" required></textarea></label>'+
    '<div class="ref-btns"><button type="submit" class="chip">Compare with note</button>'+
    '<button type="button" class="chip">Back to note</button></div></form><div role="status"></div>';
  const form=panel.querySelector('form'), field=form.querySelector('textarea'), status=panel.querySelector('[role="status"]');
  form.querySelector('[type="button"]').onclick=close;
  field.focus();
  form.onsubmit=event=>{
    event.preventDefault();
    if(!field.value.trim()) return;
    const parts=root.GroundAudit.clauses(field.value);
    const reference=points.length?points:[text(body)];
    const findings=root.GroundAudit.inspect(field.value,reference);
    const doc=panel.ownerDocument, list=doc.createElement('ul');
    for(const point of points){
      const mentioned=parts.some(clause=>root.GroundAudit.sharesTerms(point,clause));
      const item=doc.createElement('li');
      item.textContent=(mentioned?'Terms mentioned. ':'Revisit. ')+point;
      list.appendChild(item);
    }
    status.textContent=points.length?'Compare your wording with these source points.':'Open the note to compare your wording.';
    if(list.childElementCount) status.appendChild(list);
    if(findings.quantityWarnings.length){
      const p=doc.createElement('p');
      p.textContent='Check these quantities against the source: '+findings.quantityWarnings.join(', ');
      status.appendChild(p);
    }
    if(findings.polarityWarnings){
      const p=doc.createElement('p');
      p.textContent='Check whether your explanation reverses a statement in the note.';
      status.appendChild(p);
    }
  };
}
function table(trigger){
  const {body,panel,close}=start(trigger,'Table drill');
  const rows=[];
  for(const source of body.querySelectorAll('table')){
    const headings=Array.from(source.querySelectorAll('thead th'),text);
    if(headings.length<2) continue;
    for(const row of source.querySelectorAll('tbody tr')){
      const cells=Array.from(row.cells,text);
      if(cells.length===headings.length&&cells.every(Boolean)) rows.push({headings,cells});
    }
  }
  panel.innerHTML='<h3 tabindex="-1"></h3><dl></dl><div class="ref-btns">'+
    '<button type="button" class="chip" data-reveal>Reveal row</button>'+
    '<button type="button" class="chip" data-next hidden>Next row</button>'+
    '<button type="button" class="chip" data-close>Back to note</button></div>';
  const title=panel.querySelector('h3'), details=panel.querySelector('dl');
  const reveal=panel.querySelector('[data-reveal]'), next=panel.querySelector('[data-next]'), done=panel.querySelector('[data-close]');
  let index=0;
  function draw(open){
    const row=rows[index];
    title.textContent=row?row.headings[0]+': '+row.cells[0]:'This note has no complete table rows.';
    details.textContent='';
    reveal.hidden=!row||open; next.hidden=!open||index+1>=rows.length;
    if(!row){ done.focus(); return; }
    const doc=panel.ownerDocument;
    row.headings.slice(1).forEach((heading,i)=>{
      const name=doc.createElement('dt'), value=doc.createElement('dd');
      name.textContent=heading; value.textContent=open?row.cells[i+1]:'Recall this value';
      details.append(name,value);
    });
    title.focus();
  }
  reveal.onclick=()=>draw(true);
  next.onclick=()=>{ index++; draw(false); };
  done.onclick=close;
  draw(false);
}
root.NoteStudy={teach,table};
})(typeof window!=='undefined'?window:this);
