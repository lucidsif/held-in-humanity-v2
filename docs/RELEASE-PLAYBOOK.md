# Release playbook — how we ship

The repeatable path from a green working tree to a verified production deploy. This is the single reference for "we're ready to release." Owner-run steps are marked **(owner)**; everything else an assistant can run. Full deploy history: `docs/CLOUDFLARE-MIGRATION.md`.

## 0. One command — `pnpm release`

`scripts/release/release.mjs` runs the whole sequence below in one terminal: pre-flight → preview suite → **owner-confirmed deploy** (`pnpm run deploy`, run in place after you press Enter) → live verification (smoke + audit + perf gate) → prints the close-the-loop checklist. The deploy is the one owner-only step: it runs only when the owner confirms the prompt (interactive) or passes `--deploy` explicitly — a non-interactive run (the assistant path) never deploys. Phases can also be run alone: `--pre` (preflight only), `--post --url <live>` (verification only), `--base <url>` (use an already-running preview server), `--skip-preview`, `--no-perf-gate`, `--no-deploy` (skip the deploy, verify the current live site). The numbered steps below remain the reference for what each phase does and why.

**Every run is logged** to `.scratch/release-<timestamp>.log` (full transcript, ANSI stripped — including the wrangler deploy output with the new version ID, so the close-the-loop record never depends on terminal scrollback). The path is printed at start, on failure, and at completion. If the pre-flight's preview step times out, check the log: a stale `astro preview` daemon (`npx astro preview status`) blocks a new server; verify against a running one with `--base <url>` instead.

## 1. Pre-flight (assistant)

```bash
pnpm test:offline && pnpm typecheck && pnpm build
```

All must pass before anything else happens (`pnpm release` also runs `pnpm docs:check` here, so the docs guard can't be skipped). Then serve the **production build** and run the full suite against it — never the dev server (its HTML/style packaging differs and makes snapshots diff-noise):

```bash
npx astro preview --port <P> --host 127.0.0.1   # pick a free port (devserver ports)
BASE=http://127.0.0.1:<P> pnpm test              # snapshots / links / nav / axe
```

Do **not** kill a port held by another session — pick a free one and say so. If the suite fails, stop and fix; do not ship a release with red checks.

## 2. Deploy (owner — `pnpm release` deploys in place)

`pnpm release` runs this deploy itself: after the pre-flight it asks once in the terminal you started it from, then runs `pnpm run deploy` in place and continues to live verification. Run `pnpm run deploy` alone only if you want the deploy without the pipeline.

```bash
pnpm run deploy    # = CLOUDFLARE_ENV=production astro build && wrangler deploy
```

Never from an assistant session — wrangler login, R2/D1/KV, and DNS are the owner's surface. `pnpm run deploy` overwrites `dist/` with the production build; re-run `pnpm build` afterward if local previewing is needed.

## 2b. Carded release — publish-broker (owner-tap alternative to §2)

The owner-initiated path: the owner tells an agent "release for me". The agent stages the `emdash_release` plan via publish-broker (prepare → **one owner card** → execute). The broker builds the production bundle host-side, runs `wrangler deploy --env production`, then injects the production `EMDASH_TOKEN` — read straight from the macOS Login Keychain, never written to disk or the environment — into the `data:apply` step (`node scripts/data/sync-local-to-prod.mjs`, run after deploy), scrubs secrets from all output, and smoke-checks the registered `smokeUrl`. The owner's card tap *is* the owner-interactive confirmation the hard rule requires, and the card shows the exact commit SHA being shipped.

**Token policy (machine-wide, every EmDash project):**

- One Login Keychain item per project, deterministically named `<repoId>-emdash-token` — for this repo:
  `security add-generic-password -U -a "$USER" -s held-in-humanity-emdash-token -w` (paste the token at the prompt; `-U` updates on rotation).
- Never a plaintext token file, shell-rc export, or agent env var for the production token.
- The broker pins repo → service inside each repo's closed `cloudflare.emdash` registration, so an agent in another project cannot read this token even by name.
- Audit stored names without values: `security dump-keychain 2>/dev/null | grep -B 8 'emdash-token' | grep '"svce"'`.

**Prerequisites:** repo enrolled in publish-broker (`held-in-humanity-emdash`) with `emdash_release` in its allowed actions and the `cloudflare.emdash` block (`keychainService: held-in-humanity-emdash-token`, `dataApplyScript: "data:apply"`, `expectedDataApplyCmd` pinned to the sync command, `smokeUrl`, `applyOrder: after_deploy`); `package.json` defines `data:apply`; work merged to a clean `main`. Manual scripts still need `EMDASH_TOKEN` exported in the owner's terminal — the Keychain path is for the carded release only.

## 3. Live verification (read-only; any role)

```bash
node scripts/release/verify.mjs --url <live-url> --lighthouse
```

Or directly: `pnpm run smoke` (status / title / editor markers / indexing-mode report — informational: EmDash's `site:staging`, flipped only in the admin) and `node scripts/release/audit-seo-perf.mjs --url <live-url>` (canonical, og, JSON-LD, perf hints, media size). Both are plain GETs; neither deploys, writes, or logs visitor data. `verify.mjs` exits 1 on any failure.

### Perf gate — the score contract in both viewports is checked

```bash
pnpm run perf:gate -- --url <live-url>
```

The gate runs `/usr/local/bin/lighthouse-safe --summary-only` — **two runs in each viewport (mobile and desktop)**, and **automatically re-runs any viewport that reads below contract (up to `--max-runs`, default 3 attempts)** so a cold 99 is retried, not shipped or blocked (owner decision, 2026-12-07); the best valid run per viewport stands. It **fails (exit 1) unless every score meets its required value in both viewports**: performance, accessibility and best-practices must be **100**; SEO must be **100 when the live site is indexable** and **69 when it is noindex** (`site:staging` — EmDash's staging setting; the `is-crawlable` audit cannot pass on a noindex page, and 69 is the deterministic noindex reading). The gate reads the indexing mode from the live page before the runs; if it cannot read it, it fails closed and requires SEO 100. Override with `--seo-required <n>` (see `scripts/release/perf-gate.mjs`). Metrics inside the healthy envelope (FCP/LCP/TBT/CLS/SI) are advisory — printed and flagged when outside it, but never gated (owner decision, 2026-12-06). It never deploys, writes, or logs visitor data. If the wrapper refuses the target (e.g. a host blocked by the sandbox allowlist), the gate fails with the refusal — do not treat it as a pass; run the same command from the host terminal instead. A viewport that never reaches contract within `--max-runs` attempts still fails: that is a regression, not chance. Do not bust the edge cache to chase a cold 99 (the cache is a feature; see `docs/SITE-ARCHITECTURE.md` → Production state).

The gate runs both viewports by default; `--preset mobile` or `--preset desktop` narrows it to one. A cold first-visit score can read 99 — the gate retries it automatically (up to `--max-runs`, default 3); only a viewport that never reaches 100 in all attempts fails.

## 4. Close the loop

1. Record the live version + smoke/audit result in `docs/CLOUDFLARE-MIGRATION.md` (status line, checked at the date) and update the production-state section in `docs/SITE-ARCHITECTURE.md`.
2. Re-run `pnpm build` if the deploy overwrote `dist/`, then commit the docs update with an explicit pathspec.
3. If anything fails, fix the cause and restart at step 1 — a live site is a user-visible surface, not a sandbox.

## One-off live data op — retire `copy_home` (owner)

The legacy typed-copy home collection is superseded by the Puck home page and removed from `seed/seed.json` — but a seed never re-applies to an initialized database, so the live collection (local D1 **and** production D1) must be dropped by hand, once per environment:

```bash
pnpm run content:retire-copy-home                                  # dry run — lists the entries it will destroy
pnpm run content:retire-copy-home --apply                           # production (EMDASH_TOKEN exported)
pnpm run content:retire-copy-home --url http://127.0.0.1:3000 --apply  # local dev
```

The script is idempotent and ordered: it first ensures `visual_pages` carries the admin sidebar group `"Page copy"` (delegating to `content:ensure-visual-pages-schema`, the owner of that state — without the group, Visual pages and the Docs page file under Uncategorized once copy_home is gone), then `DELETE`s the collection with `force=true` (EmDash refuses to drop a collection with content; the legacy "main" entry is the content being retired). Verify in the admin afterwards: copy_home gone, Visual pages + Docs still under "Page copy".

## What is NOT part of a release

- **Apex deploy** (`heldinhumanity.com`) — owner-deferred; do not initiate.
- **Search index rebuild** — post-import production search is empty; handled by the owner via the admin (Settings → Search) or `POST /_emdash/api/search/rebuild`. Public pages are unaffected.
- **Content/schema changes** — the admin canvas + owner terminal are the only write surfaces for production content.

Sibling docs: `docs/SITE-ARCHITECTURE.md` (how the site is put together) · `docs/CLOUDFLARE-MIGRATION.md` (deploy history + gaps) · `docs/SEO.md` (what every page emits) · `.agents/skills/release-verify/SKILL.md` (agent-facing version of this playbook).
