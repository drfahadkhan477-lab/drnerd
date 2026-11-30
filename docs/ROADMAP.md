# Systole roadmap

**[Open the interactive Systole roadmap](https://systole-roadmap.drfahadkhan477.workers.dev/)**

The link opens in your browser. It serves the map from `master`, so merged roadmap updates appear automatically and the URL stays the same.

Use the map to expand work lanes, filter completed and remaining milestones, follow dependencies, and check which open GitHub PRs touch the same files. The live PR panel refreshes when opened and on demand.

For offline access or a branch snapshot, choose **Code → Download ZIP** on that branch, extract it, and open `docs/ROADMAP.html` in your browser. The milestone view works offline.

[Detailed roadmap notes](ROADMAP-NOTES.md) · [Work map and handoff rules](WORK-MAP.md)

## Publishing

The public `systole-roadmap` Cloudflare Worker serves [ROADMAP.html](ROADMAP.html) with the browser’s HTML content type. Changes to the map only need a merge to `master`. To redeploy the Worker itself, use the Systole Cloudflare account and run `npx wrangler deploy tools/roadmap-worker.mjs --name systole-roadmap --compatibility-date 2026-11-30`.
