---
name: release-verify
description: Deploy-and-verify pipeline for a release of this EmDash site (held-in-humanity-emdash). Use when a change is ready to ship or verify — before deploy, after deploy — to run the pre-release checks, the owner-run deploy, and the read-only live verification. Trigger on "deploy", "release", "verify the deploy", "ship this", or a verification step after a deploy. Do not trigger for pure local testing (use reference-fidelity-port or the test suite) or for content edits (edits go through the admin).
---

# Release verify — how we ship

**One command:** `pnpm release` (`scripts/release/release.mjs`) runs the whole pipeline in one terminal — pre-flight, preview suite, the owner-confirmed deploy (it asks, then runs `pnpm run deploy` in place), live verification + perf gate — and prints the close-the-loop checklist. `--pre` / `--post --url <live>` run the phases alone; `--deploy` deploys without asking, `--no-deploy` verifies the current live site without deploying.

The deploy is **owner-only** (wrangler login, R2/D1/KV, DNS): the script deploys only on the owner's interactive confirmation or an explicit `--deploy`; a non-interactive (assistant) run never deploys. Never drive `pnpm release` through a pseudo-TTY to work around this — hand the deploy to the owner. The whole lifecycle — who does what (owner vs AI), the pre-deploy gate, the owner deploy, the verify step — is written as a plain-language runbook at `docs/RUNBOOK.md`.

## Pre-release (assistant)

1. `pnpm test:offline && pnpm typecheck && pnpm build`
2. Serve the production build: `npx astro preview --port <P> --host 127.0.0.1` (pick a free port; `devserver ports` — never kill another session's server).
3. Full suite against the preview build, not the dev server:
   `BASE=http://127.0.0.1:<P> pnpm test` (snapshots/links/nav/axe).
4. If a fix is code and the site is already live, say so; if it is content/schema, the fix is owner/admin-side.

## Deploy (owner)

The owner runs `pnpm release` (it deploys in place after asking) or `pnpm run deploy` alone — never from an assistant session. `pnpm run deploy` overwrites `dist/`; re-run `pnpm build` afterward in the assistant session.

## Post-deploy (any role)

Read-only, never writes, never logs PII:

```bash
node scripts/release/verify.mjs --url <live-url> --lighthouse
```

This runs `smoke.mjs` (status, title markers, editor markers, noindex-on-staging check) then `audit-seo-perf.mjs` (canonical/og/JSON-LD/perf hints). Exit 1 = a check failed.

- **Lighthouse is a gate, not a printout**: `pnpm run perf:gate -- --url <live-url>` — two warm runs in each viewport, with automatic re-runs of any viewport below contract (up to `--max-runs`, default 3); performance / accessibility / best-practices must be 100 in both viewports, and SEO must be 100 when the live site is indexable or 69 when it is noindex (`site:staging`) — the gate reads the mode from the live page and fails closed if it cannot (override: `--seo-required <n>`). Metrics inside the healthy envelope (FCP/LCP/TBT/CLS/SI) are advisory — printed and flagged when outside it, but never gated (owner decision, 2026-12-06). A cold 99 is retried, not shipped; a viewport that never reaches 100 within max-runs is a regression and fails. Do not chase a cold 99 by busting the edge cache. `--preset mobile` or `--preset desktop` narrows the check to one viewport.
- **If the live URL is unreachable from the sandbox**, do the two read-only checks from the host terminal — they need no auth, no tokens, and no writes.
- After a pass: record the version/result in `docs/CLOUDFLARE-MIGRATION.md` and the state in the docs, then commit the docs update.

## Why the pipeline looks like this (verified, don't re-litigate)

- **`astro preview` is the prod simulator.** The dev server serves unbundled HTML that snapshots/diffs against fail against the production bundle. Never baseline against dev.
- **The edge cache is a feature, not a bug.** Anonymous GET 200 text/html is cached (`src/worker.ts`); dev mode is bypassed (`NODE_ENV === "development"` guard). A `x-edge-cache: HIT` on a page you just edited means the guard was removed — check `src/worker.ts`, never force-refresh the cache.
