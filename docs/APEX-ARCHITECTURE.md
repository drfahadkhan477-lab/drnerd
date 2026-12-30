# Apex: the shared context contract

Apex answers in two ways that share nothing today. The cloud tutor (Gemini, or Claude through this site's relay) is sent a
prompt, a window of the thread and tools. The local tutor (`tools/apex_api.py`) is sent one typed question.
`src/core/apexcontract.js` defines one shape both can be handed, and one for what is known of a reply.

**Nothing calls it yet.** No page loads the module, no build carries it and no request has changed. It is a definition with
checks, for the next change to use.

## Who owns what

The contract keeps no state. A caller reads these into it when it asks, and they stay where they are.

| Part of the context | Its owner today |
|---|---|
| `conversation` | the page's threads, cut by `ApexWire.history()` and `ApexWire.wire()` |
| `learner` | `Memory` (`src/core/memory.js`) and the exam date |
| `performance` | `Profile.weakChapters()`, `ApexSignals.standing()` and the study state |
| `evidence` | the source rows `ApexTurn.run()` keeps with an answer; the citations `POST /ask` returns |
| `sharing` | `ApexSharing`, whose live approval alone lets a request leave the device |
| `mode` | the panel: Send is `tutor`, an explain-only turn is `explain` |

The question open on the screen is not in the contract. Its stem, key and commentary can be licensed text, and how they are
handed over stays with `ApexContext`. Message text can still quote such material, so the contract makes no message safe to share.

## The context

`validate(input)` returns `{ ok, errors, value }`. Every part is optional. Nothing, `null` and `{}` are all the empty context.

| Field | Holds | When absent |
|---|---|---|
| `version` | `1` | `1` |
| `mode` | `tutor`, `explain`, `socratic` or `quiz` | `tutor` |
| `grounded` | whether Apex teaches only from the notes | `false` |
| `conversation` | `id`, and `messages` of `role`, `content` and an optional `apexOrigin` | no id, no messages |
| `learner` | `examDaysLeft`, and `memories` of `kind`, `text` and `said` | `null` |
| `performance` | `answered`, `correct`, `due`, `weakChapters`, `standing` | `null` |
| `evidence` | references, below | none |
| `provider` | `id`, `route`, and `capabilities` it should go without | `null` |
| `sharing` | `external`, `classes`, `learner`, `performance` | nothing allowed |

`socratic` and `quiz` are names reserved for teaching modes that no code carries out yet.

A refusal lists every fault as `{ path, code }`, such as `conversation.messages[1].role` with `unknown_role`. It never repeats
a value or an unknown field's name, so it can be logged when the context cannot. Unknown fields, modes, roles, providers and
versions are refused. Text and lists over their limit (`ApexContract.LIMITS`) are refused, never cut: a cut can remove the "not".

## Evidence

A reference says where something was read. It has no field for the passage itself, and one put there is refused.

- `kind: 'r'`, a note, and `kind: 'q'`, a question of the bank: the row saved under **Sources supplied**, with `id`, `label`,
  `clipped` and, for a note, `publication`, `attribution` and `passage` (the label of the place, not its words).
- `kind: 'b'`, the owner's textbook: a citation as `tools/apex_api.py` returns it, with `kind` added. Edition, chapter, section,
  printed page, electronic page label, last page, figure or table and `verification` all keep their names and values.

A bank question is refused as evidence in grounded mode, which withholds the key.

## Providers and permission

| Provider | Routes | Sends off the owner's machines | History, tools, images, streaming |
|---|---|---|---|
| `gemini` | `direct`, `hosted` | yes | yes |
| `claude` | `hosted` | yes | yes |
| `local` | `local` | no | no |

A context can turn a capability off. It cannot turn one on, or say that a provider is private.

`outbound(input)` validates again and returns what that provider may be given: the reduced `context`, the `classes`
(`ApexSharing`'s categories) that are both allowed and possible, and `withheld`, each part left out with its reason.

- With no permission, or no provider, nothing is given.
- A cloud provider needs `external` and the `chat` class for anything at all. `learner` and `performance` each need their own
  word as well, which is narrower than the approval the app asks for today.
- The textbook goes to no cloud provider under any permission.
- A message goes to a cloud provider only if its `apexOrigin` names the same provider, route and grounding. An answer made from
  the textbook at home is therefore not sent on when the provider changes.
- The local tutor is given the learner, the record and every reference without a sharing permission, and only the last question,
  because it answers each alone.

**This is not the gate.** `apexOrigin` and `sharing` are plain data and can be restored from a file. `ApexSharing.guard()` and
`ApexWire.history()` check the live approval, and a caller must still pass both. The contract also takes `local` at its word:
that the address really is the owner's computer is for the code that opens the connection.

## The reply

`validateResponse(input)` holds what is known beside the words: `provider`, `route`, `mode`, `grounded`, `status`, `reused`,
`evidence` and `cited`, the places in `evidence` counted from one.

- `status` is `answer`, `output_limit`, `stopped` or `insufficient_evidence`. A tool call is a step of a turn, not an end.
- `withheld` is the local server's reason (`no_evidence`, `not_answered`, `failed_check`) and goes only with
  `insufficient_evidence`, which cites nothing.
- A citation must point at a source that is there. A cloud reply cannot name the textbook.

It checks that citations are well formed. It does not check that a source supports the answer.

## Checks

```sh
node tests/verify-apexcontract-pure.js
```

The suite also runs `ApexWire`, `ApexTurn`, `ApexSharing`, `Memory` and `ApexLocal` and holds the contract to the shapes they
write. It is **not registered yet**, so `npm run test:pure` and CI do not run it: the registry and the workflow
(`scripts/verify.js`, `.github/workflows/verify.yml`) and the counts quoted in `README.md` and `docs/BUILD.md` belonged to open
pull requests when it was written. Registering it needs one entry in `SUITES`, its name in `PENDING_RECORD`, one labelled step in
the `logic` job, and the logic-job counts that `tests/verify-stats.js` then asks for.

## What comes next

1. Register the suite once those pull requests have merged.
2. Build a context from the page's own state, in one function, and validate it beside a request without using the result.
3. Only then let one provider take its request from `outbound()`, with a check that the bytes sent are unchanged.
