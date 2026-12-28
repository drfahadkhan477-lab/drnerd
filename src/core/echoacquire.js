/* ═════════════════════════════════════════════
   echoacquire.js — how quickly and how cleanly a view was reached in Echo Studio's Simulator.

     begin(goal)                     a new attempt at a view: nothing is timed until the probe moves
     step(run, pose, held, now)      the probe at pose, whether the view is held there, and the time in ms, each time the
                                     machine draws; run.done is set once the view has been held still for STILL ms
     help(run)                       the probe was carried there: the attempt is not scored
     gap(a, b)                       how far apart two poses are, in centimetres on the skin and TURN degrees of any angle
     say(run)                        what a finished attempt comes to, in words, or ''

     run.done   { ms, way, short, times, score }: from the first movement to the moment the view was held; how far the probe
                went, and how far it had to; the one over the other; and the score. { on: true } where the probe was on the
                view before it was moved, and { helped: true } where it was carried: neither has a score

   THE SCORE, of 100, is half for time and half for the way taken. Time is full marks up to PAR seconds and one second more for
   each unit of the shortest way, and falls as par over the time taken; the way is the shortest over the one taken. These two
   rules are this app's own, written to tell one attempt from the next. They are not a clinical measure of anyone's scanning,
   and the screen says so beside the seconds and the distance they come from.

   Pure: no DOM and no clock of its own. ES2015; Safari 13.4 is the floor (README). tests/verify-echovolume-pure.js holds it.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const TURN = 15, STILL = 500, PAR = 5;
const wrap = a => (((a + 180) % 360) + 360) % 360 - 180;
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) + (Math.abs(wrap(a.rotate - b.rotate)) + Math.abs(a.tilt - b.tilt) + Math.abs(a.rock - b.rock)) / TURN;
const at = p => ({ x: p.x, y: p.y, rotate: p.rotate, tilt: p.tilt, rock: p.rock });

function begin(goal) { return { goal, from: null, last: null, t0: 0, way: 0, since: 0, helped: false, done: null }; }
function help(run) { if (run && !run.done) run.helped = true; return run; }
function step(run, pose, held, now) {
  if (!run || run.done) return run;
  if (!run.from) { run.from = run.last = at(pose); if (held) run.done = { on: true }; return run; }
  const moved = gap(run.last, pose);
  if (moved > 1e-6) { if (!run.t0) run.t0 = now; run.way += moved; run.last = at(pose); run.since = held ? now : 0; return run; }
  if (!held) { run.since = 0; return run; }
  if (!run.since) run.since = now;
  if (now - run.since < STILL) return run;
  if (run.helped) { run.done = { helped: true }; return run; }
  const ms = Math.max(1, run.since - run.t0), short = gap(run.from, run.last), quick = Math.min(1, (PAR + short) * 1000 / ms), clean = Math.min(1, short / run.way);
  run.done = { ms, way: run.way, short, times: run.way / short, score: Math.round(50 * quick + 50 * clean) };
  return run;
}
function say(run) {
  const d = run && run.done; if (!d) return '';
  if (d.on) return 'You are on it already. Choose another view to be timed.';
  if (d.helped) return 'Shown to you, so not scored.';
  return 'Reached in ' + Math.max(1, Math.round(d.ms / 1000)) + ' s, by ' + (d.times < 1.05 ? 'the shortest way' : d.times.toFixed(1) + ' times the shortest way') + ': ' + d.score + ' of 100.';
}

root.EchoAcquire = { begin, step, help, gap, say, TURN, STILL, PAR };
})(typeof window !== 'undefined' ? window : module.exports);
