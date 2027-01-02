'use strict';
// The optional private OAB bank is deliberately outside the ACCSAP extraction.
// Only ship validated question data and the exact figures those rows reference.
const fs = require('node:fs');
const path = require('node:path');
const {bankFolderFiles} = require('./assemble-app');
const {BankPack} = require('../src/core/bankpack');
module.exports = function shipSecondary(dir, destination, primary) {
  const result = BankPack.validate(bankFolderFiles(dir));
  if (!result.ok || result.manifest.bank?.id !== 'oab') throw Error('Expected a validated OAB bank');
  const taken = new Set(primary.map(q=>q.id));
  const questions = result.questions;
  if (questions.some(q=>taken.has(q.id) || !q.id.startsWith('OAB_') ||
      q.img !== (q.figs || []).length || !q.s || !q.o.every(o=>typeof o.t==='string' && o.l) ||
      (!q.bad && (!q.ex || !q.o.every(o=>o.t.trim()))))) throw Error('OAB bank has overlapping or incomplete questions');
  const files = new Set(questions.flatMap(q=>q.figs||[]));
  const out = path.join(destination,'oab');
  fs.mkdirSync(path.join(out,'figures'),{recursive:true});
  for (const fig of result.figures) {
    if (!files.delete(fig.name)) throw Error('Unexpected OAB figure');
    fs.writeFileSync(path.join(out,'figures',fig.name),fig.bytes);
  }
  if(files.size) throw Error('Missing OAB figures');
  fs.writeFileSync(path.join(out,'questions.json'),JSON.stringify(questions));
};
