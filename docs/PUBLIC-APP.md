# The public app

Systole for anyone, on the open web and then on Google Play. The owner's
decisions (9 December 2026):

- **Questions: import only.** The public app ships no questions. A user
  imports a bank they have the right to use. The licensed ACCSAP bank is
  never part of it, and the owner's private build and deploy are unchanged.
- **Apex: bring your own key.** No relay and no key of the owner's. A user
  types their own key, which is kept on their device and sent only to that
  provider.
- **Google Play first**, as a Trusted Web Activity around the public site.
  The App Store comes later and needs a Mac.

## Building it

```sh
npm run build:public      # → build/public/dist, and build/public/public-sample-content.zip
npm run serve -- 8080 build/public/dist   # or: node scripts/serve.js 8080 build/public/dist
```

`scripts/build-public.js` needs no export. It builds around an invented bank
(`scripts/synthetic-export.js`) only because the build's inputs need a bank;
`build-pwa.js --no-content` takes the bank out of the upload. Every step
writes under `build/public/`, so on the owner's laptop it cannot replace
`content/`, `dist/`, `build/systole.html` or `source/`'s package.

`build-pwa.js --public` (which needs `--no-content`, `--content` and `--out`)
differs from the owner's code-only build in four ways:

| | Owner's build | Public build |
|---|---|---|
| `_worker.js` (Apex relay, Access check) | ships | not shipped |
| Header policy | set by the Worker | `_headers` |
| Apex | hosted Gemini or Claude, or a typed key | a typed Gemini key only (`ApexWire.noRelay`) |
| Import screen | names `tools/pack-content.js` | addressed to anyone |

`build-public.js` then reads back what it wrote and refuses the build if it
finds a bank, figures, notes, a `_worker.js`, no `_headers`, or a flag that
did not reach the app or loader. `tests/verify-public-pure.js` holds those
refusals and `build-pwa.js`'s guards; `verify-apexwire-pure` and
`verify-apexsetup-pure` hold what the flag does to Apex.

`public-sample-content.zip` is the invented bank, packed for import. It holds
placeholder text, not medicine. Use it to test the app and give it to a
store reviewer.

## What is left, in order

1. **Done: the public build** (this document's first PR).
2. **Done: a user's own bank, imported in the app.** The import screen
   takes a CSV, TSV or JSON file, or a .zip of one with a `figures/` folder,
   as well as a package. `src/core/bankimport.js` is
   `scripts/import-bank.js`'s reader, moved so that the app runs it too; the
   app turns the file into a package and checks it with `BankPack.validate`
   like any other. The bank is named after the file. A file with no chapter
   column puts every question in a chapter of that name. The columns are
   listed at the head of `scripts/import-bank.js`.
   `verify-bankimport-pure` and `verify-bankstore` hold this.
3. **Done: Home with a bank that has no notes.** An imported bank has no
   reference notes, so Home has no pearl. On an iPad on its side the
   question and the introduction ran under the hero, and upright they
   filled only the left half. Two CSS rules lost on specificity;
   `verify-homepager` now measures Home with no pearl at four iPad sizes.
4. **A public host.** Create a Cloudflare Pages project separate from the
   Access-protected `systole` project, with no Access and no secrets, and
   deploy `build/public/dist` to it. Add a privacy policy (nothing is
   collected; Apex requests go from the device to the provider the user
   chose), terms, and a medical-education disclaimer. Decide whether the
   header keeps the owner's name and credentials.
5. **Android.** Generate a Trusted Web Activity with Bubblewrap from the
   public site's manifest. Serve `/.well-known/assetlinks.json` with the
   signing key's fingerprint, and build the AAB. The owner holds the
   upload key; Play App Signing holds the app key.
6. **Google Play.** A developer account ($25 once). The store listing,
   screenshots, data-safety form, content rating, and a closed test.
   Google requires new personal accounts to run a closed test with a
   minimum number of testers for a minimum period before production; read
   the current numbers in Play Console when the account is made.
7. **Later.** A Claude key as well as a Gemini key in the public build
   (today only hosted Claude exists). The App Store via Capacitor, built on a
   Mac. The 320 KB shell budget (`verify-pwa`) is measured on the full split
   build. The code-only build is larger because it also carries the zip
   reader, the bank store and the importer, and nothing checks it against
   that budget yet.

## Rules that stay

- Nothing licensed enters the public build, its sample, its host or its
  store listing. The leak guard and `publicProblems()` are the checks.
- The public host holds no secret. A key in the public app is always the
  user's own, on their device.
- The owner's private build and deploy (`npm run build`, `npm run pwa`, the
  `systole` Pages project) do not change.
