'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-cache-'));
const script = path.resolve(__dirname, '../scripts/apex-cache-usage.js');
const run = (...files) => spawnSync(process.execPath, [script, ...files], {encoding: 'utf8'});
const response = usageMetadata => ({response: {usageMetadata}});
function writeRaw(name, text) {
  const file = path.join(directory, name);
  fs.writeFileSync(file, text);
  return file;
}
function write(name, exchanges, answerSource = 'live') {
  return writeRaw(name, JSON.stringify({answerSource, exchanges}));
}
const claudeMessage = (name, usage) => writeRaw(name, JSON.stringify({type: 'message', content: [{text: 'Synthetic answer'}], usage}));
const claudeStream = (name, events) => writeRaw(name, events.map(e =>
  'event: ' + e.type + '\r\ndata: ' + JSON.stringify(e) + '\r\n\r\n').join(''));

function read(...files) {
  const result = run(...files);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

let passed = 0;
try {
  const measured = write('measured', [
    response({promptTokenCount: 100, cachedContentTokenCount: 24}),
    response({promptTokenCount: 16, cachedContentTokenCount: 0})
  ]);
  const missing = write('missing', [response({promptTokenCount: 15}), {error: {status: 503}}]);
  assert.equal(read(measured).totalCachedTokens, 24);
  assert.equal(read(missing).reportedCachedTokens, null, 'absent cache counts must stay unmeasured');
  assert.deepEqual(read(measured, missing), {
    exchanges: 4, providerErrors: 1, promptCountsReported: 3, cacheCountsReported: 2,
    reportedPromptTokens: 131, reportedCachedTokens: 24, totalCachedTokens: null,
    pairedUsage: {exchanges: 2, promptTokens: 116, cachedTokens: 24, cacheShare: 24 / 116}
  });
  const zero = write('zero', [response({cachedContentTokenCount: 0})]);
  assert.equal(read(zero).totalCachedTokens, 0);
  assert.equal(read(zero).reportedPromptTokens, null);
  const disjoint = write('disjoint', [
    response({promptTokenCount: 80}),
    response({cachedContentTokenCount: 50})
  ]);
  assert.deepEqual(read(disjoint).pairedUsage,
    {exchanges: 0, promptTokens: null, cachedTokens: null, cacheShare: null},
    'counts from separate responses must never be divided');
  assert.deepEqual(read(write('paired-zero-cached', [response({promptTokenCount: 80, cachedContentTokenCount: 0})])).pairedUsage,
    {exchanges: 1, promptTokens: 80, cachedTokens: 0, cacheShare: 0});
  assert.deepEqual(read(write('paired-zero-prompt', [response({promptTokenCount: 0, cachedContentTokenCount: 0})])).pairedUsage,
    {exchanges: 1, promptTokens: 0, cachedTokens: 0, cacheShare: null});
  assert.deepEqual(read(measured, disjoint).pairedUsage,
    {exchanges: 2, promptTokens: 116, cachedTokens: 24, cacheShare: 24 / 116},
    'unpaired counts must not change the paired ratio across files');
  assert.equal(read(write('empty', [])).totalCachedTokens, null);
  assert.match(run(measured, measured).stderr, /supplied twice/);
  assert.match(run(write('mock', [], 'synthetic')).stderr, /raw live review/);
  for (const invalid of [-1, 2.5, '5']) {
    assert.match(run(write('invalid', [response({cachedContentTokenCount: invalid})])).stderr, /Invalid Gemini/);
  }
  assert.match(run(write('impossible', [response({promptTokenCount: 1, cachedContentTokenCount: 2})])).stderr,
    /exceed prompt tokens/);
  for (const field of ['promptTokenCount', 'cachedContentTokenCount']) {
    const large = write('large-' + field, [
      response({[field]: Number.MAX_SAFE_INTEGER}),
      response({[field]: 2})
    ]);
    const result = run(large);
    assert.equal(result.status, 1, 'a total outside the safe integer range must fail for ' + field);
    assert.match(result.stderr, /total exceeds the safe integer range/);
  }
  passed++;
  const writeOnly = claudeMessage('cache-write', {input_tokens: 30, cache_creation_input_tokens: 70, cache_read_input_tokens: 0});
  const start = {type: 'message_start', message: {type: 'message',
    usage: {input_tokens: 20, cache_creation_input_tokens: 0, cache_read_input_tokens: 60}}};
  const delta = {type: 'message_delta', delta: {stop_reason: 'end_turn'},
    usage: {input_tokens: 40, cache_read_input_tokens: 60, output_tokens: 10}};
  const stop = {type: 'message_stop'};
  const hit = claudeStream('cache-hit', [start, {type: 'ping'}, delta, stop]);
  const partialUsage = claudeMessage('partial-usage', {input_tokens: 5, cache_read_input_tokens: 4});
  const interrupted = claudeStream('unclean-eof', [start]);
  const truncated = writeRaw('partial-frame', fs.readFileSync(interrupted, 'utf8') +
    'event: message_delta\r\ndata: {"type":"message_delta","usage":{"input_tokens":');
  // Even valid JSON at EOF is still an unfinished SSE event until the delimiter arrives.
  const unterminatedStop = writeRaw('partial-stop', fs.readFileSync(interrupted, 'utf8') +
    'data: ' + JSON.stringify(stop));
  const error = claudeStream('provider-error', [start, {type: 'error', error: {type: 'overloaded_error'}}]);
  const measuredClaude = read('--claude', writeOnly, hit);
  assert.deepEqual(measuredClaude.pairedUsage,
    {exchanges: 2, promptTokens: 200, cachedTokens: 60, cacheShare: 60 / 200},
    'Claude prompt size includes writes, reads and uncached tokens. Stream counts are cumulative.');
  assert.deepEqual(measuredClaude.cacheWrites, {exchanges: 2, tokens: 70});
  assert.equal(measuredClaude.totalCachedTokens, 60);
  const claudeReview = (name, exchanges, answerSource = 'live') =>
    writeRaw(name, JSON.stringify({provider: 'claude', answerSource, exchanges}));
  const asExchange = file => ({response: JSON.parse(fs.readFileSync(file, 'utf8'))});
  const review = claudeReview('claude-review', [
    asExchange(writeOnly), asExchange(partialUsage), {error: {kind: 'http', status: 503}}
  ]);
  assert.deepEqual(read('--claude', review, hit), {
    exchanges: 4, providerErrors: 1, promptCountsReported: 2, cacheCountsReported: 3,
    reportedPromptTokens: 200, reportedCachedTokens: 64, totalCachedTokens: null,
    pairedUsage: {exchanges: 2, promptTokens: 200, cachedTokens: 60, cacheShare: 0.3},
    incompleteStreams: 0, cacheWrites: {exchanges: 2, tokens: 70}
  });
  assert.match(run(review).stderr, /--claude/);
  assert.match(run('--claude', claudeReview('mock-claude', [], 'synthetic')).stderr, /raw live Claude review/);
  assert.match(run('--claude', claudeReview('malformed-claude', [{}])).stderr, /exchange 1/);
  const firstRequest = {
    model: 'claude-alias',
    tools: [{name: 'search_question_bank', input_schema: {type: 'object'}}],
    system: [{type: 'text', text: 'Stable prompt', cache_control: {type: 'ephemeral'}},
      {type: 'text', text: 'First context'}]
  };
  const repeatedRequest = {...firstRequest, system: [firstRequest.system[0], {type: 'text', text: 'New context'}]};
  const captured = (name, request, usage, model = 'claude-model-version') =>
    claudeReview(name, [{request, response: {type: 'message', model, usage}}]);
  const first = claudeReview('first', [
    {request: firstRequest, response: {type: 'message', model: 'claude-model-version',
      usage: {input_tokens: 12, cache_creation_input_tokens: 70, cache_read_input_tokens: 0}}},
    {error: {kind: 'http', status: 503}}
  ]);
  const repeat = captured('repeat', repeatedRequest, {input_tokens: 14, cache_creation_input_tokens: 0, cache_read_input_tokens: 70});
  assert.deepEqual(read('--compare-claude', first, repeat), {
    requestedModel: 'claude-alias', responseModel: 'claude-model-version',
    first: {uncachedInputTokens: 12, cacheWriteInputTokens: 70, cacheReadInputTokens: 0},
    repeat: {uncachedInputTokens: 14, cacheWriteInputTokens: 0, cacheReadInputTokens: 70},
    cacheReadTokenChange: 70
  });
  const unmeasured = captured('unmeasured', repeatedRequest, {input_tokens: 14});
  assert.equal(read('--compare-claude', first, unmeasured).cacheReadTokenChange, null);
  const changedPrefix = {...firstRequest, system: [{...firstRequest.system[0], text: 'Different prompt'}]};
  const changedTools = {...firstRequest, tools: [{...firstRequest.tools[0], name: 'different_tool'}]};
  for (const [name, request] of [['changed-prefix', changedPrefix], ['changed-tools', changedTools]]) {
    assert.match(run('--compare-claude', first, captured(name, request, {})).stderr, /prefixes differ/);
  }
  const extraBreakpoint = {...firstRequest, system: [firstRequest.system[0], firstRequest.system[0]]};
  assert.match(run('--compare-claude', first, captured('extra-breakpoint', extraBreakpoint, {})).stderr,
    /one system cache breakpoint/);
  assert.match(run('--compare-claude', first, captured('different-model', repeatedRequest, {}, 'other-version')).stderr,
    /models differ/);
  assert.match(run('--compare-claude', first, captured('different-alias', {...repeatedRequest, model: 'other-alias'}, {})).stderr,
    /models differ/);
  assert.match(run('--compare-claude', first, first).stderr, /supplied twice/);
  assert.match(run('--compare-claude', first, claudeReview('failed-first', [{error: {kind: 'http'}}])).stderr,
    /successful first Claude exchange/);
  const uneven = read('--claude', truncated, hit, partialUsage, interrupted, unterminatedStop, error);
  assert.equal(uneven.exchanges, 6);
  assert.equal(uneven.incompleteStreams, 3);
  assert.equal(uneven.providerErrors, 1);
  assert.equal(uneven.reportedPromptTokens, 100);
  assert.equal(uneven.reportedCachedTokens, 64);
  assert.equal(uneven.totalCachedTokens, null);
  assert.deepEqual(uneven.pairedUsage, {exchanges: 1, promptTokens: 100, cachedTokens: 60, cacheShare: 0.6});
  assert.deepEqual(read('--claude', claudeMessage('no-usage', {})).cacheWrites, {exchanges: 0, tokens: null});
  assert.match(run('--claude', writeOnly, writeOnly).stderr, /supplied twice/);
  assert.match(run('--claude', measured).stderr, /Claude response/);
  assert.match(run('--claude', claudeStream('two-messages', [start, delta, stop, start, delta, stop])).stderr,
    /one Claude message/);
  assert.match(run('--claude', claudeStream('delta-before-start', [delta, start, stop])).stderr, /message_start/);
  assert.match(run('--claude', claudeMessage('invalid-claude', {cache_creation_input_tokens: '11'})).stderr, /Invalid Claude cache_creation_input_tokens/);
  assert.match(run('--claude', claudeMessage('overflow-claude', {
    input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: Number.MAX_SAFE_INTEGER
  })).stderr, /total exceeds the safe integer range/);
  console.log('PASS Claude runner reviews, matching-prefix comparisons, raw Messages and incomplete streams');
  console.log('PASS Gemini paired cache share, missing and zero counts, retries, and invalid inputs');
  passed++;
} catch (error) {
  console.error('FAIL  ' + error.message);
  process.exitCode = 1;
} finally {
  fs.rmSync(directory, {recursive: true, force: true});
  console.log(`${passed} passed, ${process.exitCode ? 1 : 0} failed`);
}
