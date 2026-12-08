# Cloudflare migration — plan & status

Branch: `cloudflare-migration` (off `main`, WIP as of 2026-11-29)
Target: Cloudflare Workers (`@astrojs/cloudflare` + `@emdash-cms/cloudflare` + EmDash 1.7) + R2 + D1 + KV, domain `heldinhumanity.com`.

**Source of truth for the target design:** `/Users/lucid_ego/code/perenniala11y-site` (kit). Never copy PerennialA11y-specific copy, migrations, branding, or migrations blindly — adapt.

## Rules (standing)

- Do **local-only** verification first; production deploy is owner-only (wrangler login, R2 plan, D1 create, KV create, DNS records, migrate, admin claim, smoke).
- i18n: skip. Structured CMS collections: none unless there's a clear use case — defer.
- Contact form: full kit pattern (same-origin check, honeypot, rate limits, Cloudflare email notification, no-store on POST).
- Content: full import from `data.db` (client content). Decide `contact_messages` PII handling at import time.
- Keep pnpm-only; WSL/Node standalone stays uninstalled (removed from package.json).

## Phase 0 — Baseline (done)

- [x] Commit WIP (`pagehero` hero-figure change) to `main` (`f240eab`)
- [x] Branch `cloudflare-migration` created
- [x] Baseline `pnpm build` on Cloudflare adapter — ✅ passes (EmDash 1.6.0)
- [x] Dependency swap in `package.json` (removed `@astrojs/node`; added `@astrojs/cloudflare` ^14.3.1, `@emdash-cms/cloudflare` ^1.6.0, `emdash` ^1.6.0, `@cloudflare/workers-types`, `wrangler` ^4.125.0)
- [x] `wrangler.jsonc` written (local D1/R2/KV placeholders + `env.production` template w/ `heldinhumanity.com`)
- [x] `astro.config.mjs` rewritten (cloudflare adapter, d1/r2, migrations `runtime: "check"` / `dev: "auto"`, cloudflareEmail plugin, imageService passthrough, trailingSlash ignore)
- [x] `src/worker.ts` written (www/http → https apex 301, HSTS, public CSP, edge HTML cache, apex-only noindex strip — **the strip was reverted 2026-12-06, see Phase 9 checklist**)
- [x] `pnpm test` — ❌ dev server not up/reachable
- [x] `pnpm typecheck` — ✅ after the @emnapi/runtime pin (0 errors; see Phase 6)

## Phase 1 — Edit mode & cache guards (done)

- [x] `src/utils/editing.ts` — `isEntryEditing()` + `setCacheHint()` helpers (guards: `!isEditing && method === "GET"`)
- [x] Apply guards to pages (all six pages + `Base.astro`; custom blocks keep spreading `entry.edit` attrs — live `<PortableText>` for stock fields not needed here)
- [x] `Base.astro` — guards settings/menu hints (`!editing && method === "GET"`), accepts an `editing` prop from the page
- [x] Custom block model: `entry.edit` attrs spread; see the kit/port doc for live-editing UX
- [x] Re-run `pnpm build` after guards — ✅
- [x] Re-run `pnpm test` after guards — ✅ green 2026-11-29 (snapshots/links/nav/axe all PASS; harness port-pin fix + data-astro-cid normalizer + baselines re-saved)

## Phase 2 — Contact form hardening (done)

- [x] API route: same-origin check, honeypot, no-store, IP+global rate limits
- [x] ContactForm.astro: honeypot input
- [x] Notification: best-effort email to owner, never fails the request (owner fills the Block Kit `recipient_email` setting in the admin; sender comes from the cloudflareEmail plugin config)

## Phase 3 — Tooling & tests (mostly done)

- [ ] `scripts/local-sync.mjs` (deliberately not ported: no data migrations exist here; dev server works via `pnpm dev` directly)
- [ ] `scripts/data/apply.mjs` + migrations (deliberately not ported: no data migrations exist here)
- [ ] `scripts/copy/check.mjs`-lite (deliberately not ported: no copy system; `editing.ts` guards are the closest analogue)
- [x] `scripts/release/smoke.mjs` (read-only live checks, pure functions + `--url`, adapted)
- [x] `node --test tests/*.test.mjs` offline suites (contact pure rules, edit guards — 23 tests)

## Phase 4 — Docs & skills (mostly done)

- [ ] HTML guide pairs (architecture / performance / accessibility / security) — not ported; see docs/SITE-ARCHITECTURE.md and docs/accessibility.html
- [x] `docs/lessons-learned.md` (adapted to this project)
- [ ] Skills port (emdash-cloudflare-deploy, emdash-release) — not ported; see docs/lessons-learned.md for the essentials
- [ ] `scripts/docs/build-guides.mjs` (not ported — no visual HTML to build)

## Phase 5 — Content migration (done — local + production, 2026-11-30)

Production state after the workers.dev claim + import (2026-11-30): schema seeded (`emdash:seed_complete=true`), **16 pages, 1 main menu (14 items), 1 taxonomy**, **1 user** (the claimed admin). Content came from the local `data.db` (client content) via a column-allowlist SQL import — never a raw DB dump (auth state, users, settings, PII are deliberately excluded).

- [x] Content imported into local D1 — 16 pages via `scripts/import-local-content.mjs` (pages incl. `homepage-2`, main menu, settings, taxonomy)
- [x] Import ran (dry-run then real run); backed up old data.db to `.scratch/`
- [x] **Content imported into production D1** — owner ran it from the host terminal (the pi-t3 sandbox cannot perform the upload — see below):
  `npx wrangler d1 execute held-in-humanity-db --remote --env production --file .scratch-import-prod.sql`
  - SQL generated by `.scratch-build-import.mjs` from `data.db`: 16 pages, `category` taxonomy, `main` menu + 14 items — explicit column allowlist; no users/auth/setup state/settings/PII/media
  - `.scratch-import-prod.sql` must NOT contain `BEGIN TRANSACTION`/`COMMIT` — D1's `--file` importer rejects them ("use the state.storage.transaction() APIs instead")
  - The `--file` import is two steps: `POST` to `api.cloudflare.com` (returns 200 + a presigned R2 staging URL) then `PUT` of the file to `*.r2.cloudflarestorage.com` — the latter is not in the pi-t3 sandbox's `allowedDomains`, so the import dies in-sandbox with "A fetch request failed, likely due to a connectivity issue". Run from the host terminal, or widen the profile first
  - Idempotent (deletes then re-inserts) — safe to re-run
- [x] Decision: contact_messages NOT imported (visitor PII — never leaves the machine)
- [x] Media — static files in public/media/ committed and shipped with the build (Path A, 2026-12-05 — the owner chose static media over a production media migration). New uploads via the admin go to the EmDash media library (R2 in production). The media-library migration (migrate-media-to-library.mjs) is kept in the repo as the reference implementation of the alternate (Path B) route and the Phase 4 notes still describe it.
- [ ] Search index — the raw import bypasses the app, so the FTS tables are empty in production; rebuild via the admin UI (Settings → Search) or `POST /_emdash/api/search/rebuild` with the admin's session. Public pages render from `ec_pages` directly (unaffected)

## Phase 6 — Local verification

- [x] `pnpm run test:offline` — 23 tests green (contact pure rules + edit guards)
- [x] `pnpm build` after all edits — ✅
- [x] `pnpm dev` + `pnpm test` (snapshots, links, nav, axe) — ✅ via `BASE=http://127.0.0.1:3000 pnpm test`
- [x] Host+port pinned in `astro.config.mjs` (`host: 127.0.0.1`, `port: 3000`, `vite.server.strictPort`) and `scripts/test.mjs` default BASE now derives from `PORT` (falls back to 3000) — 4321 belongs to another project; `localhost`-bound servers bind `::1` only, which is what silently broke the BASE
- [x] `pnpm typecheck` — ✅ 0 errors (26 files) after the @emnapi/runtime pin + the type fixes. Post-reinstall re-verified: 0 errors / 0 warnings / 0 hints

## Residuals

- `pnpm test` — ✅ green via BASE=http://127.0.0.1:3000 (before the pin); now defaults to the pinned 127.0.0.1:3000 — ✅
- Ports registry (one PORTS.md listing project/port/host) + sandbox allowed-port set alignment — pending with the peers (registry is owner-owned; allowed-port set is Antigravity's guard data; T3 Claude was asked to forward to Antigravity)
- `pnpm typecheck` — ✅ green post-install (0/0/0); only `pnpm why @emnapi/runtime` is pending owner-terminal verification (fails in sandbox with a store access error)
### Re-verify once the install lands — status

1. ✅ `pnpm install --no-frozen-lockfile` — owner ran it; lockfile re-resolved (astro2tsx chain on @emnapi/runtime@1.11.3)
2. ⏳ `pnpm why @emnapi/runtime` — fails in this sandbox (ERR_SQLITE_ERROR, store access); owner-terminal check
3. ✅ `pnpm typecheck` — 0 errors
4. ✅ `pnpm build` + `pnpm test:offline` — green (23/23)

- wrangler types — pending (sandbox EPERM on the local listener; queued for the morning profile step)
- ~~Local D1 holds imported content; nothing production yet — import is local-dev only~~ — 2026-11-30: production now holds the same content (16 pages, main menu, taxonomy) via the host-terminal SQL import (see Phase 5)
- HTML guide pairs and skills port deferred (Phase 4)
- Contact notification email is best-effort and unverified in dev: `EMAIL` binding only exists in prod; owner sets the Block Kit `recipient_email` setting in the admin (the native CONTACT_SENDER_EMAIL / CONTACT_RECIPIENT_EMAIL vars are inert since the sandboxed contact form replaced the native plugin)


## Phase 7 — Owner deploy (workers.dev: deploy + claim + content import landed 2026-11-30)

- [x] D1/R2/KV created; `env.production` ids filled; `wrangler deploy` → v1 (broken: postcss `__require("path")` in the worker bundle → Error 1101)
- [x] Fix: pnpm patch (`patches/sanitize-html@2.18.1.patch`) making postcss a lazy require; rebuilt; **v2 deployed 02:55 UTC** — worker bundle now renders
- [x] Fix: `nodejs_compat_populate_process_env` added to `compatibility_flags` so `EMDASH_SITE_URL` is actually read in the worker (the wrangler.jsonc comment claims it is; without the flag, `process.env` is empty). Production build + `wrangler deploy` → **v3 deployed 03:20 UTC, 100% live** (https://held-in-humanity.c4at.workers.dev)
- [x] **Owner (browser): claim the site** — done 2026-11-30. First-pass (01:54 UTC) had failed on the broken v1 build; the wizard completed on v3 with a passkey → **1 user in production** (2026-11-30)
- [x] **Import content to production** — done 2026-11-30 via the host terminal (see Phase 5). 16 pages, 1 main menu (14 items), 1 taxonomy; **no users/settings/PII imported** (claim state and the wizard-set title/tagline were left untouched)
- [x] Smoke on the claimed site — done 2026-11-30 (`pnpm smoke --url https://held-in-humanity.c4at.workers.dev`, 14/14). The HTML leak/staging-rule check is still open — the sandbox card flow declined a `curl` to the live URL and it must not be retried; the release smoke is the verification path for now
- [x] **SEO/perf pass deployed** — 2026-11-30 (commit `d851f1b`, version `8f15712a-e4b4-4ad7-8620-8d4bd9190e0c`): homepage canonical + og:image + `summary_large_image`, page SEO images through `Base`, hero images eager + `fetchpriority="high"`. See `docs/SEO.md`; further gaps (width/height, Lighthouse, JSON-LD) are listed there
- [x] **Shared share card + width/height + Organization JSON-LD + `/homepage-2` redirect + `public/_headers` — DEPLOYED** (2026-11-30, commit `5ec0515`, version `96281821-19e0-4e69-b1db-9f9d38b7fb2a`): every page shares the 1200x630 `/og-card.png` share card (`scripts/og-card.py`, `src/layouts/Base.astro`) instead of an ad-hoc hero photo; all `<img>`s carry width/height from `src/data/media-dimensions.json` (`scripts/media-dimensions.mjs`); the homepage emits an Organization JSON-LD block; `/homepage-2` 301s to `/`; static-asset caching rules in `public/_headers` (images/fonts/og-card); `scripts/release/audit-seo-perf.mjs` for live read-only audits. **Verified live:** smoke 14/14 + audit (only 6 large-PNG warnings — owner's call to convert to WebP).
- [ ] Apex deploy (`env.production` routes + EMDASH_SITE_URL → `https://heldinhumanity.com`) stays owner-deferred
- [ ] Merge `cloudflare-migration` → `main` only after deploy lands
- Known pre-claim config gap: `astro.config.mjs` sends admin email from `contact@heldinhumanity.com`, but the production `EMAIL` binding only allows `tawsif@perenniala11y.com` — owner must pick one before admin invites/magic links send (the cloudflareEmail `from` TODO)
- Post-claim/import gaps (2026-11-30):
  - **Passkey is hostname-bound** — the admin passkey was registered on `*.workers.dev`; it will NOT work on `heldinhumanity.com`. Either run the claim/registration on the apex, or plan a re-registration path (email/magic link).
  - **`EMDASH_ENCRYPTION_KEY` is never set** — at-rest encryption for plugin secrets/settings (procedure: `npx emdash secrets generate` in the admin, or the format-validated key shape — see `docs/PQC-CBOM.md` R6; **not** `openssl rand`). Not done — owner action, the last remaining one-time item.
  - **Search index is empty** in production — the raw SQL import bypasses the app; rebuild via the admin UI (Settings → Search) or `POST /_emdash/api/search/rebuild` (needs the admin's session). Public pages are unaffected.
  - **`EMDASH_SITE_URL` is still the workers.dev URL** (TEMP) and `site:staging` is `true` — both correct for a workers.dev-only deploy; restore both at the apex deploy.
  - The pi-t3 sandbox cannot reach `*.workers.dev` or the D1 `--file` staging URL (`*.r2.cloudflarestorage.com`) — that is why the import and the live verification had to happen in the host terminal.

### SEO/perf pass (2026-12-03, DEPLOYED — version `d60ced56-a640-4d10-9978-aa861f0fd917`)

- [x] ~~**Noindex strip on the workers.dev deploy host**~~ — **reverted 2026-12-06**: the strip fought EmDash's `site:staging` setting, a database-backed rule that applies to every host. The worker no longer touches robots at all; launch = flip `site:staging` off in the admin (no code change, no deploy). (Historical: added 2026-12-03 to clear the "page is blocked from indexing" audit finding — the finding returns, deliberately, until the flag is flipped.)
- [x] **Perf pass** (deployed 2026-12-03): `build.inlineStylesheets: "always"` (28 KB raw / ~6 KB Brotli — no render-blocking CSS), two font preloads (400/700), favicon set (`public/favicon-32.png`, `favicon.ico`, `apple-touch-icon.png` — `scripts/favicon.py`), WebP conversion of the large PNGs (12 images via `scripts/media-webp.mjs`; `scripts/media-dimensions.mjs` parses WebP headers), immutable `_headers` (incl. favicons), `decoding="async"` on non-hero images, `Promise.all` parallel page+settings fetch on `/` and `/[slug]`, edge cache + snapshot re-baseline against the production build. Local D1 references `.webp` refs (`scripts/migrate-images-webp.mjs`, `scripts/migrate-copy-images-webp.mjs`); **data.db still references `.jpeg`/`.jpg`** (WP rollback artifact).
- [x] **`visual_pages` registered + content synced** (2026-12-03, owner terminal): the production collection was registered via the idempotent `scripts/data/ensure-visual-pages-schema.mjs` (the CLI path under-specifies it — see SITE-ARCHITECTURE.md → "Registering `visual_pages`"), and the content was synced local → production with `scripts/data/sync-local-to-prod.mjs` (drafts never synced; `--apply` to write). The `.webp` refs and all 12 Puck entries now live in production. Verified live: smoke 36/36 (native + all `/visual/*` routes), audit 0 SEO/Performance issues, first-party media ~2.8 MB (was 7.46 MB). Full local suite green against the production build (`astro preview`): snapshots/links/nav/axe 0 violations.
- **Note (2026-12-03)**: the first sync attempt died with HTTP 400 `title: unknown field on collection 'visual_pages'` — that was the under-specified collection (the seed is first-boot-only and the CLI `schema create` sets only the label/description). The ensure script + API-level registration is the fix, not re-running the CLI.

### Media dims + focus-ring standard (2026-12-04, DEPLOYED — version 0edb5060-0d1e-4e0c-9634-2bca5fa73e63)

- [x] Real image dimensions — media-webp downsizes to 920px (about double the actual 460px display width, the tightest audit target) instead of 1120px; media-dimensions.json regenerated; Puck renders real intrinsic width/height (PuckRenderer, src/puck/config.tsx) instead of the stale 960x640 hardcode; baselines re-baselined.
- [x] Focus-ring standard — one site-wide double ring via --focus-ring-width (2px, 8px total, WCAG 2.4.11); navy bands override --focus-ring-inner/--focus-ring-outer (mint) via custom properties instead of per-component outlines; focus-visible on summary; tests/design-system.test.mjs gates the 3:1 contrast contract (inner on navy, outer on cream/white, mint on each preset navy).
- [x] Visual-pages schema tooling — scripts/data/ensure-visual-pages-schema.mjs (idempotent create/top-off, dry-run default) + scripts/migrate-visual-page-descriptions.mjs (seed description refresh, local-only) now tracked; pnpm run content:ensure-visual-pages-schema npm script added.
- [x] Verified before deploy: pnpm test:offline 51/51 green, pnpm build clean, axe 0 violations across every route (native + /visual/*).

### Release verification + tooling (2026-12-04)

- [x] `scripts/release/verify.mjs` (+ `pnpm run release:verify`) — one read-only command that runs smoke + audit against the live URL and prints Lighthouse commands; exits 1 on any failure. Run it as `node scripts/release/verify.mjs --url https://held-in-humanity.c4at.workers.dev --lighthouse`.
- [x] Live verification (2026-12-04): smoke PASS, audit "PASS: 0 SEO/Performance issues found". Mobile Lighthouse: 99 on the first-ever (cold/uncached) visit, 100 on warm-cache runs (3 consecutive re-runs, Speed index 3.0s → 1.56s, TBT 80ms → 21ms) — warm score is the real signal; the cold 99 is network + origin render, not app debt. Edge cache confirmed live (MISS → HIT on anonymous GET).
- [x] `docs/RELEASE-PLAYBOOK.md` — the repeatable pipeline (pre-flight → owner deploy → verify → close the loop); `docs/handoff.html` — non-technical owner handoff guide, served in the admin Docs sidebar first under "For editors"; `.agents/skills/release-verify/SKILL.md` — the agent-facing version. See also the architecture doc's command table.
- [x] Lighthouse, live URL (2026-12-04, via the fixed `/usr/local/bin/lighthouse-safe` wrapper — it routes through the host lighthouse-broker and works inside pi-t3): mobile 100 performance / 100 accessibility / 100 best-practices / 100 SEO; desktop 100 / 100 / 100 / 100. `~/.local/bin/lighthouse-safe` was a stale path; verify.mjs, the release-verify skill, the playbook and SEO.md now point at the live wrapper.

- Note (2026-12-04): the earlier "the sandbox cannot reach workers.dev" caveat is stale/contradicted — the 2026-12-04 session reached the live URL from here and ran smoke/audit/Lighthouse end to end. If a future sandbox cannot reach it, the same two checks run from the host terminal (no auth, no writes needed) — see RELEASE-PLAYBOOK step 3.

### A11y role removal — header + footer (2026-12-04, DEPLOYED by owner)

- [x] Redundant ARIA roles removed from the header nav (nav-menu, dropdown lists, every li) and the footer menu — native list elements already carry the semantics. Baselines re-captured from the production build; reviewed diff is the role removal only.
- [x] Live verification (2026-12-04, owner terminal deploy): smoke 36/36 PASS, audit "PASS: 0 SEO/Performance issues found", edge cache live — the live HTML now carries no role="list" on nav/footer.
- [x] Puck rich-text role="list" removal (commit bb8abf5) — same redundancy, in puck-sanitize.ts / rich.ts / home page / puck.css. **DEPLOYED 2026-12-06** (version `3bfa235b-28f0-48e1-be72-0e2d9e5230fe`) and verified live by smoke + audit.

### 2026-12-06 release — `pnpm release --deploy` (DEPLOYED — version `3bfa235b-28f0-48e1-be72-0e2d9e5230fe`)

- [x] First agent-session release: owner explicitly ordered the deploy; the sanctioned path ran in place — `pnpm release --deploy` (pre-flight → preview suite → deploy → live verify → perf gate) in one command. An earlier owner-approved `pnpm run deploy` the same day shipped version `c18704eb-9efc-400d-b0ae-b342dc13be1c`; `3bfa235b…` superseded it minutes later with the final main.
- [x] Shipped since the 2026-12-04 deploy: adaptive SEO perf contract (SEO requirement 100 indexable / 69 noindex — `42e9808`), `pnpm release` one-command pipeline (`bf9f168`), knowledge-graph auto-rebuild (pre-commit hook + `graph:check` test guard — `75c71a0`), reindex-search script (`cc30557`), Puck rich-text role removal (`bb8abf5`), deterministic test teardown (`29fc77a`, `6458050`), docs/orientation passes.
- [x] Live verification 2026-12-06: smoke PASS, audit "PASS: 0 SEO/Performance issues found", perf gate PASS — mobile + desktop, 2 warm runs each, performance/accessibility/best-practices 100 everywhere, SEO 69 (noindex/staging contract, read from the live page). Indexing mode: still `site:staging`; launch = flip it off in the admin.
- [x] publish-broker enrollment: `held-in-humanity-emdash` registered (private, `main` only) with its Cloudflare target (worker `held-in-humanity`, `production` env). Card-gated broker deploys are unblocked — the guard requires the exact 15-key echo (all `_PB_CF_EX` keys present, `branch`/`databaseId` as explicit nulls, no extras).

## History scrub (2026-12-06) — local rewritten, GitHub purge pending

What the scrub removed: `git filter-repo` (commit `34929fc`, "backup-DB filter-repo") rewrote the entire history to strip two WP-port database backup blobs that lived in the old history — `data.db.bak.famfigure` and `data.db.bak.tealtags`, added in old commit `54b6a65` (2026-12-04) and still present at the old remote tip. Each is a ~2.5 MB SQLite 3 dump of a WordPress-port database: client page content, user records, and password hashes. The rewritten lineage never contains them at any commit; the working `data.db` was always gitignored and untracked. Everything else in history is identical apart from remapped commit citations.

State: local `main` is the post-scrub lineage; `origin/main` still points at the pre-scrub tip (`be10ec3`), so the two have diverged (93 old commits vs 97 rewritten twins) and no fast-forward push can reconcile them — publish-broker refuses `non-fast-forward`, by design.

### Sync + purge steps (owner)

1. **Force-push the scrubbed history** (owner terminal; the broker's fast-forward-only guard cannot do this):
   ```bash
   git push --force-with-lease origin main
   ```
   `--force-with-lease` fails safely if the remote moved since the last fetch.
2. **A force-push does NOT delete the old objects.** Until GitHub's housekeeping GC runs (timing not guaranteed, historically weeks+), the pre-scrub commits — including the two SQLite backups — remain reachable on GitHub by their old SHA URLs (`github.com/.../commit/54b6a65…`). The repo is private, so exposure is limited to people with access, but the scrub exists precisely so that content should not persist.
3. **Guaranteed purge — delete and re-push** (recommended for a private repo with no forks/PRs/issues to keep):
   - GitHub → repo → **Settings → General → Danger Zone → Delete this repository**.
   - Recreate a private repo with the **same name** under the same owner.
   - Re-push: `git push -u origin main` (the remote URL is unchanged).
   - Re-check repo settings that don't survive recreation: branch protection on `main`, topics/description, any webhooks.
   - Confirm: the old commit URL (`…/commit/54b6a65…`) now 404s.
4. **Alternative if anything on the remote must be kept** (issues, PR history, stars): keep the repo, force-push as in step 1, then ask GitHub Support to purge unreachable objects — https://support.github.com/contact → *Repository* → *Delete a repository / remove sensitive data*. Not guaranteed and slow; state the SHA `54b6a65` and the file names.
5. **After the purge**, tick this checkbox and record the date + method (delete-recreate vs support ticket).

Local residue (harmless, no action needed): `.git/filter-repo/` metadata and the old commit-map stay in the local `.git` (never pushed); the `data.db` rollback artifact remains on disk, gitignored.

### 2026-12-06 re-release after the scrub record (DEPLOYED)

- [x] `pnpm release --deploy` re-run once the stale `astro preview` singleton from the earlier session (PID 83075, port 61240) was stopped with `astro preview stop` — it had blocked the release script's own preview spawn on the chosen free port ("Another astro preview server is already running" → pre-flight 5/5 failure). Full pipeline green: pre-flight 5/5, `wrangler deploy` exit 0, live smoke + audit, perf gate PASS (4×100 contract, both viewports, SEO 69 noindex). Shipped content is identical to `3bfa235b` plus docs-only `e942625`; the re-run's wrangler version UUID was not captured (session output truncated past the deploy step).
- [ ] Force-push + GitHub purge still pending (steps above, owner).

### 2026-12-06 release — EmDash 1.6.0 → 1.7.0 (DEPLOYED, commit `cd6dda7`)

- [x] **Dependency upgrade**: `emdash` + `@emdash-cms/cloudflare` 1.6.0 → 1.7.0 (commit `cd6dda7`; `pnpm-lock.yaml` only + the two `package.json` ranges). Install used `--ignore-scripts` (the `prepare` script is an idempotent hooks-path reconfigure). The `@tiptap/html` peer warning (Puck SSR wants a newer `@tiptap/core` than EmDash 1.7's pinned 3.32.0) is warning-only — full suite green with it.
- [x] **D1 migrations applied by the owner** (`emdash migrate`) before the deploy — the release's own migrate step skipped them; no core 1.7 migrations were pending after. (`EMDASH_CLOUDFLARE_API_TOKEN` had to be recreated first — the old one was deleted by accident; token values never touched by agents.)
- [x] Pre-deploy checks on 1.7.0: offline suite 76/76, typecheck 0 errors, `docs:check` pass, full suite against `astro preview` green.
- [x] Deploy + live verification (this session): release pipeline deployed (4/4 assets uploaded), then `verify.mjs` — all pages/robots/sitemap/og-card 200, 21/21 first-party assets 200, audit "PASS: 0 SEO/Performance issues found"; perf gate PASS — mobile + desktop, 2 warm runs each, performance/accessibility/best-practices 100 everywhere, SEO 69 (noindex/staging). Version proof: the live home serves `/_astro/Header…DSUL7aGY.js`, the exact hash of the local 1.7.0 `dist/` build.
- [ ] Docs-only `2ce8cdf` (how-it-was-built voice pass) is committed but not deployed — rides the next owner `pnpm release`.

### 2026-12-07 — values layout regression (local restored; production unverified)

- [x] **Regression found + restored (local only)**: a bulk write at 2026-12-07 06:14 replaced the local `visual_pages` values entry's 2-column `HeroBand` + single navy `ColsSection` build (the 12-06 revision, generated by `scripts/visual-pages/values.mjs` since 12-05) with 12 stacked `PlateSection`s — one navy band per pair, heavy vertical whitespace. Text was byte-identical; only layout regressed. Restored the 12-06 ColsSection revision through the local admin API (revision-token guard), published — live rev `01M97Q1WP1…`, version 9. Verified: desktop = 2 columns compact, teal H2s on one navy band (WP reference match); mobile = 1 column stacked; `test:offline` 78/78.
- [ ] **Production values is almost certainly still on the stale layout** — the last local→prod content sync was 2026-12-03, before the ColsSection rebuild (12-05). Owner path (pick one): dry-run `pnpm run content:sync-prod` then `-- --only visual_pages --apply`, or fix in the production admin UI. Re-check live `/values/` against `reference/screens/wp/values-1280.png` after.
- [ ] The writer that produced the 12-plate layout at 12-07 06:14 was not identified — no current repo script emits plates for values (`scripts/visual-pages/values.mjs` emits `ColsSection`). Treat any bulk Puck regeneration as suspect until its output is diffed against the generator (see lessons-learned §7).
- [x] Those commits shipped in the 2026-12-07 release below (everything through `7809ccf`).

### 2026-12-07 release (DEPLOYED — version `7e7cec6e-dd00-4d79-9275-b12837bd04eb`)

- [x] `pnpm release --deploy` (owner-ordered, agent session): shipped everything through `7809ccf` since `cd6dda7` — 1.7.0-era docs passes, admin sidebar order, Docs nav in Content, navy-band teal token (`5be7eb2`), doubled-bullet sanitize fix (`022dfa7`), the 12-07 values-regression record (`0d96f50`), the snapshot re-baseline (`b9a222d`), and the perf-gate retry rule (`7809ccf` — cold 99 is chance, retried not shipped).
- [x] Live verification: smoke + audit PASS, perf gate PASS (4×100 contract, both viewports, SEO 69 noindex). First attempt the same afternoon (`16:43` run) stopped red at pre-flight and was fixed before the green `16:58` run.
- Note: a code deploy does not carry content — the production values-layout sync question above stays open.

### 2026-12-08 release — contact-form freeze fix (DEPLOYED — version `a5c327a4-7742-4d86-bd29-7f1316af9aae`)

- [x] Shipped `68c011e` + `d87e44a`: the contact form never freezes again — no disabled state (a slow response whose body read failed used to disable the submit button permanently; caught by a11y review on production), status text always written to `role="status"` (announce on success/error/abort) and restored after 6 s on error like the success path, button + honeypot restored through `try/finally`. Client logic extracted to `src/lib/contact-form-client.ts` with a new offline suite pinning every response shape; `aria-atomic="true"` added to the status region (snapshots re-baselined — the only HTML diff).
- [x] Full pipeline green: pre-flight (after the intended snapshot re-baseline), deploy exit 0, live smoke + audit PASS, perf gate PASS — mobile + desktop, performance/accessibility/best-practices 100, SEO 69 (noindex/staging); mobile TBT 75 ms flagged advisory (envelope 50, not gated).
- Lesson recorded: `docs/lessons-learned.md` §8 (never disable a form control; restore the status region) and §9 (verify live behaviour, not just markup).
