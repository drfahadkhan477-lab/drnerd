#!/usr/bin/env node
/*
 * The figure review sheet, driven the way a person drives it.
 *
 *   node tests/verify-figreview.js
 *
 * WHY THIS EXISTS. Every automatic cropper tried on this corpus has been wrong
 * in a way that destroys information — the last one would have cut panel A off
 * 022_FIG.55.1 entirely. So the decision moves to a person, and the sheet that
 * carries that decision becomes load-bearing: an hour of tapping is worth
 * nothing if the box it records is wrong.
 *
 * ONE INVARIANT ABOVE ALL. The sheet shows a DOWNSCALED preview, and records a
 * box in ORIGINAL pixels. Confuse the two and every crop comes out a fraction
 * of its intended size — trim-figure.py would then refuse them all, because it
 * checks the box against the dimensions it was measured on. That is exactly
 * the failure this session hit three times in other places: measuring the
 * painted thing instead of the real thing. So the fixture is deliberately
 * built at a size the preview cannot be (900 wide, previewed at 300), and the
 * assertions are on the ORIGINAL scale.
 *
 * The fixture is synthetic and generated here — no licensed image is involved.
 * It needs python3 with Pillow, the same dependency tools/figure-review.py has.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { launch } = require('./_engine');
const { onDeath, watch } = require('./_deathnote.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
let section = '';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };

/* Out here, and installed out here, because the tail is `})().catch(…)`: a
   catch handles the rejection, so nothing is ever unhandled and a note
   installed inside the IIFE would never fire. The catch takes the emitter. */
const errs = [], events = [];
const died = onDeath(() => ({ section, checks: passed + failed, errors: errs,
                              events: events.length ? events.join(', ') : 'none' }));

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'figreview-'));
const SRC = path.join(TMP, 'src');
const OUT = path.join(TMP, 'review.html');

/* SERVED FROM TMP OVER HTTP, NOT OPENED AS A FILE. Chromium sometimes gives a file:// page that reads localStorage
   while it loads an empty store on a later load in the same context. --allow-file-access-from-files (FILE_ACCESS in
   _engine.js) keeps it across this page's own reload, but not for the second page the reload section opens: that
   page found no decisions for the whole ten seconds in some runs, with the switch on, while the reload read both.
   Over HTTP neither happened. The sheet is self-contained (the checks below read its HTML for that), so serving
   it changes what origin it lives on and nothing it loads. Its real use is a file on an iPad: what is tested here is
   the sheet's own storage and record, not Safari's handling of file://. */
const http = require('http');
const server = http.createServer((q, r) => {
  const file = path.join(TMP, decodeURIComponent(new URL(q.url, 'http://sheet').pathname));
  if (!file.startsWith(TMP + path.sep)) { r.writeHead(403); r.end(); return; }
  fs.readFile(file, (e, body) => {
    if (e) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(body);
  });
});
server.unref();
const serve = () => new Promise(res => server.listen(0, '127.0.0.1', () => res(`http://127.0.0.1:${server.address().port}/`)));

/* A tall page-shaped image with a band of "prose" on top and artwork below,
   and a small clean one. Different sizes on purpose: one box scaled wrong
   would still look plausible if every fixture were the same shape. */
/* THE PATH ARRIVES AS AN ARGUMENT, NOT AS SOURCE. It used to be interpolated
   into these string literals, which is fine until the path has backslashes in
   it. On Windows the temp directory is C:\Users\...\Temp\figreview-XXXXXX,
   and Python reads \U as the start of a unicode escape:

     os.makedirs("C:\Users\Fairy\AppData\Local\Temp\figreview-78E0PZ\src/demo")
     SyntaxError: 'unicodeescape' codec can't decode bytes in position 2-3:
                  truncated \UXXXXXXXX escape

   The suite reported "did not report" and the whole 35 checks vanished from
   the run. Escaping the backslashes would work and would be one more thing to
   get right every time this string is edited; sys.argv has no quoting rules at
   all, so the path never becomes source in the first place. */
const MAKE = `
import os, sys
from PIL import Image, ImageDraw
src = sys.argv[1]
os.makedirs(os.path.join(src, "demo"), exist_ok=True)
im = Image.new("RGB", (900, 1200), "white"); d = ImageDraw.Draw(im)
for i in range(12):                      # page prose across the top
    d.rectangle([60, 40 + i * 26, 840, 40 + i * 26 + 9], fill=(40, 40, 40))
d.rectangle([120, 420, 780, 1120], outline=(0, 0, 0), width=6)
d.ellipse([260, 560, 640, 940], outline=(0, 0, 0), width=6)
im.save(os.path.join(src, "demo", "tall_FIG.1.1_p001.jpg"), quality=90)
im = Image.new("RGB", (400, 300), "white"); d = ImageDraw.Draw(im)
d.rectangle([30, 30, 370, 270], outline=(0, 0, 0), width=5)
im.save(os.path.join(src, "demo", "small_FIG.1.2_p002.jpg"), quality=90)
`;

/* WHICH INTERPRETER IS NOT THE SAME EVERYWHERE. Hard-coding python3 makes this
   suite fail on Windows before a single check runs — "Command failed: python3
   -c", reported as "did not report" rather than as a missing interpreter, so
   the message says nothing about what is wrong. Windows installs Python as
   `python`, and ships a `py` launcher; python3 there is often either absent or
   a stub that opens the Store. Resolved once, by asking each candidate for its
   version, so a failure to find any of them says so plainly. */
const PY = (() => {
  for (const c of [['python3'], ['python'], ['py', '-3']]) {
    try {
      execFileSync(c[0], [...c.slice(1), '--version'], { stdio: 'pipe' });
      return c;
    } catch (_) { /* try the next */ }
  }
  console.error('\n  No Python found. This suite needs python3 with Pillow and numpy,\n'
    + '  the same dependencies tools/figure-review.py and tools/trim-figure.py\n'
    + '  have. Tried: python3, python, py -3.\n');
  process.exit(1);
})();

/* AND ITS LIBRARIES, WHICH FINDING THE INTERPRETER SAYS NOTHING ABOUT. Asked
   once, up front, because the alternative is what the owner actually got: the
   suite ran thirteen checks, reached the replay step, and died on
   "ModuleNotFoundError: No module named 'numpy'" wrapped in forty lines of
   execFileSync stack — reported as "did not report" with the one line that
   mattered buried in the middle. Pillow is needed by the sheet builder and
   numpy by the crop applier, so a machine with one and not the other gets
   halfway and then stops. */
for (const [mod, why] of [['PIL', 'tools/figure-review.py builds the sheet with it'],
                          ['numpy', 'tools/trim-figure.py applies the crops with it']]) {
  try {
    execFileSync(PY[0], [...PY.slice(1), '-c', `import ${mod}`], { stdio: 'pipe' });
  } catch (_) {
    const pip = `${PY.join(' ')} -m pip install ${mod === 'PIL' ? 'Pillow' : mod}`;
    console.error(`\n  Python is here but ${mod} is not — ${why}.\n\n    ${pip}\n`);
    process.exit(1);
  }
}
const py = (args, opts) => execFileSync(PY[0], [...PY.slice(1), ...args], opts);

(async () => {
  py(['-c', MAKE, SRC], { stdio: 'pipe' });
  py(
[path.join(ROOT, 'tools', 'figure-review.py'),
    '--dir', SRC, '--out', OUT, '--max-width', '300'], { stdio: 'pipe' });

  head('the sheet is built, and it is self-contained');
  const html = fs.readFileSync(OUT, 'utf8');
  ok('it exists and is not empty', html.length > 5000, `${html.length} bytes`);
  ok('every image is inlined — it must open on an iPad with no network',
     !/<img[^>]+src="(?!data:)/.test(html));
  ok('nothing is fetched from anywhere',
     !/https?:\/\//.test(html.replace(/data:image[^"']+/g, '')));

  const BASE = await serve();
  const browser = await launch();
  /* A context of its own, so a second page can share its storage (the reload below waits on one). */
  const context = await browser.newContext({ viewport: { width: 900, height: 1100 }, hasTouch: true });
  const page = watch(await context.newPage(), events);
  page.on('pageerror', e => errs.push(String(e)));
  await page.goto(BASE + 'review.html');
  await page.waitForSelector('.card');

  head('both figures arrive undecided');
  ok('two cards on the To do filter', await page.locator('.card').count() === 2);
  ok('the counter says nothing is decided yet',
     (await page.locator('#count').textContent()).trim().startsWith('0 / 2'),
     (await page.locator('#count').textContent()).trim());

  const tall = page.locator('.card').filter({ hasText: 'tall_FIG.1.1' });
  ok('the tall figure is on the sheet', await tall.count() === 1);

  head('the preview really is downscaled — otherwise this proves nothing');
  const shown = await tall.locator('img').evaluate(el => el.getBoundingClientRect().width);
  ok('the tall figure is shown far narrower than its 900px original',
     shown > 0 && shown <= 320, `${Math.round(shown)}px on screen`);

  head('dragging the top edge down records a box in ORIGINAL pixels');
  {
    const img = await tall.locator('img').boundingBox();
    const grip = await tall.locator('.grip.g-t').boundingBox();
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    /* Drag to one third down the preview → ~400 in original pixels. */
    await page.mouse.move(img.x + img.width / 2, img.y + img.height / 3, { steps: 12 });
    await page.mouse.up();

    const dims = (await tall.locator('.dims').textContent()).trim();
    ok('the readout names the original size, not the preview size',
       /from 900(?:×|�)1200/.test(dims), dims);

    await tall.locator('button[data-a="crop"]').click();
    await page.locator('#export').click();
    const out = JSON.parse(await page.locator('#json').inputValue());
    const key = 'demo/tall_FIG.1.1_p001.jpg';
    const c = out.crops[key];
    ok('the crop is recorded under its path', !!c, Object.keys(out.crops).join(','));
    ok('`was` is the original size', c && JSON.stringify(c.was) === '[900,1200]',
       c && JSON.stringify(c.was));
    ok('the box spans the full original width — no edge was dragged sideways',
       c && c.box[0] === 0 && c.box[2] === 900, c && JSON.stringify(c.box));
    ok('the top edge landed near a third of the ORIGINAL height, not of the preview',
       c && c.box[1] > 300 && c.box[1] < 500, c && `top=${c.box[1]}`);
    ok('the bottom edge is untouched at the original height',
       c && c.box[3] === 1200, c && `bottom=${c.box[3]}`);
    ok('and the box is one trim-figure.py would accept',
       c && c.box[2] - c.box[0] === 900 && c.box[3] - c.box[1] === 1200 - c.box[1]);
    ok('a reason travels with it', c && typeof c.why === 'string' && c.why.length > 10);
  }

  head('keeping a figure whole is a decision, and a different one');
  {
    await page.locator('#close').click();
    await page.locator('#filters button[data-f="all"]').click();
    const small = page.locator('.card').filter({ hasText: 'small_FIG.1.2' });
    await small.locator('button[data-a="keep"]').click();
    await page.locator('#export').click();
    const out = JSON.parse(await page.locator('#json').inputValue());
    ok('it lands in the left-alone record',
       !!out._checked_and_left_alone['demo/small_FIG.1.2_p002.jpg']);
    ok('and NOT in the crops — a kept figure must never reach --apply-crops',
       !out.crops['demo/small_FIG.1.2_p002.jpg']);
    ok('exactly one crop is recorded, not two',
       Object.keys(out.crops).length === 1, Object.keys(out.crops).join(','));
    await page.locator('#close').click();
  }

  head('pressing crop without moving an edge is refused');
  {
    await page.locator('#filters button[data-f="keep"]').click();
    const small = page.locator('.card').filter({ hasText: 'small_FIG.1.2' });
    await small.locator('button[data-a="reset"]').click();
    let alerted = null;
    page.once('dialog', async d => { alerted = d.message(); await d.dismiss(); });
    await small.locator('button[data-a="crop"]').click();
    await page.waitForTimeout(120);
    ok('the whole image is not accepted as a crop', /whole image/i.test(alerted || ''),
       String(alerted));
  }

  head('an hour of tapping survives a reload');
  {
    /* A precondition, not the proposition. Chromium hands a localStorage write to its storage service asynchronously, so
       a reload issued the moment after the last tap can open before the write is committed: on a loaded CI machine
       this read "0 / 2 decided" and then had no box to export, while the same commit passed locally. A person reloads
       seconds later. So the reload waits until a second page on the same file, in the same context, reads both
       decisions from storage, which is what a reload would read; up to ten seconds, and a check of its own if never. */
    const peer = await context.newPage();
    const stored = () => peer.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('figreview.'))
      .reduce((n, k) => { try { return n + Object.values(JSON.parse(localStorage.getItem(k)) || {}).filter(x => x && x.v).length; } catch (e) { return n; } }, 0));
    let seen = 0;
    for (const until = Date.now() + 10000; Date.now() < until;) {
      await peer.goto(BASE + 'review.html');
      seen = await stored();
      if (seen >= 2) break;
      await peer.waitForTimeout(100);
    }
    await peer.close();
    ok('the two decisions have reached the browser\'s storage before the reload', seen >= 2, `${seen} found`);
    await page.reload();
    await page.waitForSelector('#count');
    const txt = (await page.locator('#count').textContent()).trim();
    ok('both decisions come back', txt.startsWith('2 / 2'), txt);
    await page.locator('#export').click();
    const out = JSON.parse(await page.locator('#json').inputValue());
    ok('with the same box, to the pixel',
       out.crops['demo/tall_FIG.1.1_p001.jpg'].box[3] === 1200);
    await page.locator('#close').click();
  }

  head('the record it writes is one trim-figure.py can replay — the whole point');
  {
    await page.locator('#export').click();
    const text = await page.locator('#json').inputValue();
    const rec = path.join(TMP, 'record.json');
    fs.writeFileSync(rec, text);
    const box = JSON.parse(text).crops['demo/tall_FIG.1.1_p001.jpg'].box;

    const run = () => py(
[path.join(ROOT, 'tools', 'trim-figure.py'), '--apply-crops', SRC, '--record', rec],
      { encoding: 'utf8' });
    const first = run();
    ok('it reports the crop it made', /CROP/.test(first), first.trim().split('\n').pop());

    /* THE SECOND ONE, and it is the same bug as the first. A Windows temp path
       inside a Python string literal reads \U as a unicode escape:
       C:\Users\... is a SyntaxError before a single line runs. The fixture
       generator was moved onto sys.argv earlier; this call site was missed,
       because it fits on one line and does not look like source. It is. */
    const size = py(
['-c', 'import sys;from PIL import Image;print(*Image.open(sys.argv[1]).size)',
      path.join(SRC, 'demo', 'tall_FIG.1.1_p001.jpg')],
      { encoding: 'utf8' }).trim().split(' ').map(Number);
    ok('the image on disk is now exactly the box the sheet recorded',
       size[0] === box[2] - box[0] && size[1] === box[3] - box[1],
       `${size.join('x')} vs box ${box.join(',')}`);

    const second = run();
    ok('running it twice does not crop twice', /already/.test(second),
       second.trim().split('\n').pop());
    ok('the figure kept whole was never touched',
       !/small_FIG/.test(first) && !/small_FIG/.test(second));
    await page.locator('#close').click();
  }

  head('reviewing on the page, a box can grow — not only shrink');
  {
    /* THE REASON THIS MODE EXISTS. The per-file mode shows the crop, so its
       box can only ever tighten. That is enough when a detector over-reaches
       and useless when it cuts a figure's legend off, which on the valvular
       unit it did to three of the first three sampled. A legend is not
       optional; it is what makes a diagram a figure.

       So this mode shows the whole page with the proposed box drawn on it, and
       the box can be dragged outwards past what was proposed. That is the one
       behaviour worth a check of its own. */
    const pagesDir = path.join(TMP, 'pages');
    fs.mkdirSync(pagesDir, { recursive: true });
    /* A FRESH page, not the earlier fixture. That one has already been cropped
       to 900x800 by the round-trip block above, and reusing it would declare a
       page_size the file no longer has — which is exactly the mismatch
       trim-figure.py refuses, and it would have been my fixture lying, not the
       tool. */
    const pageFixture = `
import os, sys
from PIL import Image, ImageDraw
im = Image.new("RGB", (900, 1200), "white"); d = ImageDraw.Draw(im)
d.rectangle([60, 120, 840, 880], outline=(0,0,0), width=6)
for i in range(4):
    d.rectangle([60, 910 + i*22, 700, 910 + i*22 + 8], fill=(30,30,30))
d.rectangle([60, 1020, 840, 1180], outline=(0,0,0), width=4)   # a second figure
im.save(os.path.join(sys.argv[1], "page-001.jpg"), quality=92)
`;
py(['-c', pageFixture, pagesDir], { stdio: 'pipe' });
    /* A proposal that is deliberately too small: it stops 300px short of the
       bottom, exactly as a cut-off legend would. */
    const manifest = path.join(TMP, 'manifest.json');
    fs.writeFileSync(manifest, JSON.stringify({
      source: 'test', source_pages: 1, visual_items_detected: 2,
      items: [
        { id: 1, label: 'FIG.9.1', page: 1, caption: 'the one whose legend was cut off',
          image: 'visuals/001.jpg', box: [50, 100, 850, 900],
          page_image: 'page-001.jpg', page_size: [900, 1200] },
        { id: 2, label: 'FIG.9.2', page: 1, caption: 'the second on the same page',
          image: 'visuals/002.jpg', box: [50, 950, 850, 1150],
          page_image: 'page-001.jpg', page_size: [900, 1200] },
      ],
    }));
    const rec = path.join(TMP, 'valv.json');
    const said = py(
[path.join(ROOT, 'tools', 'figure-review.py'), '--manifest', manifest,
       '--pages', pagesDir, '--out', path.join(TMP, 'page.html'),
       '--record', rec, '--max-width', '300'], { encoding: 'utf8' });
    ok('both figures on the one page become their own card',
       /2 figures/.test(said), said.trim().split('\n')[0]);
    ok('and the sheet says they are shown on their page', /full page/.test(said));

    const refused = args => { try { py([path.join(ROOT, 'tools', 'figure-review.py'), '--manifest', manifest, '--out', path.join(TMP, 'refused.html'), ...args], { encoding: 'utf8', stdio: 'pipe' }); return ''; } catch (e) { return String(e.stderr || e.message); } };
    const noRecord = refused(['--pages', pagesDir]);
    ok('a manifest with no --record is refused, since the default is the reference images\' own', /needs --record/.test(noRecord), noRecord.trim().slice(0, 90));
    const small = path.join(TMP, 'pages-resized'); fs.mkdirSync(small);
    py(['-c', 'import sys; from PIL import Image; Image.open(sys.argv[1]).resize((450, 600)).save(sys.argv[2])', path.join(pagesDir, 'page-001.jpg'), path.join(small, 'page-001.jpg')], { stdio: 'pipe' });
    const resized = refused(['--pages', small, '--record', rec]);
    ok('and pages of another size than the manifest measured are refused, not drawn on', /450x600.*900x1200/s.test(resized), resized.trim().slice(0, 90));

    await page.goto(BASE + 'page.html');
    await page.waitForSelector('.card');
    ok('two cards, from one image', await page.locator('.card').count() === 2);

    const first = page.locator('.card').first();
    ok('the card opens at the PROPOSED box, not the whole page',
       /800(?:×|�)800/.test(await first.locator('.dims').textContent()),
       (await first.locator('.dims').textContent()).trim());

    /* Drag the bottom edge DOWN, past the proposal, toward the page's end. */
    const img = await first.locator('img').boundingBox();
    const grip = await first.locator('.grip.g-b').boundingBox();
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(img.x + img.width / 2, img.y + img.height * 0.98, { steps: 12 });
    await page.mouse.up();
    await first.locator('button[data-a="crop"]').click();
    await page.locator('#export').click();
    const out = JSON.parse(await page.locator('#json').inputValue());
    const c = out.crops['001_FIG.9.1_p001.jpg'];
    ok('the recorded box reaches past where the detector stopped',
       !!c && c.box[3] > 900, c && `bottom ${c.box[3]} vs proposed 900`);
    ok('and it is still in the PAGE\'s pixels, not the preview\'s',
       !!c && JSON.stringify(c.was) === '[900,1200]', c && JSON.stringify(c.was));
    ok('the second figure on that page is untouched and separately keyed',
       !out.crops['002_FIG.9.2_p001.jpg'], Object.keys(out.crops).join(', '));
    await page.locator('#close').click();
  }

  head('two trees cannot share one record');
  {
    /* A box measured on one image must never be applied to a different image
       that happens to share its relative path. The guard is that each tree
       defaults to its own record file. */
    const sheet = (dir, out) => py(
[path.join(ROOT, 'tools', 'figure-review.py'), '--dir', dir,
       '--out', path.join(TMP, out), '--max-width', '160'], { encoding: 'utf8' });
    const other = path.join(TMP, 'other');
    fs.mkdirSync(other, { recursive: true });
    fs.copyFileSync(path.join(SRC, 'demo', 'small_FIG.1.2_p002.jpg'),
                    path.join(other, 'small_FIG.1.2_p002.jpg'));
    const a = sheet(SRC, 'a.html'), b = sheet(other, 'b.html');
    /* The record path may hold spaces (a Windows home folder such as
       C:\Users\Dr Junaid\...), so capture up to the closing parenthesis. */
    const nameOf = t => (t.match(/record: (.+?)\)/) || [])[1] || '';
    ok('each tree names a record of its own', nameOf(a) !== nameOf(b),
       `${path.basename(nameOf(a))} vs ${path.basename(nameOf(b))}`);
    ok('and the name is derived from the tree, not invented',
       nameOf(b).endsWith('figure-crops.other.json'), path.basename(nameOf(b)));
  }

  head('the page ran clean');
  ok('no uncaught errors', errs.length === 0, errs.join(' | '));

  await browser.close();
  server.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(died);
