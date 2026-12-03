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

A page is a list of **blocks**, top to bottom, exactly in the order the
visitor sees them:

- **Colour band** — a full-width section in white, navy, cream, or mint teal (`#d3edea`). Text lives inside bands.
- **Text row** — a block of writing next to a photo. You can change the
  writing, swap the photo, and flip which side the photo sits on.
- **Cards** — the columns of titled boxes (e.g. the services). Each card:
  title, text, optional photo, optional button.
- **Button row** — one or more buttons with a label and a link.
- **Image** — a photo on its own, with an optional caption.
- Standard text — headings, paragraphs, bullet lists, bold/italic, links.

**What is registered in the admin today (Phase 1, unverified in the authenticated admin — see `docs/VISUAL-EDITOR.md`)**: `cta`, `figure` (image/alt/caption/align/hero), `cards` (heading + per-card heading/body/image/alt/button fields), `band` (variant, width, padding), `row` (variant, image, alt, side, size, gap, hero), `cols` (variant, gap, padding). **Still developer-side:** the nested content inside bands/rows/cols (the actual text columns — no documented nested-PT field), column widths, body-text colour tints (teal quote text, teal bullets), the dark-overlay hero heading, `textColor`/`headingColor`, and the `contact_form` marker. See `docs/VISUAL-EDITOR.md` for the plan and the Phase 0 checklist.

**Live in-place editing (new, 2026-12-01; Phase 0 is the owner's step).** Plain-text pages — `2392-2`, `reiki`, `training-and-consulting`, and any page whose content is standard headings/paragraphs only — render as a single editable block: in edit mode you can click straight into the heading or paragraph on the site and type. (The flat-page path is now fixed — the edit metadata survives `normalizeContent`, covered by `tests/content-normalize.test.mjs`.) Layout-heavy pages (the home page and the band/row/cols pages) stay in the admin form for now. To add a nested-layout page to the live-editing set later, only the content model has to be re-shaped (see the hybrid plan in `docs/VISUAL-EDITOR.md`) — nothing else changes.

## Everyday tasks

- **Change words:** click into the text and edit, like a document.
  Save when done.
- **Swap a photo:** open the row/card that holds it, replace the image
  file. Give every image an **alt text** in plain words describing what the
  photo shows — screen readers read it out loud.
- **Reorder sections:** drag blocks up/down in the page editor.
- **Move a photo to the other side of its text:** change the row's
  *media side* (left/right).
- **Resize a photo within its row:** the row's *media width* field (in
  pixels, e.g. 318, 440). Leave blank for the default.
- **Change a button's destination:** open the button block and edit its
  link.

## Things to know

- **Only the Contact page has a form** (name/email/message). The home
  page intentionally has no form — that matches the old WordPress site.
  On the Contact page the form is a **Contact form** block (it sits between
  “Send a Note” and “Email Us”); if the form ever disappears, that block was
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
- **Headings:** use Heading 1 for the page's main title only; the system
  normalises this automatically, but editing it as a normal heading keeps
  the page healthy.

## When something looks wrong

1. Screenshot it (with the URL visible) and send it.
2. Tell a developer which page and which section.
3. The developer compares against the archived original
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
