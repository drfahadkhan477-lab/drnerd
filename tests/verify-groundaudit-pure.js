'use strict';
const {inspect, quantities} = require('../src/core/groundaudit.js');
let passed=0, failed=0;
function ok(label, value) {
  if(value) passed++; else failed++;
  console.log(`  ${value?'PASS':'FAIL'}  ${label}`);
}
const source=['In the bench test, the workshop sensor activates at ≥5 mV. The red pilot lamp does not flash during inspection.'];
ok('extracts a signed comparison without dropping its unit or comparator',
  JSON.stringify(quantities('The limit is <= -2.5 mV.'))==='["≤-2.5mV"]');
ok('flags the same number with an unsupported comparator and unit',
  JSON.stringify(inspect('Passes at >5 mV and 5 ms.',source).quantityWarnings)==='[">5mV","5ms"]');
ok('accepts the equivalent keyboard comparator',
  inspect('The workshop sensor activates at >=5 mV.',source).quantityWarnings.length===0);
ok('flags reversed polarity in a closely matching source clause',
  inspect('The red pilot lamp does flash during inspection.',source).polarityWarnings===1);
ok('leaves a claim unmeasured when there is no evidence',
  !inspect('The red pilot lamp flashes.',[]).measured);
ok('allows opposite source clauses to remain a manual review',
  inspect('The red pilot lamp flashes during inspection.',source.concat(['The red pilot lamp flashes during inspection.'])).polarityWarnings===0);
console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode=failed?1:0;
