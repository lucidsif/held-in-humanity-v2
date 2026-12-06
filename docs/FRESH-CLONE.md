# Fresh clone — getting a working site from `git clone`

This is the "first 10 minutes" guide. Two audiences, two sections:

> The in-admin twin (`docs/fresh-clone.html` — take over yourself, keys included) covers the same story plus the exact keys you need and where to get each one; this page is the repo-side reference.

- **You're the site owner (no terminal):** you don't need to do anything. The real site runs on Cloudflare (the production D1); your content is edited in the admin. This page exists so you know what a fresh clone *is* and what it *isn't*.
- **You're a developer:** a fresh clone gets you the **starter demo site**, not the real client site. The real content lives in the production D1 and in the owner's local D1 — both are gitignored. If you need the real site locally, the recreation steps are in the second half below.

---

## Plain words: what a fresh clone gives you

- You clone the repository, run `pnpm install && pnpm dev`, and open `http://127.0.0.1:3000`.
- On first boot, EmDash applies `seed/seed.json` automatically (schema + demo content): the `pages`/`posts`/`visual_pages` collections, one demo menu, the `category` taxonomy, settings, and 12 demo Puck pages with empty image slots.
- The site renders. It is **clearly a demo** — the real client copy, photos and Puck sections are not in the repo.
- The admin is at `/_emdash/admin` and shows the demo collections (plus the real schema shape: `visual_pages` with the Puck canvas).

**The real site is not rebuilt from the clone.** It lives in the production Cloudflare D1 (`held-in-humanity-db`, env `production`), imported once and edited through the admin. Everything gitignored (`.wrangler/`, `data.db`) is deliberately excluded from the repo — the seed ships the demo, not client PII or real content. Static photos in `public/media/` are the exception — they are committed (Path A, 2026-12-05) and ship with the build.

## What the real site is made of (and where it lives)

| Layer | Where it lives | Checked in? |
|---|---|---|
| Source code (Astro, styles, components, plugins) | this repository | yes |
| Schema (collections, fields, menus, taxonomy) | `seed/seed.json` | yes |
| Real content (16 pages, Puck entries, menu, taxonomy, settings) | production Cloudflare D1 + owner's local D1 (`.wrangler/state`) | **no** |
| Media (photos) | Static files in `public/media/` (Path A, 2026-12-05 — committed, shipped with the build); new uploads via the admin go to the media library (R2 in production) | public/media/: **yes** · new uploads: no |
| Build output (`dist/`) | generated locally | no |

---

## For developers: from a fresh clone to the real site

You have three goals, in increasing effort:

### 1. Get the demo/starter site running

```bash
pnpm install
pnpm dev          # http://127.0.0.1:3000 (admin at /_emdash/admin)
```

That is it. No seed step, no import — the seed applies on first boot when the database is empty.

`pnpm install` also runs the `prepare` script, which sets `git config core.hooksPath hooks` — the pre-commit hook that rebuilds `.understand-anything/knowledge-graph.json` whenever a commit touches `src/`, `plugins/`, `scripts/`, the Astro config, or the seed. A no-op install can skip it; `pnpm run prepare` is the one-liner that turns it on (the offline test suite fails on graph drift meanwhile).

### 2. Get the real client site locally

The real content is not in the repo — it lives in the owner's local D1 (`.wrangler/state`) and, on the owner's machine, in `data.db` (the WP-port rollback artifact). If you have shell access to that machine, the recreation path is:

```bash
node scripts/import-local-content.mjs      # pages, main menu, settings, taxonomy (content-only, dry-run-safe)
```

This imports the real pages into the local miniflare D1. **Media is not migrated by this script** — see the next step.

### 3. Bring the media along

Images are static files — `public/media/*` is committed and shipped with the build (Path A, 2026-12-05), so the clone already carries the photos. The older EmDash-media-library route (media uploads via the admin, served at `/_emdash/api/media/file/`) is kept as the path for NEW photos added through the admin; `scripts/migrate-media-to-library.mjs` is the reference implementation for that route (and is noted as the owner-side alternate path, not the default).

On a machine with no original media files (no owner), the seed's demo content — with empty image slots — is all you can render.

### Order that matters

1. `pnpm dev` — the dev server creates a fresh local D1.
2. `node scripts/import-local-content.mjs` — content into the local D1.
3. (New uploads via the admin go to the media library — no command needed. `node scripts/migrate-media-to-library.mjs` exists for the alternate library route.)
4. `pnpm build && npx astro preview` — verify the real site looks right in the production bundle (not the dev server — see the skill's snapshot note).

### What not to do

- Do not run `pnpm run deploy` from an assistant session — it is owner-only (wrangler auth, R2/D1/KV, DNS).
- Do not commit `data.db`, `.wrangler/`, or `dist/` — the gitignore is intentional. Static media in `public/media/` IS committed on purpose.
- Do not hand-edit `src/data/media-dimensions.json` — regenerate it with `node scripts/media-dimensions.mjs` (static `public/media/` route; library entries are preserved) or `scripts/migrate-media-to-library.mjs` (library route).

## For future EmDash projects

The same shape applies to any EmDash site: `seed/seed.json` is the schema + demo first-boot content, real content is owner/admin-side, and the media strategy (static `public/media/` vs `R2`-backed media library) is a deliberate per-project decision. The `in-admin-docs` skill covers the documentation layer; the `building-emdash-site` skill covers schema, queries, and seed format.
