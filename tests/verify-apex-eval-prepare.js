'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const fixtures = require('./fixtures/apex-grounding/cases.json');

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-prepare-'));
const build = process.argv[2];
const script = path.resolve(__dirname, '../scripts/prepare-apex-eval.js');
const run = (...args) => spawnSync(process.execPath, [script, ...args], {encoding: 'utf8', timeout: 120000});

try {
  const selected = fixtures.cases.find(entry => entry.id === 'conflicting-notes');
  const selectedPath = path.join(directory, 'selected.json');
  const unknown = run('--case', 'missing-case', build, selectedPath);
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /Unknown Apex case/);
  assert.equal(fs.existsSync(selectedPath), false);
  const selectedRun = run('--claude', '--case', selected.id, build, selectedPath);
  assert.equal(selectedRun.status, 0, selectedRun.error?.message || selectedRun.stderr);
  const subset = JSON.parse(fs.readFileSync(selectedPath, 'utf8'));
  assert.equal(subset.provider, 'claude');
  assert.equal(subset.caseId, selected.id);
  assert.deepEqual(subset.cases.map(entry => entry.id), [selected.id]);
  assert.equal(subset.cases[0].answer, null);

  const claudePath = path.join(directory, 'claude.json');
  const claudeRun = run('--claude', build, claudePath);
  assert.equal(claudeRun.status, 0, claudeRun.error?.message || claudeRun.stderr);
  const claude = JSON.parse(fs.readFileSync(claudePath, 'utf8'));
  assert.equal(claude.provider, 'claude');
  const geminiPath = path.join(directory, 'gemini.json');
  const geminiRun = run(build, geminiPath);
  assert.equal(geminiRun.status, 0, geminiRun.error?.message || geminiRun.stderr);
  const gemini = JSON.parse(fs.readFileSync(geminiPath, 'utf8'));
  assert.equal(gemini.provider, 'gemini');
  for (const report of [claude, gemini]) {
    assert.equal(report.liveModelCalled, false);
    assert.deepEqual(report.cases.map(({id, question, notes, rubric}) => ({id, question, notes, rubric})),
      fixtures.cases);
    assert.ok(report.cases.every(entry => entry.answer === null && entry.verdict === 'unmeasured'));
  }
  const [firstClaude] = claude.cases.map(entry => entry.request);
  const dynamicContexts = new Set();
  for (const [index, fixture] of fixtures.cases.entries()) {
    const claudeBody = claude.cases[index].request;
    assert.deepEqual(claudeBody.messages.at(-1), {role: 'user', content: fixture.question});
    assert.equal(claudeBody.system[0].cache_control.type, 'ephemeral');
    assert.ok(claudeBody.tools.some(tool => tool.name === 'search_question_bank'));
    assert.deepEqual(claudeBody.system[0], firstClaude.system[0], fixture.id + ': Claude cache block changed');
    assert.deepEqual(claudeBody.tools, firstClaude.tools, fixture.id + ': cacheable tool definitions changed');
    dynamicContexts.add(claudeBody.system[1].text);
    const geminiBody = gemini.cases[index].request;
    assert.equal(geminiBody.contents.at(-1).parts.at(-1).text, fixture.question);
  }
  assert.ok(dynamicContexts.size > 1, 'the requests must exercise different context after the breakpoint');
  const template = path.join(directory, 'review.json');
  const scored = spawnSync(process.execPath, [path.resolve(__dirname, '../scripts/score-apex-eval.js'),
    '--template', claudePath, template], {encoding: 'utf8'});
  assert.equal(scored.status, 0, scored.stderr);
  assert.equal(JSON.parse(fs.readFileSync(template, 'utf8')).cases.length, fixtures.cases.length);
  const overwrite = run('--claude', build, claudePath);
  assert.equal(overwrite.status, 1);
  assert.match(overwrite.stderr, /overwrite/);
  console.log('PASS: offline Claude and Gemini request capture, unchanged fixtures and scorer template compatibility.');
} catch (error) {
  console.error('FAIL  ' + error.message);
  process.exitCode = 1;
} finally {
  fs.rmSync(directory, {recursive: true, force: true});
}
