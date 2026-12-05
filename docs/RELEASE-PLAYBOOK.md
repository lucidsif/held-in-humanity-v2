# Release playbook — how we ship

The repeatable path from a green working tree to a verified production deploy. This is the single reference for "we're ready to release." Owner-run steps are marked **(owner)**; everything else an assistant can run. Full deploy history: `docs/CLOUDFLARE-MIGRATION.md`.

## 1. Pre-flight (assistant)

```bash
pnpm test:offline && pnpm typecheck && pnpm build
```

All three must pass before anything else happens. Then serve the **production build** and run the full suite against it — never the dev server (its HTML/style packaging differs and makes snapshots diff-noise):

```bash
npx astro preview --port <P> --host 127.0.0.1   # pick a free port (devserver ports)
BASE=http://127.0.0.1:<P> pnpm test              # snapshots / links / nav / axe
```

Do **not** kill a port held by another session — pick a free one and say so. If the suite fails, stop and fix; do not ship a release with red checks.

## 2. Deploy (owner, in their terminal)

```bash
pnpm run deploy    # = CLOUDFLARE_ENV=production astro build && wrangler deploy
```

Never from an assistant session — wrangler login, R2/D1/KV, and DNS are the owner's surface. `pnpm run deploy` overwrites `dist/` with the production build; re-run `pnpm build` afterward if local previewing is needed.

## 3. Live verification (read-only; any role)

```bash
node scripts/release/verify.mjs --url <live-url> --lighthouse
```

Or directly: `pnpm run smoke` (status / title / editor markers / staging-noindex) and `node scripts/release/audit-seo-perf.mjs --url <live-url>` (canonical, og, JSON-LD, perf hints, media size). Both are plain GETs; neither deploys, writes, or logs visitor data. `verify.mjs` exits 1 on any failure.

If headless Chrome is available on the machine, run Lighthouse against the live URL:

```bash
/usr/local/bin/lighthouse-safe <live-url> --preset mobile --summary-only
```

- A cold first-visit score can read **99**; warm-cache runs are the real signal (this site lands **100** warm). Do not "fix" a cold 99 by busting the edge cache — the cache is a feature (see `docs/SITE-ARCHITECTURE.md` → Production state).
- If the sandbox cannot reach the live URL (workers.dev may be blocked), do the same two checks from the host terminal — they need no auth, tokens, or writes.

## 4. Close the loop

1. Record the live version + smoke/audit result in `docs/CLOUDFLARE-MIGRATION.md` (status line, checked at the date) and update the production-state section in `docs/SITE-ARCHITECTURE.md`.
2. Re-run `pnpm build` if the deploy overwrote `dist/`, then commit the docs update with an explicit pathspec.
3. If anything fails, fix the cause and restart at step 1 — a live site is a user-visible surface, not a sandbox.

## What is NOT part of a release

- **Apex deploy** (`heldinhumanity.com`) — owner-deferred; do not initiate.
- **Search index rebuild** — post-import production search is empty; handled by the owner via the admin (Settings → Search) or `POST /_emdash/api/search/rebuild`. Public pages are unaffected.
- **Content/schema changes** — the admin canvas + owner terminal are the only write surfaces for production content.

Sibling docs: `docs/SITE-ARCHITECTURE.md` (how the site is put together) · `docs/CLOUDFLARE-MIGRATION.md` (deploy history + gaps) · `docs/SEO.md` (what every page emits) · `.agents/skills/release-verify/SKILL.md` (agent-facing version of this playbook).
