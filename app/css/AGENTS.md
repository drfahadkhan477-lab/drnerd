# Stylesheets

The root `AGENTS.md` applies here too. Shared tokens live in `tokens.css`
(`tests/verify-cssvars-pure.js`); a new hex colour goes there
(`tests/verify-hexcolours-pure.js`).

- **A hover style is asked for only where a device can hover.** On a touch
  screen the element that was tapped keeps matching `:hover` until something
  else is tapped, so every `:hover` rule goes inside `@media (hover:hover)` (the
  primary input; `any-hover` is not a guard). `tests/verify-hover-pure.js` reads
  every shipped stylesheet, `tests/verify-taps.js` walks the Systole app's as
  the engine holds them, and both decide what a guard is through
  `tests/_hover.js`.
- **CSS newer than the floor is classified, and has its fallback.** A Safari
  older than a feature skips the declaration, or the whole rule that holds an
  unknown pseudo-class, and says nothing; a plain value written before a
  declaration with a `var()` in it is no fallback, because that one is judged
  when the page is drawn. `tests/css-floor-table.json` lists every feature the
  stylesheets use, and the scripts and pages write inline, with the first iOS
  Safari that reads it, and `tests/verify-floor-css-pure.js` fails on a use that
  is not in it, or whose row's claim (an `@supports not` rule after the rule, an
  older value before it, a split selector list, no use) is not so.
  `tests/verify-floor.js` draws the app with those features made unknown.
  `scripts/css-floor-table.js` writes a row; it needs MDN's browser-compat-data,
  which is not a dependency (`docs/BUILD.md`, "When a stylesheet uses CSS that
  the floor does not read").
- **A dark rule needs its Auto twin.** Auto on a dark device has no
  `data-theme`: a rule written for `html[data-theme="dark"]` alone leaves it
  with the light value. Pair it with
  `@media(prefers-color-scheme:dark){html:not([data-theme]) …}`, as `tokens.css`
  does for `--glass`. `tests/verify-contrast.js` reads Auto on a dark device.
