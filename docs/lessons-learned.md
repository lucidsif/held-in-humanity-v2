# Lessons Learned — Held in Humanity (EmDash → Cloudflare)

Last updated: 2026-12-03. Concise, zero-fluff reference adapted from the PerennialA11y EmDash+Cloudflare kit (see `/Users/lucid_ego/code/perenniala11y-site/docs/lessons-learned.md`). Full doc index: [README](README.md) · [SITE-ARCHITECTURE.md](SITE-ARCHITECTURE.md).

---

## 1. Non-Obvious EmDash, Astro & Cloudflare Traps

### EmDash & Cloudflare D1
- **`seed/seed.json` is a blueprint, never a live DB sync.** Schema changes go through `pnpm emdash schema ...` or migrations, not by editing the seed.
- **`emdash schema create` + `schema add-field` under-specifies a collection.** The CLI sets only the label/type — no `titleField`, no `supports` flags (e.g. `no-scheduling`), no `puck:canvas` widget binding, no `maxLength` validation. A collection created this way renders the raw JSON editor in the admin instead of the Puck canvas, and the sync dies with HTTP 400 "title: unknown field" (missing title field). In an already-initialized instance, register the collection via `pnpm run content:ensure-visual-pages-schema --apply` (idempotent: reads live state, prints a drift report, writes only with `--apply`; never deletes anything; desired shape is the single source of truth) and verify with `npx emdash schema get visual_pages --json -u <url> -t "$EMDASH_TOKEN"`. The seed only applies on first boot — it never teaches a live DB anything. (Learned 2026-12-03: production had the collection but with the CLI-default shape — the admin showed the raw JSON editor, and the first `--apply` sync died with HTTP 400 "title: unknown field" — fixed by registering the collection through the API-equivalent steps the script encodes.)
- **Runtime migrations on the first request jam the lock.** Keep `migrations: { runtime: "check", dev: "auto" }` in `astro.config.mjs`. Run `emdash migrate` from the machine before deploy; never let the Worker run the migration set.
- **First visitor to `/_emdash/admin/setup` wins admin.** Claim immediately on the apex domain, never on `workers.dev`. (This project claimed on `workers.dev` 2026-11-30 — the admin passkey is bound to that hostname and will not work on the apex; re-register or plan an email/magic-link path before the apex deploy.) Do not import a local DB dump to production — it carries localhost passkeys and private posts; a content-only import (explicit column allowlist) is a different, owner-authorized operation.
- **`trailingSlash: "always"` breaks `/_emdash/*`** with 404s. Keep `trailingSlash: "ignore"`.
- **`entry.edit` is a noop Proxy for visitors (always truthy).** Never check `!!entry.edit` — use `isEntryEditing(entry)` (`Object.keys(entry.edit).length > 0`) from `src/utils/editing.ts`.
- **`structuredClone` silently drops symbol-keyed properties.** EmDash attaches the live-editor edit metadata as a non-enumerable `Symbol.for("__emdash")` property on the content value; `normalizeContent` must carry that descriptor across the clone (it does — see `src/utils/content-normalize.ts`) or the flat pages hand an edit-free array to `<PortableText>` and the in-place live editor never mounts. Test: `tests/content-normalize.test.mjs`.
- **`Astro.cache.set(hint)` overrides an earlier `Astro.cache.set(false)`.** Every `cache.set(...)` must skip `POST` and edit mode (`!isEditing && method === "GET"`), and every POST response must set `Cache-Control: no-store`. Use `setCacheHint(Astro, hint, editing)`.
- **`site:staging=true` emits `noindex` on every host — that is the feature.** The crawl/index decision is EmDash's own database-backed setting, not a deployment detail. The worker's HTMLRewriter strip (2026-12-03) fought it and was reverted 2026-12-06. Launch path: flip `site:staging` off in the admin — no code, no deploy. The release smoke now *reports* the indexing mode instead of asserting it either way.
- **The contact form's `CONTACT_RL_IP` / `CONTACT_RL_GLOBAL` and `EMAIL` bindings are production-only — and now inert for the sandboxed form.** The contact form is a sandboxed plugin (Cloudflare sandbox; see `plugins/contact-form/README.md`) — it sees no Worker bindings or env vars, so the native rate-limit bindings and `CONTACT_SENDER_EMAIL` / `CONTACT_RECIPIENT_EMAIL` vars no longer apply; the sandboxed route uses a KV counter (not atomic) and a Block Kit `recipient_email` setting (set in the admin). The old bindings remain declared in `wrangler.jsonc` for the retired native fallback (`src/plugins/contact.mjs`). `send_email` and `ratelimits` do not inherit across `env.production` — repeat them there (done).

### Astro 7 & `@astrojs/cloudflare`
- **Read Worker bindings via `import { env } from "cloudflare:workers"`.** Astro 7 has no `Astro.locals.runtime.env`.
- **`config.localDevMail` is not a thing.** The `cloudflareEmail` plugin in `astro.config.mjs` handles admin email; the sandboxed contact form sends its best-effort notification through the same `EMAIL` binding via the plugin's `email:send` capability (recipient from the Block Kit `recipient_email` setting). The retired native path (`src/lib/contact-server.ts`) used `CONTACT_RECIPIENT_EMAIL` / `CONTACT_SENDER_EMAIL` vars.
- **`pnpm run deploy` overwrites `dist/` with the production build.** Run `pnpm run build` afterward before starting local previews.

### Privacy & Content Safety
- **Never import a local DB dump into production.** `scripts/import-local-content.mjs` is local-dev only: it copies pages/menu/settings into the FRESH local D1, never into production. Contact messages (visitor PII) are never imported.
- **A content-only production import is a separate, owner-authorized operation** (done 2026-11-30): the SQL was generated from `data.db` with an explicit column allowlist (16 pages, main menu + items, `category` taxonomy) and run via `wrangler d1 execute --remote --env production --file` in the host terminal — **never** `data.db` itself, never full raw dumps.
- **Never read a private `.import/` export or a local DB dump into production.**
- **D1 `--file` import quirks (hit twice, fixed after):**
  - `BEGIN TRANSACTION`/`SAVEPOINT` statements are rejected ("use the state.storage.transaction() APIs instead") — the `.sql` file must contain plain statements only.
  - `--file` is two steps: `POST` to `api.cloudflare.com` (200 + presigned R2 staging URL), then `PUT` of the file to `*.r2.cloudflarestorage.com`. The PUT is blocked in pi-t3 sandboxes (domain not in `allowedDomains`) — that is the "A fetch request failed" error, not a flaky network. Run the import from the host terminal, or add the domain to the profile.
  - The `--command` path is also available (no R2 staging), but the production import was deliberately not run from the sandbox: the remote D1 is the owner's deploy surface. It was run as a single, idempotent, owner-executed import in the host terminal.
- **Raw imports bypass the app.** Importing pages/menus via SQL leaves the FTS search tables empty — the admin's search is stale until the search index is rebuilt (`POST /_emdash/api/search/rebuild` with an admin session, or the admin UI). Visitor pages render from `ec_pages` directly and are unaffected.

---

## 2. Lessons for Humans

### Do
- **Keep visitor pages `0 KB` React.** The public site is pure SSR; the React packages are required by EmDash's admin only.
- **Edit inline where the admin allows.** Wire `{...entry.edit.field}` on strings, `<PortableText>` for rich text, `content={{ collection, id, slug }}` on `<Base>`, and guard every cache set with `!editing`.
- **Force HTTPS explicitly.** Keep the worker redirect + HSTS + `upgrade-insecure-requests` CSP for the live host.
- **Cache anonymous `GET 200 text/html` only.** `shouldEdgeCacheHtml` in `src/worker.ts`; edge cache `public, max-age=0, s-maxage=60, stale-while-revalidate=3600`.
- **Protect the public POST endpoint before anything else.** Same-origin check (`Sec-Fetch-Site` + `Origin`), honeypot, rate limits, `no-store` on every response from the contact-form plugin route (`POST /_emdash/api/plugins/contact-form/submit`).

### Don't
- **Don't run synchronous rebuilds while `document.activeElement?.isContentEditable`.** Defer rebuilds to `focusout` (the dev-mode harness assumes inline editing works).
- **Don't test `GET`-only edge caching with `curl -sI` (`HEAD`).** It intentionally skips `HEAD`; use `curl -sD - -o /dev/null <url>`.
- **Don't let the edge cache leak into dev.** The Astro dev server proxies through the production worker, so it runs the same edge-cache predicates. Without the `NODE_ENV === "development"` guard in `src/worker.ts`, anonymous `GET /` is served from miniflare's persistent `.wrangler/state` cache indefinitely — an edit silently never shows up (and `x-edge-cache: HIT` + `cf-cache-status: HIT` make it invisible).

---

## 3. Lessons for LLMs & Agents

### Do
- **Chain deterministic checks before every commit:** `pnpm run test:offline && pnpm run typecheck && pnpm run build`.
- **Test pure modules in plain node** (`node --test tests/*.test.mjs`) — no EmDash, no Cloudflare, no server.
- **Keep the contact rules pure** — `src/lib/contact.ts` (the retired native path) and the sandboxed plugin's own copy in `plugins/contact-form/plugin.mjs` — and keep them pinned together by `tests/sandbox-contact-form.test.mjs`. Both must stay offline-testable; do not edit one without the other.

### Don't
- **Don't rewrite a page to expect a Puck entry without a native fallback.** The 2026-12-03 production home 404 was this: `index.astro` was made to render only the `visual_pages` Puck entry, and production had no Puck home (it still only had the WP `homepage-2` page) — every visitor saw "page not found". The fix: `index.astro` falls back to `copy_home` → the `pages` entry `homepage-2` (native render) → honest 404, and the native path is `await import()`-lazy so its styles never reach Puck-rendered homes. (The middle `copy_home` stage was later retired in the Puck-SSOT cleanup — the chain is now Puck home → `homepage-2` → 404; the lesson stands: always keep a native fallback.)
- **Don't run `pnpm run deploy` from an assistant session** — that's owner-only (wrangler login, R2/D1/KV, DNS, deploy).
- **Don't pass `--` to `pnpm run <script>`** — pnpm forwards args already.
- **Don't `git add .`** — stage with explicit pathspecs.
- **Don't trust `pnpm dev` for measurement or snapshot baselines.** The dev server emits unbundled, unminified HTML with component-scoped style blocks partitioned differently than the production build, so text-diffing against `pnpm dev` baselines always diffs. Byte-for-byte HTML snapshots are only meaningful against the production build (`npx astro preview`); run `BASE=http://127.0.0.1:<port> pnpm test` against it, and re-capture baselines from it. `scripts/snapshot.mjs` strips/masks the dev-vs-preview plumbing so a baseline captured from one server matches a check against the other.
- **Don't hand-edit media <img> dimensions or filenames.** Convert new media (2x display width, q82), then regenerate the manifest with `scripts/media-dimensions.mjs` (for static `public/media/` files — Path A, 2026-12-05). For the library-backed route, regenerate with `scripts/migrate-media-to-library.mjs` (which also re-syncs Puck refs). Image files referenced from seed/local D1 copy blocks must be re-synced to the new `.webp` refs (`scripts/migrate-images-webp.mjs`, `scripts/migrate-copy-images-webp.mjs`) — the scripts are the tool, not a sed.

---

## 4. Playbook for the Next Session

1. Before code: check platform limits (D1 100-column, Workers Free CPU), confirm `.wrangler/state` local D1 is populated (run `node scripts/import-local-content.mjs` if empty).
2. Worker wrapper is in place (`src/worker.ts`) — check it before editing route behavior.
3. Keep `docs/CLOUDFLARE-MIGRATION.md` current as phases close.
4. Run `pnpm test` against the production build (`astro preview`) and re-verify the snapshot baselines before deploying (`BASE=http://127.0.0.1:<port> pnpm test`; re-capture via `node scripts/snapshot.mjs save <url>`).

---

## 5. Puck visual editor — session learnings (2026-12-01)

- **The Puck surface is a two-file renderer contract.** `src/puck/config.tsx` (admin) and `src/components/PuckRenderer.astro` (public) are hand-mirrored component-by-component — every behavior fix in the admin config (mediaSide left/right, blank-block skip, mobile hero grid, surface token) must be made in BOTH, plus the CSS rule, or the public page silently ignores the fix. The admin config is the source of truth for editor semantics; the Astro renderer is the runtime contract.
- **`pnpm puck:check`** (`scripts/puck/check.mjs`) is the offline guardrail — WCAG-locked invariants (no arbitrary colors/font-sizes, one H1 hero, no freeform styling, unique `props.id`) plus seed/config parity. It needs no server. The committed test suite (`pnpm test`) additionally covers every published page via both `/<slug>` and `/visual/<slug>` (snapshot/links/axe), and the public renderer renders every Puck page through the same `PuckRenderer.astro` contract.
- **Page-rollout recipe:** `scripts/visual-pages/<slug>.mjs` spec (serializable block array + `icon` strings + card `images`) → `node scripts/generate-puck-page.mjs <slug>` (validation + seed write; add `--post-local` to create/publish in the local D1 via a running dev server) → `node scripts/dump-blocks.mjs <slug>` to compare the generated content against the native page before pushing.
- **Styles cannot be page-local in the shared renderer.** `PuckRenderer.astro` statically imports `ContactForm` for the `ContactFormSection` branch; Astro/Vite hoists the compiled scoped `<style>` into every page that loads the renderer — even with a dynamic `import()` behind `if (hasForm)`. The form's styles therefore live in `src/styles/theme.css` (shared, one asset, ~2 KB) and the renderer only handles markup + script dynamically. Do not reintroduce component-scoped `<style>` on the ContactFormSection — it will re-leak into every Puck page.
- **Factory rule:** `scripts/visual-pages/<family>.mjs` cannot import from `../visual-pages/_theme` in a plain `node` process (relative imports break under `node scripts/generate-puck-page.mjs`). Keep `_theme.mjs`-style factories in a sibling module with a full-relative import path, and have the spec file be self-contained.
- **Teal surface token:** `teal` is a new WCAG-audited wrapper for `plate`-variant cards (#d3edea band, #004740 heading, 4.85:1 contrast). It is a Puck-layer token only; the native block-model `band--teal` is separate.
- **Reuse, don't reinvent:** `Cards`/`SplitSection`/`Cta`/`Hero`/`HeroContent` are shared — new pages add only `icon` strings, `surface`, `imageWidth`, or new cards.
- **`devserver` restart bug:** `devserver` runs `astro dev` under the session's agent env; Astro v7.4.7 detects the agent (`am-i-vibing` env vars: `PI_CODING_AGENT`, `CLAUDECODE`, `ANTIGRAVITY_AGENT`, ...) and auto-daemonizes to the background, so `.astro/dev.json` locks the port forever and a restart is refused. Until the Layer-A/B fix in `/usr/local/sbin/devserver` lands, `devserver stop <port>` kills the wrong process tree — use `devserver status`/`log` to see what is actually up and stop the right parent.
- **Item ids live in `props.id`, never at the item root.** Puck builds its indexes from `props.id` (`walkAppState` maps `item.props.id`); a top-level `id` leaves `props.id` undefined, so every outline row renders with `key=undefined` (React unique-key warning) and `useOutlineRowDnd` crashes (`indicator.targetId === undefined`, `s.indicator.position` on a null indicator) — the error boundary sat on the visual page admin "Edit layout" click. `scripts/lib-puck-build.mjs` owns `normalizePuckContent()` (moves the top-level id into `props.id`; fails loudly on a missing/duplicate id or a conflicting `props.id`) and `puckEntry()` applies it. `puck:check` requires `props.id` (string, unique) and rejects a leftover top-level id. The public renderer ignores item ids entirely (reads only `type`/`props`), so no public-visible change. See 78ff72d.
- **PUT then publish.** Pushing a re-edited entry ("updated existing") used to only publish when the entry was unpublished — the PUT creates a draft revision, and the published entry stays live on the stale revision until an explicit POST /publish. Always publish after a PUT; verified on the local D1 (liveRev moves, props.id shape goes live).

---

## 6. Release verification lessons (2026-12-04)

- **The cold Lighthouse 99 is a network artifact, not app debt.** A first-ever (uncached) visit can score 99 while warm-cache runs score 100 — the warm number is the real signal. Do not bust the edge cache, add preload gymnastics, or "fix" a cold score; verify with `node scripts/release/verify.mjs --url <live> --lighthouse` and read the warm re-run.
- **Live verification is one command, not a ritual.** `pnpm run release:verify` runs smoke + audit (both plain GETs, no writes, no auth) and prints Lighthouse commands; the playbook lives in `docs/RELEASE-PLAYBOOK.md`. The deploy itself (`pnpm run deploy`) stays owner-only.
- **The "sandbox cannot reach workers.dev" caveat is stale.** The 2026-12-04 session reached the live URL end to end. If a future sandbox genuinely cannot reach it, the same two checks run from the host terminal (no auth, no writes) — see RELEASE-PLAYBOOK step 3.

---

## 7. Puck content — bulk overwrites are invisible to text checks (2026-12-07)

- **A bulk write silently replaced values' hand-built layout.** At 2026-12-07 06:14 the local values entry went from a 2-column `ColsSection` (WP reference layout) to 12 stacked `PlateSection`s. Every string was preserved byte-for-byte, so smoke tests, link checks, and text diffs all passed — only a screenshot against the WP reference exposed it. **Diff Puck content by block-type histogram, not just text**, after any regeneration or sync; spot-screenshot the 2-column pages (values, contact) against `reference/screens/wp/`.
- **The generator scripts are the source of truth.** `scripts/visual-pages/<slug>.mjs` produced the correct `ColsSection` build; whatever wrote plates at 06:14 was not one of them. When live content diverges from generator output, restore via the generator (or the last good revision) rather than hand-editing — and publish through the admin API with the revision-token guard so the overwrite is at least visible in the revision history.
- **Local restores do not fix production.** Content lives in D1 per environment; a local admin-API fix leaves production untouched. The prod sync path is `pnpm run content:sync-prod` (dry-run first, `--only visual_pages --apply` to scope it) — owner-run, since it writes production.

---

## 8. Contact form live region — the VoiceOver "undefined" announcement (2026-12-08)

- **The report:** VoiceOver announced "undefined" before the success message after a contact-form submit. Neither the server nor the rendered HTML could produce that string — every plugin error path carries a literal message or falls back, and `grep undefined` on the live page found nothing.
- **The likely trigger:** the submit handler disabled the submit button mid-flight (`btn.disabled = true`). Disabling the *focused* button drops focus to `<body>`, and that focus move races the `role="status"` live-region update — the classic garbled-announcement path on Safari/VoiceOver. The status region was also not `aria-atomic`, so partial re-announcements were possible.
- **The fix (three layers):** (1) the button is never disabled — an in-flight `submitting` guard blocks double-posts without moving focus; (2) `aria-atomic="true"` on `#cf-status`; (3) all status text now flows through `src/lib/contact-form-client.ts`, a pure module whose offline tests (`tests/contact-form-client.test.mjs`, run by `pnpm test:offline`) pin that **no response shape** — `{}`, `null`, `{error:{}}`, `{error:{message:""}}`, a bare string, a proxy error object — can yield a non-string or text containing "undefined".
- **The general rule:** when a screen-reader report says the live region said something impossible, don't chase the string — chase the *focus and timing* around the region update, and make the client's text writes total (every input → one pinned output) so the guarantee is testable offline.
- **Verification recipe:** `pagecheck eval` with a `MutationObserver` on the status region records the exact announcement sequence; the server-error path is reachable in the browser via the rate limit (over-length messages are silently `clip()`ped, not rejected, so they never exercise the error branch).
