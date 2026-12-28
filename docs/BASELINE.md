# Baseline, 27 December 2026

How long verification took, and what it used, before any change to the
development environment. It is a dated record of commit `ccfa8cd`, not a claim about
today: no suite guards these numbers, so do not quote them elsewhere as current.
A later comparison measures again the same way and sets the two side by side.

## In CI

The first ten green first-attempt push runs on master, newest first, read from
the Actions API (`scripts/ci-times.js` now asks the same question): 52171626460, 52168159932, 52160142715, 52155850862, 52148251290,
52109039691, 52107075565, 52104617693, 52102988747, 52100862018. They cover
ten commits, `b7a36cb` to `ccfa8cd`. Seconds.

| Job | Samples | Run, median | Run, range | Queued, median | Queued, range |
|---|---|---|---|---|---|
| Whole run, start to last job | 10 | 1453 | 1182–2134 | | |
| `logic` | 10 | 938 | 681–1175 | 6 | 5–146 |
| `synthetic-webkit`, one shard | 40 | 826 | 513–1286 | 27 | 1–920 |
| `synthetic-browser`, one shard | 40 | 588 | 385–866 | 42 | 5–1018 |
| `public-browser`, WebKit | 10 | 334 | 273–363 | 12 | 5–496 |
| `public-browser`, Chromium | 10 | 301 | 268–372 | 7 | 5–276 |
| `split-build`, Chromium | 10 | 146 | 123–155 | 16 | 5–648 |
| `split-build`, WebKit | 10 | 145 | 126–165 | 17 | 5–349 |
| `synthetic-build` | 10 | 26 | 20–37 | 8 | 5–96 |
| `syntax` | 10 | 20 | 14–22 | 6 | 5–273 |
| `changes` | 10 | 7 | 5–36 | 8 | 5–300 |
| `build-guard` | 10 | 6 | 5–13 | 10 | 5–272 |
| `browser-done` | 10 | 6 | 5–10 | 7 | 5–52 |

"Queued" is from the job's creation to its start. Much of the spread in the
whole run is time waiting for a runner, which no change in this repository
shortens except by asking for fewer of them.

## On one machine

A cloud container: four cores of an Intel Xeon at 2.60 GHz, 15 GB of memory, Node
24.24.0, Playwright 1.63.0, Chromium revision 1243, no GPU. One command at a
time, three runs each; the median, with the range in brackets.

| What | Wall, s | CPU, s | Peak memory, MB |
|---|---|---|---|
| `npm run test:pure` | 596 (573–612) | 624 (583–643) | 927 and 960, two runs |
| `scripts/synthetic-export.js` | 10.5 (10.5–10.5) | 10.3 (10.3–10.3) | 157 (155–158) |
| `scripts/assemble-app.js`, synthetic | 4.6 (4.6–5.1) | 4.9 (4.9–4.9) | 395 (394–395) |
| `verify-home` | 58.7 (57.6–59.6) | 108.2 (106.1–110.0) | 1336 (1197–1485) |
| `verify-store` | 41.9 (40.7–42.0) | 102.8 (101.4–104.0) | 1227 (1151–1232) |
| `verify-echoview` | 86.3 (86.2–86.9) | 60.2 (59.0–62.5) | 656 (655–659) |
| `verify-heartreuse` | 12.8 (12.8–13.3) | 25.4 (25.0–25.7) | 924 (912–925) |
| `verify-offline` | 75.3 (74.8–76.5) | 91.8 (90.6–94.9) | 968 (881–977) |
| Split build, `verify.js --pwa --only pwa` | 97.3 (96.5–100.0) | 162.0 (160.9–165.7) | 991 (985–1018) |

Every run passed. CPU is the whole process tree's, from a cgroup. Memory is the
tree's proportional set size (PSS) summed, sampled about twice a second, so a
shorter peak can be missed. The first `test:pure` run was timed another way:
its CPU is that of the children it waited for, its memory was not comparable and
is left out, and light reading of the repository ran beside it.

The pure suites run one at a time and use about one core.

## Not measured

- WebKit here: it is not installed in this container. Its CI times are above.
- The other browser suites here. `AGENTS.md` asks for the CI result instead.
- A real iPad, for speed, battery or memory.
- The private build (`npm run test:private`), which needs the owner's export.
- Memory and CPU in CI, which the Actions API does not report.

# After, 28 December 2026

What Phases 1 to 4 changed, measured the same way, on commits up to `5dda65e` (#849).
A dated record like the one above.

**The runners are not alike.** One step of the `logic` job took about 400 seconds in some runs
and about 630 in others with nothing changed between them. So a few runs either side of a change
compare machines, and the suites had grown since the first table. The comparisons here are made
within one run or on one machine.

| What | Before | After | How it was compared |
|---|---|---|---|
| CI's second pass of the pure suites, over the rest of its job | 0.98 (0.96–0.99), ten runs | 0.48, one run | the same runner, in the same job (`scripts/ci-times.js`) |
| All pure suites, on the machine above, s | 596 (573–612), one at a time | 272 (271–315), three at once | three runs each; the suites had grown by two |
| A push, with its checks, s | not timed | 263, one push | the pre-push hook runs the suites above |

**The whole CI run was not shorter yet.** It ends with its slowest browser shard, and one WebKit
shard was the slowest in each of six runs looked at, because the times the shards are divided by had
gone out of date. They were made again from ten runs and tried on four later ones they were not
made from:

| Longest shard, s | As it was divided | With the new times |
|---|---|---|
| WebKit, each of the four | 1323, 1084, 999, 1078 | 902, 864, 775, 886 |
| Chromium, each of the four | 679, 811, 772, 891 | 599, 671, 732, 701 |

That is a replay of measured suite times, not a measured run: what it does to a whole run is for
`node scripts/ci-times.js --since <commit>` to say once master has runs with it.

Not measured: the private run and the laptop's own push, a real iPad, and a new Codespace.
