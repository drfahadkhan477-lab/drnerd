#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const {isDeepStrictEqual} = require('node:util');
const fixtures = require('../tests/fixtures/apex-grounding/cases.json');
const {inspect} = require('../src/core/groundaudit.js');

function requireValid(condition, message) {
  if (!condition) throw new Error(message);
}

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function reviewTemplate(capture) {
  requireValid(capture?.version === 1 && capture.mode === 'offline-request-capture' &&
    capture.liveModelCalled === false && Array.isArray(capture.cases),
    'Expected a report from prepare-apex-eval.js.');
  const expected = capture.caseId === undefined ? fixtures.cases :
    fixtures.cases.filter(fixture => fixture.id === capture.caseId);
  const entries = new Map(capture.cases.map(entry => [entry?.id, entry]));
  requireValid(expected.length > 0 && capture.cases.length === expected.length && entries.size === expected.length,
    'Capture must contain each selected fixture exactly once.');
  const cases = expected.map(({id, question, notes, rubric}) => {
    const entry = entries.get(id);
    requireValid(entry?.question === question && isDeepStrictEqual(entry.notes, notes) &&
      isDeepStrictEqual(entry.rubric, rubric), `${id}: capture differs from the current fixture.`);
    return {id, question, notes, answer: null, criteria: rubric.map(criterion =>
      ({criterion, verdict: 'unmeasured', reason: null}))};
  });
  return {fixtureVersion: fixtures.version, answerSource: null, model: null, date: null, cases};
}

function scoreReview(review) {
  requireValid(review && review.fixtureVersion === fixtures.version && Array.isArray(review.cases),
    'Expected the current fixtureVersion and a cases array.');
  requireValid(['synthetic', 'live'].includes(review.answerSource) &&
    hasText(review.model) && validDate(review.date),
    'Provide answerSource (synthetic or live), model, and a valid YYYY-MM-DD date.');
  const {provider} = review;
  requireValid(provider === undefined || ['gemini', 'claude'].includes(provider),
    'If supplied, provider must be gemini or claude.');

  const fixtureById = new Map(fixtures.cases.map(fixture => [fixture.id, fixture]));
  const saved = new Map();
  for (const entry of review.cases) {
    const fixture = fixtureById.get(entry?.id);
    requireValid(fixture, 'Unknown case ID in review.');
    requireValid(entry.question === undefined || entry.question === fixture.question,
      `${entry.id}: saved question differs from the current fixture.`);
    requireValid(entry.notes === undefined || isDeepStrictEqual(entry.notes, fixture.notes),
      `${entry.id}: saved notes differ from the current fixture.`);
    requireValid(!saved.has(entry.id), `Duplicate case: ${entry.id}`);
    requireValid((entry.answer === null || hasText(entry.answer)) && Array.isArray(entry.criteria),
      `${entry.id}: provide an answer or null, and a criteria array.`);
    // Older captures have no source record. A record is descriptive only,
    // independent of the reviewer's decisions on individual claims.
    if (entry.sources !== undefined) {
      const seen = new Set();
      requireValid(hasText(entry.answer) && Array.isArray(entry.sources) && entry.sources.every(source => {
        const note = fixture.notes.find(n => n.id === source?.id);
        if (!note || seen.has(note.id) || typeof source.clipped !== 'boolean') return false;
        seen.add(note.id);
        return isDeepStrictEqual(source, {kind:'r', id:note.id, label:note.title, clipped:source.clipped});
      }), `${entry.id}: invalid answer sources.`);
    }
    if (entry.finishReason != null) {
      requireValid(['STOP', 'MAX_TOKENS'].includes(entry.finishReason),
        `${entry.id}: finishReason must be STOP, MAX_TOKENS, or null.`);
      requireValid(hasText(entry.answer), `${entry.id}: finishReason needs a saved answer.`);
    }
    saved.set(entry.id, entry);
  }

  const cases = fixtures.cases.map(({id, question, notes, rubric}) => {
    const entry = saved.get(id);
    const decisions = new Map();
    for (const decision of entry?.criteria ?? []) {
      const criterion = decision?.criterion;
      requireValid(rubric.includes(criterion), `${id}: criterion must match the fixture rubric verbatim.`);
      requireValid(!decisions.has(criterion), `${id}: duplicate criterion.`);
      if (decision.verdict === 'unmeasured') {
        requireValid(decision.reason === null, `${id}: finish the verdict or clear its reason.`);
      } else {
        requireValid(hasText(entry.answer), `${id}: a reviewed criterion needs an answer.`);
        requireValid(['supported', 'unsupported'].includes(decision.verdict) && hasText(decision.reason),
          `${id}: each reviewed criterion needs a supported or unsupported verdict and a reason.`);
      }
      decisions.set(criterion, {criterion, verdict: decision.verdict, reason: decision.reason});
    }
    const criteria = rubric.map(criterion => decisions.get(criterion) ??
      {criterion, verdict: 'unmeasured', reason: null});
    let verdict = 'unmeasured';
    if (criteria.some(decision => decision.verdict === 'unsupported')) verdict = 'fail';
    else if (criteria.every(decision => decision.verdict === 'supported')) verdict = 'pass';
    const groundAudit = hasText(entry?.answer) ? inspect(entry.answer, notes.map(note => note.body)) : null;
    return {id, question, groundAudit, ...(entry?.notes === undefined ? {} : {notes: entry.notes}),
      ...(entry?.sources === undefined ? {} : {sources: entry.sources}),
      answer: entry?.answer ?? null, finishReason: entry?.finishReason ?? null, criteria, verdict};
  });

  const totals = {pass: 0, fail: 0, unmeasured: 0};
  // By topic too: a total can hide that every answer about a dose failed.
  const byTopic = {};
  for (const {id, verdict} of cases) {
    totals[verdict]++;
    const topic = byTopic[fixtures.topics[id]] ??= {pass: 0, fail: 0, unmeasured: 0};
    topic[verdict]++;
  }
  return {
    fixtureVersion: fixtures.version,
    answerSource: review.answerSource,
    ...(provider === undefined ? {} : {provider}),
    model: review.model,
    date: review.date,
    totals,
    byTopic,
    cases
  };
}

function main(args) {
  if (args.length === 1 && args[0] === '--help') {
    console.log('Usage: node scripts/score-apex-eval.js [--template] <input.json> <new-output.json>');
    return;
  }
  const template = args[0] === '--template';
  const paths = template ? args.slice(1) : args;
  requireValid(paths.length === 2, 'Provide input and new output paths. See --help.');
  const [input, output] = paths;
  const data = JSON.parse(fs.readFileSync(input, 'utf8'));
  const result = template ? reviewTemplate(data) : scoreReview(data);
  fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n', {flag: 'wx'});
  if (template) return;
  const {pass, fail, unmeasured} = result.totals;
  console.log(`Apex cases: ${pass} passed, ${fail} failed, ${unmeasured} unmeasured.`);
  const failed = Object.keys(result.byTopic).filter(topic => result.byTopic[topic].fail);
  if (failed.length) console.log('Failed on: ' + failed.join(', ') + '.');
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
