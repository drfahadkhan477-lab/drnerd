/* Run from the checkout with the Apex Python environment activated. */
'use strict';
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium, webkit} = require('playwright');

async function exercise(engine, dir) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({viewport:{width:1024,height:768},hasTouch:true,acceptDownloads:true});
    page.setDefaultTimeout(10000);
    const errors = [], external = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (/^https?:/.test(r.url())) external.push(r.url()); });
    await page.goto(pathToFileURL(path.join(dir,'demo.html')).href);
    const loc = selector => page.locator(selector);
    for (const width of [1024,768,375,320]) {
      await page.setViewportSize({width,height:768});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    }
    await page.setViewportSize({width:768,height:1024});
    assert.equal(await loc('#position').inputValue(),'8');
    assert.equal(await loc('#page').inputValue(),'');
    assert.equal(await loc('#export').isDisabled(),true);
    await loc('#all').click();
    assert.equal(await loc('#groups input:checked').count(),2);
    await loc('#groups input').last().uncheck();
    await loc('#source').fill('Synthetic library');
    await loc('#chapter').fill('7');
    await loc('#page').fill('99');
    await loc('#section').fill('Section A');
    await loc('#kind').selectOption('table');
    await loc('#identifier').fill('T1');
    await loc('#checked').check();
    await loc('#section').fill('Section B');
    assert.equal(await loc('#save').isDisabled(),true);
    await loc('#checked').check();
    await loc('#save').click();
    assert.match(await loc('#total').innerText(),/^1 of 3/);
    const download = page.waitForEvent('download');
    await loc('#export').click();
    const file = await download;
    assert.equal(file.suggestedFilename(),'verified.csv');
    const out = path.join(dir,engine.name()+'.csv');
    await file.saveAs(out);
    const csv = fs.readFileSync(out,'utf8');
    assert.match(csv,/,2,4,Synthetic library,7,Section B,99,table,T1,/);
    assert.ok(!csv.includes('amber'));
    await page.reload();
    assert.match(await loc('#total').innerText(),/^1 of 3/);
    await loc('#import').setInputFiles({name:'bad.csv',mimeType:'text/csv',
      buffer:Buffer.from(csv.replace('Section B','Section C'))});
    await page.waitForFunction(()=>document.getElementById('status').textContent.includes('Import stopped'));
    await loc('#position').fill('8');
    await loc('#jump button').click();
    assert.match(await loc('#groups').innerText(),/Section B/);
    page.once('dialog',d=>d.accept());
    await loc('#groups button').click();
    assert.equal(await loc('#export').isDisabled(),true);
    await page.addInitScript(()=>Object.defineProperty(window,'localStorage',{
      get(){throw new Error('Unavailable');}
    }));
    await page.reload();
    assert.match(await loc('#storage').innerText(),/unavailable/);
    await loc('#import').setInputFiles(out);
    await page.waitForFunction(()=>document.getElementById('status').textContent.includes('Imported'));
    assert.match(await loc('#total').innerText(),/^1 of 3/);
    assert.equal(await loc('#export').isEnabled(),true);
    const retry = page.waitForEvent('download');
    await loc('#export').click();
    const backup = path.join(dir,engine.name()+'-backup.csv');
    await (await retry).saveAs(backup);
    assert.equal(fs.readFileSync(backup,'utf8'),csv);
    assert.deepEqual(errors,[]);
    assert.deepEqual(external,[]);
    console.log('PASS',engine.name(),'offline worksheet, explicit confirmation, CSV, persistence, recovery and touch widths');
  } finally { await browser.close(); }
}

(async()=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'apex-sheet-'));
  try {
    execFileSync(process.env.PYTHON || 'python3',['-c',`
import sys
from pathlib import Path
sys.path.insert(0,'tests')
from test_apex_rag import fixtures
from tools.apex_pages import save_review
from tools.apex_sheet import generate
folder=Path(sys.argv[1])
save_review(folder/'page-review',[(1,1,7,None,1),(2,4,8,5,4),(5,5,8,5,1)],'\\n'.join(c.text for c in fixtures()))
generate(folder/'page-review',folder/'demo.html')
`,dir]);
    for(const engine of [chromium,webkit].filter(e=>!process.env.SYSTOLE_ENGINE||e.name()===process.env.SYSTOLE_ENGINE)) await exercise(engine,dir);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
})().catch(error=>{console.error(error);process.exitCode=1;});
