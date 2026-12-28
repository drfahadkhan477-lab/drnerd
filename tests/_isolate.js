'use strict';
/*
 * One scenario, one BrowserContext, and nothing of it left running (AGENTS.md, "Browser isolation").
 *
 *   const { isolated } = require('./_isolate.js');
 *   await isolated(browser, { viewport: { width: 430, height: 900 } }, async context => {
 *     const page = watch(await context.newPage(), events, 'boot', errors);   // tests/_deathnote.js: no event comes before it
 *   });
 *
 * The context is new, so storage, caches and workers are the scenario's own. It is closed whatever the scenario did, after
 * quiet() has stopped each page's animation frames, timers and audio: a page that is still drawing while its context closes
 * can log, or call back into a suite, after the scenario it belongs to is over.
 *
 * NOT FOR a claim about what survives (a reload with a store, a WebGL context kept across screens): that scenario is the
 * whole sequence, and runs inside one isolated().
 *
 * The scenario's own error is the one thrown. A page that will not be quieted, or a context that will not close, is an error
 * too when the scenario had none: it is not swallowed.
 */

/* Installed before any script of the page: only what a page cannot be asked for afterwards, which is its audio contexts. */
const TRACK_AUDIO = () => {
  const made = [];
  Object.defineProperty(window, '__isolatedAudio', { value: made });
  for (const name of ['AudioContext', 'webkitAudioContext']) {
    const Native = window[name];
    if (typeof Native !== 'function') continue;
    const Tracked = new Proxy(Native, { construct(target, args, asked) {
      const ctx = Reflect.construct(target, args, asked === Tracked ? target : asked);
      made.push(ctx);
      return ctx;
    } });
    window[name] = Tracked;
  }
};

/* Every timer and frame asked for so far has an id no higher than one asked for now, so all of them can be cancelled with no
   wrapper around the page's own functions. Runs in the page. → how many audio contexts it closed. */
const STOP = async () => {
  for (let id = requestAnimationFrame(() => {}); id > 0; id--) cancelAnimationFrame(id);
  for (let id = setTimeout(() => {}, 0); id > 0; id--) { clearTimeout(id); clearInterval(id); }
  const open = (window.__isolatedAudio || []).filter(c => c.state !== 'closed');
  await Promise.all(open.map(c => c.close()));
  return open.length;
};

async function quiet(page) {
  let closed = 0;
  if (page.isClosed()) return closed;
  for (const frame of page.frames()) if (!frame.isDetached()) closed += await frame.evaluate(STOP);
  return closed;
}

async function isolated(browser, options, scenario) {
  const context = await browser.newContext(options);
  let result, error = null;
  try {
    await context.addInitScript(TRACK_AUDIO);
    result = await scenario(context);
  } catch (e) { error = e || new Error('the scenario threw nothing'); }
  finally {
    try { for (const page of context.pages()) await quiet(page); }
    catch (e) { error = error || e; }
    finally {
      try { await context.close(); } catch (e) { error = error || e; }
    }
  }
  if (error) throw error;
  return result;
}

module.exports = { isolated, quiet };
