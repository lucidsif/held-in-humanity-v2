# held-in-humanity-emdash

WordPress (Hestia) → EmDash/Astro client port. Server-rendered CMS on Cloudflare.
This file is the router: hard rules + facts below; details live in `docs/` (index: `docs/README.md`) and skills.

## Hard rules

- **Deploy is owner-only and interactive.** `pnpm release` / `pnpm release --deploy` only. Never run
  `pnpm run deploy` or `wrangler deploy`; non-interactive runs never deploy. The carded broker release
  (`emdash_release` via publish-broker, owner taps the card) is the other sanctioned owner-interactive path —
  see `docs/RELEASE-PLAYBOOK.md` §2b (token lives in the Login Keychain as `held-in-humanity-emdash-token`).
- **Never edit production content by hand** — the admin UI (`http://127.0.0.1:3000/_emdash/admin`) is the editing surface.
- **Never touch secrets** — report paths, never values.
- Agents may: code, docs, tests, local dev, local verification. That's all.

## Commands

```bash
pnpm dev              # dev server, 127.0.0.1:3000
pnpm test:offline     # deterministic suite, no server
pnpm test             # full suite (BASE=<url> against a server)
pnpm build            # production build
pnpm typecheck        # TS check
pnpm docs:check       # in-admin docs guard (CI runs it)
pnpm graph:build      # rebuild knowledge graph (pre-commit hook auto-runs it)
pnpm release          # the release pipeline (see hard rules)
pnpm perf:gate        # Lighthouse gate against a live URL
npx emdash types      # regenerate TS types from a running site
```

Agent shells need nvm's bin on `PATH` or `pnpm` is missing.

## EmDash rules (verified — don't re-investigate)

- Content pages are server-rendered (`output: "server"`); no `getStaticPaths()` for CMS content.
- Image fields are objects `{ src, alt }` — render via `<Image image={...} />` from `"emdash/ui"`.
- `entry.id` = slug (URLs); `entry.data.id` = DB ULID (API calls like `getEntryTerms`).
- Taxonomy names must match the seed `"name"` exactly (`"category"`, not `"categories"`).
- Cached routes: pass `Astro.cache.set(cacheHint)`; use `WithCacheHint` query variants.
- React packages are EmDash admin peer deps — never remove; the public site uses zero React.
- Verify EmDash APIs against the live docs MCP (`search_docs`, https://docs.emdashcms.com/mcp), not memory.

## Port facts (verified — don't re-investigate)

- **Every published page is Puck-managed** (`visual_pages` → `puck_data`); the `pages` collection is
  rollback-only. Editing a Puck page = the admin canvas. Detail: `docs/SITE-ARCHITECTURE.md` → "Puck layer".
- Reference truth: gitignored `reference/` (WP HTML + 1:1 screenshots). Fidelity bar: **reasonably close,
  not 99%** — no brittle hacks for pixels; log residuals in `docs/THEME-PORT.md`. Workflow:
  `reference-fidelity-port` skill.
- Home has **no contact form** (WP-verified); the only form is `/contact`. It's the sandboxed
  `plugins/contact-form/` → `contact_messages` collection; its styles live in `src/styles/theme.css`
  (not the component — PuckRenderer hoists scoped styles). See `plugins/contact-form/README.md`.
- Fonts: self-hosted Open Sans (`public/fonts/`). The serif look in reference screenshots is a
  capture-failure artefact, not the design.
- `public/media/` is committed static assets — never delete or "clean up". New media via admin →
  media library (R2 in production).
- Per-row geometry (`mediaWidth`/`mediaSide`) is content, not CSS.
- Local content: miniflare D1 (`.wrangler/state`). Production content: remote D1. `data.db` is a
  WP-port rollback artifact, not the runtime.
- Search index auto-heals; explicit rebuild: `EMDASH_TOKEN=<token> node scripts/release/reindex-search.mjs`.
- Perf gate SEO adapts to indexing mode: `noindex` (site:staging) → SEO ≥ 69; indexable → 100.
  Perf/a11y/best-practices are always 100.

## Key files

| File | What |
|---|---|
| `seed/seed.json` | schema: collections, fields, taxonomies, menus |
| `src/worker.ts` | CF edge worker: cache, security headers, Puck render |
| `src/plugins/` | `contact-form` (sandboxed), `docs` (in-admin docs) |
| `src/styles/theme.css` | all site + form styles |
| `scripts/release/` | release pipeline (`release.mjs`, `verify.mjs`, `perf-gate.mjs`, …) |
| `.understand-anything/knowledge-graph.json` | committed codebase graph |

## Docs router

Master index: `docs/README.md`. Read the one you need; don't preload.

| Task | Read |
|---|---|
| Architecture, block model, Puck layer, gotchas | `docs/SITE-ARCHITECTURE.md` |
| Design tokens, palette, styling decisions | `docs/DESIGN-SYSTEM.md` + `docs/THEME-PORT.md` |
| Deploy, release, live verification | `docs/RELEASE-PLAYBOOK.md` + `release-verify` skill |
| Deploy history, live state, history-scrub/purge | `docs/CLOUDFLARE-MIGRATION.md` |
| SEO/perf contract | `docs/SEO.md` |
| What broke before | `docs/lessons-learned.md` |
| Owner vs agent roles, lifecycle | `docs/RUNBOOK.md` |
| Fresh clone, keys | `docs/FRESH-CLONE.md` |
| PQC crypto inventory | `docs/PQC-CBOM.md` |

In-admin docs (`docs/*.html`, served by the `docs` plugin): keep `docs.mjs` routes and the
`docs-admin.tsx` DOCS list in sync — `pnpm docs:check` fails otherwise. Pattern: `in-admin-docs` skill.

## Skills

`.agents/skills/`: building-emdash-site (EmDash content/schema start-here), creating-plugins,
emdash-cli, release-verify, reference-fidelity-port, in-admin-docs. Load the one matching the task.

The knowledge graph (`.understand-anything/knowledge-graph.json`) is the fast way to orient before
reading files: query nodes/edges or walk its 5-step tour; the pre-commit hook keeps it fresh.
