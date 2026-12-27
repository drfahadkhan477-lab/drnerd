'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { createRequire } = require('node:module');

// Do not let an ancestor install or NODE_PATH satisfy a checkout's pin.
function localPlaywright(root) {
  try {
    const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
    const pin = read(path.join(root, 'package.json')).devDependencies.playwright;
    const dir = path.join(root, 'node_modules', 'playwright');
    const manifest = path.join(dir, 'package.json');
    const core = createRequire(manifest).resolve('playwright-core/package.json');
    if (!/^\d+\.\d+\.\d+$/.test(pin) || read(manifest).version !== pin ||
        core !== fs.realpathSync(path.join(root, 'node_modules', 'playwright-core', 'package.json')) ||
        read(core).version !== pin) return null;
    return require(dir);
  } catch (_) { return null; }
}

const install = 'npx playwright install chromium';
async function launch(pw) {
  if (!pw) throw new Error('Assembly needs the pinned local Playwright. Run npm ci and ' + install + '.');
  try { return await pw.chromium.launch({ headless: true }); }
  catch (_) {
    throw new Error('Assembly could not launch Chromium. Run ' + install + ' and check host dependencies with npm run doctor.');
  }
}

// For the doctor: null when the engine starts and closes, else the error itself, which launch() above replaces.
async function launchError(pw, engine) {
  try { const browser = await pw[engine].launch({ headless: true, timeout: 30000 }); await browser.close(); return null; }
  catch (e) { return e || new Error('launch failed'); }
}

module.exports = { localPlaywright, launch, launchError, install };
