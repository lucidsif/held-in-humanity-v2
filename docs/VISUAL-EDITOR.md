# Visual Editor — scope, design, plan

**Editor-facing HTML guide:** [`docs/visual-editor.html`](visual-editor.html) — a plain-language, renderer-verified walkthrough of the same content (what works today, what is developer-side, how the editor is designed) for the non-technical editor. Keep the two in sync when either changes.

**Status:** plan only — not started. No code changes until the plan is approved. Visual-editor work is being implemented in a parallel T3 thread (thread `3c15b2c7-ebc2-40cd-a5a8-f1049169e03f`); nothing from that thread is visible in this checkout yet.

**Updated 2026-11-30 (after the Individual Support re-port):** the site's block model grew three new field families — `textColor` (body-text tint on any non-heading block or listItem), the `teal` band variant (#d3edea), per-column `align` on `cols` columns, and `figure` with `hero: true` + children (dark-overlay hero). `padTop`/`padBottom` are now used on all bands and cols, and `widths` on cols. The mapping below reflects the current model; see § Tier 1 vs Tier 2 reconciliation.
**Backups (taken before any change):**
- Code: git tag `pre-visual-editor` → `9be0b1e` (migration commit). Rollback: `git reset --hard pre-visual-editor`.
- Production D1: **exported** (2026-11-30) — `.scratch/site-backup.emdash`, a full-site package created by the owner via `emdash login` + `npx emdash site export`. Verified valid (untarred + inspected): 16 entries (12 published + 4 draft), 3 collections, 2 settings, 1 menu + 14 items, 2 taxonomy defs + 1 term, 1 widget area + 3 widgets, content/schema/comments, 10 files / 131KB. **No users or secrets in the package** (EmDash excludes them by design).
- Media: static files in `public/media/` — 17 files / 12MB, git-tracked. Verified all 17 production media refs resolve to these files. **No media records exist in production** (site serves static `/media/*`; SITE-ARCHITECTURE.md notes no media records in production). The 192 import-era files in `uploads/` (116MB) are stale dev-era leftovers, not used by the site; a tarball backup was made at `.scratch/media-uploads-2026-11-30.tar.gz` (harmless to keep).
- Local DB: `.scratch/data.db.pre-visual-editor.bak` (16 pages, 2 settings, valid SQLite) + a fresh `.scratch/data.db.pre-post-delete.bak` made immediately before the post removal. Rollback: copy back over `data.db`.
- **After the TAS re-port (2026-11-30):** the Individual Support page content in `data.db` was rewritten (dark-overlay hero, teal bands, cols alignment, textColor, new `band--teal`, nav hover-open CSS) and re-imported into the local D1 via `scripts/import-local-content.mjs`, which takes its own timestamped backup (`.scratch/data.db.bak-import-2026-11-30-21-09-18`). Local DB is still a disposable dev cache; the pre-visual-editor backups remain the rollback point for the visual-editor work.
- All work is **local only**; nothing is deployed until the owner reviews.

## Goal

Give a non-technical user a rich-text visual editor for everything they might want to modify: text, content, images, links, and page layout — without touching JSON or code.

## What exists today (verified)

- **Edit surface:** EmDash's built-in admin UI at `/_emdash/admin` (React admin, built on TipTap).
- **Content model:** 16 `pages` entries (`ec_pages`) using a JSON block array in `data.content` — custom blocks (`band`, `row`, `cards`, `cta`, `figure`, `cols`, `contact_form`) plus standard PT nested inside them, rendered by `src/components/PageContent.astro` with `onMissingComponent={false}`. Field families: band `variant` ∈ {white, navy, cream, **teal**} + `padTop`/`padBottom`; row `variant` + `mediaSide` + `mediaWidth`/`mediaHeight`/`headingTone`/`hero`; cols `variant` + `widths[]` + `gap` + `inset` + `padTop`/`padBottom` + per-column `{align?, blocks[]}`; figure `hero` (image-only photo band, or dark-overlay hero when `children` are present) + `align`/`caption`; **`textColor`** on any non-heading block or listItem (`teal`/`teal-deep`/`green`/`cream`/`navy`); `headingColor` on headings.
- **Front matter rendering:** custom block model is intentionally custom — deliberately not replaced with EmDash's native PT blocks (theme port fidelity, theme-port docs).
- **Standard admin capabilities (EmDash built-in):** rich-text editing (headings, paragraphs, lists, links, images), page CRUD (create/edit/publish/draft), taxonomies (category/tag — posts only), menus (primary nav), site settings (title, tagline), search, SEO, contact messages (inbox/moderation), media uploads, revisions, scheduling/publishing.
- **Data:** 16 pages (12 published + 4 draft: `2392-2`, `one-on-one-support`, `reiki`, `training-and-consulting`); **0 posts** (`hello-world` demo removed locally 2026-11-30 — production never had it); 1 contact message.
- **Gap:** the custom block types (`band`/`row`/`cards`/`cta`/`figure`/`cols`/`contact_form`) are **not registered** as admin blocks. Standard PT blocks are editable; the custom ones are not (unverified behavior in the admin — likely falls back to raw/placeholder).

## Scope — what "everything" means here

| Surface | Today | Gap |
| --- | --- | --- |
| Page content (custom blocks) | Not editable visually | Custom-block registration (this plan) |
| Standard PT inside custom blocks (headings, paragraphs, lists, links, images) | Built-in editor | Only works via the custom-block path; nested children unverified |
| Images (media library, alt text) | Upload + alt text via media library; per-block `alt` text only on `figure`/`row`/`cards` image | Media picker wiring for custom blocks |
| Links (internal/external, labels) | Standard PT links | Per-block `cta` links / card CTA buttons not editable |
| Page titles, slugs | Editable in admin (standard page form) | None |
| Taxonomies (category/tag on posts) | Editable (EmDash) | Posts are now zero — taxonomy section is effectively vestigial; remove with the post or keep for future posts |
| Menus (nav) | Editable (EmDash) | None |
| Site settings (title, tagline) | Editable (EmDash) | None |
| Contact form | Form UI editable in code only; submissions visible in admin | Intentional (form is code); content text inside blocks is editable |
| Posts collection | Removed locally 2026-11-30 (the demo post); routes still render (empty state) | Posts section is now empty — remove the section entirely, or keep it for future posts (owner decision) |
| Contact messages | Visible/moderate in admin | None |
| Drafts/publishing | Editable in admin | 4 drafts — fine, and should remain editable |
| Alt text | Media library alt text | Custom-block image blocks (figure/row/card) carry their own `alt` — not wired to a picker |

## Design — the core constraint

EmDash documents custom block editing through a **native plugin** (`definePlugin()` / `createPlugin()`), passed in `astro.config.mjs` (`plugins: [...]`), with `admin.portableTextBlocks: [{ type, label, icon, placeholder, fields: [...] }]`. The admin shows the block in the slash menu and edits via a Block Kit modal. **Flat fields only** — text, number, toggle, select, repeater, media_picker. There is **no documented field type for nested Portable Text children** or for arbitrary nested structures.

Mapping the site's custom blocks onto that model:

| Block | Shape | Feasible via flat Block Kit |
| --- | --- | --- |
| `cta` | `items[{label,href,style?,target?}], align` | **Yes** — `repeater` (label/href/style, no target — flat scalars) + `select` (align) |
| `figure` | `media{src,alt}, align, caption, hero, children?[]` | **Yes** — `media_picker` (src) + `text_input` (alt) + `text_input` (caption) + `select` (align) + `toggle` (hero). The hero-overlay variant (`hero` + children) is renderer-only: the plugin registers the toggle/media/caption; the overlay heading children stay code-side (no documented nested-PT field) |
| `cards` | `heading, columns[{heading,body,image,cta}]` | **Partial** — `heading` (text) + `repeater` of per-column fields (heading/body as text; image as `media_picker`; CTA flattened to per-column fields `cta_label`/`cta_href`/`cta_style`). **Rendering-shape change risk**: `Cards.astro` expects nested `cta` objects — needs either a render-side mapper or a slightly different flat schema. |
| `contact_form` | marker, no fields | **Yes** — empty-field block with placeholder |
| `band` / `row` / `cols` | containers with **nested PT children** + geometry fields | **Not via flat Block Kit** — the documented path cannot author/edit the nested children. Row additionally has `media` (media_picker + alt), `mediaSide` (select), `mediaWidth/Height` (number), `gap` (number), `headingTone` (select), `hero` (toggle). Band: `variant` (select, incl. **teal**), `align`/`width`/`type` (selects), `padTop`/`padBottom` (number). Cols: `columns` array of PT arrays/`{align, blocks}` — **not expressible**; register geometry only (`variant`, `widths[]` as a number-list, `gap`, `inset`, `padTop`/`padBottom`) with per-column `align` as a select if the Block Kit allows one-per-column. |
| `textColor` / `headingColor` | (field, not a block) | **Yes** — `select` (teal/teal-deep/green/cream/navy), registered as an optional per-field string prop for the standard blocks rather than a new block. Cannot be registered via Block Kit as a first-class field on the built-in `block` type without admin internals — plan as a plugin-side field, verify at Phase 0. |

**Honest bottom line:** the documented plugin path covers the flat blocks fully, but the container blocks (`band`/`row`/`cols`) — the heart of the client's layouts — cannot be authored through it. Nested-PT children in the editor would require either (a) an undocumented React admin component / deeply custom-rendered block, which is beyond the documented surface and unverifiable in this sandbox, or (b) an accepted limitation: the admin shows these blocks with flat geometry fields and the nested children remain edited via the built-in PT editor field... **which is not achievable** without a custom block renderer.

## Options

**A. Flat-block registration only (recommended first step).**
Register `cta`, `figure`, `cards` (flat), `contact_form`, and `band`/`row`/`cols` with **flat geometry fields only** (variant, align, width, hero, media_picker, mediaSide, numbers, gap). Honest limitation: nested children inside these containers are not editable in the admin; the container blocks appear as placeholders. Post-edit, pages with those containers stay editable via the existing "raw content" fallback.

**B. Flat registration + accept container limitation; show the "use PageContent.astro" route in docs.**
Same as A, plus docs note that container-block children are edited in code for now.

**C. Native React admin block component (deeper).**
Build a native plugin React admin component that fully renders/edits `band`/`row`/`cols` (custom JSX inside the admin). This is the only path that gives a true rich-text editor for nested content, but it's the least documented, cannot be verified in this sandbox, and would need the EmDash admin internals — flag as highest risk.

**D. Don't register custom blocks; fix only what the built-in editor already covers** (pages, posts, settings, menus, messages, media) and document the gap.

**Honest recommendation (owner-confirmed 2026-11-30): the plugin path — Option A, not the kit's in-place pattern.** Phase 0 (verify in host terminal) → Phase 1 (register flat + geometry blocks; shipping-shaped, verifiable in the admin by you) → Phase 2 (decide the container-block route: B or C — the flat plugin path cannot edit nested children of `band`/`row`/`cols`, and the container-block gap is the honest limitation). The kit's built-in in-place edit (per-field `entry.edit` proxy + `<PortableText>` islands, 123 per-field typed references) was considered and rejected for this site: it was built for per-page typed collections (`copy_home` etc.), not the block-array page store, and would need a rewrite of `PageContent.astro` + `entry.edit` wiring to apply here.

## Tier 1 vs Tier 2 reconciliation (2026-11-30)

Cross-checked against the `perenniala11y-site` design doc (Component-Locked
Accessible Visual Editor), which lands on a two-tier model:

- **Tier 1 — EmDash Core Visual Editor + WCAG-locked native Section Block
  Kit:** 0 KB client React for anonymous visitors; live TipTap
  `<PortableText>` inline editing + native image picker for editors; a small
  set of fixed, semantic section blocks with surface tokens (`none` / `plate` /
  `plate-alt`), fixed `<h2>` levels, deterministic IDs, bilingual fallback —
  not arbitrary CSS/color pickers, heading-level overrides, or raw spacing
  controls.
- **Tier 2 — opt-in only (drag-and-drop campaign pages):**
  `emdash-plugin-puck` strictly locked to vetted, semantic Astro components —
  never freeform CSS/Tailwind builders.

**This site is a Tier 1 site, and Option A is the Tier 1-appropriate fit —
not the kit's in-place pattern.** The plan's owner-confirmed direction
(plugin path) is the same shape as Tier 1: native admin affordances, no
freeform CSS/colour pickers, WCAG-by-construction (fixed heading levels —
the content normalizer promotes one h1; fixed block geometry; contrast-safe
surface tokens). Concretely:

- **Geometry-only flat registration (Option A) is Tier 1-compatible.** The
  flat fields it registers (variant incl. `teal`, `align`, `width`, `hero`,
  `mediaWidth`/`mediaSide`, padTop/padBottom, gap) are the design-system
  equivalent of the kit's fixed surface tokens — the editor can pick a
  *variant*, never a raw colour. The nested-children gap is the honest
  limitation, and it is exactly the Tier 1/Tier 2 line the reference draws:
  container blocks stay code-side (PageContent.astro), like the kit's
  `<PortableText>`-islands model, rather than freeform per-block editors.
- **Tier 2 (puck / freeform builders) is rejected for this site.** Arbitrary
  colour pickers, heading-level overrides, and raw spacing controls would
  break the WCAG posture (contrast, landmarks, focus, heading outline). The
  locked-block set is the right trade: editors get variant + geometry choices,
  the renderer owns the layout.
- **The kit's in-place edit pattern was already rejected** (owner-confirmed
  2026-11-30): it was built for per-page typed collections, not the
  block-array page store, and would need a PageContent.astro rewrite. The TAS
  re-port re-confirmed the same conclusion from the other side — the new
  fields (`textColor`, `band--teal`, col `align`, figure hero + children) are
  all renderer-level geometry/style variants with no nested PT authoring; a
  freeform "page editor" would not buy any of them.
- **What the re-port adds to the reconciliation:** the dark-overlay hero
  (figure with `hero: true` + children) is a renderer-only feature — the
  visual editor can register the toggle and the media, but the overlay
  heading stays code-side. That is the same shape as the kit's "semantic
  surface tokens" rule: the editor picks a surface/variant, the renderer
  owns the chrome. Do not register a freeform `hero` child editor.
- **Do not import the kit's per-page `copy_home`-style typed-collection model**
  for this site; the `data.content` block-array model + `PageContent.astro`
  renderer stays.

**Next steps (owner to run):** Phase 0 (verify admin behavior in host terminal)
→ Phase 1 (register flat + geometry blocks) → Phase 2 (decide B or C on the
container-block route). Docs stay aligned with whichever option lands.

## Plan

**Phase 0 — Verify current admin behavior (host terminal, user runs it).**
`pnpm dev` → `/_emdash/admin` → open a page with custom blocks and see: (1) do custom blocks render? (2) can you edit them? (3) does the slash menu show custom blocks? (4) does the nested standard PT work inside them?
This result decides Phase 1 and whether the documented path can do the job or needs Option C.
**Status 2026-11-30:** not verified yet — the owner has not run it. The parallel T3 implementation thread (`3c15b2c7-…`) is the one running this.

**Phase 1 — Register flat + geometry custom blocks via native plugin.**
- New file: `src/plugins/visual-editor.mjs` (plain object with `id`/`version`/`admin.portableTextBlocks`) or a native plugin module.
- Register in `astro.config.mjs` (`plugins: [cloudflareEmail(...), visualEditor]`).
- Blocks: `cta`, `figure`, `cards` (flat), `contact_form`, plus `band`/`row`/`cols` with flat geometry fields (variant, align, width, hero, media, mediaSide, mediaWidth/Height, gap, headingTone, padTop/padBottom).
- No changes to front-end rendering (`PageContent.astro`) — registration only adds admin affordances.
- Cards/cta rendering-shape: keep front-end rendering **unchanged**; the flat per-column card model maps to `{ heading, body, image, cta: { label, href, style } }` at insert time via a light render-side mapper or a small normalization inside `Cards.astro`/`Cta.astro`. Do not restructure content.
- `contact_form`: admin-insertable marker with no fields.
- Rebuild + re-verify static pages + check pages with custom blocks still build.
- Local commits: (1) `docs/VISUAL-EDITOR.md` (this plan), (2) plugin registration + build verification.

**Phase 2 — Decide the container-block route** (after Phase 0 verification): the plugin deliberately does not edit nested children of containers — only geometry. Options:
- **B.** Accept the gap: containers show flat geometry fields; nested children stay edited in code (PageContent.astro) for now. Honest, bounded, verifiable.
- **C.** Native React admin component rendering containers fully (custom JSX inside the admin). Undocumented, unverifiable in this sandbox — only if the geometry-only limitation proves unacceptable.
This decision needs your call.

**Phase 3 — Post-registration polish:**
- Alt-text handling for custom-block images.
- Posts/taxonomy decision: the vestigial demo `hello-world` post has been **removed locally** 2026-11-30 (production never had it); the taxonomy section is now vestigial — remove or keep (owner call).
- 4 draft pages: confirm they remain editable.
- Docs update: `docs/CONTENT-EDITING.md` + this doc.

**Verification gates:** build green offline; no runtime/server code changes; no deploy; diff review before commit.

**Out of scope:** SEO plugin var checks, search rebuild, deploy/rollout, schema changes, removing `posts` without your go-ahead.

## Rollbacks

- Code: `git reset --hard pre-visual-editor`
- DB: restore `.scratch/data.db.pre-visual-editor.bak` over `data.db`
- Production D1: **not backed up** — run the export command in the backups section above first if you want that safety net before any deploy
