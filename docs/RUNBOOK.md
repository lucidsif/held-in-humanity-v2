# Runbook — how this site actually runs

One page for a new dev (or someone not technical) who needs to bring this site up, deploy it, or find out what is live. Read top to bottom; **if you are unsure which part is yours, the answer is in "Who does what" below** — when in doubt, ask the owner.

**What this is:** the Held in Humanity website — a server-rendered Astro + EmDash site on Cloudflare Workers. All content lives in the CMS database (D1); the site is built from it; a React admin at `/_emdash/admin` edits content, media, pages and contact messages. Everything below is the real pipeline, not a description of an ideal one.

**Status (2026-12-05):** fresh-clone fixes + all 13 top-level paths pushed to `origin/main` (`38d4a41`). The owner went with **Path A**: `public/media/*` restored in the repo — do not delete them; they serve the images with zero production-media migration. Architecture doc: `docs/SITE-ARCHITECTURE.md` and the in-admin **Architecture** page in the admin (`/_emdash/admin/plugins/docs/`).

---

## Who does what

| | Owner | AI assistant |
|---|---|---|
| `pnpm install`, `pnpm dev`, build, tests, docs, read-only checks | ✓ | ✓ |
| Push to a branch that is not the deploy target | ✓ | ✓ |
| `pnpm run deploy` (live site!) | **✓ must be owner** | ✗ never |
| Production media migration / any production write outside deploy | **✓ must be owner** | ✗ never |
| `wrangler` / `wrangler deploy` / `wrangler d1` / `wrangler r2` in production | **✓ must be owner** | ✗ never |
| Live status checks (read-only), `release:verify` | ✓ | ✓ |

The split is deliberate: the owner holds the Cloudflare credentials. An AI session can build, test, check, and push — but never deploys, never touches production data by hand, and never invents a production-write command. If a deploy is needed, the owner runs it in their own terminal — `pnpm release` does the whole sequence (checks → ask → deploy in place → verify live); `pnpm run deploy` alone is the deploy step.

---

## First time — getting the site running locally

```bash
git clone <repo-url>
cd held-in-humanity-emdash
export PATH="$HOME/.nvm/versions/node/v24.0.1/bin:$PATH" # pnpm lives here on this machine
pnpm install
pnpm dev   # starts Astro on 127.0.0.1:3000
```

What you get on first boot:

- A **miniflare D1** under `.wrangler/state` — the local stand-in for the remote D1.
- A seeded demo site: every page exists with real content, but **image slots are empty** (the seed does not copy photos).
- The admin at `http://127.0.0.1:3000/_emdash/admin`. `pnpm dev` opens the dev bypass if you need a session: `pnpm dev:admin`.

To see a URL in the browser, `devserver`-style port checks are the norm (see the `dev-server` skill); `pnpm dev` binds to `127.0.0.1:3000` by design.

---

## Before every deploy (anyone, including the AI)

```bash
pnpm test:offline   # fast gate: plugin lock, Puck check, docs check, snapshot, content, images
pnpm build          # must produce dist/ with no errors
pnpm puck:check     # every published page is Puck-managed; live pages all render
```

If any step fails, **do not deploy** — fix the failure first. `pnpm build` must stay green; it is the last local gate.

---

## Deploy — the owner's terminal (never an AI session)

```bash
pnpm run deploy   # CLOUDFLARE_ENV=production astro build && wrangler deploy
```

Notes:

- Takes a minute. It overwrites `dist/` and deploys to the production Worker (`held-in-humanity`).
- Credentials stay with the owner — `wrangler` is logged in under `~/.wrangler`; nothing is committed to the repo.
- Do not run this from an assistant session. The owner types it.

---

## After deploy — verify (read-only, anyone)

```bash
node scripts/release/verify.mjs --url https://held-in-humanity.c4at.workers.dev --lighthouse
```

That checks: page status codes, titles, hreflang/OG metadata, CSP/HSTS headers, robots posture, and a Lighthouse run. It is read-only — it never writes. A failure here means stop and look before more work.

---

## The media situation (as decided, 2026-12-05)

Images are **static files in `public/media/`** — the site serves them as static assets, and they are not duplicated in the remote D1/R2. Do not delete `public/media/` or "clean it up" to shrink the repo; that breaks every image on the live site.

The alternative (Path B) — a production media migration — was considered and rejected for this site. If you ever need it (e.g. to stop serving committed binaries or to move media off the repo), that is an **owner-only production operation**: the 36 files live in git history (`git log --diff-filter=D -- public/media/`) and the reference implementation is `scripts/migrate-media-to-library.mjs`. The migration uploads to the media library and rewrites Puck/content refs; run it against production only with the owner's go-ahead, verify refs afterwards (`grep` production Puck data for `/media/` — it should be zero), then deploy.

---

## When something looks wrong

- `pnpm dev` won't start: check the port — `127.0.0.1:3000` is pinned; another process holding it will fail loudly. `.wrangler/state` is miniflare's local D1; it is safe to delete/reseed (it re-migrates and re-seeds on next start).
- Tests fail: `pnpm test:offline` prints the failing gate; the failing step in `scripts/test.mjs` has a reason string.
- A page looks wrong: it renders from Puck data in `visual_pages` — edit through the admin canvas (Puck), not by editing HTML.
- A screenshot check failed: the reference fidelity workflow is in the `reference-fidelity-port` skill.

---

## Where things live (orientation)

| What | Where |
|---|---|
| Architecture + data flow (visual) | `docs/site-architecture.html` (in-admin **Architecture** page) |
| New-dev setup guide | `docs/FRESH-CLONE.md` |
| Deploy pipeline details | `docs/RELEASE-PLAYBOOK.md` |
| Full technical reference | `docs/SITE-ARCHITECTURE.md` |
| Design decisions & intentional differences | `docs/THEME-PORT.md` |
| Palette / tokens | `docs/DESIGN-SYSTEM.md` |
| SEO contract | `docs/SEO.md` |
| Deploy history | `docs/CLOUDFLARE-MIGRATION.md` |
| Docs index (repo + admin) | `docs/README.md` |

The in-admin Docs page (admin → **Docs**) is the audience-aware version of the same truth — HTML guides served by the docs plugin; the repo keeps the technical .md reference.

---

*If you are reading this before touching anything, skim the table above and the "who does what" section. Everything else is detail.*
