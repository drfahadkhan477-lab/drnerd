'use strict';
const { booted } = require('./_render');

/* Exercise the packaged GLB on an ordinary first visit and after resizing.
   The split build's synthetic bank uses the same viewer and asset as production. */
module.exports = async function mechanicalHeart(browser, target, ok) {
  const ctx = await browser.newContext({viewport:{width:820,height:1180},serviceWorkers:'block'});
  try {
    // Keep this test canvas readable after its single draw so we can measure the
    // visible silhouette, including transparent margins, directly on both engines.
    await ctx.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      // Every canvas the heart asks for a WebGL context on, once each: a return to Home that builds the view again asks on a new one.
      const asked = new WeakSet();
      window.__heartContexts = 0;
      HTMLCanvasElement.prototype.getContext = function(type, options) {
        if(this.classList.contains('hero-medical-model') && type==='webgl2') {
          options={...options,preserveDrawingBuffer:true};
          if(!asked.has(this)) { asked.add(this); window.__heartContexts++; }
        }
        return original.call(this,type,options);
      };
      // Every fetch of a blob: URL: the GLB's own texture was one, which WebKit refused on a file:// page.
      window.__blobFetches=[];
      const f=window.fetch;
      window.fetch=function(input,init){ const u=String(input&&input.url||input); if(u.startsWith('blob:')) window.__blobFetches.push(u); return f.call(this,input,init); };
    });
    const page = await ctx.newPage(), anatomy = [];
    page.on('request',r=>{
      const p=new URL(r.url()).pathname;
      if(p.includes('/heart-scan/')||/\/heart-mesh-[\w-]+\.bin$/.test(p)) anatomy.push(p);
    });
    await page.goto(target,{waitUntil:'load'});
    await booted(page);
    const panel=page.locator('#heroMedicalHeart.is-ready');
    const loaded=await panel.waitFor({timeout:30000}).then(()=>true,()=>false);
    ok('the default split build displays its packaged mechanical heart',loaded);
    if(!loaded) return;

    const model=panel.locator('.hero-medical-model');
    /* The texture is decoded from the GLB's bytes (medical-viewer.mjs, embeddedImages), not fetched by a blob: URL; and the
       heart is drawn in it. Without its texture the scan renders near-grey: a coloured share of its pixels says the
       texture is on. */
    const skin=await model.evaluate(canvas=>{
      const gl=canvas.getContext('webgl2'), w=canvas.width, h=canvas.height, px=new Uint8Array(w*h*4);
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,px);
      let painted=0,coloured=0;
      for(let i=0;i<px.length;i+=4){ if(px[i+3]<128) continue; painted++;
        const mx=Math.max(px[i],px[i+1],px[i+2]), mn=Math.min(px[i],px[i+1],px[i+2]); if(mx>40&&(mx-mn)/mx>.35) coloured++; }
      return {painted,coloured:painted?+(coloured/painted).toFixed(3):0,blobFetches:window.__blobFetches.length};
    });
    ok('the heart is drawn in its own texture, decoded from the model\'s bytes with no blob: fetch',skin.painted>0&&skin.coloured>.3&&skin.blobFetches===0,JSON.stringify(skin));
    ok('the mechanical heart loads without mounting or downloading anatomical 3D',
       !anatomy.length&&await page.locator('#heroHeart3d').count()===0,JSON.stringify(anatomy));

    await page.evaluate(()=>heroMon.setRhythm('sinus'));
    const pump=await page.waitForFunction(()=>+document.querySelector('.hero-medical-model').style.getPropertyValue('--heart-pump')>.3,null,{timeout:12000}).then(()=>true,()=>false);
    const steam=await page.waitForFunction(()=>{
      const canvas=document.querySelector('.hero-medical-view canvas[aria-hidden]');
      if(!canvas) return false;
      const {width:w,height:h}=canvas, pixels=canvas.getContext('2d').getImageData(0,0,w,h).data;
      let top=0,bottom=0;
      for(let i=3;i<pixels.length;i+=4) {
        if(pixels[i]<10) continue;
        if(i<w*h*4/2) top++; else bottom++;
      }
      return top>0&&bottom===0;
    },null,{timeout:12000}).then(()=>true,()=>false);
    ok('a sinus beat contracts the model and emits steam above its midline',pump && steam);

    const pose=await model.evaluate(async canvas=>{
      const gl=canvas.getContext('webgl2');
      const oldDrawArrays=gl.drawArrays, oldDrawElements=gl.drawElements;
      let draws=0, turned=false;
      gl.drawArrays=function(...args){draws++;return oldDrawArrays.apply(this,args);};
      gl.drawElements=function(...args){draws++;return oldDrawElements.apply(this,args);};
      try {
        for(let i=0;i<18;i++) {
          await new Promise(requestAnimationFrame);
          const matrix=new DOMMatrix(getComputedStyle(canvas).transform);
          if(!matrix.is2D||Math.abs(matrix.b)>.001||Math.abs(matrix.c)>.001) turned=true;
        }
        return {draws,turned};
      } finally { gl.drawArrays=oldDrawArrays; gl.drawElements=oldDrawElements; }
    });
    ok('the beating heart holds its pose without more WebGL draws',!pose.turned&&pose.draws===0,JSON.stringify(pose));

    const art=panel.locator('.hero-medical-view');
    const box=await art.boundingBox();
    const tap=()=>page.mouse.click(box.x+box.width/2,box.y+box.height/2);
    await tap();
    // The heart is its own pause button (no icon bar under it): its name and pressed state say which.
    const paused=await panel.locator('#medicalPause[aria-label="Play motion"][aria-pressed="true"]').count()===1;
    ok('tapping the model pauses its contraction and clears the exhaust',paused&&await art.evaluate(el=>{
      const canvas=el.querySelector('canvas[aria-hidden]');
      const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      return !Number(el.querySelector('.hero-medical-model').style.getPropertyValue('--heart-pump')) &&
        !pixels.some((value,index)=>index%4===3&&value>0);
    }));
    if(paused) await tap();
    ok('a second tap on the model resumes motion',paused&&await panel.locator('#medicalPause[aria-label="Pause motion"][aria-pressed="false"]').count()===1);

    /* Leaving Home and coming back builds nothing: the view is kept while Home is not drawn and moved into the new panel
       (src/ui/medicalheart.js, sync). Built again, it parsed the model and compiled its shaders at every return, with
       the page waiting on each draw where there is no graphics processor (CI's verify-windows measured that, not the
       record), and asked for a WebGL context each time, which WebKit does not hand back. The pixels on screen, not the
       canvas's own buffer (kept here for reading), say it still shows the heart: a screenshot of the stage, against
       the same stage with the model hidden. */
    {
      const until=(fn,ms)=>page.waitForFunction(fn,null,{timeout:ms,polling:40}).then(()=>true,()=>false);
      const view=panel.locator('.hero-medical-view');
      await tap();
      const still=await panel.locator('#medicalPause[aria-pressed="true"]').count()===1;
      const shot=async()=>(await view.screenshot()).toString('base64');
      const shown=async()=>{
        const drawn=await shot();
        await model.evaluate(c=>{ c.style.visibility='hidden'; });
        const bare=await shot();
        await model.evaluate(c=>{ c.style.removeProperty('visibility'); });
        return page.evaluate(async([a,b])=>{
          const read=async src=>{ const img=new Image(); img.src='data:image/png;base64,'+src; await img.decode();
            const c=document.createElement('canvas'); c.width=img.width; c.height=img.height;
            const x=c.getContext('2d'); x.drawImage(img,0,0); return x.getImageData(0,0,c.width,c.height).data; };
          const p=await read(a), q=await read(b);
          let differ=0;
          for(let i=0;i<p.length;i+=4) if(Math.max(Math.abs(p[i]-q[i]),Math.abs(p[i+1]-q[i+1]),Math.abs(p[i+2]-q[i+2]))>24) differ++;
          return +(differ/(p.length/4)).toFixed(3);
        },[drawn,bare]);
      };
      const before=await shown();
      const start=await page.evaluate(()=>{ document.querySelector('.hero-medical-model').dataset.kept='1'; return window.__heartContexts; });
      let trips=0;
      for(let i=0;i<3;i++) {
        await page.evaluate(()=>goStats());
        if(!await until(()=>S.screen==='stats'&&!document.getElementById('heroMedicalHeart'),15000)) break;
        await page.evaluate(()=>goHome());
        if(!await until(()=>!!document.querySelector('#heroMedicalHeart.is-ready'),30000)) break;
        trips++;
      }
      const back=trips===3&&await page.evaluate(()=>({kept:document.querySelector('#heroMedicalHeart .hero-medical-model')?.dataset.kept==='1',
        contexts:window.__heartContexts}));
      ok('the heart was drawn, paused, before leaving Home: the precondition of what follows',still&&before>.02,JSON.stringify({still,before}));
      ok('three trips away from Home and back: each time the screen changed, and Home came back with its heart',trips===3,trips+' of 3');
      ok('and the heart came back the very canvas it was, with no WebGL context asked for on another',
         !!back&&back.kept&&back.contexts===start,JSON.stringify({start,back}));
      const after=back?await shown():0;
      ok('and it is still on screen: the stage shows the heart as it did before leaving',after>before/2,JSON.stringify({before,after}));
      if(still) await tap();
    }

    for(const width of [820,390]) {
      await page.setViewportSize({width,height:width===820?1180:844});
      await panel.scrollIntoViewIfNeeded();
      const fit=await model.evaluate(async canvas=>{
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const el=canvas.closest('.hero-medical'), hero=el.closest('.hero-live').getBoundingClientRect();
        const inside=r=>r.width>0&&r.height>0&&r.left>=hero.left-1&&r.right<=hero.right+1&&r.top>=hero.top-1&&r.bottom<=hero.bottom+1;
        const gl=canvas.getContext('webgl2'), w=canvas.width, h=canvas.height, pixels=new Uint8Array(w*h*4);
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        let painted=0,clipped=0;
        for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
          if(pixels[(y*w+x)*4+3]<128) continue;
          painted++;
          if(!x||!y||x===w-1||y===h-1) clipped++;
        }
        // One control, the heart itself: a tap target over the art, inside the hero, with no icon of its own.
        const controls=[...el.querySelectorAll('button,a')].filter(b=>!b.hidden);
        return {area:painted/(w*h),clipped,stage:inside(el.querySelector('.hero-medical-view').getBoundingClientRect()),
          controls:controls.length===1&&controls[0].id==='medicalPause'&&!controls[0].querySelector('svg')&&inside(controls[0].getBoundingClientRect())};
      });
      ok('at '+width+'px the model silhouette and its one control, the heart, fit inside the hero',fit.area>.025&&!fit.clipped&&fit.stage&&fit.controls,JSON.stringify(fit));
    }
  } finally { await ctx.close(); }
};
