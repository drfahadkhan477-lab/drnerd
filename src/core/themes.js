/* ═════════════════════════════════════════════
   themes.js — the app's themes, and which one a saved choice is (docs/ROADMAP.md, E1).

   A theme is a mode (which drives every existing component style) paired with
   a palette (which recolours the core tokens). 'auto' follows the system.
   The preview swatch is defined in app/css/tokens.css. The bar color is
   used for the browser theme-color meta tag.

     LIST, byId               every theme, in the order the menu shows them, and by id
     def(saved)               the theme a saved choice is: its id; an old name (OLD), the theme it now is; anything
                              else Auto
     OLD                      the old names and the themes they now are
     isDark(t, systemDark)    whether t is drawn dark; for Auto, what systemDark() says (asked only then)
     followsSystem(t)         true only while the theme has no opinion of its own
     next(id)                 the theme after id, round to the first
     SHELVES, shelf(t)        Settings' four shelves, [key, heading], and the one t stands on
     PAIRS, pairOf(key)       Auto's pairs, [key, name, light id, dark id], and the one a key names (Systole's else)
     resolve(t, key, dark)    the theme Auto is drawn as under that pair; any other theme, itself

   They were app/systole.html's THEMES, THEME_BY_ID, themeDef(), themeIsDark(), themeFollowsSystem() and the step
   in cycleTheme(), moved unchanged but for what they read of the page (S.theme, matchMedia), which they are now
   handed. The page keeps each name but cycleTheme(), which nothing called and E1 part 7b removed; next() has no
   caller in the page since. The script that adopts the saved theme before anything paints has its own
   small map, because it runs ahead of this; tests/verify-themes-pure.js holds the two to each other.

   Pure: no DOM, no clock, no storage. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

/* EACH KEPT CORRECT (docs/ROADMAP.md, D6): Auto, one light, one dark and the high-contrast one, the floor the
   roadmap set in November 2026; Nocturne and Monitor, which the owner brought back in December 2026; and eight more the
   owner chose that month: Flexoki, Catppuccin and Nord, each light and dark, and Amber and Ink for reading at night (a
   ninth, Soft Dark, was folded into Flexoki Dark, which it nearly was: near black, with a teal accent); and Foundry, dark brass made for the mechanical heart, which the owner handed to Claude to design (December
   2026, docs/DESIGN-PLAN.md, D2). Every palette multiplies the contrast and floor checks, so each one the list holds is
   read by them. */
const DAYLIGHT_BAR='#EFF3F8';
const LIST=[
  {id:'auto',     name:'Auto',      group:'light', mode:'auto',  palette:null,        bar:'#0A1628'},
  {id:'daylight', name:'Daylight',  group:'light', mode:'light', palette:null,        bar:DAYLIGHT_BAR},
  {id:'paper',    name:'Paper',     group:'light', mode:'light', palette:'paper',     bar:DAYLIGHT_BAR},
  {id:'flexoki',  name:'Flexoki',   group:'light', mode:'light', palette:'flexoki',   bar:DAYLIGHT_BAR},
  {id:'latte',    name:'Catppuccin Latte', group:'light', mode:'light', palette:'latte', bar:DAYLIGHT_BAR},
  {id:'nord',     name:'Nord Snow', group:'light', mode:'light', palette:'nord',      bar:DAYLIGHT_BAR},
  {id:'amber',    name:'Amber',     group:'light', mode:'light', palette:'amber',     bar:DAYLIGHT_BAR},
  {id:'midnight', name:'Midnight',  group:'dark',  mode:'dark',  palette:null,        bar:'#0A1628'},
  {id:'nocturne', name:'Nocturne',  group:'dark',  mode:'dark',  palette:'nocturne',  bar:'#0E0B1A'},
  {id:'monitor',  name:'Monitor',   group:'dark',  mode:'dark',  palette:'monitor',   bar:'#07110D'},
  {id:'flexokidark', name:'Flexoki Dark', group:'dark', mode:'dark', palette:'flexokidark', bar:'#100F0F'},
  {id:'mocha',    name:'Catppuccin Mocha', group:'dark', mode:'dark', palette:'mocha', bar:'#181825'},
  {id:'nordnight', name:'Nord Night', group:'dark', mode:'dark', palette:'nordnight',  bar:'#242933'},
  {id:'ink',      name:'Ink',       group:'dark',  mode:'dark',  palette:'ink',       bar:'#000000'},
  {id:'foundry',  name:'Foundry',   group:'dark',  mode:'dark',  palette:'foundry',   bar:'#14100C'},
  {id:'contrast', name:'Contrast',  group:'dark',  mode:'dark',  palette:'contrast',  bar:'#060606'},
];
const byId=Object.fromEntries(LIST.map(t=>[t.id,t]));
/* Only the table's own themes: a saved "constructor" or "__proto__" (a restored backup's theme is any string) found
   what every object inherits, and the page drew no theme at all. */
const own=k=>typeof k==='string'&&Object.prototype.hasOwnProperty.call(byId,k)?byId[k]:null;
/* What a choice saved under an old name now is. The bare 'dark' and 'light' came first; the three still retired from D6,
   and Soft Dark after them (the owner's choice, December 2026), are each the kept theme of their own lightness, so nobody's page changes from light to dark, or back, on upgrade. */
const OLD={dark:'midnight',light:'daylight',
  slate:'daylight',parchment:'daylight',cathlab:'midnight',softdark:'flexokidark'};
function def(saved){ return own(saved)||own(Object.prototype.hasOwnProperty.call(OLD,saved)?OLD[saved]:null)||byId.auto; }
function isDark(t, systemDark){
  if(t.mode==='dark')return true;
  if(t.mode==='light')return false;
  return !!(systemDark&&systemDark());
}
/* True only while the chosen theme has no opinion of its own. Every other
   theme is a decision, and a decision is not revisited because the sun set. */
function followsSystem(t){ return !t || t.mode==='auto'; }
function next(id){ const i=LIST.findIndex(t=>t.id===id); return LIST[(i+1)%LIST.length].id; }

/* One theme's row in Settings: a radio item, checked and in the tab order when it is the theme in use (currentId), its
   swatch, its name escaped, and the check. It was the page's themeOptHtml(), one line now handing over themeDef().id and
   the page's escape and icons. */
function optHtml(t, currentId, kit) {
  const e = kit.e, icon = kit.icon;
  const on=currentId===t.id;
  return `<button class="theme-opt${on?' on':''}" role="menuitemradio" tabindex="${on?0:-1}" aria-checked="${on}"
    data-theme-id="${t.id}" data-action="setTheme">
    <span class="theme-sw" aria-hidden="true"><i class="pv-hero"></i><i class="pv-q"></i><i class="pv-b"></i><i class="pv-l"></i><i class="pv-a"></i></span>
    <span class="tk">${e(t.name)}</span>
    <span class="tc">${icon('check')}</span></button>`;
}

/* The shelves Settings sets the themes on (docs/DESIGN-PLAN.md, D3): light and dark by mode, and apart from both the
   two made for reading at night and the one made for low vision. Every theme is on exactly one
   (tests/verify-themes-pure.js). */
const SHELVES=[['light','Light'],['dark','Dark'],['night','Night reading'],['access','Accessibility']];
const NIGHT={amber:1,ink:1}, ACCESS={contrast:1};
function shelf(t){ return ACCESS[t.id]?'access':NIGHT[t.id]?'night':t.group; }

/* Auto pairs (docs/DESIGN-PLAN.md, D4): what Auto follows the device between. Systole's own pair is Auto as it always was,
   the prefers-color-scheme rules deciding; another pair draws its light theme by day and its dark one by night. Kept on
   the device (PAIR_KEY); the script that paints first holds the same pairs (tests/verify-themes-pure.js). */
const PAIR_KEY='systole.autopair';
const PAIRS=[['systole','Systole','daylight','midnight'],['flexoki','Flexoki','flexoki','flexokidark'],
  ['catppuccin','Catppuccin','latte','mocha'],['nord','Nord','nord','nordnight']];
function pairOf(key){ for(const p of PAIRS) if(p[0]===key) return p; return PAIRS[0]; }
/* The theme Auto is drawn as under the pair keyed: itself for Systole's, else the pair's light or dark theme, as
   systemDark() says (asked only then). Any theme but Auto is itself. */
function resolve(t, key, systemDark){
  const p=pairOf(key);
  if(!t||t.mode!=='auto'||p[0]==='systole') return t;
  return byId[systemDark&&systemDark()?p[3]:p[2]];
}

root.Themes = { optHtml, SHELVES, shelf, PAIR_KEY, PAIRS, pairOf, resolve, LIST, byId, def, isDark, followsSystem, next, OLD: Object.freeze(Object.assign({}, OLD)) };

})(typeof window !== 'undefined' ? window : this);
