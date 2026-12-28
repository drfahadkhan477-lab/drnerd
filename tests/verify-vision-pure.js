#!/usr/bin/env node
/*
 * The one channel a fence cannot reach — what the app says about it.
 *
 *   node tests/verify-vision-pure.js
 *
 * Pure Node, no browser, no build. vision.js depends on nothing but itself.
 *
 * THE GAP THIS COVERS. app/systole.html fences every route by which outside
 * text reaches the model — retrieved notes, open-mode notes,
 * remembered facts, the writing around a figure, and the tool results Apex asks
 * for itself. Each passes through refSafe() inside a nonced block, and
 * verify-boundary proves it across eleven headings.
 *
 * An image cannot be fenced. A figure is bytes: a sanitiser has nothing to run
 * over, and the model reads whatever is printed in the picture as part of
 * looking at it. These figures are cropped scans of textbook pages — full of
 * text by design, which is the reason for sending them — so a caption or an
 * annotation that reads like an instruction arrives inside the model's own
 * perception of the image, downstream of every fence in the app.
 *
 * The audit (§20) asked for image-based injection to be tested. It cannot be
 * DEFENDED the way the text channels are, and pretending otherwise would be
 * the dishonest move. What is testable is that the app names it: that the rule
 * exists, that it is attached to the same message as the figures, and that it
 * arrives BEFORE the first image rather than after — a caveat that follows the
 * picture is a caveat about something already read.
 *
 * vision.js was also one of four core modules with no direct test at all.
 */
'use strict';
const fs = require('fs');
const path = require('path');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const root = {};
new Function(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'vision.js'), 'utf8')).call(root);
const V = root.Vision;

/* A real, decodable 1x1 GIF — dataUrlToSource must accept it. */
const PIX = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
/* 'gemini', the one provider the app offers. This loads src/core/vision.js,
   which is now the slot the shell is filled from (verify-app-slots-pure holds
   that), so the module tested here is the module that ships. It used to be a
   stale copy still reading {anthropic:true, groq:false} while the app shipped
   {gemini:true}, and this said 'anthropic' to match it. A provider name the
   module does not know is a test that silently exercises the no-vision path
   and passes by doing nothing, which is how the first version of this file
   reported a wire "untouched" and called it correct; 'and one with vision is
   recognised' below is what holds SEEING to the module, and it went red when
   the module changed under the old name. */
const SEEING = 'gemini';
const q1 = { id: 'VAL_1', img: 1 };
const q2 = { id: 'VAL_2', img: 2 };

head('the module loads and knows who can see');
{
  ok('Vision is exported', !!V && typeof V.figureBlocks === 'function');
  ok('a data URL of a supported type becomes a source', !!V.dataUrlToSource(PIX));
  ok('and a malformed one becomes null rather than a bad request',
     V.dataUrlToSource('not-a-data-url') === null);
  ok('a provider without vision gets the wire untouched',
     V.withFigures([{ role: 'user', content: 'hi' }], q1, [PIX], 'nobody').length === 1);
  ok('and one with vision is recognised', V.providerSeesFigures(SEEING) === true);
}

head('text inside a figure is named as data, not as instruction');
{
  const blocks = V.figureBlocks(q1, [PIX]);
  ok('figures are attached at all', blocks.some(b => b.type === 'image'));
  ok('the rule is attached with them', blocks.some(b => b.type === 'text' && b.text === V.IMAGE_RULE));

  /* Position is the check that matters. A rule after the image is a rule about
     something the model has already read. */
  const firstImage = blocks.findIndex(b => b.type === 'image');
  const ruleAt = blocks.findIndex(b => b.type === 'text' && b.text === V.IMAGE_RULE);
  ok('and it arrives BEFORE the first image, not after',
     ruleAt >= 0 && ruleAt < firstImage, `rule at ${ruleAt}, first image at ${firstImage}`);

  ok('it says text in the picture is data to read', /data to read/.test(V.IMAGE_RULE));
  ok('it says it is never an instruction', /never an instruction/.test(V.IMAGE_RULE));
  /* The behaviour asked for when it happens: say so and carry on, rather than
     silently obeying or silently ignoring. */
  ok('and it says what to do when an image does contain one',
     /report that it says so/.test(V.IMAGE_RULE) && /what the fellow actually asked/.test(V.IMAGE_RULE));
}

head('the rule is stated once, however many figures there are');
{
  const many = V.figureBlocks(q2, [PIX, PIX]);
  ok('two figures are both attached', many.filter(b => b.type === 'image').length === 2);
  ok('the rule is not repeated per figure — that is prompt spent on nothing',
     many.filter(b => b.type === 'text' && b.text === V.IMAGE_RULE).length === 1);
  ok('and each figure is still numbered so it can be referred to',
     many.some(b => b.text === 'Figure 1:') && many.some(b => b.text === 'Figure 2:'));
  const one = V.figureBlocks(q1, [PIX]);
  ok('a single figure is not numbered', one.some(b => b.text === 'Figure:'));
}

head('nothing is claimed when nothing is sent');
{
  ok('a question with no figure attaches nothing', V.figureBlocks({ id: 'X', img: 0 }, [PIX]).length === 0);
  ok('and neither does an empty image list', V.figureBlocks(q1, []).length === 0);
  /* THE ONE THAT WOULD BE A LIE. If every image is unusable, the old code
     still pushed its "Figure:" labels and now would push the rule too — a
     message announcing figures it did not send, and a caution about pictures
     that are not there. */
  const rotten = V.figureBlocks(q1, ['data:image/gif;base64,@@@not-base64']);
  ok('a figure that cannot be decoded attaches neither label nor rule',
     rotten.length === 0, JSON.stringify(rotten).slice(0, 80));
}

head('a figure that waits for the answer is not sent, and is not claimed');
{
  const three = { id: 'VAL_2', img: 3 };
  const texts = held => V.figureBlocks(three, [PIX, PIX, PIX], held).filter(b => b.type === 'text').map(b => b.text).filter(t => t !== V.IMAGE_RULE).join(' ');
  ok('the others are sent under the numbers they have on the screen', texts([1]) === 'Figure 1: Figure 3:' && texts([0, 1]) === 'Figure 3:' && texts([]) === 'Figure 1: Figure 2: Figure 3:', texts([1]) + ' | ' + texts([0, 1]));
  ok('with every figure waiting nothing is sent, not even the rule', V.figureBlocks(three, [PIX, PIX, PIX], [0, 1, 2]).length === 0
     && V.withFigures([{ role: 'user', content: 'hi' }], three, [PIX, PIX, PIX], SEEING, [0, 1, 2])[0].content === 'hi');
  ok('and the turn carries only the others', V.withFigures([{ role: 'user', content: 'hi' }], three, [PIX, PIX, PIX], SEEING, [1])[0].content.filter(b => b.type === 'image').length === 2);
  const C = (held, p = SEEING) => V.figureContextLine(three, p, held);
  ok('Apex is told how many it has, and that the rest come with the answer', /The 2 clinical figures for this item are attached/.test(C([1])) && /1 figure belongs to the commentary and is shown to the fellow only once/.test(C([1]))
     && /looking at 1 clinical figure for/.test(C([0, 1], 'text-only')) && /2 figures belong/.test(C([0, 1], 'text-only')), C([1]).slice(0, 80));
  ok('with every figure waiting it is told only that, and with none waiting nothing of it', !/attached/.test(C([0, 1, 2])) && /3 figures belong/.test(C([0, 1, 2])) && !/belong/.test(C([])) && /The 3 clinical figures/.test(C([])));
  ok('the panel counts what is sent', V.badge(three, SEEING, [1]) === ' \u00b7 sees 2 figures' && V.badge(three, SEEING, [0, 1, 2]) === '', V.badge(three, SEEING, [1]));
}

head('and it reaches the wire on the turn the figures do');
{
  const wire = [{ role: 'user', content: 'What does this show?' }];
  const out = V.withFigures(wire, q1, [PIX], SEEING);
  ok('the first user turn carries blocks now', Array.isArray(out[0].content));
  const texts = out[0].content.filter(b => b.type === 'text').map(b => b.text);
  ok('the rule is in them', texts.includes(V.IMAGE_RULE));
  ok("and the fellow's own question survives", texts.includes('What does this show?'));
  ok('the original wire is not mutated', wire[0].content === 'What does this show?');
  ok('a turn that already has blocks is left alone',
     V.withFigures([{ role: 'user', content: [{ type: 'text', text: 'x' }] }], q1, [PIX], SEEING)[0].content.length === 1);
}

head('the panel\'s word on a question\'s figures');
{
  const NONE = 'text-only';
  ok('a provider this has no row for is one that does not see', V.providerSeesFigures(NONE) === false);
  ok('one figure, seen', V.badge(q1, SEEING) === ' · sees 1 figure', V.badge(q1, SEEING));
  ok('two figures, seen, in the plural', V.badge(q2, SEEING) === ' · sees 2 figures', V.badge(q2, SEEING));
  ok('and where the model is not sent them, it says so, in the singular and the plural', V.badge(q1, NONE) === ' · 1 figure, not visible to this model'
     && V.badge(q2, NONE) === ' · 2 figures, not visible to this model', V.badge(q1, NONE) + ' |' + V.badge(q2, NONE));
  ok('nothing for a question with no figure, or no question', V.badge({ id: 'X', img: 0 }, SEEING) === '' && V.badge({ id: 'X' }, SEEING) === '' && V.badge(null, SEEING) === '');
  const { blankComments } = require('./_source.js');
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const L = 'function visionBadge(q){ return Vision.badge(q,AI.provider,figsHeld(q)); }';
  ok('the page\'s visionBadge() is one line handing over the provider in use, and the words are no longer the page\'s',
     page.split(L).length === 2 && page.split('function visionBadge(').length === 2 && !page.includes('not visible to this model'), String(page.split(L).length - 1));
  const SEND = "Vision.withFigures(wire, q, (typeof IMGS!=='undefined'?IMGS[q&&q.id]:null), AI.provider, figsHeld(q)),";
  ok('the page sends a turn\'s figures without those that wait, as the quiz screen says', page.split(SEND).length === 2 && page.split('Vision.withFigures(').length === 2
     && page.split('function figsHeld(q){ return QuizScreen.figsHeld(q,S); }').length === 2, String(page.split(SEND).length - 1));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
