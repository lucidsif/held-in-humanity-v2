# Held in Humanity

A WordPress → EmDash/Astro port for a non-technical owner and a small team. The public site is the product; the admin (`/_emdash/admin`) is where content is edited. Built for accessibility-first, plain-English content ownership, with the technical reference in the repo.

> Built from the [Astro EmDash starter](https://github.com/emdash-cms/emdash) — where the two disagree, this checkout's docs win.

## The site at a glance

- Public site, server-rendered Astro (zero client JS for visitors)
- Live content in the admin (`pages` / `visual_pages`), not in files — production content lives in the remote Cloudflare D1; local dev uses the miniflare D1 under `.wrangler/state`
- The visual editor (Puck) is the editing surface — every published page renders from a `visual_pages` entry
- One form (`/contact`) — messages land in the admin under Contact Messages
- Media: static `public/media/*` shipped with the build — the live site serves them as static assets (Path A, 2026-12-05). New media added via the admin goes to the EmDash media library (`/_emdash/api/media/file/`), R2 in production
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

Start here: `docs/RUNBOOK.md` (who does what — owner vs AI — and the full lifecycle) · Fresh clone: `docs/FRESH-CLONE.md` · Repo reference docs: `docs/README.md` (master index) · `docs/SITE-ARCHITECTURE.md` · `docs/THEME-PORT.md` · `docs/DESIGN-SYSTEM.md` · `docs/SEO.md` · `docs/CLOUDFLARE-MIGRATION.md` · `docs/RELEASE-PLAYBOOK.md` · `docs/lessons-learned.md`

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

Before handoff: `pnpm test:offline` → `pnpm build` → live verify (`scripts/release/verify.mjs`). See `docs/RELEASE-PLAYBOOK.md` — and the runbook (`docs/RUNBOOK.md`) for the whole pipeline.

## Docs plugin

HTML docs live in `docs/*.html` (including the in-admin master map `index.html`, the fresh-clone guide `fresh-clone.html`, and the codebase course `course.html`). The docs plugin (`src/plugins/docs.mjs` + `docs-admin.tsx`) serves them inside the admin. Keep the route map and the DOCS list in sync — `pnpm docs:check` fails otherwise. Reuse pattern for future projects: `.agents/skills/in-admin-docs/SKILL.md`. Source HTML files do not leak into the public site.
