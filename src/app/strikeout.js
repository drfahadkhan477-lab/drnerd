/* ═════════════════════════════════════════════
   strikeout.js — an option ruled out before answering (design review, December 2026: exam technique is elimination).

   Hold an option, or press Shift with its letter, and it is struck through; the same again puts it back. It is
   shared by the quiz and the mock block, and is scratch work: it scores nothing and is never stored.

     has(S, i)             whether option i of the question on screen is ruled out
     hint(S)               whether to say how: on a session's first question, until it has been done once
     out(S, i)             the words that say so to a screen reader, as markup ('' when it is not)
     toggle(doc, S, i, env)    rules it out or puts it back, in place, and says which in the live region (#srLive)
     key(doc, S, ev, i, env)   true when the key was this module's: Shift with a letter, or the letter of an option ruled out,
                               or a letter held down, which does nothing more
     install(doc, env)     the hold, and the tap after it, one set of listeners on doc

   WHAT IT KEEPS TO:

     1. The marks are kept against the session itself, S.answers in the quiz and S.mock in a block, by the question's place
        in it. A new session has none, nothing is written to the device, and a question dealt again starts clean. They are
        gone when the app is closed, a block resumed after that included.
     2. A tap on an option ruled out only puts it back. In the quiz a tap is the answer and is final, so it must not be
        given to something already eliminated.
     3. The answer chosen in a block cannot be ruled out while it is the answer; the toast says how.
     4. A hold is a finger or a button kept still for HOLD_MS. One that moves is a scroll or a slip. The click that a
        release then sends is dropped, or the hold would answer.
     5. Once answered the marks stay to be read and cannot be changed (the options are disabled).

   env is { S(), toast(m) }. */
(function (root) {
'use strict';
const HOLD_MS = 450, STILL = 10;
let marks = new WeakMap(), used = false;

const mock = S => S.screen === 'mock';
const at = S => (mock(S) ? S.mock && S.mock.i : S.qIdx);
function row(S, make) {
  const of = mock(S) ? S.mock : S.answers;
  if (!of) return null;
  let all = marks.get(of);
  if (!all) { if (!make) return null; marks.set(of, all = {}); }
  return all[at(S)] || (make ? (all[at(S)] = {}) : null);
}
function has(S, i) { const r = row(S); return !!(r && r[i]); }
const out = (S, i) => (has(S, i) ? '<span class="sr-only opt-out">Ruled out: </span>' : '');
/* Said on the first question of a session, until it has been done once. */
const hint = S => !used && at(S) === 0;

const optOf = t => { const b = t && t.closest && t.closest('.opts .opt'); return b && !b.disabled ? b : null; };
const indexOf = b => Number(b.dataset.idx !== undefined ? b.dataset.idx : b.dataset.mi);
const find = (doc, i) => doc.querySelector('.opts .opt[data-idx="' + i + '"], .opts .opt[data-mi="' + i + '"]');

function toggle(doc, S, i, env) {
  const b = find(doc, i);
  if (!b || b.disabled) return;
  const r = row(S, true), on = !r[i];
  if (on && mock(S) && S.mock.sel[S.mock.i] === i) { env.toast('That is your answer. Tap it to clear it, then rule it out.'); return; }
  if (on) r[i] = true; else delete r[i];
  used = true;
  b.classList.toggle('struck', on);
  const letter = b.querySelector('.opt-letter'), said = b.querySelector('.opt-out');
  if (said) said.remove();
  if (on && letter) letter.insertAdjacentHTML('afterend', out(S, i));
  const live = doc.getElementById('srLive');
  if (live) live.textContent = 'Option ' + (letter ? letter.textContent.trim() : i + 1) + (on ? ' ruled out' : ' put back');
}

function key(doc, S, ev, i, env) {
  if (ev.repeat) return true;                            // held on after putting one back, it would answer with it
  if (!ev.shiftKey && !has(S, i)) return false;
  toggle(doc, S, i, env);
  return true;
}

function install(doc, env) {
  let timer = 0, x = 0, y = 0, dropUntil = 0;
  const live = () => { const S = env.S(); return (S.screen === 'quiz' && !S.answered) || S.screen === 'mock'; };
  const stop = () => { clearTimeout(timer); timer = 0; };
  doc.addEventListener('pointerdown', ev => {
    stop(); dropUntil = 0;
    const b = optOf(ev.target);
    if (!b || !ev.isPrimary || ev.button || !live()) return;
    x = ev.clientX; y = ev.clientY;
    timer = setTimeout(() => {
      timer = 0;
      if (!b.isConnected || !live()) return;
      dropUntil = Infinity;                              // until the release says when
      toggle(doc, env.S(), indexOf(b), env);
    }, HOLD_MS);
  }, true);
  doc.addEventListener('pointermove', ev => { if (timer && Math.hypot(ev.clientX - x, ev.clientY - y) > STILL) stop(); }, true);
  const release = () => { stop(); if (dropUntil === Infinity) dropUntil = Date.now() + 500; };
  doc.addEventListener('pointerup', release, true);
  doc.addEventListener('pointercancel', release, true);
  /* The menu a long press opens on Android would come over the option just ruled out. */
  doc.addEventListener('contextmenu', ev => { if (dropUntil && optOf(ev.target)) ev.preventDefault(); }, true);
  doc.addEventListener('click', ev => {
    const b = optOf(ev.target);
    if (!b || !live()) return;
    const held = Date.now() < dropUntil, S = env.S();
    dropUntil = 0;
    if (!held && !has(S, indexOf(b))) return;
    ev.preventDefault(); ev.stopPropagation();
    if (!held) toggle(doc, S, indexOf(b), env);
  }, true);
}

root.StrikeOut = { HOLD_MS, has, out, hint, toggle, key, install };
})(typeof window !== 'undefined' ? window : this);
