# Site architecture — Held in Humanity (EmDash/Astro port)

For developers. Non-technical content editing: `docs/visual-editor.html` (admin Docs sidebar).
Design decisions + reference values: `docs/THEME-PORT.md`.
The two builds, side by side — measured differences (folder size, LOC, plugins, performance, attack surface): `docs/wp-vs-emdash.html`.
The owner's handoff guide — what was done, why, how to keep the site going: `docs/handoff.html`.
The release pipeline: `docs/RELEASE-PLAYBOOK.md`.

## What this is

An Astro + EmDash CMS site ported from the client's WordPress site
(Hestia 7.1.4 theme + their own `hestia-child` accessibility layer).
Every page is server-rendered. Content lives in the local miniflare D1
(`.wrangler/state`) locally and the remote D1 in production; the WordPress
archive lives in gitignored `reference/`.

## The WP → EmDash port, in short

1. The live WP site was archived: HTML per page (`reference/screens/wp/*.html`),
   1:1 screenshots at 1280 and 390, plus the full theme + child theme
   (`reference/wp/hestia*`) and resolved CSS.
2. Elementor/SOW page markup was parsed (`reference/parse_builder.py`,
   `assemble_pt.py`) into **Portable Text** with custom block types
   (`reference/pt/`) and imported into the local D1 (`scripts/import-local-content.mjs` —
   `ec_pages.content`, one JSON array of blocks per page). Images are static files
   in `public/media/` (Path A, 2026-12-05) — the site ships them as static assets.
3. Instead of vendoring Hestia's ~200 KB of page-builder CSS, we wrote
   purpose-built token CSS for our own semantic DOM
   (`src/styles/theme.css` + `chrome.css`), value by value, measured from
   the 1:1 screenshots and the stored customizer CSS.
4. `src/components/PageContent.astro` renders the block model; the
   hestia-child a11y layer (skip link, disclosure nav, double focus ring,
   reduced motion) was ported as real features, not CSS cosmetics.

## Block model

Page `content` is a JSON array of blocks. `PageContent.astro` renders
these custom types; their `children` are standard Portable Text
(headings, paragraphs, lists, links) rendered by `<PortableText>`:

| Block | Shape | Renders |
|---|---|---|
| `band` | `{ variant, align?, width?, padTop?, padBottom?, children[] }` | full-width colour band (`white`/`navy`/`cream`/`teal`); `padTop`/`padBottom` are px numbers (0 is a real value — flush edge) |
| `textColor` | (field, not a block — on any non-heading PT block or `listItem`) | `text-color text-color--<name>` class on the `<p>`/`<li>` (`teal`/`teal-deep`/`green`/`cream`/`navy`) — body-text tint; headings use `headingColor` instead |
| `row` | `{ variant, mediaSide, media{src,alt}, mediaWidth?, mediaHeight?, rowGap?, headingTone?, hero?, children[] }` | text + image row; `hero` = homepage flush-right hero |
| `cards` | `{ heading?, columns[{heading,body,image,cta}] }` | card grid (services band) via `Cards.astro` |
| `cta` | `{ items[{label,href,style?,target?}], align }` | button row (`Cta.astro`); `target:"blank"` → `target="_blank" rel="noopener"` (external buttons like “Schedule”/“Contribute”) |
| `figure` | `{ media{src,alt}, align?, caption?, hero?, children?[] }` | captioned image; `hero: true` makes a full-bleed photo band (WP `.hero` treatment) — with `children` it renders a dark-scrim overlay hero (WP "dark forest + white centered text"): heading children in a centered cream overlay over the image, plain image-only hero unchanged |
| `cols` | `{ variant, columns[(PT[] | {align?, blocks: PT[]})], gap?, widths?[], inset?, padTop?, padBottom? }` | independent text columns in one colour band (values 2-up, contact form + sidebar); columns may contain a `contact_form` marker, which renders the form inline in that column |
| `contact_form` | `{}` | the `/contact` form (`ContactForm.astro`) — a marker block with no editable fields; renders the fixed form wherever it sits in the page |

Geometry fields (`mediaWidth`, `mediaSide`, …) live in the content JSON on
purpose: per-page layout is an editing decision, not a CSS special case.
Rows fall back to CSS defaults (media track `minmax(280px, 460px)`) when
unset.

**Scoped styles don't reach astro-portabletext:** headings, links and
paragraphs inside a band/row render through astro-portabletext, whose
output has no `data-astro-cid` — an Astro scoped `<style>` in
`PageContent.astro` therefore never reaches them. Everything that must
style PT output (`.heading-color` rules, `.text-color` rules, `.hero__inner`
heading rules, `.cta` rules for the inline CTA block) lives in global
`theme.css`. Component-local styles only work for node types the component
itself renders (the `cards` grid, `figure`, `band`, `row`, `cols` DOM).

**Dark-overlay hero:** a `figure` block with `hero: true` AND non-empty
`children` renders as the WP dark-forest hero: full-bleed scrim over the
photo, heading children centred in a cream overlay
(`.hero--overlay` / `.hero__content` / `.hero__inner` in `PageContent.astro`
+ `.hero__inner h1..h3` in `theme.css` — the heading rules MUST stay global,
they reach astro-portabletext, not the scoped component styles). Headings
are promoted to a single `h1` by `normalizeContent` as elsewhere. The
figure's `hero: true` image-only case renders exactly as before.

**Legacy-marks normalization:** the original Elementor/WP export stored
links as mixed-marks spans (`marks: ["link", { _key, type, href, ... }]`
— a bare string plus the markDef object in the same array). astro-portabletext
rejects that shape, so the render path first clones the page JSON and lifts
each such span into the canonical shape (def moved into the block's
`markDefs`, marks reduced to the def's `_key`) in `normalizeLegacyMarks()`
inside `PageContent.astro`. New content should use the canonical shape; this
is a render-layer safety net, not a reason to keep the legacy form.

**H1 rule:** WP showed each page's top heading as the single H1.
`PageContent.astro` promotes the first heading to `h1` and demotes any
other `h1` to `h2` so every page has exactly one H1 in valid order.

## Puck layer (all pages Puck-managed)

Every published page is driven by a **`visual_pages`** entry (the `visual_pages` collection, Puck JSON under `puck_data`). There is no published native page — `pages` remains as the rollback fallback and drives nothing when a Puck entry is published.

**Values page (rebuilt 2026-12-04):** the values page renders through the Puck layer as a navy `HeroBand` (h1) + a `ColsSection` (the 12-pair two-column grid — the first page to exercise the text-grid component). The native `cols` block remains as the rollback fallback and drives nothing once the Puck entry is published.

**The two-file renderer contract** — `src/puck/config.tsx` (Puck admin canvas, source of truth for editor semantics) and `src/components/PuckRenderer.astro` (public SSR, the runtime contract) are hand-mirrored component-by-component; a behavior fix in one is only half done until it is made in both, plus the CSS rule in `src/styles/puck.css`. The Puck check (`pnpm puck:check`, offline) enforces the WCAG-locked invariants (no arbitrary colors/font-sizes — `surface`/`textScale`/`spacing`/`width` token selects plus the audited `headingColor`/`bodyColor` text-color allowlist (single source: `lib-puck-build.mjs`), one H1 hero, no freeform styling, `props.id` unique) plus the seed/config parity.

**Locked `ContactFormSection`.** The contact page's only form is a code-locked Puck component, not an editable field — it renders the exact same `ContactForm.astro` markup as the native fallback, loaded via a dynamic `import()` in the renderer so the script is only fetched on /contact (Astro/Vite hoists the statically-analyzable `import()`'s compiled CSS into every Puck page even when the import sits inside an `if` branch — scoped styles cannot stay page-local in the shared renderer, so the form's styles live in `src/styles/theme.css` (~2 KB, one shared asset) and the renderer only handles markup + script, conditionally). The native fallback path (`pages` entry with `contact_form`) renders `ContactForm.astro` directly and keeps the same component, so both paths share one implementation.

**Public preview routes** — `/visual/<slug>` (public SSR, 0 KB client React) renders the same Puck layout; `scripts/lib/routes.mjs` lists one preview route per Puck-managed page, so snapshot/links/axe/navigation harnesses cover every page both as `/<slug>` and as `/visual/<slug>`.

**Home fallback chain.** The home page (`src/pages/index.astro`) renders the `visual_pages` entry for `home` when one is published (the single source of truth). When it is absent, it falls back in this order: (1) the raw `pages` entry `homepage-2` (the WP-derived front-page content) through the native `pages` render path, lazy-imported via `await import()` so its scoped styles never leak into Puck-rendered home pages; (2) an honest 404 if neither exists. (A third, middle stage — the `copy_home` typed entry — existed until the Puck-SSOT retirement; it is gone from code, seed, and tooling.) The native fallback must never fail loudly on a production site that only has no Puck home — the 2026-12-03 production home 404 was exactly this: `index.astro` rewritten to expect a Puck entry and had no native path.

**Page-rollout recipe (one command per page):** `scripts/visual-pages/<slug>.mjs` spec → `node scripts/generate-puck-page.mjs <slug>` (validation + `seed/seed.json` write) → `--post-local` (create/publish the entry in the local D1 via a running dev server) → `node scripts/dump-blocks.mjs <slug>` to compare the generated content against the native page before pushing. The generator validates: registered components, one H1 hero, no unsafe markup, no freeform styling, unique `props.id`. See `docs/lessons-learned.md` §5 for the gotchas.

**Registering `visual_pages` in an existing (already-initialized) instance.**

The seed only applies on **first boot** — it never re-applies to a live database, so a production DB initialized before the `visual_pages` collection existed has no collection and no fields until you register them. The CLI path does not produce the seed shape either: `emdash schema create` + `schema add-field` set only the label/type — **no `titleField`, no `supports` (`no-scheduling`), no `puck:canvas` widget binding, no `maxLength` validation**. The result is an admin with the raw JSON editor instead of the Puck canvas and a sync that dies with HTTP 400 "title: unknown field".

Use the idempotent registration script (it reads live state, prints a drift report, and writes only with `--apply`):

```bash
# dry run — local dev: minted dev-bypass token, no env needed
pnpm run content:ensure-visual-pages-schema -- --url http://127.0.0.1:3000

# production — requires the production EMDASH_TOKEN in the environment
pnpm run content:ensure-visual-pages-schema              # dry run
pnpm run content:ensure-visual-pages-schema --apply      # write
```

Then verify with:

```bash
npx emdash schema get visual_pages --json -u https://held-in-humanity.c4at.workers.dev -t "$EMDASH_TOKEN"
# -> title (required, maxLength 60), description (maxLength 160), puck_data (widget puck:canvas),
#    titleField "title", supports [drafts, revisions, no-scheduling]
```

**What the script does and does not do.** It creates the collection if absent, creates only the missing fields, re-PUTs the desired widget/validation/required/titleField/supports, and **never** deletes anything, never drops fields, never reorders fields, never touches entries. The desired shape lives in one place — the `DESIRED_FIELDS`/`DESIRED_SUPPORTS`/etc. constants in `scripts/data/ensure-visual-pages-schema.mjs` (keep them in sync with `seed/seed.json`) — never in the admin UI.

**Troubleshooting — the Puck canvas is missing in the admin:**
1. Collection missing or under-specified → run the ensure script (above), then `Cmd+Shift+R` the admin (the admin caches collections).
2. Binding set but the canvas is still missing → the `emdash-plugin-puck` plugin may not be loaded: check `plugins[]` in `astro.config.mjs` and that the collection's `puck_data` field carries `widget: "puck:canvas"`.
3. The sync fails with HTTP 400 "title: unknown field" → the `title` field is missing (under-specified collection) — run the ensure script first.
4. The sync fails with 404 "collection visual_pages not found" → the collection was never registered — run the ensure script (it is the only way a fresh instance learns about `visual_pages`).
5. `description` shows empty in the admin → the seed is first-boot-only; the sync carries the descriptions, not the seed (see `scripts/data/sync-local-to-prod.mjs`).

## Puck vs the Astro block model

One site, two ways to describe a page — one live, one rollback.

| | Puck layer (live) | Astro block model (rollback) |
|---|---|---|
| **Collection / field** | `visual_pages` — `puck_data` (JSON, widget `puck:canvas`) | `pages` — `content` (Portable Text) |
| **What the content is** | One JSON blob: an ordered list of locked components (`HomeHero`, `HeroBand`, `ColsSection`, `CardsSection`, `FaqSection`, `QuoteSection`, `CtaSection`, …) with a fixed, WCAG-locked prop set | An array of typed blocks (`band`/`row`/`cards`/`cta`/`figure`/`cols`/`contact_form`), each with a `children` Portable Text tree |
| **Editing surface** | The Puck canvas in the admin — drag sections, edit content | The typed block editor |
| **Renderer** | `src/components/PuckRenderer.astro` | `src/components/PageContent.astro` |
| **Preview route** | `/visual/<slug>` — same Puck layout, 0 KB client React | — (the `/<slug>` route renders the native path directly) |
| **Invariants** | `pnpm puck:check` — no freeform styling, one H1 hero, unique `props.id`, token colors only | One H1 (first heading promoted, others demoted), geometry from the content |
| **Status** | **Live** — every published page renders from this | `pages` entry is the rollback fallback; drives nothing when a Puck entry is published |

The two renderers (`PuckRenderer.astro` and `PageContent.astro`) are
hand-mirrored component-by-component — a behavior fix in one is half done
until it is made in the other, plus the CSS rule in `src/styles/puck.css`.
Both paths end at the same paint (`theme.css`/`chrome.css`/`puck.css`) and
the same `public/media/` photos.

**New content is the Puck canvas.** Do not build new work on the native
block model — the `pages` path exists so a site without Puck entries still
shows something. Both paths share one contact form implementation
(code-locked `ContactFormSection`), so a fix in one renderer must be made
in the other.

## Visual editor plugin (admin slash menu) — superseded by Puck

> **Superseded (2026-12-02):** published pages now render through the Puck layer, not this plugin. The plugin is kept registered (it still serves the fallback `pages` path — `src/components/PageContent.astro` — and emits its slash-menu affordances), but it is no longer the live editor. Do not build new work on it; extend the Puck layer instead.

`src/plugins/visual-editor.mjs` is a native EmDash plugin (same pattern as
`cloudflareEmail` in `astro.config.mjs`). It registers six flat
geometry/content blocks in the admin slash menu: `cta`, `figure`, `cards`,
`band`, `row`, `cols`. `contact_form` is deliberately NOT registered — it is
a fixed marker the renderer places in exactly one spot (the `/contact` form).
Nested children of `band`/`row`/`cols` stay code-side (no documented
nested-PT field), as do `cols.widths` and per-column `align`.

Two shapes the admin inserts need normalization before render (done in
`PageContent.astro` by `normalizePluginShapes()`, before the regular
normalizers): `figure`/`row` expose `media` as a media-picker URL string with
the alt text as a sibling `alt` field — the renderer expects
`media: { src, alt }`; `cards` columns expose a flat `image` URL string, an
`image_alt` sibling, and flat `cta_label`/`cta_href`/`cta_style` fields — the
renderer expects nested `image: { src, alt }` and `cta: { label, href, style }`.
Existing content already uses the nested shapes and passes through unchanged.
See `docs/visual-editor.html` for the full plan and the Phase 0 owner checklist.

## Docs plugin (in-admin documentation)

`src/plugins/docs.mjs` is a native EmDash plugin. It serves the site's HTML
documentation (`docs/index.html`, `docs/handoff.html`, `docs/emdash-cms.html`,
`docs/visual-editor.html`, `docs/security.html`, `docs/accessibility.html`,
`docs/site-architecture.html`, `docs/wp-vs-emdash.html`) inside the admin at `/_emdash/admin/plugins/docs/`
under a "Docs" sidebar entry (icon: book-open). The React admin page
(`src/plugins/docs-admin.tsx`) groups the docs by audience — "Everyone"
(guides with distinct plain/technical parts), "For editors" (plain language)
and "For developers" —
and renders the selected doc in a sandboxed `<iframe srcDoc={…}>` (sandbox
`allow-scripts` only), so the docs never leak into the public site or the
navigation. HTML is fetched on demand from the plugin's private route
(`GET /_emdash/api/plugins/docs/html?page=<key>`, `apiFetch` from
`emdash/plugin-utils` adds the CSRF header) — the raw docs stay out of the
admin bundle, and the route is session-gated (401 for unauthenticated
requests). Keep `docs.mjs`'s route map and `docs-admin.tsx`'s DOCS list in
sync — the admin serves `docs/index.html` first (master map). Cross-doc links
inside the HTML files were plain references, not URLs — the sidebar is the
in-admin navigation.

## Live editor — hybrid split (flat vs nested)

The renderer has two paths, chosen by `src/utils/content-shape.ts`
(`isFlatContent`, unit-tested in `tests/content-shape.test.mjs`):

- **Flat pages** (`2392-2`, `reiki`, `training-and-consulting`, and the empty
  `one-on-one-support`) render via `src/components/FlatPageContent.astro` —
  the whole `content` field as ONE top-level `<PortableText>`, so the
  in-place live editor hydrates the document.
- **Nested pages** (the home page + 12 layout-heavy pages) render via
  `src/components/PageContent.astro` unchanged; they stay form-edited in the
  admin in v1.

Both paths share the normalization stack (`src/utils/content-normalize.ts`:
legacy mixed-marks lift, plugin-shape lift, heading-promotion). The home
page is a dedicated shell (`src/pages/index.astro`) that passes
`content={{ collection: "pages", id, slug }}` to `Base` — without that prop
the live editor has no content context on the front page.

**Not in v1:** named top-level home fields (hero/lede/CTA) — v2 decision.
Nested-PT editing inside containers — not supported in the documented admin;
stays code-side.

## Contact form plugin (public route)

The contact form is a **sandboxed** EmDash plugin — registered in
`astro.config.mjs` as `sandboxed: [contactForm]` with
`sandboxRunner: sandbox()`, with the `worker_loaders` LOADER binding in both
the top-level and `env.production` blocks of `wrangler.jsonc`. The sandboxed
plugin is `plugins/contact-form/plugin.mjs` (descriptor
`plugins/contact-form/descriptor.mjs`) — it registers exactly one route —
`POST /_emdash/api/plugins/contact-form/submit` — and serves the public
contact-form endpoint the `/contact` form posts to. It runs inside a
Cloudflare isolate with no filesystem, no `process.env` and no direct
bindings. The retired native plugin (`src/plugins/contact.mjs`) is kept for
the rollback path and is NOT registered.

It is deliberately NOT a slash-menu block (the form is a fixed marker the
renderer places in one spot, not an editor-insertable block). The pure rules
live in `plugins/contact-form/plugin.mjs` (offline-testable in
`tests/sandbox-contact-form.test.mjs`, which pins them against the native
rules in `src/lib/contact.ts`). The route: same-origin check → honeypot →
validate → KV rate limit (per-IP and global, not atomic) → persist to
`contact_messages` via the plugin `content.create` (published) → best-effort
notification email to the Block-Kit-configured recipient. The collection
write failure fails the request honestly (500) — workers have no writable
filesystem, so there is no JSONL fallback.
The form's JS reads the plugin envelope (`{ success, data }` /
`{ success: false, error: { code, message } }`) and posts FormData.

## Data flow

```
admin (/_emdash/admin) ──edits──▶ local/remote D1 (ec_pages.content JSON)   ← rollback fallback
                                          │
                                          ▼
        visual_pages (Puck JSON)  ──edits in the admin canvas──▶  local/remote D1 (ec_visual_pages.puck_data JSON)
                                          │
                npx astro build / pnpm dev│
                                          ▼
        PuckRenderer.astro  ──▶  surface/band DOM  ──▶  theme.css + chrome.css + puck.css (inlined)
        public/media/*      (static files shipped with the build; new uploads via the admin go to the library — /_emdash/api/media/file/)
```

The published page is served by `[slug].astro` / `index.astro` from the
`visual_pages` entry (Puck JSON). The `pages` entry + `global.css`/`PageContent.astro` path is a rollback fallback only — when a Puck entry is published, it wins; otherwise the native render (the flat/nested PageContent path) is used. `/visual/<slug>` re-renders the same Puck layout for the public preview surface.

- The local (`.wrangler/state`) and remote D1 are the live source of truth
  for content (no revisions table is used for `pages` here). Programmatic
  content edits: update the JSON in python + `UPDATE ec_pages SET content=...`
  against the right D1 (verify round-trip).
- `emdash-env.d.ts` regenerates from a running dev server (`npx emdash types`).
- Contact form: `POST /_emdash/api/plugins/contact-form/submit`
  (the `contact-form` **sandboxed** plugin — registered in `astro.config.mjs`
  as `sandboxed: [contactForm]`, see `plugins/contact-form/README.md`) validates
  and writes submissions to the `contact_messages` EmDash collection via
  the plugin `content.create` + `publish` (the same collection, published).
  Submissions are browsable in the admin UI (“Contact Messages”);
  slugs are unset (the sandboxed plugin cannot set a slug), status `published`.
  A failed collection write throws 500 (no fallback — Workers have no writable
  filesystem). The plugin then sends a best-effort notification email to the
  owner (recipient from the Block Kit `recipient_email` setting, sender from
  the host `cloudflareEmail` plugin config; production only — without the
  EMAIL binding it logs and continues, by design). The response is
  `{ success: true, data: { id } }`
  either way. Content: the pure rules (parse/validate/honeypot/same-origin/
  email) live in `plugins/contact-form/plugin.mjs`, pinned offline by
  `tests/sandbox-contact-form.test.mjs` against the native rules in
  `src/lib/contact.ts`. The retired native plugin in `src/plugins/contact.mjs`
  (kept for the rollback path) is not registered — it reads Worker bindings,
  which the sandbox does not see.
  The WP form (WPForms Pro 1.9.5.2)
  almost certainly emailed staff on submission; its Notifications-tab
  config (recipient/from/subject) is unrecoverable (see
  docs/CLOUDFLARE-MIGRATION.md) — the current plugin is best-effort with
  no templating. Fields map 1:1 (first, last, email, organization, message,
  access needs).

## Commands

| Task | Command |
|---|---|
| Dev server (official) | `pnpm dev` → `http://127.0.0.1:3000/`, admin at `/_emdash/admin` |
| Build | `npx astro build` (or `pnpm build`) |
| Serve the build | `npx astro preview` (port 3002+ recommended — 3000 is the dev server). Serves the exact production bundle (Cloudflare adapter, including the `src/worker.ts` edge-cache worker) — the right target for web-vitals/axe/snapshot runs. Also: `node dist/server/entry.mjs` with `HOST`/`PORT` env vars. **Not** `pnpm start` — that script does not exist. |
| Types | `npx emdash types` (needs a running site) |
| Regression tests | `pnpm test` — `node scripts/test.mjs` (playwright; needs a running server, `BASE=` to override) |
| Pre-release pre-flight | `pnpm test:offline && pnpm typecheck && pnpm build` (all green before anything ships) |
| Live release verification | `node scripts/release/verify.mjs --url <live-url>` (or `pnpm run release:verify --url <live-url>`) — read-only: smoke + SEO/perf audit, exits non-zero on failure. Full pipeline: `docs/RELEASE-PLAYBOOK.md` |

Dev-server gotcha: non-login shells (approval commands, some sandboxes)
don't have the nvm bin dir on PATH — `pnpm: No such file`. Prefix with
`PATH=/Users/lucid_ego/.nvm/versions/node/v24.0.1/bin:$PATH`.

Dev-server cache gotcha: the Astro dev server proxies through the production
worker (`src/worker.ts`), which carries an edge-cache layer. Both cache
predicates are guarded by `NODE_ENV === "development"`, so dev mode renders
fresh HTML and never serves or writes the miniflare edge cache. If an edit
"never shows up", check for `x-edge-cache: HIT`/`cf-cache-status: HIT` on a
`curl -sD - -o /dev/null <url>` — that means the dev server is serving stale
cached HTML, not running the render.

## Ports & processes (this machine)

- **3000** — dev server (`pnpm dev`), pinned in `astro.config.mjs` (`host: 127.0.0.1`, `port: 3000`, `strictPort`). This is what humans look at. (4321 belongs to another project on this machine; `localhost`-bound servers bind `::1` only, which silently broke BASE.)
- **4401** — throwaway port used by the screenshot script (built `dist/`).
- Screenshot process: `.agents/skills/reference-fidelity-port/`
  (build → headless Chrome on throwaway profile → band-scan → compare).
- Sandboxes from other sessions squat ports and own processes: verify port
  owner pid before trusting a shot; `kill` across sandboxes needs approval.

## Regression tests (playwright)

`pnpm test` (or `node scripts/test.mjs`) — one entry point over all the
check scripts. Requires a running server: `pnpm dev` (pinned at 127.0.0.1:3000) by default,
or point it elsewhere with `BASE=http://127.0.0.1:PORT` (each individual
script also takes a base URL as its first argument).

**Performance numbers are only meaningful against the production build, never the dev server.** The dev server (`pnpm dev`) serves unbundled, unminified, un-optimized HTML and unoptimized images — web-vitals measurements (LCP/INP/CLS/TTFB), transfer size and asset-count audits are dev-server-noise, not production signals. Test against `astro preview` (`npx astro preview --port <P> --host 127.0.0.1`, pointing `BASE=` at it): it serves the exact production bundle (Cloudflare adapter, including the `src/worker.ts` edge cache) and mimics what the live worker serves. Dev-server baselines/screenshots are for visual iteration only.

| Step | Script | What it proves |
|---|---|---|
| HTML snapshots | `scripts/snapshot.mjs` | Every route's rendered HTML matches the normalized baseline in `scripts/baselines/html/` — structure, links, images and copy can't drift silently. **Content-only, not CSS-compare**: any inline `<style>` blocks and dev-server module/style script tags are stripped/masked before comparison (dev-vs-preview partitionings must match). Baselines are captured from the **production build** (`npx astro preview`, see the Performance note above), **never** from `pnpm dev`; `snapshot.mjs save [URL]` re-records after an intentional markup change (review the git diff!). |
| Links | `scripts/links.mjs` | Follows **every internal `href`** (nav, footer, cards, CTAs, content) on every route and requires a 200 — a missing destination is a content bug, so this step is **live-only — no baseline**; failures name the anchor text and the linking page. External `http(s)`, `mailto:` and `tel:` links are counted but not followed (network flakiness is not a content regression). Also asserts: no `javascript:`/malformed hrefs anywhere; every button-styled anchor (`a.btn`) is a real, named link (a CTA must go somewhere and be announced); and the owner-verified hero CTA “About Held in Humanity” links to `/about-and-approach`. This is the check that caught the dead `/about` hero CTA and the two host-stripped external CTA URLs (content fixes 2026-11-13). |
| Nav behavior | `scripts/nav-behavior.mjs` | The ported hestia-child disclosure contract, behavior-tested on a real page: desktop keyboard (arrows, Home/End, Enter/Space navigation + focus return to `#main`), click behavior (single-open invariant, click-outside, Escape), and a **mobile 390×844 section** — burger visible, menu open/close/row toggles with live-region announcements, plus the regression guard for the 2026-11-13 “mobile nav is gone” bug: band media must not cover the header, and `elementFromPoint` at the burger centre must return the burger (real clicks must reach the toggle). |
| axe | `scripts/axe.mjs` | axe-core WCAG 2 A/AA injected on every route; failures are reported per rule with impact. |

**Routes.** The route list is shared: `scripts/lib/routes.mjs`. Adding a
page = one entry there (snapshot, links and axe all walk it).

## Pages

15 pages ported (slug → URL): `homepage-2` → `/`; `about-and-approach`,
`accessibility`, `bio`, `contact` (has the only form — a `contact_form` block in its content, rendered by `ContactForm.astro`),
`family-education-and-advising`, `mutual-aid-fund`, `one-on-one-support`,
`privacy-policy`, `reiki`, `resources`, `teen-and-adult-services`,
`therapeutic-art`, `training-and-consulting`, `values`; `2392-2` is a
misc leftover. Published pages render via the **Puck layer** (see above): `index.astro` renders the home Puck entry,
`[slug].astro` renders any published `visual_pages` entry, `/visual/<slug>` re-renders it as a public preview.
`src/pages/[slug].astro` keeps the `pages`-entry native render as fallback when no Puck entry is published.
A draft (`reiki`, `2392-2`, `one-on-one-support`, `training-and-consulting`) renders 404.

## Known content facts (verified, don't re-investigate)

- **The home page has no contact form** (verified against the WP archive
  HTML and screenshot: zero `<form>/<input>` tags; the form is only on
  `/contact`). WPForms plugin CSS is present in the archive but no form
  markup.
- Fonts: self-hosted Open Sans (OFL) in `public/fonts/` via `@font-face`;
  `fonts: false` in `astro.config.mjs` (no build-time fetches). The serif
  look in the reference screenshots is a capture-environment artefact —
  see `docs/THEME-PORT.md` principle 2.

## SEO & performance layer

See **docs/SEO.md** — the canonical record for what every page emits
(title/description/canonical/og/twitter/JSON-LD, edge cache, HSTS, CSP,
redirect, eager hero LCP, static-asset caching, width/height), the
homepage and slug-page specifics, and the known gaps.

Key invariants: every page renders through `Base.astro` →
`createPublicPageContext()` → `EmDashHead` (head tags are shared, never
reimplemented page-side); the homepage emits a canonical + the shared
`/og-card.png` share card (1200x630) + an Organization JSON-LD block;
slug pages pass `getSeoMeta()`'s canonical/og:image/og:url through `Base`;
the front-page entry (`homepage-2`) redirects 301 to `/`; every `<img>`
gets explicit width/height from a checked-in manifest
(`scripts/media-dimensions.mjs` → `src/data/media-dimensions.json`);
hero images (homepage row-hero and full-bleed figure-heroes) render eager
with `fetchpriority="high"`, everything else lazy. Baselines are captured from the production build (`npx astro preview`), never from `pnpm dev` — run the tests with `BASE=http://127.0.0.1:<preview-port> pnpm test`. Re-capture via `node scripts/snapshot.mjs save http://127.0.0.1:<preview-port>` (review the diff!). A stale node process squatting a port is not a reason to kill it — pick a free port (`devserver ports`) and say so.

## Media performance

Photos ship display-sized WebP, never the originals (see `docs/SEO.md` →
WebP media). The toolchain:

- `scripts/media-webp.mjs` — build-time converter for new media (2x display
  width, q82). The site ships static media from `public/media/` (Path A,
  2026-12-05): new static photos convert in the repo and ship with the
  build. Photos added via the admin go to the media library instead
  (`/_emdash/api/media/file/` — R2 in production).
- `scripts/migrate-images-webp.mjs` — rewrites .jpg/.jpeg/.png media refs in
  **published Puck entries** in the local D1 to the sibling .webp version
  (idempotent, dry-run by default).
- `scripts/migrate-copy-images-webp.mjs` — the same for `pages`/`posts`
  copy JSON in the local D1 (`copy` blocks).

The production D1 is NOT touched by these local scripts — see the
**Production state** section and `docs/CLOUDFLARE-MIGRATION.md`. If a
production image update is needed, it is a deliberate owner-side step:
run the local migration, then `scripts/data/sync-local-to-prod.mjs`.

data.db (the WP-imported rollback artifact) is NOT the runtime and is
not kept in parity with .webp — runtime state is `.wrangler/state` (local)
and the remote D1 (production).

## Production state (workers.dev, 2026-12-06)

- Live URL: **https://held-in-humanity.c4at.workers.dev** (workers.dev-only; apex `heldinhumanity.com` stays owner-deferred).
- Latest deploy: **version `a5c327a4-7742-4d86-bd29-7f1316af9aae`** (2026-12-08, `pnpm release --deploy` — owner-ordered agent session): shipped the contact-form freeze fix (no disabled state; announce + restore status region) through `d87e44a`. Live verification 2026-12-08: smoke PASS, audit 0 SEO/performance issues, perf gate PASS (mobile + desktop: performance/accessibility/best-practices 100, SEO 69 — the adaptive noindex contract). Previous: `7e7cec6e-dd00-4d79-9275-b12837bd04eb` (2026-12-07, through `7809ccf`), then `3bfa235b-28f0-48e1-be72-0e2d9e5230fe` (2026-12-06, first agent-session release) — see `docs/CLOUDFLARE-MIGRATION.md`. One-command live check: `node scripts/release/verify.mjs --url <live-url>` — the full pipeline: `docs/RELEASE-PLAYBOOK.md`.
- The a11y role-removal arc is fully live: header nav + footer menu (2026-12-04, owner-run deploy) and the Puck rich-text role removal (commit `bb8abf5`) both shipped — the 2026-12-06 deploy carries the latter; verified live by smoke + audit.
- `visual_pages` registered in production 2026-12-03 via `pnpm run content:ensure-visual-pages-schema --apply` (title required + maxLength 60, description maxLength 160, puck_data widget `puck:canvas`, titleField `title`, supports [drafts, revisions, no-scheduling]) — see the Puck layer section above.
- Production content lives in the remote D1 (`held-in-humanity-db`, env `production`). The 16 real pages, the `main` menu (14 items) and the `category` taxonomy were imported 2026-11-30 from `data.db` (host-terminal SQL: `wrangler d1 execute --remote --env production --file .scratch-import-prod.sql`) — content-only, explicit column allowlist; no users, no auth state, no settings, no PII. The 12 Puck content entries (real sections, WebP media refs) came via the owner-run sync 2026-12-03 (`pnpm run content:sync-prod --apply`, dry-run by default, owner terminal, production EMDASH_TOKEN). The SQL import bypassed EmDash's FTS maintenance, so the search index shipped empty: EmDash auto-repairs missing/empty FTS indexes on the first `GET /_emdash/api/search` (`ensureSearchHealthy`, once per worker lifetime), or rebuild explicitly with `EMDASH_TOKEN=… node scripts/release/reindex-search.mjs` (`POST /_emdash/api/search/rebuild` per collection, needs `search:manage`).
- The claimed admin exists in production (1 user, passkey registered on the workers.dev hostname — see the migration doc for the apex caveat). The admin shows the Puck canvas (verified in browser 2026-12-03).
- Local dev still renders from `.wrangler/state` (miniflare) seeded via `scripts/import-local-content.mjs`, not from `data.db` directly.
- Media lives in two places: static files in `public/media/` (Path A — committed and shipped with the build; the live pages render from them), and the EmDash media library for new uploads via the admin (local D1 next to the dev server; remote D1/R2 in production — `/_emdash/api/media/file/`). The seed ships demo content with empty image slots.
- Search index is empty in production (the SQL import bypasses the app) — rebuild it from the admin UI or via `POST /_emdash/api/search/rebuild` with the admin's session. Public pages are unaffected.
