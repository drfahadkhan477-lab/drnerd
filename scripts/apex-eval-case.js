'use strict';

const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {booted} = require('../tests/_render');

const claudeSite = 'https://systole-eval.invalid/';

// The page uses a placeholder connection. The caller owns request routing.
async function askFixture(page, build, fixture, timeout, provider = 'gemini') {
  await page.goto(provider === 'claude' ? claudeSite : pathToFileURL(path.resolve(build)).href);
  await booted(page);
  await page.evaluate(({fixture: f, provider}) => {
    REF.length = 0;
    REF.push(...f.notes);
    invalidateIndex();
    AI_GROUNDED = true;
    AI.provider = provider;
    if (provider === 'claude') {
      const model = 'evaluation-model';
      AI.claude = {models: {small: model, tutor: model, deep: model}};
    } else {
      AI.gemini = {key: 'offline-evaluation-placeholder', model: 'evaluation-model'};
    }
    CHATS = {};
    S.screen = 'home';
    fire(f.question);
  }, {fixture, provider});
  await page.waitForFunction(() => !aiBusy, null, {timeout});
}

module.exports = {askFixture, claudeSite};
