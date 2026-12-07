# Design system — one palette, site + Puck

**Status (2026-12-01): live.** One admin entry drives every colour on the
site: `site_theme` → `main` → `palette`. The same palette is used by the
public pages (via `src/lib/design-system.ts` + `Base.astro`) and by the Puck
editor canvas and block-panel previews (via `/canvas-theme`).

## What a palette is

A palette is a **complete set of the site's `:root` tokens** — not a few
colors. The token registry is the 15 tokens in `src/lib/design-system.ts`
(`navy`, `navyDeep`, `navyHover`, `cream`, `white`, `mint`, `mintSoft`,
`teal`, `tealDeep`, `greenSoft`, `tealDeepText`, `ink`, `inkSoft`, `link`,
`linkOnDark`). Other `:root` tokens (focus rings, `--line`, `--muted`,
`--teal-on-navy`, fonts, type scale, spacing, radii) are deliberately **not**
part of a preset: they
are neutral, measured, or layout values, and a palette should not restyle
them.

## Presets

Three audited presets, all contrast-verified by
`tests/design-system.test.mjs` (WCAG AA against the pairs the design system
renders — details in the test):

| id | label | note |
|---|---|---|
| `heritage` | Heritage navy (default) | The site's own brand. Equals `theme.css` exactly. |
| `high-contrast` | High contrast | Near-black ink on (near-)white paper, pure black-blue bands. |
| `warm-bark` | Warm bark | Earth-tone variant: deep coffee bands, warm paper. |

Two values in the heritage preset are **WCAG corrections**, not WP-carryover
values: `teal` is `#247277` (the reference `#7ac1c5` measured 1.90:1 on cream)
and `greenSoft` is `#437a38` (reference `#defc9c` measured 1.05:1). See
`docs/accessibility.html`. The reference `#7ac1c5` is not fully dropped: it
survives as `--teal-on-navy` for navy-band H2s, where it measures 8.49:1
(navy surfaces only — see `docs/THEME-PORT.md`, 2026-12-07).

## How it is wired

- **Admin**: `site_theme` collection (`routable: false`, entry `main`) with
  a `palette` select field. Changing it re-themes everything on the next
  cache miss.
- **Public pages**: `Base.astro` awaits `loadDesignSystem()`, emits a
  `<style>` override **after** the theme when the palette is not the default
  (empty for `heritage`), and registers the entry's cache hint so an edit
  invalidates edge-cached HTML.
- **Puck canvas + block-panel previews**: the admin iframe links
  `/canvas-theme`, an endpoint that serves `theme.css + puck.css +` the live
  override. Nothing is inlined from the admin bundle, so a palette edit
  shows up in the canvas without restarts or rebuilds.
- **`src/lib/design-system.ts`** is the only source of preset values. The
  seed's select options are checked against it in the same test, so the two
  cannot drift.

## Adding a preset

1. Add the palette to `DESIGN_PALETTES` in `src/lib/design-system.ts`.
2. Pick values that pass **every** pair in the test (ink/ink-soft/teal/
   teal-deep-text/green-soft on cream and white; cream/white/mint/mint-soft/
   green-soft on navy; …). If a WP-measured value cannot pass, do **not**
   copy it — strengthen it and document the change, like the two heritage
   corrections.
3. Add the select option to the `site_theme` collection in
   `seed/seed.json` (the test enforces that the seed options match the
   presets exactly).
4. Run `npm test`.

## The focus-ring tokens

The double focus ring is the one focus indicator on the site — links, buttons,
form fields, the header, the footer, and the Puck bands all share it. It is
deliberately **not** part of the palette presets (a palette recolors the
site; it should not restyle the focus indicator), but it is a fully
owner-tunable system:

| token | default | role |
|---|---|---|
| `--focus-ring-width` | `2px` | Ring/gap thickness (total footprint 4×, i.e. 8px). WCAG 2.4.11 wants >=2px of visible ring — do not go below 2px. |
| `--focus-ring-inner` | `#ffb300` | Inner ring. Must clear 3:1 non-text contrast on the navy bands. |
| `--focus-ring-outer` | `#000` | Outer ring. Must clear 3:1 non-text contrast on the cream/white bands. |

On navy bands the puck layer overrides both rings to the palette's `mint`
(`.puck-band--navy`, `.puck-home-hero--navy`) — mint is a contrast-verified
palette token, so it clears 3:1 on navy by construction.

The contrast contract is enforced by `tests/design-system.test.mjs`, which
reads the tokens from `theme.css` and asserts the inner ring on navy and the
outer ring on cream and white each clear 3:1. The light-band outer ring is
black precisely because amber alone is ~1.9:1 on white (fails 1.4.11). To
change the colors safely: edit the two tokens, then run `npm test` — a value
that fails the gate goes red before it ever ships. There is no admin hex
field by deliberate design (see below); if per-token owner editing is ever
wanted in the admin, it must be backed by the same check, never a raw
color picker.

## The text-color tokens (per-section heading/body)

The Puck editor also offers two **audited token selects** on every section —
`headingColor` and `bodyColor` — that recolor a section's text. They are not a
palette preset; they are the same idea — fixed values, contrast-checked —
applied one layer down:

- Light surfaces (cream/white/teal band): `teal` (5.19:1 on cream, 5.60:1 on
  white, 4.55:1 on the teal band) or `green` (4.77:1 on cream, 5.15:1 on white,
  4.18:1 on the teal band) for headings. `teal` for body text on any light
  surface (4.55:1 worst case); `green` for body text on cream/white only —
  **green body text on the teal band is rejected** (4.18:1 < 4.5:1). Headings
  are large text and may use `green` on the teal band (4.18:1 ≥ 3:1).
- Navy surface: `mint` (15.84:1) or `mint-soft` (15.32:1) for headings and
  body text alike — body cream (16.10:1) stays the default.

The exact allowlist lives in one place: `HEADING_COLOR_OK`/`BODY_COLOR_OK`
in `scripts/lib-puck-build.mjs` — imported both by `scripts/puck/check.mjs`
(the offline `pnpm puck:check` gate) and by `validatePuckDoc`, which the
pack generator uses. `tests/puck.test.mjs` adds regression cases for each
invalid pairing. The canvas registers the fields and the public renderer
applies the same tokens via `.puck-heading--*`/`.puck-body--*` classes —
but only the checker and the validator reject a bad pairing, so a
hand-edited published entry with an unaudited color would render; do not
bypass the check. Default (unset) always inherits the surface's native
color — no visual change from today's look.

## What is deliberately not editable

- No free color fields in the admin, on purpose. Arbitrary hex values would
  bypass the contrast gate. If a real owner need arises for individual-token
  editing, add a per-token input **backed by the same contrast check** —
  do not ship raw hex inputs.
- No per-page palettes. If a single page needs a different palette, build a
  separate preset, not a page-specific override.
