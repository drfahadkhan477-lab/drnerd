/* ═════════════════════════════════════════════
   refimporter.js — importing files into the fellow's reference library (docs/ROADMAP.md, E1).

   These were app/systole.html's refImportText() and refAbsorbImages(); the page keeps both names as one line each,
   handing in REF_IMPORTER_ENV:

     pick(env)                          opens a file picker for notes (.md, .txt, .json), zips of them, and figures; reads
                                        what is picked, a zip's entries included (macOS's __MACOSX shadows left out); adds
                                        one note per section with its figures linked; and says in one line what was added,
                                        linked, not found, unreadable or not saved.
     absorb(body, byPath, byName, report, env)
                                        a note's image links rewritten to refimg:// keys, the figure's bytes stored as it
                                        goes; a link to the web, a data: URL or a refimg:// key is left as it is, and one
                                        whose figure is not there, or is not an image, is left visible and counted missing.

   env: toast, render, refAdd (a note into the library), flushNotes (whether every note saved is on the device), parseImportText and refResolveAsset (src/core/refimport.js,
   through the page's names), blobBytes and blobText (the page's readers of a picked file, which fall back to
   FileReader below Safari 14: tests/verify-ipad-pure.js holds that the page reads a Blob only there), ZipRead() and
   RefAssets() (or undefined).

     bytes(f), text(f)                  a picked file's bytes or text, by FileReader where the Blob has no method for it
                                        (the page's blobBytes() and blobText(), part 7n)

   document, TextDecoder, Uint8Array and FileReader are the browser's. ES2015 with async functions, as the page uses; Safari 13.4 is
   the floor (README). Held by tests/verify-refimporter-pure.js, over a picker and files written there.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

/* Rewrite every image link in one note body to a refimg:// key, storing the
   bytes as it goes. Anything already refimg://, or an http(s) URL, is left
   exactly as it is. */
function absorb(body, byPath, byName, report, env){
  return String(body||'').replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g,(m,cap,ref)=>{
    if(/^refimg:\/\//.test(ref)) return m;
    if(/^(https?:|data:)/i.test(ref)) return m;
    const file=env.refResolveAsset(ref,byPath,byName);
    if(!file||typeof env.RefAssets()==='undefined'||!env.RefAssets().isImageName(file.name)){
      report.missing.push(ref);
      return m;                                  // leave it visible rather than vanish
    }
    const key=env.RefAssets().add(file.bytes,file.name);
    if(!key){ report.missing.push(ref); return m; }
    report.linked++;
    return `![${cap}](refimg://${key})`;
  });
}

function pick(env){
  const inp=document.createElement('input');
  inp.type='file'; inp.multiple=true;
  inp.accept='.md,.txt,.json,.zip,.jpg,.jpeg,.png,.webp,.gif,'
            +'text/plain,text/markdown,application/json,application/zip,image/*';
  inp.onchange=async()=>{
    const picked=[...(inp.files||[])]; if(!picked.length)return;
    env.toast('Reading…');
    const texts=[];                              // {name, raw}
    const byPath=Object.create(null);            // path -> {name, bytes}
    const byName=Object.create(null);            // basename -> [{name, bytes}]
    const report={linked:0, missing:[], skipped:0};

    const offer=(pathName, bytes)=>{
      const rec={name:pathName.split('/').pop(), bytes};
      byPath[pathName.replace(/^\.\//,'').replace(/^\//,'')]=rec;
      (byName[rec.name]||(byName[rec.name]=[])).push(rec);
    };

    let failed=0;
    for(const f of picked){
      try{
        if(/\.zip$/i.test(f.name)){
          const {files,skipped}=await env.ZipRead().read(await env.blobBytes(f));
          report.skipped+=skipped.length;
          for(const z of files){
            /* Zips from macOS carry a __MACOSX shadow of every file. */
            if(/(^|\/)__MACOSX\//.test(z.name)||/(^|\/)\._/.test(z.name)) continue;
            if(/\.(md|txt|json)$/i.test(z.name)) texts.push({name:z.name, raw:new TextDecoder().decode(z.bytes)});
            else offer(z.name, z.bytes);
          }
        } else if(/\.(md|txt|json)$/i.test(f.name)){
          texts.push({name:f.name, raw:await env.blobText(f)});
        } else {
          /* A file picker gives no directory, so its own name is its path. */
          offer(f.webkitRelativePath||f.name, new Uint8Array(await env.blobBytes(f)));
        }
      }catch(_){ failed++; }
    }

    let notes=0;
    for(const t of texts){
      try{
        for(const n of env.parseImportText(t.raw, t.name)){
          env.refAdd(n.title, absorb(n.body, byPath, byName, report, env), n.tags, n.source);
          notes++;
        }
      }catch(_){ failed++; }
    }

    /* The figures are written to IndexedDB in the background; "linked" must mean
       stored, or a reload straight after the import loses them. */
    const stored=(report.linked&&typeof env.RefAssets()!=='undefined'&&env.RefAssets().flush)?await env.RefAssets().flush():true;
    /* And so are the notes: a chapter is too long to be written down first (src/core/refstore.js). */
    const kept=notes?await env.flushNotes():true;
    env.render();
    /* The old importer said "Added 14 notes" and nothing about the figures it
       had just discarded, which is exactly why nobody noticed for weeks. */
    const bits=[`Added ${notes} note${notes===1?'':'s'}`];
    if(report.linked) bits.push(`${report.linked} figure${report.linked===1?'':'s'} linked`);
    if(!kept) bits.push('the notes could not be saved on this device and will not survive a reload');
    if(!stored) bits.push('figures could not be saved on this device and will not survive a reload');
    if(report.missing.length) bits.push(`${report.missing.length} image${report.missing.length===1?'':'s'} not found (${report.missing.slice(0,2).join(', ')}${report.missing.length>2?'…':''})`);
    if(report.skipped) bits.push(`${report.skipped} zip entr${report.skipped===1?'y':'ies'} unreadable`);
    if(failed) bits.push(`${failed} file${failed===1?'':'s'} could not be read`);
    env.toast(bits.join(' · '));
  };
  inp.click();
}

/* A file the picker hands over, read: app/systole.html's blobBytes() and blobText(), as they stood (roadmap E1, part 7n).
   Blob.arrayBuffer() and Blob.text() came in Safari 14, and the floor is iPadOS 13.4, where calling them is a TypeError and
   the import says "could not be read" for every file. FileReader is on every Safari. A Response has both methods from
   Safari 10, so the scan of the floor (tests/verify-ipad-pure.js) cannot tell a Blob's apart from it by their spelling, and
   the picker's files go through these. */
function bytes(f){
  if(typeof f.arrayBuffer==='function') return f.arrayBuffer();
  return new Promise((ok,no)=>{ const r=new FileReader(); r.onload=()=>ok(r.result); r.onerror=()=>no(r.error||new Error('unreadable')); r.readAsArrayBuffer(f); });
}
function text(f){
  if(typeof f.text==='function') return f.text();
  return new Promise((ok,no)=>{ const r=new FileReader(); r.onload=()=>ok(r.result); r.onerror=()=>no(r.error||new Error('unreadable')); r.readAsText(f); });
}

root.RefImporter = { pick, absorb, bytes, text };

})(typeof window !== 'undefined' ? window : this);
