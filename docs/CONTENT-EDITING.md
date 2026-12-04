# Editing content (non-technical guide)

This site runs on EmDash, a CMS built into the site. Everything a visitor
sees on a page can be edited from a browser — no code, no files.

**Visual-editor guide (plain language):** [`docs/visual-editor.html`](visual-editor.html) — what you can change today, what is developer-side, and how the editor is designed. This document is the task-level guide; the HTML is the reference. All three HTML guides (visual editor, site architecture, WordPress-vs-EmDash) are also available in the admin under the **Docs** sidebar entry — pick "For editors" for the plain-language guide.

## Getting in

1. Start the site: in the project folder run `pnpm dev` (or ask a
   developer).
2. Open the admin: **http://127.0.0.1:3000/_emdash/admin**
3. Pick **Pages** in the side panel. Each page lists its title; click one
   to edit. The home page is `homepage-2`.

## What you're looking at when you edit a page

Every published page is a **Puck-managed** `visual_pages` entry — the page is a list of **sections**, top to bottom, exactly in the order the visitor sees them. Each section is one of nine locked components; you can add, remove, reorder, and nest them:

- **Home hero** — the full-width H1 + lede + CTA + image (home page only).
- **Hero band** — H1 + lede + CTA, optionally with a secondary link.
- **Split** — a text column next to a photo; you can flip which side the photo sits on.
- **Narrative band** — a heading + rich text (paragraphs, lists, links, emphasis) with an optional link.
- **Cards** — the columns of titled boxes (e.g. the services). Each card: title, text, optional photo, optional button.
- **FAQ** — questions and answers in a clean list.
- **Quote** — a pull quote with an optional author and role.
- **Call to action** — a heading + body + one button.
- **Contact form** — locked. The form fields are fixed in code so the site's only form stays accessible; you can change the section heading and the surface/spacing, not the form itself.

Every component exposes only fixed, contrast-safe choices: surface (cream / teal / navy / white), text scale (compact / default / large), spacing (tight / default / airy), width (narrow / default / wide), alignment, media side, and column count where applicable. There is no colour picker, font-size slider or spacing slider — those are developer-side by design.

## Everyday tasks

- **Change words:** click into the text and edit, like a document.
  Save when done.
- **Swap a photo:** open the split/cards/hero that holds it, replace the
  image file. Give every image an **alt text** in plain words describing what the
  photo shows — screen readers read it out loud. (Leave it empty for a purely
  decorative image.)
- **Reorder sections:** drag sections up/down in the Puck canvas.
- **Move a photo to the other side of its text:** change the split section's
  *media side* (left/right).
- **Change a button's destination:** open the section with the button and
  edit its link URL.
- **Change a heading level:** headings inside a section come from the
  component, not from the editor — they render as the component's H2 (the
  page H1 is the hero). That's deliberate.

## Things to know

- **Only the Contact page has a form** (name/email/message). The home
  page intentionally has no form — that matches the old WordPress site.
  On the Contact page the form is a **Contact form** section (it sits between
  “Send a Note” and “Email Us”); if the form ever disappears, that section was
  removed — ask a developer to put it back. The form fields themselves
  (labels, required markers, error/confirmation text) and where messages are
  delivered aren't editable in the admin; that's a developer task.
- **Where messages go:** form submissions appear in the admin under
  **Contact Messages** (left sidebar) — sender’s name, email, organization,
  message and access needs, in the order submitted. A best-effort
  notification email is also sent to the site owner (`CONTACT_SENDER_EMAIL`
  → `CONTACT_RECIPIENT_EMAIL`, production only) — do not rely on it alone;
  check the inbox periodically. Deleting an entry there deletes the message.
- **What you see in the admin is what visitors get**, except for the
  admin bar. Preview from the page's normal URL (e.g. `http://127.0.0.1:3000/about-and-approach`).
- **Colors and fonts are system-wide** (navy #00193e, cream #f9f6ef,
  Open Sans). They are set once in the theme, not per page. If a change
  there is wanted, it's a developer task — see `docs/THEME-PORT.md` for
  the decisions behind the current look.
- **SEO basics:** every page has SEO settings in the admin (title, description, SEO image, canonical override, no-index toggle). The **SEO image** is the photo used when a link to the page is shared (og:image / twitter:image). If you leave the SEO image empty, the site falls back to a shared 1200x630 share card (`/og-card.png`), so every page still has a share card — set one per page for a more specific one. Drafts and pages marked no-index are excluded from the search-index sitemap. The noindex on the staging workers.dev deploy is a system rule (works the same everywhere until the apex is live) — don't fight it.
- **Headings:** the page's H1 lives in the hero component. Body sections
  render their titles as an H2 — that outline is deliberate; do not promote
  body headings to H1.

## When something looks wrong

1. **If the admin shows a raw JSON text box instead of the Puck canvas** (no sections to drag, no add/remove/reorder) — this is developer-side. The page is a `visual_pages` entry whose collection is either missing or under-specified in the database (no title field / no `puck:canvas` widget binding). Do not paste or hand-edit JSON. Tell a developer — the fix is `pnpm run content:ensure-visual-pages-schema` (see `docs/SITE-ARCHITECTURE.md` → Puck layer → "Registering `visual_pages`"); it registers the collection idempotently and never deletes anything.
2. Screenshot it (with the URL visible) and send it.
3. Tell a developer which page and which section.
4. The developer compares against the archived original
   (`reference/screens/wp/`) using the documented process
   (`.agents/skills/reference-fidelity-port/`).

## Backups

The content database is `data.db` in the project folder. Ask a developer for a fresh
backup before big edits — the following exist (2026-11-30, verified):

- **Production D1 (owner's live content):** `.scratch/site-backup.emdash` — full-site export (16 pages, 2 settings, menu + items, taxonomies, widgets, schema, no users/secrets). Media is not in the package by design; production media is the 17 static files in `public/media/` (git-tracked).
- **Local DB:** `.scratch/data.db.pre-visual-editor.bak` + `.scratch/data.db.pre-post-delete.bak` (pre-removal), plus `reference/data.db.bak-2026-11-06` (pre-port).
- **Media tarball (stale import-era files):** `.scratch/media-uploads-2026-11-30.tar.gz` — 192 unused files in `uploads/`, not served by the site.
- **Code:** git tag `pre-visual-editor` (→ `9be0b1e`, migration commit).

Rollback: copy the DB backup back over `data.db`; `git reset --hard pre-visual-editor` for code.
