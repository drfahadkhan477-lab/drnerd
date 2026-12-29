# Security and storage review, 28 December 2026

A dated record of `d3adda49` and the change that carries this file, not a
maintained claim. It covers the hosted relay (`src/worker/apex.js`), what
stands in front of the licensed files, the settings checker, the roadmap Worker,
the workflows, the owner-local API's exposure, and how study records are kept
(`src/core/store.js`, `bankstore.js`, `bankseal.js`, and the backup's restore). Nothing was deployed, and no
Cloudflare setting was changed. What a live account holds is not written here:
this repository is public.

## Found and fixed

| | Finding | Evidence | Fix |
|---|---|---|---|
| S1, medium | **The hosted key could reach a guest.** The relay passed a provider's refusal on as it came. Google's refusal of a suspended key quotes the key, in the message and in `details[].metadata.containerInfo`, and the app shows a relay 403 in the provider's words. | Reproduced on the handler with a refusal of that shape, on the model list and on a generation. The shape is from reports on Google's developer forum; no real key was used, and no leak was observed. The key quoted is a suspended one, which is why this is not rated higher. | `refusalFrom()` reads a refusal up to 64 KB and takes the key out. Status, `Retry-After` and the rest of the text are kept. Answers are still streamed unread. |
| S2, low | **`content/` was marked public.** The files that need a signed identity kept the `public` that Pages gives every asset. They were already revalidated each time, so no exposure was seen. | A signed request for `content/questions.json` came back `public, max-age=0, must-revalidate`. | `private`, with the same revalidation. The shell is unchanged. |
| S3, low | **One person, several minute allowances.** With no roles set, the per-minute limit counted an address as it was spelled; the daily count did not. | Three spellings of one address were served 200, 200, 200 against a limit of one. | Both counts read the address in one case, trimmed. |
| S4, medium | **The settings checker missed a setting that does nothing.** With the owner named under the retired `SYSTOLE_OWNER_EMAIL`, roles are off and nobody is the owner, and `npm run worker-policy` found nothing to say. | Run on a settings file of that shape. | It warns of any variable or secret name the Worker's own code does not read. |
| D1, high | **A window that could not save erased what another had saved.** When the database refuses a window, its notes, ink or chats go to a copy in `localStorage`, which the next launch took over the database. What a second window had saved there in the meantime was gone. | Reproduced for all three, whichever window saved first. | Beside the copy goes a record of what its window had seen of the database, as short hashes. With it the two are merged entry by entry: a deletion is told from an entry never seen. |
| D2, high | **Two such windows erased each other.** There is one copy per key, and the last to write it won. | Reproduced. | A window joins another's copy before writing its own, and removes only a copy it wrote. |
| D3, medium | **One bank's offline review log read another bank's marker.** `accsap12.log.base` was not kept per bank. | With another bank's marker, eleven reviews were stored as eighteen, seven of them twice. | The marker is the open bank's own. |
| D4, high | **A save made while another window was launching was erased.** The launch read the database, waited, and wrote what it had read; and it read the copies' stamps once, before the first key. | Found by the second reviewer. Reproduced at two moments of a launch, for a save and for a copy. | One transaction reads and writes. Each key's copy and stamps are read together, and again before the copy is removed. |
| D5, high | **A restore could bring back what it replaced.** Another window's earlier copy was folded in at the next launch; and a restore made with no database was merged with the records it never saw. | Found by the second reviewer. Reproduced for notes, ink and chats. | A restore that lands removes the copy it stands in for. Work written to a copy since is kept. With no database the restore is marked whole. |
| D6, medium | **The same question asked in two windows could lose one of its two askings.** | Found by the second reviewer, with both saves refused. With a database that takes every save it does not happen, before or after. | Questions that read alike are told by the reply after them. |

D1 to D6 all need a database that has refused a write or would not open: full
storage, a WebKit transaction that never answers, or one that opens too slowly.
The second reviewer saw desktop WebKit, under load, pass the four seconds the app
waits for its database, before this change as after it. How often any of these has
happened on a device is not known. A device needs no
migration: a copy made before this has no record and is taken as it was, and a
log copy whose marker is under the old shared name is asked about.

What is still so:

- With half of all saves refused and one question asked again and again in two
  windows, a few runs in a hundred misplace a reply under its neighbour, or show
  a question once more or once less than it was asked. No reply was lost.
- `localStorage` has no transaction. Two windows that write the copy in the same
  instant can still lose one; the copy is read again just before it is written.
- A restore made with no database is taken whole at the next launch, over
  anything a window that had the database saved after it.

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
- **The rest of storage.** The imported bank commits, replaces and rolls back in
  one transaction. A backup is checked for shape and unsafe names before
  anything is written, and undone in reverse if storage refuses.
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
| Study records | Notes, ink and chats are saved through `Store.set`, and a restore through `Store.replacing`. A map handed to `Store.set` may gain another window's entries in place. The page keeps the list it holds, and awaits `Store.flush` before it calls a change durable. Every name a fallback writes must match `scoped` in `src/core/bankseal.js`. |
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

To go back, deploy the previous build. No binding changes. The one new stored name,
`accsap12.store.fellback.base`, is ignored by an older build.
