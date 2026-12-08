/* ═════════════════════════════════════════════
   pearlfit.js — the pearl's card on Home, fitted: its text scaled to the card, its figure given way, and Show all
   (docs/ROADMAP.md, E1).

   These were app/systole.html's pearlScroll(), pearlFit(), pearlScale(), pearlWatch() and pearlToggleAll(); the page keeps
   each name as one line, handing in PEARL_FIT_ENV, so the actions, verify-pearl and verify-homepager call them as before:

     pearlFit(env)               measures the card from the same start each time and decides: the figure shown, given a
                                 smaller share, folded to a thumbnail, or not drawn; the text's scale; the fade at the
                                 column's foot and the Show all button; and, where a pearl Home chose is cut even so, the
                                 next one (twelve at most).
     pearlScale(card,wrap,env)   the largest text scale at which the steps fit, 4 px short of the edge, only where the grid
                                 sets the card's height (700 px and wider).
     pearlWatch(env)             measures again when the column or card changes size, a step's entrance ends, or the fonts
                                 arrive; on the next frame, once however many ask, never inside the observer.
     pearlScroll(env)            the fade, as the column is scrolled.
     pearlToggleAll(env)         Show all and Show less.

   As the page had it:

   In a landscape grid the steps can run past the card and scroll inside it, and a line cut at the edge read as the end
   of the pearl. While there is more below, the card says so: the column's foot fades, and a button under it opens the
   whole pearl (the card grows and the page scrolls) or folds it back.

   MEASURED AGAIN WHENEVER THE ANSWER CAN CHANGE, not once. It was measured once, as the screen was drawn, while the
   steps were still rising into place: a moving transform counts towards the column's scroll height, so for the length
   of the entrance every pearl ran past its card. On an iPad in portrait, where nothing does once the steps land, that
   one reading stood: the last step sat faded under a "More" that had nothing to open and did nothing when tapped. So it
   is measured when each step's entrance ends, and when the column or the card changes size.

   The observer and its pending frame are this module's own (they were the page's pearlRO and pearlFitRaf, which nothing
   else read). env: pearlCurrent() and pearlPicked() (the pearl shown and the one Home chose), skips() and setSkips()
   (pearlSkips: how many Home has passed over; verify-pearl reads it), and the page's pearlNext.

   document, matchMedia, getComputedStyle, ResizeObserver and requestAnimationFrame are the browser's. ES2015; Safari 13.4
   is the floor (README). Held by tests/verify-pearlfit-pure.js, over a card laid out there.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

let pearlRO=null, pearlFitRaf=0;
function pearlScroll(env){
  const wrap=document.getElementById('pearlBody'),card=document.getElementById('pearlCard');
  if(!wrap||!card)return;
  card.classList.toggle('pearl-more',!wrap.hidden&&!card.classList.contains('pearl-all')&&wrap.scrollHeight-wrap.clientHeight-wrap.scrollTop>4);
}
function pearlFit(env){
  const wrap=document.getElementById('pearlBody'), card=document.getElementById('pearlCard');
  if(!wrap||!card) return;
  /* The current runs along the foot of the PROSE. Stacked, the figure's band is under the prose and would hide it, so
     the canvas stops where the prose column does (--pc-foot, the band's height; 0 side by side). */
  const main=card.querySelector('.pearl-main');
  if(main) card.style.setProperty('--pc-foot',Math.max(0,card.clientHeight-main.offsetTop-main.offsetHeight)+'px');
  /* Both or neither. On an 11-inch iPad in portrait the card is 480px, and
     once the pearl keeps its four readable lines there is no longer room for
     a picture AND its caption: the band came up 13px short, cut through the
     caption's last line — the half that says what the picture shows, while
     Read note still carries all of it. So: if the figure would be cut, it is
     not drawn. No height to tune, which is the point; an earlier pass here
     used 560px and hid the figure on a 540px card where it fitted perfectly
     well. Measured while the figure is SHOWN, so the class cannot feed back
     into the measurement that sets it, and only where contain:size fixes the
     card's height from the grid row — under 700px the card is sized by its
     own content and this would be a ResizeObserver loop. */
  const fig=document.getElementById('pearlFig');
  /* Every measure starts from the same card: no scale, no figure share, no thumbnail. Measured from what the last call
     left, the caption check below read the figure at the last call's text size, hid it, and the call after that showed
     it again: in WebKit the card flipped between the two for as long as the page was open. */
  card.classList.remove('pearl-figthumb');
  const fitId=env.pearlCurrent()&&String(env.pearlCurrent().id||'');
  if(card.dataset.pearlFitId!==fitId){ card.classList.remove('pearl-dense'); card.dataset.pearlFitId=fitId; }
  card.style.removeProperty('--pz'); card.style.removeProperty('--pf');
  if(fig&&matchMedia('(min-width:700px)').matches&&!card.classList.contains('pearl-all')){
    card.classList.remove('pearl-nofig');
    if(fig.scrollHeight-fig.clientHeight>1) card.classList.add('pearl-figthumb');
  }else card.classList.remove('pearl-nofig');
  /* Measured as if the button were not there: it takes its own height from the column, so a pearl that fits without it
     runs past the card with it, and once shown (while the steps rise in, everything runs past) it would stay for good,
     offering a sliver. */
  /* The scale is chosen with the Show all button out of the way: left up from the last measure, it took the room the
     steps were being fitted to, and a pearl that fitted was scaled as if it did not, then drawn past its card. */
  const btn=document.getElementById('pearlMore');
  if(btn&&!card.classList.contains('pearl-all')) btn.hidden=true;
  pearlScale(card,wrap,env);
  const room=btn&&!btn.hidden?btn.offsetHeight+(parseFloat(getComputedStyle(btn).marginTop)||0):0;
  /* The steps' layout height, not the column's scrollHeight: a step still rising in counts its transform towards
     scrollHeight, which read as overflow for the length of the entrance and put up a Show all that took the room the
     scale had just been fitted to. */
  const tall=wrap.firstElementChild?wrap.firstElementChild.offsetHeight:wrap.scrollHeight;
  const all=card.classList.contains('pearl-all'), over=!wrap.hidden&&tall-wrap.clientHeight-room>4;
  card.classList.toggle('pearl-more',!all&&over&&tall-wrap.clientHeight-wrap.scrollTop>4);
  if(btn){
    btn.hidden=wrap.hidden||!(all||over);
    btn.setAttribute('aria-expanded',String(all));
    btn.lastElementChild.textContent=all?'Show less':'Show all';
  }
  const cut=!all&&over&&!wrap.hidden;
  if(!cut) env.setSkips(0);
  else if(env.pearlCurrent()&&env.pearlCurrent()===env.pearlPicked()&&env.skips()<12&&matchMedia('(min-width:700px)').matches){
    env.setSkips(env.skips()+1); requestAnimationFrame(()=>{ if(env.pearlCurrent()===env.pearlPicked()) env.pearlNext(true); });
  }
}
/* The largest text scale at which the pearl fits its card, so a short pearl fills the card and a long one still needs
   no scroll. Measured from the layout box (offsetHeight), which a step's entrance transform does not change, so the
   steps rising in cannot make the pearl look longer than it is. Only where the card's height is set by the grid
   (700px and wider); a narrower card is as tall as its content. It stops 4px short of the edge: a scale chosen to the
   exact pixel was a pixel over once the figure's image or a rounding settled. Under the floor the pearl keeps the
   floor and the Show all button. */
function pearlScale(card,wrap,env){
  if(!matchMedia('(min-width:700px)').matches||card.classList.contains('pearl-all')||wrap.hidden||!wrap.firstElementChild){
    card.style.removeProperty('--pz'); return; }
  const fig=card.classList.contains('has-fig')&&!card.classList.contains('pearl-nofig');
  const fits=z=>{ card.style.setProperty('--pz',String(z)); return wrap.firstElementChild.offsetHeight<=wrap.clientHeight-4; };
  /* A figure gives way before the text does: two fifths of the card, then less, until the steps fit at the floor. */
  if(fig){
    const shares=[44,40,36,32,28,24];
    const at=z=>shares.find(pf=>{ card.style.setProperty('--pf',String(pf)); return fits(z); });
    if(at(1)===undefined&&at(0.84)===undefined) card.style.setProperty('--pf','24');
  }
  else card.style.removeProperty('--pf');
  let lo=0.84, hi=fig?1.12:1.6;
  if(fits(hi)) return;
  /* Last, the figure folds to a thumbnail in the card's corner (a tap still enlarges it), rather than the steps being
     cut off under a Show all. */
  if(!fits(lo)&&fig){ card.classList.add('pearl-figthumb'); card.style.removeProperty('--pf'); hi=1.6; if(fits(hi)) return; }
  if(!fits(lo)){ card.classList.add('pearl-dense'); if(fits(hi)) return; }
  if(!fits(lo)) return;
  for(let i=0;i<7;i++){ const m=(lo+hi)/2; if(fits(m)) lo=m; else hi=m; }
  /* The value that was measured to fit, not a rounding of it: rounded up, it crossed the point where a line wraps. */
  fits(lo);
}
function pearlWatch(env){
  if(pearlRO){ pearlRO.disconnect(); pearlRO=null; }
  const wrap=document.getElementById('pearlBody'), card=document.getElementById('pearlCard');
  if(!wrap||!card) return;
  /* Measured on the next frame, and once a frame however many ask. Not inside the observer: pearlFit changes the card
     (the fade, the button), and a change made in the callback to what is observed is a ResizeObserver loop, which the
     page reports as an error. Not at each entrance's end either: the steps rise in together, so their ends come in the
     same frame, and each was a whole measure of its own, a dozen layouts forced apiece, on every redraw of Home. */
  const soon=()=>{ if(!pearlFitRaf) pearlFitRaf=requestAnimationFrame(()=>{ pearlFitRaf=0; pearlFit(env); }); };
  if(window.ResizeObserver){ pearlRO=new ResizeObserver(soon); pearlRO.observe(wrap); pearlRO.observe(card); }
  wrap.onanimationend=soon;
  soon();
  if(document.fonts&&document.fonts.ready) document.fonts.ready.then(soon,()=>{});
}
function pearlToggleAll(env){
  const card=document.getElementById('pearlCard'), wrap=document.getElementById('pearlBody'); if(!card||!wrap) return;
  const all=card.classList.toggle('pearl-all');
  const home=card.closest('.home-wrap'); if(home) home.classList.toggle('pearl-all-open',all);
  if(!all){ wrap.scrollTop=0; if(card.getBoundingClientRect().top<0) card.scrollIntoView({block:'start'}); }
  pearlFit(env);
}

root.PearlFit = { pearlScroll, pearlFit, pearlScale, pearlWatch, pearlToggleAll };

})(typeof window !== 'undefined' ? window : this);
