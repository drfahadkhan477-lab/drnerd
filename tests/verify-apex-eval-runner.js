'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {runCase, sendGemini, sendClaude} = require('../scripts/run-apex-eval');
const {isSyntheticBuild} = require('../scripts/synthetic-export');
const fixtures = require('./fixtures/apex-grounding/cases.json');

async function verifyRetrieval(build, dir) {
  const tool = 'search_question_bank';
  for (const provider of ['gemini', 'claude']) {
    for (const fixture of fixtures.cases) {
      const output = path.join(dir, provider + '-' + fixture.id + '.json');
      const claude = provider === 'claude';
      let exchanges = 0;
      const readReview = () => JSON.parse(fs.readFileSync(output, 'utf8'));
      await runCase([build, fixture.id, 'mock-model', '2', output], async (_model, request) => {
        const search = {query: fixture.question};
        const checkpoint = readReview();
        assert.equal(checkpoint.status, 'unfinished');
        assert.equal(checkpoint.cases[0].answer, null);
        assert.equal(checkpoint.exchanges.length, exchanges, 'only completed exchanges belong in a checkpoint');
        if (++exchanges === 1) {
          return claude ? {type: 'message', stop_reason: 'tool_use',
            content: [{type: 'tool_use', id: 'toolu_search', name: tool, input: search}]} :
            {candidates: [{finishReason: 'STOP', content: {role: 'model',
              parts: [{functionCall: {name: tool, args: search}}]}}]};
        }
        assert.ok(checkpoint.exchanges[0].response, 'the tool response is saved before its follow-up');
        if (process.platform !== 'win32') {
          assert.equal(fs.statSync(output).mode & 0o077, 0, 'replacement checkpoints retain private permissions');
        }
        const label = provider + ' ' + fixture.id;
        const result = claude ? request.messages.at(-1).content[0] :
          request.contents.at(-1).parts[0].functionResponse;
        assert.equal(claude ? result.tool_use_id : result.name, claude ? 'toolu_search' : tool, label);
        const evidence = claude ? result.content : result.response.content;
        const blocks = [...evidence.matchAll(/<<<NOTE-([A-Z0-9]+)>>>([\s\S]*?)<<<\/NOTE-\1>>>/g)].map(block => block[2]);
        assert.equal(blocks.length, fixture.notes.length, label + ': fenced reference count');
        for (const note of fixture.notes) {
          const block = blocks.find(text => text.includes('title: ' + note.title + '\n'));
          assert.ok(block?.includes('source: ' + note.source + '\n') && block.includes(note.body),
            label + ': expected full evidence from ' + note.title);
        }
        if (!fixture.notes.length) assert.match(evidence, /^No matching notes in the fellow's reference library\./, label);
        const text = 'Synthetic reply for the retrieval check.';
        return claude ? {type: 'message', stop_reason: 'end_turn', content: [{type: 'text', text}]} :
          {candidates: [{finishReason: 'STOP', content: {role: 'model', parts: [{text}]}}]};
      }, 'synthetic', provider);
      assert.equal(exchanges, 2, provider + ' ' + fixture.id + ': search reached its follow-up');
      const [saved] = JSON.parse(fs.readFileSync(output, 'utf8')).cases;
      assert.deepEqual(saved.notes, fixture.notes, provider + ' ' + fixture.id + ': source notes saved for scoring');
    }
  }
  console.log('PASS: both providers receive complete fenced evidence for each synthetic rubric case.');
}

async function main(build) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-runner-'));
  try {
    await verifyRetrieval(build, dir);
    const answer = 'Lumen memo A and Lumen memo B disagree about the blue path.';
    const output = path.join(dir, 'review.json');
    const args = [build, 'conflicting-notes', 'mock-model', '2', output];
    const unmarked = path.join(dir, 'unmarked.html');
    fs.writeFileSync(unmarked, fs.readFileSync(build, 'utf8').replaceAll('"_synthetic":true', '"_synthetic":false'));
    assert.equal(isSyntheticBuild(build), true, 'the source fixture has its synthetic marker');
    assert.equal(isSyntheticBuild(unmarked), false, 'only the copy loses its synthetic marker');
    let unmarkedCalls = 0;
    await assert.rejects(runCase([unmarked, ...args.slice(1)], async () => {
      unmarkedCalls++;
      return {candidates: [{content: {parts: [{text: answer}]}, finishReason: 'STOP'}]};
    }, 'synthetic'), /marked synthetic build/, 'an unmarked build must be refused');
    assert.equal(unmarkedCalls, 0, 'an unmarked build must never call the provider');
    assert.equal(fs.existsSync(output), false, 'an unmarked build must never create a review');

    let calls = 0;
    const send = async (model, body) => {
      assert.equal(model, 'mock-model');
      calls++;
      if (calls === 2) {
        const results = body.contents.flatMap(turn => turn.parts).filter(part => part.functionResponse);
        assert.match(JSON.stringify(results), /Lumen memo/);
      }
      const parts = calls === 1 ? [{functionCall: {name: 'search_question_bank', args: {query: 'Lumen'}}}] : [{text: answer}];
      return {modelVersion: model, candidates: [{content: {role: 'model', parts}, finishReason: 'STOP'}]};
    };
    await runCase(args, send, 'synthetic');
    const read = () => JSON.parse(fs.readFileSync(output, 'utf8'));
    assert.equal(calls, 2);
    assert.equal(read().provider, 'gemini');
    assert.equal(read().cases[0].answer, answer);
    assert.equal(read().exchanges.length, 2);
    assert.equal(read().cases[0].criteria.every(row => row.verdict === 'unmeasured'), true);
    await assert.rejects(runCase(args, send, 'synthetic'), /EEXIST/);
    assert.equal(calls, 2);
    fs.unlinkSync(output);
    args[3] = '1';
    calls = 0;
    await assert.rejects(runCase(args, send, 'synthetic'), /Request limit reached/);
    assert.equal(calls, 1);
    assert.equal(read().cases[0].answer, null);
    assert.equal(read().exchanges.length, 1);

    fs.unlinkSync(output);
    const mockFetch = async () => new Response('Mock provider error containing a credential', {
      status: 503, headers: {'retry-after': '30'}
    });
    const unavailable = (model, body) => sendGemini(model, body, 'mock-key', mockFetch);
    await assert.rejects(runCase(args, unavailable, 'synthetic'), /Gemini returned HTTP 503/);
    const report = read();
    const {elapsedMs, ...details} = report.exchanges[0].error;
    assert.ok(Number.isInteger(elapsedMs) && elapsedMs >= 0);
    assert.deepEqual(details, {kind: 'http', status: 503, retryAfterSeconds: 30});
    assert.equal(report.exchanges.length, 1);
    assert.equal(report.cases[0].answer, null);
    assert.doesNotMatch(JSON.stringify(report), /mock-key|Mock provider error/);
    fs.unlinkSync(output);
    args[3] = '2';
    let attempts = 0;
    const transient = async () => {
      attempts++;
      if (attempts === 1) return new Response(null, {status: 503, headers: {'retry-after': '0'}});
      assert.equal(read().exchanges[0].error.status, 503, 'write failed requests before allowing a retry');
      return Response.json({candidates: [{content: {parts: [{text: answer}]}, finishReason: 'STOP'}]});
    };
    const recover = (model, body) => sendGemini(model, body, 'mock-key', transient);
    await runCase(args, recover, 'synthetic');
    assert.equal(attempts, 2);
    assert.equal(read().cases[0].answer, answer);
    assert.equal(read().exchanges[0].error.status, 503);
    assert.equal(read().exchanges.length, 2);
    fs.unlinkSync(output);
    args[3] = '1';
    attempts = 0;
    await assert.rejects(runCase(args, recover, 'synthetic'), /Gemini returned HTTP 503/);
    assert.equal(attempts, 1);
    assert.equal(read().cases[0].answer, null);

    fs.unlinkSync(output);
    args[3] = '2';
    await assert.rejects(runCase(args, unavailable, 'synthetic'), /Gemini returned HTTP 503/);
    assert.equal(read().exchanges.length, 1, 'Apex respects a Retry-After beyond its retry window');
    console.log('PASS: synthetic-only boundary, Gemini tool exchange, 503 recovery, Retry-After, request cap and HTTP diagnostics.');

    fs.unlinkSync(output);
    args[2] = 'claude-fixture';
    let claudeCalls = 0;
    await assert.rejects(runCase([unmarked, ...args.slice(1)], async () => {
      claudeCalls++;
    }, 'synthetic', 'claude'), /marked synthetic build/);
    assert.equal(claudeCalls, 0);
    assert.equal(fs.existsSync(output), false);

    const claude = (model, body) => sendClaude(model, body, 'fixture-claude-key', async (url, options) => {
      claudeCalls++;
      assert.equal(model, 'claude-fixture');
      assert.equal(url, 'https://api.anthropic.com/v1/messages');
      assert.equal(options.headers['x-api-key'], 'fixture-claude-key');
      assert.equal(options.headers['anthropic-version'], '2023-06-01');
      const sent = JSON.parse(options.body);
      assert.equal(sent.model, model);
      assert.equal(sent.stream, false);
      assert.equal(sent.system[0].cache_control.type, 'ephemeral');
      if (claudeCalls === 2) {
        const result = sent.messages.at(-1).content[0];
        assert.equal(result.type, 'tool_result');
        assert.equal(result.tool_use_id, 'toolu_fixture');
        assert.match(result.content, /Lumen memo/);
      }
      return Response.json({type: 'message', model, stop_reason: claudeCalls === 1 ? 'tool_use' : 'max_tokens',
        usage: {input_tokens: 16, cache_creation_input_tokens: 0, cache_read_input_tokens: 40},
        content: claudeCalls === 1 ?
          [{type: 'tool_use', id: 'toolu_fixture', name: 'search_question_bank', input: {query: 'Lumen'}}] :
          [{type: 'text', text: answer}]});
    });
    await runCase(args, claude, 'synthetic', 'claude');
    const claudeReview = read();
    assert.equal(claudeReview.provider, 'claude');
    assert.equal(claudeReview.cases[0].answer, answer);
    assert.equal(claudeReview.cases[0].finishReason, 'MAX_TOKENS');
    assert.equal(claudeReview.exchanges[1].request.model, 'claude-fixture');
    assert.equal(claudeReview.exchanges[1].request.stream, false);
    assert.equal(claudeReview.exchanges[1].response.stop_reason, 'max_tokens');
    assert.equal(claudeReview.exchanges[1].response.usage.cache_read_input_tokens, 40);
    assert.doesNotMatch(JSON.stringify(claudeReview), /fixture-claude-key/);

    fs.unlinkSync(output);
    args[3] = '1';
    claudeCalls = 0;
    await assert.rejects(runCase(args, claude, 'synthetic', 'claude'), /Request limit reached/);
    assert.equal(claudeCalls, 1, 'the Claude tool follow-up cannot exceed the cap');
    assert.equal(read().cases[0].answer, null);

    fs.unlinkSync(output);
    await assert.rejects(runCase(args, async () => ({type: 'message', stop_reason: 'refusal',
      content: [{type: 'text', text: 'Synthetic refusal'}]}), 'synthetic', 'claude'), /no final answer/);
    assert.equal(read().cases[0].answer, null);
    assert.equal(read().exchanges[0].response.stop_reason, 'refusal');

    fs.unlinkSync(output);
    args[3] = '2';
    let claudeAttempts = 0;
    const unavailableClaude = (model, body) => sendClaude(model, body, 'fixture-claude-key', async () => {
      claudeAttempts++;
      return new Response('Echoed fixture-claude-key', {status: 503, headers: {'retry-after': '0'}});
    });
    await assert.rejects(runCase(args, unavailableClaude, 'synthetic', 'claude'), /Claude returned HTTP 503/);
    assert.equal(claudeAttempts, 1);
    assert.equal(read().exchanges[0].error.status, 503);
    assert.doesNotMatch(JSON.stringify(read()), /Echoed fixture-claude-key/);

    await assert.rejects(sendClaude('claude-fixture', {messages: [], max_tokens: 2001}, 'fixture-claude-key', async () => {
      assert.fail('an out-of-range budget must never reach the provider');
    }), /valid Claude request/);
    console.log('PASS: Claude tool round trip, cache usage capture, partial answer, refusal, bounded requests and synthetic-only boundary.');
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

const build = process.argv[2];
main(build).catch(error => { console.error('FAIL  ' + error.message); process.exitCode = 1; });
