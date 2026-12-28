# Security review of the Worker and its settings, 28 December 2026

A dated record of `d3adda49` and the change that carries this file, not a
maintained claim. It covers the hosted relay (`src/worker/apex.js`), what
stands in front of the licensed files, the settings checker, the roadmap Worker,
the workflows and the owner-local API's exposure. Nothing was deployed, and no
Cloudflare setting was changed. What a live account holds is not written here:
this repository is public.

## Found and fixed

| | Finding | Evidence | Fix |
|---|---|---|---|
| S1, medium | **The hosted key could reach a guest.** The relay passed a provider's refusal on as it came. Google's refusal of a suspended key quotes the key, in the message and in `details[].metadata.containerInfo`, and the app shows a relay 403 in the provider's words. | Reproduced on the handler with a refusal of that shape, on the model list and on a generation. The shape is from reports on Google's developer forum; no real key was used, and no leak was observed. The key quoted is a suspended one, which is why this is not rated higher. | `refusalFrom()` reads a refusal up to 64 KB and takes the key out. Status, `Retry-After` and the rest of the text are kept. Answers are still streamed unread. |
| S2, low | **`content/` was marked public.** The files that need a signed identity kept the `public` that Pages gives every asset. They were already revalidated each time, so no exposure was seen. | A signed request for `content/questions.json` came back `public, max-age=0, must-revalidate`. | `private`, with the same revalidation. The shell is unchanged. |
| S3, low | **One person, several minute allowances.** With no roles set, the per-minute limit counted an address as it was spelled; the daily count did not. | Three spellings of one address were served 200, 200, 200 against a limit of one. | Both counts read the address in one case, trimmed. |
| S4, medium | **The settings checker missed a setting that does nothing.** With the owner named under the retired `SYSTOLE_OWNER_EMAIL`, roles are off and nobody is the owner, and `npm run worker-policy` found nothing to say. | Run on a settings file of that shape. | It warns of any variable the Worker's own code does not read. |

Each new check was run against the code before its fix and failed there. The
minute-count and settings checks also run against a Worker broken on purpose.

## Looked at, and left as it is

- **Identity.** It comes only from the token Access signs: signature, issuer,
  audience, expiry and email are checked in the Worker, and it refuses when the
  Access variables are missing. A typed email header names nobody. Hidden
  buttons grant nothing: no write route exists, and a request to write is
  refused to everyone but the owner, who is told there is none.
- **Session binding.** The Worker adds none. The cookie is Access's; its
  binding cookie, `HttpOnly` and `SameSite` are settings of the Access
  application. A token stays valid to the Worker until its expiry, so taking a
  person off the policy is enforced by Access in front, not by the Worker.
- **Baked pearls** (`REF_PEARLS`) stay in `app.js`, outside `content/`. They are
  positions and scores, with no note text. Not a leak.
- **Study data in D1.** There is none: only counters. Notes, cards and chats
  live on the device, so a preview cannot write over anyone's progress.
- **Storage** (`src/core/store.js`): migration, two windows, a write that never
  finishes and a read that fails were read through. No defect was reproduced.
- **ChromaDB advisories** (GHSA-f4j7-r4q5-qw2c, GHSA-36p7-vc44-83pf,
  GHSA-2wm9-hf6c-p5cr, GHSA-xph7-9rjv-w5fr). They are in Chroma's HTTP server.
  The owner-local tutor opens the database in its own process
  (`PersistentClient`) and never starts that server. No fixed version exists.
  Do not run `chroma run` with this package; take the fix when there is one.
- **The roadmap is public on purpose.** Its Worker serves one file of this
  public repository, takes no input and holds no key. Hiding it would hide
  nothing.
- **Workflows.** Actions are pinned by commit, none runs on
  `pull_request_target`, and none reads a repository secret.

## The contract the page relies on

The page and the Worker are changed by different people. Either side changes
one of these only with the other's agreement.

| | |
|---|---|
| Identity | `GET /api/apex/identity` → `{ email, owner, role? }`. `owner` is the site's label. `role` is `owner` or `guest`, and is absent while `APEX_OWNER_EMAIL` is unset: absent means "not known", never "owner". It is for display; it grants nothing. |
| Study routes | `/api/apex/{gemini,claude}/{models,stream,generate}`, model in `?model=`. Same origin only. |
| Refusals | `{ error: { message } }`, with `details` where a provider sent them. A provider's status and `Retry-After` are kept. `[redacted]` in a message stands for the hosted key. |
| The site's own limits | 429 and 403 in the words `ProviderError.site()` matches. Change the words on both sides together. |
| Signed-out | Access answers with its sign-in page, often as 200 HTML. The Worker's own refusal is 403 or 503 in JSON. |
| Caching | `/api/apex/*` is `private, no-store` and the service worker never answers it. `content/*` is `private` and revalidated; the offline copy is the service worker's. |
| Offline | Nothing the Worker adds may be needed to open the app or a saved bank offline. |

## Left for the page's owner

- `scripts/build-pwa.js` says in the service worker's comment that an Access
  session lapses after 24 hours. That length is a setting, so the comment should
  not name one.
- The synthetic split build's shell is within 9 KiB of its 360 KiB transfer
  budget. Measure before adding to `app.js`.

## Before a deploy

1. Type the dashboard's settings into a file and run `npm run worker-policy`.
2. Follow [IPAD.md](IPAD.md), "Check every host before a private release".
3. Run the release gate and `npm run predeploy` on the owner's laptop
   ([BUILD.md](BUILD.md), "Before the upload").

To go back, deploy the previous build. This change stores nothing and changes no
binding, so there is nothing to undo.
