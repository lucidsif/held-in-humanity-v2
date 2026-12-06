This is an EmDash site -- a CMS built on Astro with a full admin UI.

## Commands

```bash
pnpm dev              # Start the Astro dev server
npx emdash types      # Regenerate TypeScript types from a running site
```

The admin UI is at `http://127.0.0.1:3000/_emdash/admin`.

## Key Files

| File                     | Purpose                                                                            |
| ------------------------ | ---------------------------------------------------------------------------------- |
| `astro.config.mjs`       | Astro config with `emdash()` integration, database, and storage                    |
| `src/live.config.ts`     | EmDash loader registration (boilerplate -- don't modify)                           |
| `seed/seed.json`         | Schema definition + demo content (collections, fields, taxonomies, menus, widgets) |
| `emdash-env.d.ts`        | Generated types for collections (auto-regenerated on dev server start)             |
| `src/layouts/Base.astro` | Base layout with EmDash wiring (menus, search, page contributions)                 |
| `src/pages/`             | Astro pages -- all server-rendered                                                 |

## Skills

Agent skills are in `.agents/skills/`. Load them when working on specific tasks:

- **building-emdash-site** -- Querying content, rendering Portable Text, schema design, seed files, site features (menus, widgets, search, SEO, comments, bylines). Start here.
- **creating-plugins** -- Building EmDash plugins with hooks, storage, admin UI, API routes, and Portable Text block types.
- **emdash-cli** -- CLI commands for content management, seeding, type generation, and visual editing flow.

## Documentation

The EmDash docs are available as an MCP server at `https://docs.emdashcms.com/mcp`. When you need to verify an API, hook, config option, field type, or pattern, call `search_docs` against the live documentation rather than relying on training-data recall. The docs reflect current behaviour; assumptions may not.

This project ships with `.mcp.json`, `.cursor/mcp.json`, and `.vscode/mcp.json` so Claude Code, Cursor, and VS Code auto-discover the docs server. Other tools (OpenCode, Windsurf, etc.) need a manual one-time setup -- see [docs.emdashcms.com/docs-mcp](https://docs.emdashcms.com/docs-mcp).

## Rules

- All content pages must be server-rendered (`output: "server"`). No `getStaticPaths()` for CMS content.
- Image fields are objects (`{ src, alt }`), not strings. Use `<Image image={...} />` from `"emdash/ui"`.
- `entry.id` is the slug (for URLs). `entry.data.id` is the database ULID (for API calls like `getEntryTerms`).
- When Astro's cache is enabled, pass content-query hints to `Astro.cache.set(cacheHint)`. Use the `WithCacheHint` variants for site settings, menus, taxonomies, and widget areas rendered by cached routes.
- Taxonomy names in queries must match the seed's `"name"` field exactly (e.g., `"category"` not `"categories"`).

## Held in Humanity port (this checkout)

This is the client project: the Hestia + hestia-child WordPress site ported to EmDash/Astro. Before styling or content work here, read:

| Doc | For |
|---|---|
| `docs/SITE-ARCHITECTURE.md` | How the app works: block model, data flow, commands, ports, gotchas |
| `docs/THEME-PORT.md` | Design decisions, measured reference values, intentional differences (don't "fix" those), task list |
| `docs/DESIGN-SYSTEM.md` | Palette contract: presets, token registry, contrast gate, wiring (Puck canvas + public pages) |
| `docs/SEO.md` | SEO/perf reference: what every page emits, the edge-cache/security/eager-hero contract, known gaps |
| `docs/RELEASE-PLAYBOOK.md` | Release pipeline: verify → deploy → verify live → record, owner-only |
| `docs/CLOUDFLARE-MIGRATION.md` | Deploy history and live-verification state |
| `docs/FRESH-CLONE.md` | Repo-side fresh-clone reference (in-admin twin: `docs/fresh-clone.html`) |
| `docs/lessons-learned.md` | §1-6: what broke, what was learned |
| `docs/RUNBOOK.md` | Who does what (owner vs AI) + the full lifecycle: install → dev → pre-deploy gate → owner deploy → verify |
| `docs/README.md` | Master docs index (repo + admin) |

In-admin docs (served by the `docs` plugin — HTML, audience-tagged, readable inside the admin): `docs/index.html` (master), `docs/handoff.html` (editors), `docs/emdash-cms.html`, `docs/visual-editor.html`, `docs/security.html`, `docs/accessibility.html`, `docs/site-architecture.html` (developers), `docs/wp-vs-emdash.html` (both), `docs/deploy.html` (both — how to deploy on your own Cloudflare account or your own server), `docs/performance.html` (both — measured budgets, the edge cache, perf:gate + CI budget), `docs/fresh-clone.html` (both — the exact fresh-clone steps, the keys and where to get them), `docs/course.html` (developers — an interactive, zero-CDN codebase course; 5 vertical slices, quiz-gated). Keep the route map (`docs.mjs`) and the DOCS list (`docs-admin.tsx`) in sync — `pnpm docs:check` fails the build otherwise. Reuse pattern for future projects: `.agents/skills/in-admin-docs/SKILL.md`. `docs/README.md` is the repo-side master index.

Key facts (verified -- don't re-investigate):

- Reference truth is the gitignored `reference/` dir (WP HTML + 1:1 screenshots + themes). Fidelity bar: **reasonably close, not 99%** -- no hacky/brittle changes for pixel-perfection; log residuals in `docs/THEME-PORT.md`.
- Home page has **no contact form** (WP verified: zero form markup); the only form is on `/contact`.
- Contact form: `POST /_emdash/api/plugins/contact-form/submit` (the `contact-form` **sandboxed** plugin, `plugins/contact-form/`; registered as `sandboxed: [contactForm]` with `sandboxRunner: sandbox()`, LOADER binding in wrangler.jsonc) persists to the `contact_messages` EmDash collection (admin: "Contact Messages", table `ec_contact_messages`) — no JSONL fallback; a failed collection write throws a 500. A best-effort notification email goes to the owner (Block Kit `recipient_email` setting, set in the admin — the retired native plugin used `CONTACT_SENDER_EMAIL` → `CONTACT_RECIPIENT_EMAIL` via the `EMAIL` binding) via the `EMAIL` binding (production only). See `plugins/contact-form/README.md` for activation state and rollback.
- The React packages are required by EmDash (declared peer dependencies for the admin UI) -- do not remove them; the public site itself uses zero React (`Cta.astro`/`Cards.astro` are Astro).
- Fonts: self-hosted Open Sans (`public/fonts/`, OFL); the serif look in the reference screenshots is a capture fetch-failure artefact, not the intended design.
- Content lives in the local miniflare D1 (`.wrangler/state`); **in production (workers.dev, 2026-11-30) content lives in the remote D1** (16 pages, main menu, taxonomy imported via host-terminal SQL). The admin UI, not files, is the editing surface. Per-row geometry (`mediaWidth`/`mediaSide`) is content, not CSS. Images are static files in `public/media/`, committed and shipped with the build (Path A, 2026-12-05) — the live site serves them as static assets; do not delete or "clean up" that directory. New media added via the admin goes to the EmDash media library (R2 in production, `/_emdash/api/media/file/`). `data.db` is the WP-port rollback artifact, not the runtime.
- **Every published page is Puck-managed.** Each published page renders from a `visual_pages` entry (Puck JSON under `puck_data`); `src/pages/[slug].astro`/`index.astro` serve the Puck render, `/visual/<slug>` is the public preview route, and `pages` is only the rollback fallback. Editing a Puck page = the admin canvas (Puck); the native fallback path stays code-side. See `docs/SITE-ARCHITECTURE.md` → "Puck layer" and `docs/lessons-learned.md` §5.
- Contact form styles live in `src/styles/theme.css`, not `ContactForm.astro` — the PuckRenderer shares the form with every Puck page and component-scoped `<style>` would hoist into every page; the renderer loads the markup/script dynamically so the script stays conditional.
- **In-admin docs.** `docs/*.html` are served inside the admin by the `docs` plugin (`src/plugins/docs.mjs`, admin page at `/_emdash/admin/plugins/docs/`, grouped "Everyone" / "For editors" / "For developers" by audience). One topic, one HTML file; the repo keeps the technical `.md` reference in `docs/` (see `docs/README.md`). The in-admin HTML is the audience-readable version of the same truth — cross-reference by name, not path. Guard: `pnpm docs:check` (CI runs it via `tests/docs.test.mjs`).
- Screenshot/compare workflow: `.agents/skills/reference-fidelity-port/` (build → headless Chrome on throwaway profile → band scan → side-by-side).
- Dev server: official `pnpm dev` on 127.0.0.1:3000; approval commands need `PATH=.../nvm/.../bin:$PATH` or pnpm is missing.

