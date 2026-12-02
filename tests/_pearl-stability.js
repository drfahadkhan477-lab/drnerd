'use strict';
module.exports=async function checkPearlStability(page,ok){
  const stable=await page.evaluate(async()=>{
    const before={current:pearlCurrent,picked:pearlPicked,skips:pearlSkips};
    const pick=Pearl.pick;
    const base=pearlAll().find(p=>p!==pearlCurrent)||pearlAll()[0];
    if(!base)return false;
    const long={...base};
    try{
      Pearl.pick=()=>long;pearlNext();Pearl.pick=pick;
      const body=document.getElementById('pearlBody');
      body.style.minHeight='0';body.style.height='1px';body.style.maxHeight='1px';
      pearlFit();
      const overflowed=body.firstElementChild.offsetHeight>body.clientHeight;
      await new Promise(resolve=>{let n=0;const frame=()=>++n<40?requestAnimationFrame(frame):resolve();requestAnimationFrame(frame);});
      return overflowed&&pearlCurrent===long;
    }finally{
      Pearl.pick=pick;pearlCurrent=before.current;pearlPicked=before.picked;pearlSkips=before.skips;render();
    }
  });
  /* It kept its figure too, before the pearl on Home became words alone (December 2026). */
  ok('an explicit Another pearl selection is kept, not passed over, even when the text needs Show all',stable);
};
