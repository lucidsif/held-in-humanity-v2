# SEO & performance — Held in Humanity

Reference for what the site emits, where it comes from, and what is not
done yet. Sibling docs: `docs/SITE-ARCHITECTURE.md` (architecture, data
flow) and `docs/CLOUDFLARE-MIGRATION.md` (deploy state). Behavioral invariants
are covered by `scripts/release/smoke.mjs` and the snapshot baselines
(`scripts/baselines/html/`).

## What every page emits

Every page renders through `src/layouts/Base.astro` →
`createPublicPageContext()` → `EmDashHead`, so the <head> is one shared
implementation. Do NOT reimplement tags page-side — pass title/description/
canonical/image through `Base`.

| Tag | Source | Notes |
|---|---|---|
| `<title>` | `Base` | `<page title> — Held in Humanity` unless title already ends with the site name |
| meta description | `Base` | Page description, else site tagline ("Neuro-affirming support and co-advocacy") |
| canonical | per page | Slug/posts: `getSeoMeta()`; homepage: site root (trailing-slash-less). Never a trailing-slash URL |
| og:image / og:url / og:title / og:description | `Base` | og:image is the page's SEO image (`getSeoMeta`) or, on the homepage, the opening hero photo — see below. `og:url` is the canonical URL |
| og:site_name | `Base` | "Held in Humanity" |
| twitter:card | `EmDashHead` | `summary_large_image` when og:image is present, else bare `summary` |
| twitter:title/description/image | `EmDashHead` | mirror og |
| JSON-LD | `EmDashHead` | WebSite block only — no other schema types |
| meta robots | EmDash staging setting | `noindex, nofollow` while `site:staging` is `true` — **removed only on the apex host** (see worker) |
| charset + viewport | `Base` | standard |

**`/robots.txt`** — injected by the EmDash integration (no user override):
disallows `/_emdash` admin + API, links `/sitemap.xml`. `/sitemap.xml` is an
EmDash-generated **sitemap index of published, non-deleted, non-noindex**
pages (12 published today; drafts are excluded).

**Homepage specifics** (`src/pages/index.astro`): canonical = site root;
`image` = the homepage's opening hero photo
(`rainbow-hands-with-fingers-homepage.png`), resolved to an absolute URL so
scrapers can fetch it. With an og:image present, the card widens to
`summary_large_image` and `og:url` appears.

**Slug pages** (`src/pages/[slug].astro`): pass `getSeoMeta()`'s canonical,
og:image and `og:url` through `Base`. **Posts** (`src/pages/posts/[slug].astro`)
do the same (they already did). Before this pass (2026-11-30) the page slug pages silently
dropped og:image — it was never passed through `Base`.

**Slug pages have no og:image of their own today** — no page has an editor
SEO image set (setting the SEO image in the admin picks it up automatically
via the same wiring). Nothing else is missing: canonical and og tags are live.

## Performance

- **Edge HTML cache** (`src/worker.ts`): anonymous GETs of 200 `text/html`
  from the public site are set to
  `Cache-Control: public, max-age=0, s-maxage=60, stale-while-revalidate=3600`
  with `Vary: Accept-Encoding`. Conservative allowlist — any cookie,
  Set-Cookie, non-GET, non-200, `/_emdash/*`, preview/edit query params, or an
  explicit `no-store`/`private` bypass the cache. Edit-mode/preview renders
  are never cached.
- **HSTS** (HTTPS responses): `strict-transport-security: max-age=31536000; includeSubDomains`.
- **CSP** on public-route HTML (admin routes excluded):
  `default-src 'self'` with `script-src 'self' 'unsafe-inline'`, `style-src 'self' 'unsafe-inline'`,
  `img-src 'self' data: https:`, `font-src 'self'`, `connect-src 'self'`,
  `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`,
  `frame-ancestors 'self'` — plus `upgrade-insecure-requests` on HTTPS.
- **HTTPS redirect**: `www.heldinhumanity.com` → `heldinhumanity.com` (301);
  plain-http apex → https apex (301). Not applicable yet — apex is
  owner-deferred; workers.dev has no apex redirect to speak of.
- **Hero images are the LCP** — `PageContent.astro` renders the homepage
  row-hero media as `loading="eager" fetchpriority="high"` (was lazy), and
  every full-bleed `figure`-hero (`hero: true`) as `fetchpriority="high"`.
  All non-hero images stay `loading="lazy"`.
- **Fonts**: self-hosted Open Sans (OFL) via `@font-face` in `theme.css`;
  `fonts: false` in `astro.config.mjs` — no build-time Google Fonts fetch
  (offline builds stay green).
- **Images**: passthrough image service (`@astrojs/cloudflare` with
  `imageService: "passthrough"`) — images served as uploaded, no Cloudflare
  Images transform. **No `width`/`height` attributes on any `<img>`** — see
  gaps below.
- **No framework JS on the public pages.** Admin UI is React (EmDash
  requirement; not public). Everything else is Astro server-rendered HTML.
- **Render time**: ~39ms server render on the local dev server (2026-11-30
  measurement). This is a server-side number, not a field/Lighthouse one.

## Deploy state (workers.dev, 2026-11-30)

- Live URL: **https://held-in-humanity.c4at.workers.dev** (workers.dev-only;
  apex `heldinhumanity.com` stays owner-deferred).
- Latest deploy for this pass: **version `8f15712a-e4b4-4ad7-8620-8d4bd9190e0c`**
  (SEO/perf pass, after `cfc911f`). Deploy = `pnpm run deploy` (build + wrangler deploy).
- `site:staging` is `true` and `EMDASH_SITE_URL` is still the workers.dev URL —
  **both correct for a workers.dev-only deploy**; the noindex strip is NOT
  active on workers.dev (correct) and would be stripped on the live apex
  only. Both are restored at the apex deploy.
- Search index is empty in production (the SQL import bypasses the app) —
  rebuild from the admin UI or `POST /_emdash/api/search/rebuild` with the
  admin's session. Public pages are unaffected.

## Known gaps (not done)

- **No Lighthouse run** against production (or dev) — nothing has been
  measured. The ~39ms/local server render is the only perf data we have.
  A real Lighthouse pass needs a live target and a fresh headless run.
- **No `width`/`height` on any `<img>`** — CLS risk, most importantly the LCP
  hero (still dimensionless despite eager loading).
- **No JSON-LD beyond the built-in WebSite block** (Organization/Person
  schema for the client are neither present nor verified).
- **Slug pages have no og:image** until an editor SEO image is set (wiring is
  in place; admin is the only lever).
- **No apex** — `heldinhumanity.com` (and its noindex-strip path) stays
  deferred by the owner. Nothing about SEO should be "verified live" here
  until then.

## Verification

```bash
pnpm smoke --url https://held-in-humanity.c4at.workers.dev   # GETs only, 14/14
pnpm test   # needs the dev server on 127.0.0.1:3000 (snapshots, links, nav, axe)
```

Live HTML checks via `curl` to workers.dev are handled by the sandbox card
flow — if declined, do not retry; verify via the smoke script instead.
