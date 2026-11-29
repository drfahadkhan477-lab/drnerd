#!/usr/bin/env node
'use strict';

const fs = require('node:fs');

const usage = 'node scripts/apex-cache-usage.js <live-review.json> [more-live-reviews.json ...]\n' +
  'node scripts/apex-cache-usage.js --claude <live-review.json|message.json|stream.sse> [more-captures ...]';
const claudeFields = ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens'];

function tokenCount(metadata, field, provider = 'Gemini') {
  const value = metadata?.[field];
  if (value == null) return null;
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid ' + provider + ' ' + field);
  return value;
}

function addTokens(total, count, field) {
  const next = (total ?? 0) + count;
  if (!Number.isSafeInteger(next)) throw new Error(field + ' total exceeds the safe integer range');
  return next;
}

function parseJson(raw, file) {
  try { return JSON.parse(raw); }
  catch { throw new Error('Invalid JSON in ' + file); }
}

function recordUsage(counts, prompt, cached, provider, file) {
  const promptField = provider === 'Gemini' ? 'Gemini promptTokenCount' : 'Claude prompt tokens';
  const cacheField = provider === 'Gemini' ? 'Gemini cachedContentTokenCount' : 'Claude cache_read_input_tokens';
  const paired = counts.pairedUsage;
  if (prompt !== null && cached !== null) {
    if (cached > prompt) throw new Error('Cached tokens exceed prompt tokens in ' + file);
    paired.exchanges++;
    paired.promptTokens = addTokens(paired.promptTokens, prompt, promptField);
    paired.cachedTokens = addTokens(paired.cachedTokens, cached, cacheField);
  }
  if (prompt !== null) {
    counts.promptCountsReported++;
    counts.reportedPromptTokens = addTokens(counts.reportedPromptTokens, prompt, promptField);
  }
  if (cached !== null) {
    counts.cacheCountsReported++;
    counts.reportedCachedTokens = addTokens(counts.reportedCachedTokens, cached, cacheField);
  }
}

function recordGemini(counts, raw, file) {
  const review = parseJson(raw, file);
  if (review?.provider === 'claude') throw new Error('Use --claude for ' + file);
  if (review?.answerSource !== 'live' || !Array.isArray(review.exchanges)) {
    throw new Error('Expected a raw live review with exchanges in ' + file);
  }
  // Each tool follow-up or retry has its own usage metadata.
  for (const exchange of review.exchanges) {
    if (!exchange || typeof exchange !== 'object') throw new Error('Invalid exchange in ' + file);
    counts.exchanges++;
    if (exchange.error) {
      counts.providerErrors++;
      continue;
    }
    if (!exchange.response || typeof exchange.response !== 'object' || Array.isArray(exchange.response)) {
      throw new Error('Missing Gemini response in ' + file);
    }
    const metadata = exchange.response.usageMetadata;
    recordUsage(counts, tokenCount(metadata, 'promptTokenCount'), tokenCount(metadata, 'cachedContentTokenCount'), 'Gemini', file);
  }
}

function readClaudeMessage(message, file) {
  if (message?.type === 'error') return {error: true};
  if (message?.type !== 'message') throw new Error('Expected a Claude response in ' + file);
  return {usage: message.usage};
}

function readClaudeStream(capture, file) {
  const usage = {};
  let started = false, stopped = false, failed = false;
  const frames = capture.replace(/\r\n?/g, '\n').split('\n\n');
  // SSE dispatches only at a blank line. EOF can leave partial JSON behind.
  frames.pop();
  for (const frame of frames) {
    const data = frame.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
    if (!data) continue;
    const event = parseJson(data, file);
    if (event.type === 'ping') continue;
    if (stopped || failed || (started && event.type === 'message_start')) {
      throw new Error('Expected one Claude message per stream in ' + file);
    }
    if (event.type === 'error') { failed = true; continue; }
    if (!started && (event.type === 'message_delta' || event.type === 'message_stop')) {
      throw new Error('Expected a Claude message_start before usage or completion in ' + file);
    }
    if (event.type === 'message_stop') { stopped = true; continue; }
    if (event.type === 'message_start') started = true;
    // The values in message_delta are cumulative. Keep the latest explicit
    // count for each field, including fields reported only at message_start.
    const metadata = event.type === 'message_start' ? event.message?.usage :
      event.type === 'message_delta' ? event.usage : null;
    for (const field of claudeFields) {
      const count = tokenCount(metadata, field, 'Claude');
      if (count !== null) usage[field] = count;
    }
  }
  if (failed) return {error: true};
  if (!started) throw new Error('Expected a Claude response in ' + file);
  return stopped ? {usage} : {incomplete: true};
}

function recordClaudeResponse(counts, response, file) {
  counts.exchanges++;
  if (response.error) {
    counts.providerErrors++;
    return;
  }
  if (response.incomplete) {
    counts.incompleteStreams++;
    return;
  }
  const [uncached, written, cached] = claudeFields.map(field => tokenCount(response.usage, field, 'Claude'));
  // Claude reports three disjoint input counts. A missing component leaves
  // the total unknown, even when the number of cache reads was reported.
  const prompt = [uncached, written, cached].includes(null) ? null :
    addTokens(addTokens(uncached, written, 'Claude prompt tokens'), cached, 'Claude prompt tokens');
  recordUsage(counts, prompt, cached, 'Claude', file);
  if (written !== null) {
    counts.cacheWrites.exchanges++;
    counts.cacheWrites.tokens = addTokens(counts.cacheWrites.tokens, written, 'Claude cache_creation_input_tokens');
  }
}

function recordClaude(counts, raw, file) {
  const capture = raw.trimStart();
  if (!capture.startsWith('{')) {
    recordClaudeResponse(counts, readClaudeStream(capture, file), file);
    return;
  }
  const data = parseJson(capture, file);
  if (data.provider !== 'claude') {
    recordClaudeResponse(counts, readClaudeMessage(data, file), file);
    return;
  }
  if (data.answerSource !== 'live' || !Array.isArray(data.exchanges)) {
    throw new Error('Expected a raw live Claude review with exchanges in ' + file);
  }
  for (const [index, exchange] of data.exchanges.entries()) {
    const location = file + ' (exchange ' + (index + 1) + ')';
    const response = exchange?.error ? {error: true} : readClaudeMessage(exchange?.response, location);
    recordClaudeResponse(counts, response, location);
  }
}

function summarize(files, claude) {
  const seen = new Set();
  const pairedUsage = {exchanges: 0, promptTokens: null, cachedTokens: null, cacheShare: null};
  const counts = {
    exchanges: 0, providerErrors: 0, promptCountsReported: 0, cacheCountsReported: 0,
    reportedPromptTokens: null, reportedCachedTokens: null, totalCachedTokens: null, pairedUsage
  };
  if (claude) {
    counts.incompleteStreams = 0;
    counts.cacheWrites = {exchanges: 0, tokens: null};
  }
  const record = claude ? recordClaude : recordGemini;
  for (const file of files) {
    const path = fs.realpathSync(file);
    if (seen.has(path)) throw new Error('Review supplied twice: ' + file);
    seen.add(path);
    record(counts, fs.readFileSync(path, 'utf8'), file);
  }
  if (counts.cacheCountsReported === counts.exchanges) counts.totalCachedTokens = counts.reportedCachedTokens;
  if (pairedUsage.promptTokens > 0) pairedUsage.cacheShare = pairedUsage.cachedTokens / pairedUsage.promptTokens;
  return counts;
}

const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--help') {
  console.log(usage + '\nSummarize reported provider usage offline. Missing counts are null.\n' +
    'totalCachedTokens requires a cache count for every exchange. pairedUsage covers only exchanges with both counts.\n' +
    'Claude prompt tokens are the sum of uncached, cache-write and cache-read input tokens.\n' +
    'Pass a raw live Claude review, Messages response, or SSE stream per file. Interrupted streams have no confirmed totals.');
} else {
  try {
    const claude = args[0] === '--claude';
    const files = claude ? args.slice(1) : args;
    if (!files.length) throw new Error(usage);
    console.log(JSON.stringify(summarize(files, claude), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
