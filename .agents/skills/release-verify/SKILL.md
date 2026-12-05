---
name: release-verify
description: Deploy-and-verify pipeline for a release of this EmDash site (held-in-humanity-emdash). Use when a change is ready to ship — before deploy, after deploy — to run the pre-release checks, the owner-run deploy, and the read-only live verification. Trigger on "deploy", "release", "verify the deploy", "ship this", or a handoff after a production change. Do not trigger for pure local testing (use reference-fidelity-port or the test suite) or for content edits (edits go through the admin).
---

# Release verify — how we ship

The deploy is **owner-only** (wrangler login, R2/D1/KV, DNS); an assistant never runs it. Everything else — build, preview, offline checks, and the live read-only verification — an assistant can run.

## Pre-release (assistant)

1. `pnpm test:offline && pnpm typecheck && pnpm build` (`test:offline` includes the in-admin docs guard, `tests/docs.test.mjs`)
2. Serve the production build: `npx astro preview --port <P> --host 127.0.0.1` (pick a free port; `devserver ports` — never kill another session's server).
3. Full suite against the preview build, not the dev server:
   `BASE=http://127.0.0.1:<P> pnpm test` (snapshots/links/nav/axe).
4. If a fix is code and the site is already live, say so; if it is content/schema, the fix is owner/admin-side.

## Deploy (owner)

`pnpm run deploy` in the owner's terminal (wrangler auth + live D1) — never from an assistant session. `pnpm run deploy` overwrites `dist/`; re-run `pnpm build` afterward in the assistant session.

## Post-deploy (any role)

Read-only, never writes, never logs PII:

```bash
node scripts/release/verify.mjs --url <live-url> --lighthouse
```

This runs `smoke.mjs` (status, title markers, editor markers, noindex-on-staging check) then `audit-seo-perf.mjs` (canonical/og/JSON-LD/perf hints), and prints Lighthouse commands. Exit 1 = a check failed.

- **Lighthouse is a gate, not a printout**: `pnpm run perf:gate -- --url <live-url>` — runs the mobile preset across warm runs and fails (exit 1) unless the final run scores 100, with FCP/LCP/TBT/CLS/SI checked against the healthy envelope. Cold first-visit scores can read 99; the warm re-run is the gate (this site lands 100 warm). Do not chase a cold 99 by busting the edge cache. For desktop, the same wrapper works with `--preset desktop` (a 99 is expected — worker TTFB, not the gated one).
- **If the live URL is unreachable from the sandbox**, do the two read-only checks from the host terminal — they need no auth, no tokens, and no writes.
- After a pass: record the version/result in `docs/CLOUDFLARE-MIGRATION.md` and the state in the docs, then commit the docs update.

## Why the pipeline looks like this (verified, don't re-litigate)

- **`astro preview` is the prod simulator.** The dev server serves unbundled HTML that snapshots/diffs against fail against the production bundle. Never baseline against dev.
- **The edge cache is a feature, not a bug.** Anonymous GET 200 text/html is cached (`src/worker.ts`); dev mode is bypassed (`NODE_ENV === "development"` guard). A `x-edge-cache: HIT` on a page you just edited means the guard was removed — check `src/worker.ts`, never force-refresh the cache.
- **`pnpm run deploy` is not safe to run from an assistant session** — it holds no sandbox restrictions and writes the live site.
