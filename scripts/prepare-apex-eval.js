#!/usr/bin/env node
'use strict';

// Capture actual app requests using invented notes and intercept provider traffic.
const fs = require('node:fs');
const path = require('node:path');
const {launch} = require('../tests/_engine');
const {askFixture, claudeSite} = require('./apex-eval-case');
const {isSyntheticBuild} = require('./synthetic-export');
const fixtures = require('../tests/fixtures/apex-grounding/cases.json');

const usage = 'node scripts/prepare-apex-eval.js [--claude] [--case <case-id>] <synthetic-build.html> <new-report.json>';
const placeholder = 'Evaluation request captured; no model was called.';
const geminiResponse = 'data: ' + JSON.stringify({
  candidates: [{content: {role: 'model', parts: [{text: placeholder}]}, finishReason: 'STOP'}]
}) + '\n\n';
const claudeResponse = [
  {type: 'content_block_start', index: 0, content_block: {type: 'text', text: placeholder}},
  {type: 'content_block_stop', index: 0},
  {type: 'message_delta', delta: {stop_reason: 'end_turn'}},
  {type: 'message_stop'}
].map(event => 'data: ' + JSON.stringify(event) + '\n\n').join('');

async function main(args) {
  if (args.length === 1 && args[0] === '--help') {
    console.log('Usage: ' + usage + '\nCaptures evaluation requests offline. All answer verdicts remain unmeasured.');
    return;
  }
  const claude = args[0] === '--claude';
  const options = claude ? args.slice(1) : args;
  const focused = options[0] === '--case';
  const paths = focused ? options.slice(2) : options;
  if (paths.length !== 2) throw new Error(usage);
  const caseId = focused ? options[1] : undefined;
  const cases = focused ? fixtures.cases.filter(fixture => fixture.id === caseId) : fixtures.cases;
  if (!cases.length) throw new Error('Unknown Apex case: ' + caseId);
  const [input, output] = paths;
  if (!isSyntheticBuild(input)) throw new Error('Refusing an unmarked build: evaluations require synthetic content.');
  if (fs.existsSync(output)) throw new Error('Refusing to overwrite an existing report.');

  const provider = claude ? 'claude' : 'gemini';
  const endpoint = claude ? claudeSite + 'api/apex/claude/stream?model=evaluation-model' :
    'https://generativelanguage.googleapis.com/v1beta/models/evaluation-model:streamGenerateContent?alt=sse';
  const report = {version: 1, mode: 'offline-request-capture', provider, liveModelCalled: false,
    answerQuality: 'unmeasured', ...(focused ? {caseId} : {}), cases: []};
  const browser = await launch();
  try {
    for (const fixture of cases) {
      const context = await browser.newContext({serviceWorkers: 'block'});
      const captured = [];
      try {
        await context.route('**/*', route => {
          const request = route.request();
          const url = new URL(request.url());
          if (claude && url.href === claudeSite && request.method() === 'GET' && request.isNavigationRequest()) {
            return route.fulfill({path: input, contentType: 'text/html'});
          }
          if (request.method() === 'POST' && url.href === endpoint) {
            captured.push(request.postDataJSON());
            return route.fulfill({status: 200, contentType: 'text/event-stream',
              body: claude ? claudeResponse : geminiResponse});
          }
          if (url.protocol === 'http:' || url.protocol === 'https:') return route.abort();
          return route.continue();
        });
        const page = await context.newPage();
        await askFixture(page, input, fixture, 30000, provider);
        if (captured.length !== 1) throw new Error('Expected one intercepted request for ' + fixture.id);
        report.cases.push({...fixture, request: captured[0], answer: null, verdict: 'unmeasured', reviewerNotes: null});
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
  fs.mkdirSync(path.dirname(path.resolve(output)), {recursive: true});
  fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n', {flag: 'wx'});
  console.log(`Prepared ${report.cases.length} offline ${provider} cases. Live answers graded: 0.`);
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
