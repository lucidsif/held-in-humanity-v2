# Held in Humanity

A WordPress → EmDash/Astro port for a non-technical owner and a small team. The public site is the product; the admin (`/_emdash/admin`) is where content is edited. Built for accessibility-first, plain-English content ownership, with the technical reference in the repo.

> Built from the [Astro EmDash starter](https://github.com/emdash-cms/emdash) — where the two disagree, this checkout's docs win.

## The site at a glance

- Public site, server-rendered Astro (zero client JS for visitors)
- Live content in the admin (`pages` / `visual_pages`), not in files — production content lives in the remote Cloudflare D1; local dev uses the miniflare D1 under `.wrangler/state`
- The visual editor (Puck) is the editing surface — every published page renders from a `visual_pages` entry
- One form (`/contact`) — messages land in the admin under Contact Messages
- Media lives in the EmDash media library (served via `/_emdash/api/media/file/`) — nothing is committed to `public/`
- Design: measured, contrast-verified tokens (`docs/DESIGN-SYSTEM.md`), self-hosted Open Sans
- WCAG AA — keyboard, landmarks, one H1 per page, verified by `pnpm test`

## Quick start

```bash
pnpm install
pnpm dev        # http://127.0.0.1:3000  · admin at /_emdash/admin
```

## Docs — pick your audience

In-admin docs (served by the [Docs](src/plugins/docs.mjs) plugin; open the admin → Docs):

| Guide | Audience |
|---|---|
| Documentation index | Everyone |
| Handoff & keep-going | Editors |
| The CMS behind your site | Everyone (plain + technical) |
| Visual editor — what you can change | Everyone (plain + technical) |
| Security | Everyone (plain + technical) |
| Accessibility | Everyone (plain + technical) |
| Site architecture | Developers |
| WordPress vs EmDash | Everyone (plain + technical) |
| Deploy your site yourself | Everyone (plain + technical) |

Fresh clone: `docs/FRESH-CLONE.md` · Repo reference docs: `docs/README.md` (master index) · `docs/SITE-ARCHITECTURE.md` · `docs/THEME-PORT.md` · `docs/DESIGN-SYSTEM.md` · `docs/SEO.md` · `docs/CLOUDFLARE-MIGRATION.md` · `docs/RELEASE-PLAYBOOK.md` · `docs/lessons-learned.md`

## Commands

```bash
pnpm dev              # local dev server
pnpm test             # HTML snapshots + links + nav behavior + axe A/AA (needs a running site)
pnpm test:offline     # offline unit tests (incl. docs guard) + puck:check
pnpm docs:check       # offline invariants for the in-admin docs tree
pnpm build            # production build
node scripts/release/verify.mjs --url <live-url>   # read-only live verification
```

## Verification

Before handoff: `pnpm test:offline` → `pnpm build` → live verify (`scripts/release/verify.mjs`). See `docs/RELEASE-PLAYBOOK.md`.

## Docs plugin

HTML docs live in `docs/*.html`. The docs plugin (`src/plugins/docs.mjs` + `docs-admin.tsx`) serves them inside the admin. Keep the route map and the DOCS list in sync — `pnpm docs:check` fails otherwise. Reuse pattern for future projects: `.agents/skills/in-admin-docs/SKILL.md`. Source HTML files do not leak into the public site.
