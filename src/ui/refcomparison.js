/* Compare two source notes named in a study gap. The app quotes the notes and
   links them so the learner can check the rest of each explanation. */
(function(root){
'use strict';

function pair(gap,notes,kit){
  if(!gap||gap.kind!=='gap') return null;
  const sides=kit.terms.sides(gap.text);
  if(!sides) return null;
  const sources=notes.map(note=>({note,terms:new Set(kit.terms.words(note.title))}));
  const matches=(entry,words)=>words.every(w=>entry.terms.has(w));
  const a=sources.find(entry=>matches(entry,sides.a)&&!matches(entry,sides.b));
  const b=sources.find(entry=>matches(entry,sides.b)&&!matches(entry,sides.a));
  if(!a||!b||a.note.id===b.note.id) return null;
  return [a,b].map(({note})=>({
    id:note.id,title:note.title,source:note.source||'Reference notes',
    passage:kit.lines(note.body).find(line=>line.trim()&&line.length<=360)||''
  }));
}

function svg(cards,escape){
  const wrapped=value=>{
    const lines=[];
    const parts=value.match(/(?:[≤≥<>] *)?-?\d+(?:\.\d+)? *(?:mg\/dL|mmHg|mV|ms|bpm|mg|mL|%)(?![\w/])|\S+/gu)||[];
    for(const word of parts){
      const last=lines[lines.length-1];
      if(last&&last.length+word.length<48) lines[lines.length-1]=last+' '+word;
      else lines.push(...(word.match(/.{1,47}/gu)||[]));
    }
    return lines;
  };
  const columns=cards.map(card=>[...wrapped(card.title),'',...wrapped(card.passage),'',...wrapped(card.source)]);
  const height=64+Math.max(...columns.map(lines=>lines.length))*22;
  return '<svg xmlns="http://www.w3.org/2000/svg" role="img" width="1000" height="'+height+'" viewBox="0 0 1000 '+height+'">'+
    '<title>Comparison from reference notes</title><rect width="100%" height="100%" fill="white"/>'+
    '<path d="M500 24 V'+(height-24)+'" stroke="gray"/>'+
    columns.map((lines,i)=>'<g fill="black" font-family="monospace" font-size="16">'+lines.map((line,j)=>
      '<text x="'+(24+i*500)+'" y="'+(40+j*22)+'">'+escape(line)+'</text>').join('')+'</g>').join('')+'</svg>';
}
function show(trigger,cards,openNote,e){
  const card=trigger.closest('.ref-card');
  const previous=card.querySelector('.ref-comparison');
  if(previous){ previous.remove(); trigger.setAttribute('aria-expanded','false'); return; }
  if(!cards) return;
  const doc=trigger.ownerDocument, panel=doc.createElement('div');
  panel.className='ref-comparison';
  panel.innerHTML=cards.map(entry=>'<section><h3>'+e(entry.title)+'</h3><p>'+e(entry.passage)+
    '</p><p>'+e(entry.source)+'</p><button class="chip" type="button">Read source note</button></section>').join('');
  panel.querySelectorAll('button').forEach((btn,i)=>{btn.onclick=()=>openNote(cards[i].id);});
  const download=doc.createElement('button');
  download.className='chip'; download.type='button'; download.textContent='Download comparison SVG';
  download.onclick=()=>{
    const url=URL.createObjectURL(new Blob([svg(cards,e)],{type:'image/svg+xml'}));
    const link=doc.createElement('a'); link.href=url; link.download='systole-comparison.svg';
    link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  panel.appendChild(download); card.appendChild(panel);
  trigger.setAttribute('aria-expanded','true');
}

const api={pair,show,svg};
if(typeof module!=='undefined'&&module.exports) module.exports=api; else root.RefComparison=api;
})(typeof window!=='undefined'?window:this);
