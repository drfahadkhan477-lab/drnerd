#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const {replaceWhole} = require('./atomic.js');
const {launch} = require('../tests/_engine');
const {isSyntheticBuild} = require('./synthetic-export');
const {askFixture, claudeSite} = require('./apex-eval-case');
const fixtures = require('../tests/fixtures/apex-grounding/cases.json');

const geminiEndpoint = 'https://generativelanguage.googleapis.com/v1beta/models/';
const claudeEndpoint = 'https://api.anthropic.com/v1/messages';
const usage = 'node scripts/run-apex-eval.js [--claude] <synthetic-build.html> <case-id> <model-id> <max-requests:1-6> <new-review.json>';
const requestTimeoutMs = 60000;

class ProviderRequestError extends Error {
  constructor(message, details) {
    super(message);
    this.details = details;
  }
}

async function sendJson(provider, url, body, headers, request) {
  const signal = AbortSignal.timeout(requestTimeoutMs);
  let response;
  try {
    response = await request(url, {
      method: 'POST', redirect: 'error', signal,
      headers: {...headers, 'content-type': 'application/json'},
      body: JSON.stringify(body)
    });
    if (response.ok) return await response.json();
  } catch {
    if (signal.aborted) {
      throw new ProviderRequestError(provider + ' request timed out.', {kind: 'timeout', timeoutMs: requestTimeoutMs});
    }
    if (response) {
      throw new ProviderRequestError('Could not read the ' + provider + ' response.', {kind: 'response', status: response.status});
    }
    throw new ProviderRequestError('Could not connect to ' + provider + '.', {kind: 'network'});
  }

  const details = {kind: 'http', status: response.status};
  const retryAfter = response.headers.get('retry-after');
  if (retryAfter && /^\d{1,9}$/.test(retryAfter)) details.retryAfterSeconds = Number(retryAfter);
  // Keep error text returned by the provider or proxy out of saved reviews.
  await response.body?.cancel().catch(() => {});
  const error = new ProviderRequestError(provider + ' returned HTTP ' + response.status, details);
  error.retryAfter = retryAfter;
  throw error;
}

function sendGemini(model, body, key, request = fetch) {
  return sendJson('Gemini', geminiEndpoint + model + ':generateContent', body, {'x-goog-api-key': key}, request);
}

function claudeBody(model, {messages, system, tools, max_tokens}) {
  if (!Array.isArray(messages) || !Number.isSafeInteger(max_tokens) || max_tokens < 1 || max_tokens > 2000 ||
      (tools !== undefined && (!Array.isArray(tools) || tools.some(t => !t || t.type || !t.name || !t.input_schema)))) {
    throw new Error('Expected a valid Claude request with local tools and at most 2000 output tokens.');
  }
  return {model, messages, system, tools, max_tokens, stream: false};
}

async function sendClaude(model, body, key, request = fetch) {
  return sendJson('Claude', claudeEndpoint, claudeBody(model, body),
    {'x-api-key': key, 'anthropic-version': '2023-06-01'}, request);
}

function replayClaude(response) {
  // Replay the complete Messages blocks through the app's actual Claude reader.
  // Message usage and the native stop reason remain on the saved JSON response.
  if (response?.type !== 'message' || !Array.isArray(response.content))
    throw new Error('Claude did not return a Messages response.');
  const events = [];
  for (const [index, block] of response.content.entries()) {
    events.push({type: 'content_block_start', index, content_block: block},
      {type: 'content_block_stop', index});
  }
  events.push({type: 'message_delta', delta: {stop_reason: response.stop_reason}}, {type: 'message_stop'});
  return events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join('');
}

function finalReason(response, claude) {
  if (claude) {
    if (!response?.content?.some(block => block.type === 'text' && block.text?.trim()) ||
        response.content.some(block => block.type === 'tool_use')) return null;
    if (['end_turn', 'stop_sequence'].includes(response.stop_reason)) return 'STOP';
    if (['max_tokens', 'model_context_window_exceeded'].includes(response.stop_reason)) return 'MAX_TOKENS';
    return null;
  }
  const candidate = response?.candidates?.[0];
  if (!['STOP', 'MAX_TOKENS'].includes(candidate?.finishReason) ||
      candidate.content?.parts?.some(part => part.functionCall) ||
      !candidate.content?.parts?.some(part => part.text?.trim())) return null;
  return candidate.finishReason;
}

async function runCase(args, send, answerSource, provider = 'gemini') {
  const [build, caseId, model, limit, output] = args;
  const fixture = fixtures.cases.find(item => item.id === caseId);
  if (args.length !== 5 || !['gemini', 'claude'].includes(provider) || !fixture || !/^[a-zA-Z0-9._-]+$/.test(model) || !/^[1-6]$/.test(limit)) {
    throw new Error(usage);
  }
  if (!isSyntheticBuild(build)) throw new Error('A marked synthetic build is required.');
  const claude = provider === 'claude';
  const evalUrl = claude ? claudeSite + 'api/apex/claude/stream?model=evaluation-model' :
    geminiEndpoint + 'evaluation-model:streamGenerateContent?alt=sse';
  const entry = {id: caseId, question: fixture.question, notes: fixture.notes, answer: null,
    criteria: fixture.rubric.map(criterion => ({criterion, verdict: 'unmeasured', reason: null}))};
  const review = {fixtureVersion: fixtures.version, answerSource, provider, model, date: new Date().toISOString().slice(0, 10),
    cases: [entry], exchanges: [], status: 'unfinished'};
  // Reserve the new path before launching. Each replacement is private too.
  const mode = 0o600;
  const reviewJson = () => JSON.stringify({...review, exchanges: review.exchanges.filter(exchange =>
    Object.hasOwn(exchange, 'response') || Object.hasOwn(exchange, 'error'))}, null, 2) + '\n';
  fs.writeFileSync(output, reviewJson(), {flag: 'wx', mode});
  const checkpoint = () => replaceWhole(output, reviewJson(), {mode});
  let browser;
  let failure;
  let accepting = false;
  try {
    browser = await launch();
    const context = await browser.newContext({serviceWorkers: 'block'});
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (claude && url.href === claudeSite && request.method() === 'GET' && request.isNavigationRequest()) {
        return route.fulfill({path: build, contentType: 'text/html'});
      }
      if (!claude && url.protocol === 'file:') return route.continue();
      if (!accepting || request.method() !== 'POST' || url.href !== evalUrl) return route.abort();
      try {
        if (review.exchanges.length >= Number(limit)) throw new Error('Request limit reached.');
        const body = request.postDataJSON();
        const exchange = {request: claude ? claudeBody(model, body) : body};
        review.exchanges.push(exchange);
        const started = performance.now();
        let response;
        try {
          response = await send(model, exchange.request);
          exchange.response = response;
        } catch (error) {
          exchange.error = error instanceof ProviderRequestError ? error.details : {kind: 'request'};
          exchange.error.elapsedMs = Math.round(performance.now() - started);
          throw error;
        } finally {
          // Save before the browser can start a retry or a tool follow-up.
          if (accepting) checkpoint();
        }
        failure = null;
        await route.fulfill({status: 200, contentType: 'text/event-stream',
          body: claude ? replayClaude(response) : 'data: ' + JSON.stringify(response) + '\n\n'});
      } catch (error) {
        failure = error;
        if (!claude && error instanceof ProviderRequestError && error.details.status === 503 &&
            error.details.kind === 'http' && review.exchanges.length < Number(limit)) {
          // Let the app apply its usual backoff. Every retry enters this route and consumes a slot.
          const headers = {};
          if (error.retryAfter !== null) {
            headers['retry-after'] = error.retryAfter;
            headers['access-control-expose-headers'] = 'Retry-After';
          }
          await route.fulfill({status: 503, headers, body: 'Gemini service unavailable.'});
          return;
        }
        await route.fulfill({status: 400, body: 'Evaluation request stopped.'});
      }
    });
    const page = await context.newPage();
    accepting = true;
    await askFixture(page, build, fixture, Number(limit) * (requestTimeoutMs + 5000) + 30000, provider);
    accepting = false;
    if (failure) throw failure;
    const reason = finalReason(review.exchanges.at(-1)?.response, claude);
    const last = await page.evaluate(() => CHATS._general?.at(-1));
    if (!reason || last?.role !== 'assistant' || last.err || !last.content?.trim()) {
      throw new Error('Provider returned no final answer. See the exchanges in the review.');
    }
    entry.answer = last.content;
    entry.finishReason = reason;
    review.status = 'answered';
  } catch (error) {
    review.status = 'failed';
    throw error;
  } finally {
    accepting = false;
    try {
      checkpoint();
    } finally {
      await browser?.close();
    }
  }
}

async function main(args) {
  const claude = args[0] === '--claude';
  const input = claude ? args.slice(1) : args;
  if (input[0] === '--help') return console.log(usage);
  const envName = claude ? 'ANTHROPIC_API_KEY' : 'GEMINI_API_KEY';
  const key = process.env[envName];
  if (!key) throw new Error('Set ' + envName + ' for an approved run.');
  const send = claude ? sendClaude : sendGemini;
  await runCase(input, (model, body) => send(model, body, key), 'live', claude ? 'claude' : 'gemini');
}

if (require.main === module) main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
module.exports = {runCase, sendGemini, sendClaude};
