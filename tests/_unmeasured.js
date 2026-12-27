'use strict';
/*
 * What a suite may leave unmeasured, and where: everything else it could not measure is a failure.
 *
 *   const un = require('./_unmeasured.js').unmeasured('heroart', ok, { target });
 *   un.mark(label, why);                         // where the check would have been
 *   console.log(`${passed} passed, ${failed} failed` + un.tail());
 *
 * WHY THIS EXISTS. A suite that cannot measure a claim printed a "----" line and finished green, whatever the reason: a
 * browser that has no heap profiler, and equally a heart that was not there. Nobody reads the second out of a green run
 * (AGENTS.md, "Test and artifact contract"). So a claim may go unmeasured only where the list below says that this suite
 * cannot make it, under a condition that is about the engine, the platform or the build, and names the pull request
 * that found it out. Anywhere else mark() is the suite's own FAIL, so the job that ran it fails, in CI, in `npm test` and
 * in the release run alike, with no reporter to read afterwards.
 *
 * TO ADD AN ENTRY, find out why the claim cannot be made there, and cite the issue or pull request that shows it. An entry
 * for "it was slow today" is a skip with paperwork: run the suite again alone instead.
 *
 * tests/verify-engine.js holds the list (each entry names a suite, a label that suite still has, a condition and a
 * reference) and the suites (none prints such a line itself).
 */
const { engineName } = require('./_engine.js');

/* label: the claim, exactly as the suite words it, or null for every claim the suite marks. when: each fact must be one of
   those named. ref: the issue or pull request in this repository. */
const ALLOWED = [
  { suite: 'failsafe', label: "the crash screen appears when the throw happens inside startViewTransition's own callback", when: { engine: ['webkit'] }, ref: '#211',
    why: 'the harness takes startViewTransition away in WebKit, whose test build crashes on it (tests/_engine.js)' },
  { suite: 'heroart', label: "the browser's own context-cap warning", when: { engine: ['webkit', 'firefox'] }, ref: '#35',
    why: 'the engine prints it however the page releases its contexts' },
  { suite: 'heroart', label: "losing and restoring the hero's context", when: { engine: ['webkit'] }, ref: '#35',
    why: 'WebKit may already have evicted the context under its cap of sixteen' },
  { suite: 'heroart', label: 'the build carries heart3d.js exactly as its mesh was baked from', when: { target: ['http'] }, ref: '#83',
    why: 'the file is read from disk, and a served build has none' },
  { suite: 'splash-heart', label: "the splash's place in the file, and what the file no longer holds", when: { target: ['http'] }, ref: '#40',
    why: 'the file is read from disk, and a served build has none' },
  { suite: 'pwa', label: "the shell's heap after boot", when: { engine: ['webkit', 'firefox'] }, ref: '#33',
    why: 'only Chromium has a heap profiler' },
  { suite: 'physio', label: null, when: { engine: ['webkit'] }, ref: '#293',
    why: 'headless WebKit can deliver too few frames, or too far apart, to time the clock or count draws over' },
  { suite: 'lab', label: null, when: { engine: ['webkit'], platform: ['win32'] }, ref: '#227',
    why: "Playwright's Windows WebKit has no Web Audio" },
  { suite: 'chat', label: 'the gesture stops at the thread instead of chaining to a locked parent', when: { engine: ['webkit'], platform: ['win32'] }, ref: '#227',
    why: "Playwright's Windows WebKit has no overscroll-behavior" },
  { suite: 'suitecache', label: null, when: { engine: ['firefox'] }, ref: '#265',
    why: 'Firefox reports no file:// request, so the cache is off for it' },
  { suite: 'suitecache', label: 'its audio is closed', when: { engine: ['webkit'], platform: ['win32'] }, ref: '#227',
    why: "Playwright's Windows WebKit has no Web Audio" },
  { suite: 'references', label: 'a realistic question finds the section that answers it', when: { notes: ['other'] }, ref: '#5',
    why: 'the questions are written for the shipped examples, and another folder was named by hand' },
  { suite: 'devtools-pure', label: 'a link out of the serving root is forbidden', when: { platform: ['win32'] }, ref: '#244',
    why: 'Windows makes a symbolic link only for an administrator or in Developer Mode' },
  { suite: 'devtools-pure', label: 'a file that cannot be read is not answered as a complete 200', when: { platform: ['win32', 'darwin'] }, ref: '#196',
    why: 'an unreadable file cannot always be made there' },
  { suite: 'importbank-pure', label: 'a link from outside to a file in the repository is refused', when: { platform: ['win32'] }, ref: '#301',
    why: 'Windows makes a symbolic link only for an administrator or in Developer Mode' },
];

/* The entry that lets this suite leave this claim unmeasured under these facts, or null. */
function allowance(suite, label, facts, list = ALLOWED) {
  return list.find(e => e.suite === suite && (e.label === null || e.label === label)
    && Object.entries(e.when).every(([fact, any]) => any.includes(facts[fact]))) || null;
}

/* suite: its registry name. ok: the suite's own ok(label, cond, detail). about: { target } as given on the command line, and
   any fact of the suite's own that an entry may name; list and log are for the checks on this file. */
function unmeasured(suite, ok, { target, list = ALLOWED, log = console.log, ...facts } = {}) {
  const all = { engine: engineName(), platform: process.platform, target: /^https?:\/\//.test(String(target || '')) ? 'http' : 'file', ...facts };
  let count = 0;
  return {
    mark(label, why) {
      const entry = allowance(suite, label, all, list);
      if (!entry) { ok(label, false, `UNMEASURED: ${why}; not a gap tests/_unmeasured.js allows here`); return; }
      count++;
      log(`  ----  ${label}  → not measurable here: ${why} (${entry.ref})`);
    },
    get count() { return count; },
    /* After "N failed", on its line: scripts/cause.js countsOf reads the number from there. */
    tail: () => (count ? `, ${count} not measurable on ${all.engine}` : ''),
  };
}

module.exports = { ALLOWED, allowance, unmeasured };
