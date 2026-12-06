---
name: in-admin-docs
description: Build or restructure audience-aware documentation that is served inside the EmDash admin, plus the offline guard that keeps it honest. Use when adding an in-admin Docs page, restructuring the docs tree, or auditing it — in this checkout or any future EmDash project. Do not trigger for plain README edits or static HTML pages that are not served in the admin.
---

# In-admin docs — patterns for future projects

Portable to any EmDash project; only the theme vars are client-specific.

## What it is

A `docs/` tree of one self-contained HTML file per topic, served inside the EmDash admin by the `docs` plugin (`src/plugins/docs.mjs` + `src/plugins/docs-admin.tsx`). The admin renders a picker → grouped sidebar → one iframe (`srcDoc`), so the whole experience works inside the admin shell without a separate site. The repo keeps a plain-text master index (`docs/README.md`) and the site's top README points at the in-admin docs with the same two-audience chooser.

## Two audiences — always

Every doc carries an audience:

- **Both** — guides with distinct parts for each audience (index, CMS, visual editor, security, accessibility, deploy, fresh-clone).
- **Editors** — non-technical CMS users (the handoff, content editing). Plain language, no code.
- **Developers** — contributors (architecture internals, the codebase course).

The sidebar groups by audience, so every doc carries an audience tag per section (a `<span class="audience-tag plain|dev">` line above the part it describes the reader as, plus a top-level audience note).

## Architecture

| Piece | File | Job |
|---|---|---|
| Route map | `src/plugins/docs.mjs` | One route per doc: `GET /_emdash/admin/plugins/docs/:key` → `html()` from a `?raw` import of the HTML file. Has to stay in sync with `docs-admin.tsx` (the check enforces this). |
| Admin UI | `src/plugins/docs-admin.tsx` | Audience picker + audience-grouped sidebar + one sticky-iframe host (srcDoc, no cookies), admin-only role gate. The view is static React; the iframe content is the only live part. |
| Docs | `docs/<topic>.html` | Self-contained, no build step, no external assets. Same visual system (sticky brand bar, sticky anchor nav, `skip-link`, cards, code blocks, process lists, audience badges). |
| Master index | `docs/README.md` | Repo-side: what's served, where, the audience rules, and how to add/keep docs (links to the skill). |
| Guard | `scripts/docs-check.mjs` + `tests/docs.test.mjs` | Offline invariants — see below. |

## Rules (enforced by `pnpm docs:check`)

1. One HTML file per topic in `docs/`. Keys = filenames minus `.html`.
2. Every file registers in BOTH `docs.mjs` (route map, `?raw` import) and `docs-admin.tsx` (DOCS list: key + title + audience + description). Mismatch = check fails.
3. Accessibility baseline per file: `<html lang="en">`, charset, viewport, `<meta name="description">`, one `<h1>`, `<main>` landmark, sticky `<nav aria-label>`, `:focus-visible` styling, `prefers-reduced-motion`, and a short audience line. The in-admin shell supplies the page chrome; the iframe content must not restyle it.
4. **No relative `href`s or `src`s** — the iframe uses `srcDoc` and cannot resolve relative paths. Cross-references between docs are **plain text** ("See the developer doc"); external links are absolute (`https://…`). `#anchor` hrefs are allowed. Favicons may use `data:` URIs.
5. Every nav anchor (`#foo`) must resolve to an `id="foo"` in the same document.
6. **No references to retired repo docs** (e.g., old retired `.md` docs) anywhere in `docs/`, `.agents/`, `scripts/`, `src/`, `tests/`. Fold their content in, then delete them — that's what makes the old files unambiguous.
7. Docs never invent content. Repo `.md` files (e.g., `docs/RELEASE-PLAYBOOK.md`) are the technical source of truth; the in-admin HTML is the *accessible* version of the same truth. Cross-reference by name, not by path.
8. `docs/README.md` must exist and list the in-admin docs + audience rules + how to add a doc.

## How to add a doc

1. Write `docs/<topic>.html` (copy the structure of an existing doc; `docs/index.html` is the picker, `docs/accessibility.html` or `docs/security.html` are the two-section pattern). Rewrite for the audience, not verbatim.
2. Register it: add to `docs.mjs` DOCS (`?raw` import + route) and `docs-admin.tsx` (key + audience badge + sidebar group). Audience must be `"both" | "editors" | "developers"`.
3. `pnpm docs:check` → must PASS (it lives in `pnpm test:offline` here; wire it into the project's offline gate).
4. Optionally add a repo-side pointer in `docs/README.md` + the top README's docs section.

## Gotchas

- **`srcDoc` iframes ignore relative URLs.** Any `href="./other.html"` silently does nothing. Plain text cross-references are the honest solution.
- **`?raw` imports in `docs.mjs`** are fine because the route is plain `new Response` text/html and Astro bundles the raw string at build time. Do not import the HTML as a component — that would route through the page's stylesheet pipeline and mangle the `srcDoc` content.
- **Retired .md cleanup is a one-way door.** Fold content in, update every cross-reference (`rg -n "<file>"` inside the project), then delete. The docs-check guard makes the residue visible.

## Interactive course pattern (optional)

For a doc that teaches by doing (e.g. `docs/course.html`): keep it fully
self-contained — one HTML file, no external assets, no CDN, no fonts — with
its own inline CSS and JS, a quiz-gated progress bar, and active-recall
checks per concept. It must survive the sandboxed iframe: use
`postMessage({ type: "docs:navigate", key })` to ask the parent to switch
docs (no `srcDoc` navigation, no relative hrefs), wrap `localStorage`
access in `try/catch` (the sandbox has a null origin), and prefer
`window.parent.postMessage` over any same-origin assumption. It is a
**developers** audience doc: the sidebar, picker and index all handle it like
any other entry.

## Reuse checklist (for a future project)

- [ ] `src/plugins/docs.mjs` (route map pattern) + `src/plugins/docs-admin.tsx` (picker + grouped sidebar + iframe).
- [ ] `docs/README.md` + one audience-badged `.html` per topic.
- [ ] `scripts/docs-check.mjs` + `tests/docs.test.mjs` wired into `test:offline` (or the project's offline gate).
- [ ] `pnpm docs:check` green.
- [ ] Tech-facing README section points at the in-admin docs with the two-audience chooser.
