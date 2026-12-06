# Fresh clone — getting a working site from `git clone`

This is the "first 10 minutes" guide. Two audiences, two sections:

- **You're the site owner (no terminal):** you don't need to do anything. The real site runs on Cloudflare (the production D1); your content is edited in the admin. This page exists so you know what a fresh clone *is* and what it *isn't*.
- **You're a developer:** a fresh clone gets you the **starter demo site**, not the real client site. The real content lives in the production D1 and in the owner's local D1 — both are gitignored. If you need the real site locally, the recreation steps are in the second half below.

---

## Plain words: what a fresh clone gives you

- You clone the repository, run `pnpm install && pnpm dev`, and open `http://127.0.0.1:3000`.
- On first boot, EmDash applies `seed/seed.json` automatically (schema + demo content): the `pages`/`posts`/`visual_pages` collections, one demo menu, the `category` taxonomy, settings, and 12 demo Puck pages with empty image slots.
- The site renders. It is **clearly a demo** — the real client copy, photos and Puck sections are not in the repo.
- The admin is at `/_emdash/admin` and shows the demo collections (plus the real schema shape: `visual_pages` with the Puck canvas).

**The real site is not rebuilt from the clone.** It lives in the production Cloudflare D1 (`held-in-humanity-db`, env `production`), imported once and edited through the admin. Everything gitignored (`.wrangler/`, `data.db`, media) is deliberately excluded from the repo — the seed ships the demo, not client PII or real content.

## What the real site is made of (and where it lives)

| Layer | Where it lives | Checked in? |
|---|---|---|
| Source code (Astro, styles, components, plugins) | this repository | yes |
| Schema (collections, fields, menus, taxonomy) | `seed/seed.json` | yes |
| Real content (16 pages, Puck entries, menu, taxonomy, settings) | production Cloudflare D1 + owner's local D1 (`.wrangler/state`) | **no** |
| Media (photos) | EmDash media library — production D1 + owner's local D1 | **no** |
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

### 2. Get the real client site locally

The real content is not in the repo — it lives in the owner's local D1 (`.wrangler/state`) and, on the owner's machine, in `data.db` (the WP-port rollback artifact). If you have shell access to that machine, the recreation path is:

```bash
node scripts/import-local-content.mjs      # pages, main menu, settings, taxonomy (content-only, dry-run-safe)
```

This imports the real pages into the local miniflare D1. **Media is not migrated by this script** — see the next step.

### 3. Bring the media along

The media library (local D1) is rebuilt from the original `.webp` files, which also are not in the repo:

```bash
node scripts/migrate-media-to-library.mjs  # uploads media, rewrites Puck refs to /_emdash/api/media/file/...
```

Both scripts are one-shot migration tools with a dry-run default and idempotent re-runs. On a machine with no original media files (no owner), the seed's demo content is all you can render.

### Order that matters

1. `pnpm dev` — the dev server creates a fresh local D1.
2. `node scripts/import-local-content.mjs` — content into the local D1.
3. `node scripts/migrate-media-to-library.mjs` — media into the local library + Puck ref rewrite + `src/data/media-dimensions.json` regeneration.
4. `pnpm build && npx astro preview` — verify the real site looks right in the production bundle (not the dev server — see the skill's snapshot note).

### What not to do

- Do not run `pnpm run deploy` from an assistant session — it is owner-only (wrangler auth, R2/D1/KV, DNS).
- Do not commit `data.db`, `.wrangler/`, uploads, or media files — the gitignore is intentional.
- Do not hand-edit `src/data/media-dimensions.json` — regenerate it with the migrate script.

## For future EmDash projects

The same shape applies to any EmDash site: `seed/seed.json` is the schema + demo first-boot content, real content is owner/admin-side, media lives in the media library. The `in-admin-docs` skill covers the documentation layer; the `building-emdash-site` skill covers schema, queries, and seed format.
