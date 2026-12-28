/* ═════════════════════════════════════════════
   echoscreen.js — Echo Studio's wiring: putting the screen on the page, loading its code the first time, the three
   listeners the page puts on the document for it, and the repaint of its results (docs/ROADMAP.md, E1).

   EchoUI (src/ui/echo.js) writes the screen's markup; this is what the page does with it. It is written into the
   page's own script, not beside EchoUI, because the split build lifts EchoUI and the modules it works with into vendor/ and
   loads them when the screen is first drawn (scripts/build-pwa.js), while these listeners are on the document from
   the start. What the live picture's own buttons do is loaded with it (src/ui/echocontrols.js).

     install(doc, env)   the three listeners, added to doc once and in this order, so a render that replaces the panel
                         leaves no listener dead and needs none attached again:
                           a tap on a tab or a disease: it is chosen, the screen drawn again, and focus put back on
                             the control of that name in the new markup
                           an arrow key, Home or End on a tab: focus moves along the tabs and none is chosen (manual
                             activation; Enter and Space are the button's own)
                           typing in a field: its number kept, or the field forgotten when it holds none, and the
                             results alone drawn again, so the field typed in is not rebuilt under the caret
     repaint(doc, env)   the results block (.echo-out) drawn again from the fields, where there is one, with the fields as
                         they were before the last change (echo.was), for where each scale's pin slides from; and the Clear
                         button, which is outside it, on or off with them
     mount(doc, env)     at the end of every draw of the page: the live picture put back on the screen, or taken off it,
                         by EchoControls once it is there

     loader()                   a load's state, { state: 'idle' }: then 'loading', and 'ready' or 'failed'
     screenHtml(doc, load, env) the screen's markup: EchoUI's, once it is there. Before, where the split build left
                                the file's name, the first drawing loads it, once, and draws the screen again when it
                                is in, if the screen is still Echo's; until then a line saying it is loading, and
                                after a load that failed, one saying so with a Retry that goes in again
     go(load, env, o)           the way in: a load that failed is let go, so it is tried again, and the screen shown. o is how it
                                was come to: want, below; question, true from a question, which its first button goes back
                                to; only, the hearts alone that are listed, a chapter's. Without o it is none of these

     askDue(load, env)          from Home: an unknown heart, which is the one longest due while any is
     fromQuestion(load, env)    from an answered question: the heart it is about, or its chapter's; nothing where it has none
     toQuestion(env)            back to that question as it was left, or Home where there is none

   env is what they use of the page, each asked when it is used:
     env.echo()      the page's ECHO: the tab, the disease, what the picture shows of it, and the fields
     env.ui()        EchoUI, once it is there
     env.controls()  EchoControls, once it is there
     env.render()    the page's render()
     env.repaint()   the page's echoRepaintResults()
     env.src()       the file the split build left EchoUI in (window.ECHO_SRC), or nothing where it is in the page
     env.screen()    the screen the page is on
     env.show()      the page's own way of putting Echo on: S.screen set, and render()
     env.state()     the page's S; env.home() goHome(); env.about(q) the heart a question is about (EchoStudy.forQuestion)
     env.hearts()    the hearts due for review and the version each was last asked in (src/core/echostudy.js), for echo.review
     env.heartNamed(q)   the study record's side of a heart being named: when it is back, in words, or ''

   echo.want, { what, value }, is a step asked for from another screen: an unknown heart, or the heart a question is about. It is
   taken at the first drawing that has EchoUI, for the split build may still have to load it.

   They were the page's buildEchoScreen(), goEcho(), echoRepaintResults() and the document.addEventListener calls below
   them; the page keeps the three names as one line each, and installs the listeners where it added them.
   tests/verify-echoscreen-pure.js holds them over a document of its own, and verify-echo and verify-pwa (the split build's
   late load) in a browser.

   No DOM of its own: what it touches is the document it is handed. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function repaint(doc, env){
  var out = doc.querySelector('.echo-out'), clear = doc.querySelector('[data-echo-do="clear"]');
  if (out) out.innerHTML = env.ui().resultsHtml(env.echo().fields, env.echo().was, env.echo().from);
  if (clear) clear.disabled = !Object.keys(env.echo().fields).length;
}

function mount(doc, env){
  var controls = env.controls();
  if (controls) controls.mount(doc, env);
  /* Cath lab and teaching solve Circulation only when those tabs are open.
     They are not EchoControls: that module stays the live picture. */
  var win = env.win && env.win();
  if (win && win.EchoCathUI) win.EchoCathUI.mount(doc, env);
  if (win && win.EchoSoundUI) win.EchoSoundUI.mount(doc, env);
  if (win && win.EchoTeachUI && win.EchoTeachUI.mount) win.EchoTeachUI.mount(doc, env);
}

function install(doc, env){
  /* Delegated once, from the document, so a render that replaces the panel
     cannot leave a dead listener behind or need a live one re-attached. */
  doc.addEventListener('click', function(e){
    var el = e.target && e.target.closest ? e.target.closest('[data-echo-tab],[data-echo-disease]') : null;
    if (!el) return;
    var echo = env.echo();
    if (el.hasAttribute('data-echo-tab')) { echo.tab = env.ui().tabId(el.getAttribute('data-echo-tab')); if (el.getAttribute('data-echo-tab') === 'visual') echo.mode = '2d'; }
    else env.ui().step(echo, 'disease', el.getAttribute('data-echo-disease'));
    var attribute = el.hasAttribute('data-echo-tab') ? 'data-echo-tab' : 'data-echo-disease';
    var value = el.getAttribute(attribute);
    env.render();
    var replacement = doc.querySelector('[' + attribute + '="' + value + '"]');
    if (replacement) replacement.focus();
  });

  // Manual tab activation: arrows move focus, Enter/Space use the native button.
  doc.addEventListener('keydown', function(e){
    var el = e.target;
    if (!el || !el.matches || !el.matches('[data-echo-tab]')) return;
    var tabs = Array.prototype.slice.call(el.parentNode.querySelectorAll('[data-echo-tab]'));
    var i = tabs.indexOf(el), next;
    if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (i + tabs.length - 1) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    else return;
    e.preventDefault();
    tabs.forEach(function(t, n){ t.tabIndex = n === next ? 0 : -1; });
    tabs[next].focus();
  });

  doc.addEventListener('input', function(e){
    var el = e.target;
    if (!el || !el.getAttribute || !el.hasAttribute('data-echo-field')) return;
    var id = el.getAttribute('data-echo-field');
    var n = parseFloat(el.value);
    /* Absent, not zero. An empty field means "not measured", and the module
       below reports that as missing rather than computing from a nought. */
    var echo = env.echo();
    echo.was = Object.assign({}, echo.fields);
    if (typeof n === 'number' && isFinite(n)) echo.fields[id] = n;
    else delete echo.fields[id];
    env.repaint();
  });
}

function loader(){ return { state: 'idle' }; }

function screenHtml(doc, load, env){
  var ui = env.ui();
  if(ui){
    const echo = env.echo(), want = echo.want;
    if(env.hearts) echo.review = env.hearts();
    if(want){ echo.want = null; echo.tab = 'reference'; ui.step(echo, want.what, want.value); }
    return ui.screenHtml(echo, env.icon);
  }
  if(load.state === 'idle' && env.src()){
    load.state = 'loading';
    var script = doc.createElement('script');
    script.src = env.src();
    script.onload = script.onerror = function(){
      load.state = env.ui() ? 'ready' : 'failed';
      if(load.state === 'failed') script.remove();
      if(env.screen() === 'echo') env.render();
    };
    doc.head.appendChild(script);
  }
  if(load.state === 'failed') return '<p role="status">Echo Studio could not load.</p><button class="btn" type="button" data-action="goEcho">Retry</button>';
  return '<p role="status">Loading Echo Studio…</p>';
}

function go(load, env, o){
  const echo = env.echo(), way = o || {};
  echo.want = way.want || null; echo.question = !!way.question; echo.only = way.only || null;
  if(load.state === 'failed') load.state = 'idle';
  env.show();
}

function askDue(load, env){ go(load, env, { want: { what: 'blind', value: Math.random } }); env.toTop(); }
function fromQuestion(load, env){
  const now = env.state(), q = now.questions[now.qIdx], at = q && env.about(q); if(!at) return;
  go(load, env, { want: { what: 'disease', value: at.hearts[0] }, question: true, only: at.hearts.length > 1 ? at.hearts : null }); env.toTop();
}
function toQuestion(env){
  const now = env.state(); if(!now.questions.length){ env.home(); return; }
  now.screen = 'quiz'; env.render(); env.toTop();
}

root.EchoScreen = { askDue: askDue, fromQuestion: fromQuestion, toQuestion: toQuestion, install: install, repaint: repaint, mount: mount, loader: loader, screenHtml: screenHtml, go: go };

})(typeof window !== 'undefined' ? window : this);
