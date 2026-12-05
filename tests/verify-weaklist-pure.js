#!/usr/bin/env node
/*
 * A miss comes back in its deck, stays on the missed list until it is right on two days, and has its reason
 * suggested where the answer says it — src/core/weaklist.js.
 *
 *   node tests/verify-weaklist-pure.js
 *
 * Pure Node, over invented ids and rows. Every expected value is worked out here from the rules.
 *
 * What is measured, rather than assumed:
 *   - a practice deck retries a miss, and a review, a mock block and a mock's review never do;
 *   - a retry is known from the deck alone (the id dealt earlier), so it survives a resume;
 *   - a miss is dealt again once: not a right answer, not a retry, not one already dealt again further on, and not
 *     the deck's last question;
 *   - the missed list keeps a question after one right answer, the same day again keeps it, a later day graduates it,
 *     a miss in between wipes the noted day, and a right answer to a question never missed notes nothing;
 *   - what a load keeps of the noted days: real days, for questions still missed;
 *   - a suggestion is written only to the newest row, only where the reader chose nothing, and is marked as one;
 *     the reader's choice, or a reason from before suggestions, is never replaced;
 *   - the page's slot for this file is in the page once.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { blankComments } = require('./_source.js');
const W = require('../src/core/weaklist.js').WeakList;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);
const deck = ids => ids.map(id => ({ id }));

head('which decks retry');
{
  ok('a chapter, missed, flagged, Certain-and-wrong or picked deck retries a miss', ['all', 'missed', 'flagged', 'certain', 'pick'].every(W.retries));
  ok('a review, a mock block and a mock\'s review never do, nor a deck with no mode', ['due', 'exam', 'mockreview', undefined, null].every(m => !W.retries(m)));
}

head('a retry is known from the deck');
{
  const d = deck(['a', 'b', 'c', 'a']);
  ok('the second dealing of an id is a retry', W.isRetry(d, 3));
  ok('its first dealing, and every other question, is not', [0, 1, 2].every(i => !W.isRetry(d, i)));
  ok('a place outside the deck is no retry', !W.isRetry(d, 9) && !W.isRetry([], 0) && !W.isRetry(null, 0));
}

head('a miss is dealt again once');
{
  const d = deck(['a', 'b', 'c']);
  ok('a first-showing miss in a practice deck', W.shouldRetry(d, 1, 'all', false));
  ok('not a right answer', !W.shouldRetry(d, 1, 'all', true));
  ok('not in a review, a mock block or its review', ['due', 'exam', 'mockreview'].every(m => !W.shouldRetry(d, 1, m, false)));
  const again = deck(['a', 'b', 'c', 'b']);
  ok('not when it is already dealt again further on (Back to it, and missed)', !W.shouldRetry(again, 1, 'all', false));
  ok('not the retry itself, missed again', !W.shouldRetry(again, 3, 'all', false));
  ok('not a place outside the deck', !W.shouldRetry(d, 7, 'all', false));
  ok('not the last question: it would follow itself, its answer still on screen', !W.shouldRetry(d, 2, 'all', false) && !W.shouldRetry(deck(['a']), 0, 'all', false));
  ok('but a miss with a retry after it is dealt again after that', W.shouldRetry(deck(['a', 'b', 'c', 'a']), 2, 'all', false));
}

head('the missed list keeps a question until it is right on two days');
{
  const missed = new Set(), right = {};
  ok('a miss puts it on the list', W.credit(missed, right, 'q', false, '2026-12-01') === 'missed' && missed.has('q'));
  ok('the first right answer keeps it there and notes the day',
    W.credit(missed, right, 'q', true, '2026-12-01') === 'held' && missed.has('q') && right.q === '2026-12-01', J(right));
  ok('a second right answer the same day still keeps it', W.credit(missed, right, 'q', true, '2026-12-01') === 'held' && missed.has('q'));
  ok('a right answer on a later day graduates it, and the note goes',
    W.credit(missed, right, 'q', true, '2026-12-03') === 'graduated' && !missed.has('q') && !('q' in right), J(right));

  const m2 = new Set(), r2 = {};
  W.credit(m2, r2, 'q', false, '2026-12-01'); W.credit(m2, r2, 'q', true, '2026-12-01');
  ok('a miss between wipes the noted day', W.credit(m2, r2, 'q', false, '2026-12-02') === 'missed' && !('q' in r2) && m2.has('q'));
  ok('so the next right answer starts the count again', W.credit(m2, r2, 'q', true, '2026-12-02') === 'held' && r2.q === '2026-12-02');

  const m3 = new Set(), r3 = { q: '2026-12-05' };
  m3.add('q');
  ok('a day before the noted one (the clock moved back) notes that day and graduates nothing',
    W.credit(m3, r3, 'q', true, '2026-12-04') === 'held' && m3.has('q') && r3.q === '2026-12-04', J(r3));

  const m4 = new Set(), r4 = { q: '2026-12-01' };
  ok('a right answer to a question not on the list notes nothing, and drops a stale note',
    W.credit(m4, r4, 'q', true, '2026-12-02') === 'clear' && !m4.has('q') && !('q' in r4));
}

head('what a load keeps of the noted days');
{
  const right = { a: '2026-12-01', b: '2026-12-01', c: 'yesterday', d: 7, e: '2026-13-01x' };
  const kept = W.cleanRight(right, new Set(['a', 'c', 'd', 'e']));
  ok('real days, for questions still missed', J(kept) === J({ a: '2026-12-01' }), J(kept));
  ok('from a list as well as a set', J(W.cleanRight({ a: '2026-12-01' }, ['a'])) === J({ a: '2026-12-01' }));
  ok('and nothing from what is not a record', [null, undefined, [], 'x'].every(v => J(W.cleanRight(v, ['a'])) === '{}'));
  ok('leaving what it was given alone', 'b' in right && right.c === 'yesterday');
}

head('a reason suggested from the answer');
{
  ok('missed again on its retry: did not know it', W.suggestReason({ retryMissed: true, cf: 3 }) === 'gap');
  ok('marked Guess before answering: guessed', W.suggestReason({ cf: 0 }) === 'guess');
  ok('anything else: nothing', [{ cf: 1 }, { cf: 2 }, { cf: 3 }, { cf: null }, {}, undefined].every(o => W.suggestReason(o) === null));
}

head('where a suggestion is written');
{
  const log = [{ q: 'q', why: null }, { q: 'r', why: null }, { q: 'q', why: null }];
  ok('to the newest row of the question, marked as a suggestion',
    W.suggest(log, 'q', 'guess') === true && log[2].why === 'guess' && log[2].wa === 1 && log[0].why === null, J(log));
  ok('a newer suggestion replaces an older one', W.suggest(log, 'q', 'gap') === true && log[2].why === 'gap' && log[2].wa === 1);
  ok('the same one again changes nothing', W.suggest(log, 'q', 'gap') === false);
  W.choose(log[2], 'misread');
  ok('the reader\'s choice is theirs', log[2].why === 'misread' && log[2].wa === 0);
  ok('and no suggestion replaces it', W.suggest(log, 'q', 'gap') === false && log[2].why === 'misread');
  W.choose(log[2], null);
  ok('nor a reason the reader cleared', W.suggest(log, 'q', 'gap') === false && log[2].why === null && log[2].wa === 0);
  const old = [{ q: 'q', why: 'slip' }];
  ok('a reason written before suggestions existed is the reader\'s', W.suggest(old, 'q', 'gap') === false && old[0].why === 'slip' && !('wa' in old[0]));
  ok('no row, no reason or no log: nothing', W.suggest([{ q: 'x' }], 'q', 'gap') === false && W.suggest(log, 'r', null) === false && W.suggest(null, 'q', 'gap') === false);
}

head('the page');
{
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const slots = page.split('@@SLOT[src:src/core/weaklist.js]@@').length - 1;
  ok('the page carries this file once', slots === 1, String(slots));
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
