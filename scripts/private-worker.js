// Assemble one Pages module. The original relay remains independently testable.
const fs = require('node:fs');
const path = require('node:path');
module.exports = function privateWorker(hasOab = false) {
  const read = name => fs.readFileSync(path.join(__dirname, '../src/worker', name), 'utf8');
  const relay = read('apex.js');
  if (relay.split('export default {').length !== 2) throw Error('Expected one relay entry point');
  return relay.replace('export default {', 'export const ownerApp = {') +
    '\nconst hasOab = ' + Boolean(hasOab) + ';' +
    '\nconst missingPanelsFlag = ' + JSON.stringify(require('./content-flags').NO_PANELS) + ';' +
    '\nconst demoDocument = ' + JSON.stringify(read('demo.html')) + ';\n' +
    'const demoWorker = ' + JSON.stringify(read('demo-sw.js')) + ';\n' + read('controlled.js');
};
