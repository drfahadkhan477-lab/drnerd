/*
 * The pearls a guest is given (src/app/guest.js): a short list taken from the reference notes as the split build is made.
 *
 *   guestPearls(notes, limit = 30) → [{ concept, text }]
 *
 * A guest's pearl could not come from the notes themselves: the app would have to send them all to show one, and the Worker
 * refuses the notes to a guest (src/worker/apex.js). So the build picks here, with the app's own Pearl.harvest(), and ships
 * the passages alone: no title, source, figure or note. One from each chapter in turn, the best of each first, so thirty
 * are thirty different corners of the library; ties go by the text, so the same notes make the same file.
 */
'use strict';
const { Pearl } = require('../src/core/pearl.js');

function guestPearls(notes, limit = 30) {
  const by = new Map();
  for (const p of Pearl.harvest(Array.isArray(notes) ? notes : [])) {
    const list = by.get(p.chapter) || [];
    list.push(p); by.set(p.chapter, list);
  }
  const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const chapters = [...by.keys()].sort(order).map(k => by.get(k).sort((a, b) => b.score - a.score || order(a.text, b.text)));
  const out = [];
  for (let i = 0; out.length < limit && chapters.some(c => c[i]); i++)
    for (const c of chapters) if (c[i] && out.length < limit) out.push({ concept: c[i].concept, text: c[i].text });
  return out;
}
module.exports = { guestPearls };
