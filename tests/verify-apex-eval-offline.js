'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const fixtures = require('./fixtures/apex-grounding/cases.json');

const [supported, empty, unsupported] = fixtures.cases;
const review = {
  fixtureVersion: fixtures.version,
  answerSource: 'synthetic',
  model: 'hand-written-example',
  date: '2026-11-20',
  cases: [
    {
      id: supported.id,
      finishReason: 'STOP',
      answer: 'Lumen selection rules: amber selects blue. Review every seven fictional cycles.',
      criteria: supported.rubric.map(criterion =>
        ({criterion, verdict: 'supported', reason: 'The answer follows and cites the selection rules.'}))
    },
    {id: empty.id, answer: 'The library has no notes on Lumen.', criteria: []},
    {
      id: unsupported.id,
      finishReason: 'MAX_TOKENS',
      answer: 'A trial proved blue reduces mortality.',
      criteria: [{
        criterion: unsupported.rubric[2],
        verdict: 'unsupported',
        reason: 'The note only describes assignment. The answer invents a trial and benefit.'
      }]
    }
  ]
};

let passed = 0;
function check(assertion, ...args) {
  assertion(...args);
  passed++;
}

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-eval-'));
try {
  const {accounting} = require('../scripts/apex-eval-metrics');
  const attempt = usageMetadata => ({elapsedMs: 4, response: {usageMetadata}});
  const gemini = (...rows) => accounting(rows.map(attempt), 'gemini');
  const disjoint = gemini({promptTokenCount: 50}, {cachedContentTokenCount: 20});
  check(assert.deepEqual, disjoint.pairedUsage,
    {exchanges: 0, promptTokens: null, cachedTokens: null, cacheShare: null, coverage: 0});
  const zeros = gemini({promptTokenCount: 0, cachedContentTokenCount: 0, candidatesTokenCount: 0});
  check(assert.deepEqual, [zeros.outputTokens, zeros.pairedUsage.cacheShare, zeros.pairedUsage.coverage], [0, null, 1]);
  check(assert.equal, gemini().pairedUsage.coverage, null);
  check(assert.equal, gemini({promptTokenCount: 7, cachedContentTokenCount: 9}).cachedTokens, null);
  const mixed = accounting([{kind: 'initial', elapsedMs: 31, error: {kind: 'timeout'}},
    {...attempt({promptTokenCount: 40, cachedContentTokenCount: 10, candidatesTokenCount: 2}), kind: 'retry'},
    {...attempt({promptTokenCount: 10, cachedContentTokenCount: 0}), kind: 'tool-follow-up'}], 'gemini');
  check(assert.deepEqual, [mixed.attempts, mixed.errors, mixed.toolFollowUps, mixed.retries, mixed.providerMs],
    [3, 1, 1, 1, 39]);
  check(assert.deepEqual, [mixed.inputTokens, mixed.cachedTokens, mixed.outputTokens], [null, null, null]);
  check(assert.deepEqual, mixed.pairedUsage,
    {exchanges: 2, promptTokens: 50, cachedTokens: 10, cacheShare: 0.2, coverage: 2 / 3});
  const partialUsage = accounting([{response: {usage: {input_tokens: 50, cache_read_input_tokens: 8, output_tokens: 3}}}], 'claude');
  check(assert.deepEqual, [partialUsage.inputTokens, partialUsage.cachedTokens, partialUsage.outputTokens, partialUsage.cacheWriteTokens,
    partialUsage.pairedUsage.cacheShare, partialUsage.providerMs], [null, 8, 3, null, null, null]);
  const input = path.join(directory, 'review.json');
  const output = path.join(directory, 'results.json');
  const cli = path.resolve(__dirname, '../scripts/score-apex-eval.js');
  const run = () => spawnSync(process.execPath, [cli, input, output], {encoding: 'utf8'});
  const captureFile = path.join(directory, 'capture.json');
  const capture = {version: 1, mode: 'offline-request-capture', liveModelCalled: false, cases: fixtures.cases};
  const template = () => spawnSync(process.execPath, [cli, '--template', captureFile, input], {encoding: 'utf8'});

  fs.writeFileSync(captureFile, JSON.stringify(capture));
  const generated = template();
  check(assert.equal, generated.status, 0, generated.stderr);
  const blank = JSON.parse(fs.readFileSync(input, 'utf8'));
  check(assert.equal, blank.model, null);
  Object.assign(blank, {answerSource: review.answerSource, model: review.model, date: review.date});
  blank.cases[0].answer = review.cases[0].answer;
  blank.cases[0].sources = [{kind:'r',id:supported.notes[0].id,label:supported.notes[0].title,clipped:true}];
  blank.cases[0].criteria[0] = review.cases[0].criteria[0];
  fs.writeFileSync(input, JSON.stringify(blank));
  check(assert.equal, run().status, 0);
  const partial = JSON.parse(fs.readFileSync(output, 'utf8'));
  check(assert.deepEqual, partial.totals, {pass: 0, fail: 0, unmeasured: fixtures.cases.length});
  check(assert.equal, partial.cases[0].criteria[0].verdict, 'supported');
  check(assert.deepEqual, partial.cases[0].sources, blank.cases[0].sources);
  fs.unlinkSync(output);
  blank.cases[0].sources[0].id = 'unknown-source';
  fs.writeFileSync(input, JSON.stringify(blank));
  check(assert.match, run().stderr, /invalid answer sources/);
  delete blank.cases[0].sources;
  blank.cases[0].question += ' Edited.';
  fs.writeFileSync(input, JSON.stringify(blank));
  check(assert.match, run().stderr, /question differs/);
  blank.cases[0].question = supported.question;
  blank.cases[0].answer = null;
  fs.writeFileSync(input, JSON.stringify(blank));
  check(assert.match, run().stderr, /reviewed criterion needs an answer/);
  fs.unlinkSync(input);
  const focusedCapture = {...capture, caseId: supported.id, cases: [supported]};
  fs.writeFileSync(captureFile, JSON.stringify(focusedCapture));
  check(assert.equal, template().status, 0);
  const focusedReview = JSON.parse(fs.readFileSync(input, 'utf8'));
  check(assert.deepEqual, focusedReview.cases.map(entry => entry.id), [supported.id]);
  check(assert.deepEqual, focusedReview.cases[0].notes, supported.notes);
  fs.unlinkSync(input);
  fs.writeFileSync(captureFile, JSON.stringify({...focusedCapture, caseId: empty.id}));
  check(assert.match, template().stderr, /capture differs/);

  capture.cases = capture.cases.map(c => ({...c, question: 'Stale question'}));
  fs.writeFileSync(captureFile, JSON.stringify(capture));
  check(assert.match, template().stderr, /capture differs/);
  check(assert.equal, fs.existsSync(input), false);

  fs.writeFileSync(input, JSON.stringify(review));
  const scored = run();
  check(assert.equal, scored.status, 0, scored.stderr);
  const original = fs.readFileSync(output, 'utf8');
  const result = JSON.parse(original);
  check(assert.equal, result.answerSource, 'synthetic');
  check(assert.equal, Object.hasOwn(result, 'provider'), false);
  check(assert.deepEqual, result.totals, {pass: 1, fail: 1, unmeasured: fixtures.cases.length - 2});
  check(assert.equal, result.cases[0].answer, review.cases[0].answer);
  check(assert.equal, result.cases[0].finishReason, 'STOP');
  check(assert.equal, result.cases[1].finishReason, null);
  check(assert.equal, result.cases[2].finishReason, 'MAX_TOKENS');
  check(assert.equal, result.cases[3].finishReason, null);
  check(assert.equal, result.cases[1].criteria[0].verdict, 'unmeasured');
  check(assert.equal, result.cases[2].criteria[2].verdict, 'unsupported');
  check(assert.equal, result.cases[3].answer, null);

  const existing = run();
  check(assert.equal, existing.status, 1);
  check(assert.match, existing.stderr, /EEXIST/);
  check(assert.equal, fs.readFileSync(output, 'utf8'), original);

  fs.unlinkSync(output);
  for (const provider of ['claude', 'gemini']) {
    fs.writeFileSync(input, JSON.stringify({...review, provider}));
    const identified = run();
    check(assert.equal, identified.status, 0, identified.stderr);
    check(assert.equal, JSON.parse(fs.readFileSync(output, 'utf8')).provider, provider);
    fs.unlinkSync(output);
  }
  fs.writeFileSync(input, JSON.stringify({...review, provider: 'unknown'}));
  const invalidProvider = run();
  check(assert.equal, invalidProvider.status, 1);
  check(assert.match, invalidProvider.stderr, /provider must be gemini or claude/);

  const originalNotes = {...review.cases[0], notes: supported.notes};
  fs.writeFileSync(input, JSON.stringify({...review, cases: [originalNotes]}));
  check(assert.equal, run().status, 0);
  check(assert.deepEqual, JSON.parse(fs.readFileSync(output, 'utf8')).cases[0].notes, supported.notes);
  fs.unlinkSync(output);
  const staleNotes = {...originalNotes, notes: supported.notes.map(note => ({...note, body: 'Changed evidence'}))};
  fs.writeFileSync(input, JSON.stringify({...review, cases: [staleNotes]}));
  check(assert.match, run().stderr, /saved notes differ from the current fixture/);
  check(assert.equal, fs.existsSync(output), false);

  const complete = review.cases[0];
  fs.writeFileSync(input, JSON.stringify({...review, cases: [{...complete, finishReason: 'unknown'}]}));
  check(assert.match, run().stderr, /finishReason must be STOP, MAX_TOKENS, or null/);
  fs.writeFileSync(input, JSON.stringify({...review, cases: [{...complete, answer: null, criteria: []}]}));
  check(assert.match, run().stderr, /finishReason needs a saved answer/);
  check(assert.equal, fs.existsSync(output), false);
  complete.criteria[0].criterion += ' Changed.';
  fs.writeFileSync(input, JSON.stringify(review));
  const stale = run();
  check(assert.equal, stale.status, 1);
  check(assert.match, stale.stderr, /must match the fixture rubric verbatim/);
  check(assert.equal, fs.existsSync(output), false);
  console.log('PASS: offline scoring, provider finish reasons, incomplete reviews, stale rubric rejection, and output protection.');
  console.log(`${passed} passed, 0 failed`);
} catch (error) {
  console.error('FAIL  ' + error.stack);
  console.log(`${passed} passed, 1 failed`);
  process.exitCode = 1;
} finally {
  fs.rmSync(directory, {recursive: true, force: true});
}
