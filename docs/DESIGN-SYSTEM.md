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
`linkOnDark`). Other `:root` tokens (focus rings, `--line`, `--muted`, fonts,
type scale, spacing, radii) are deliberately **not** part of a preset: they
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
`docs/ACCESSIBILITY.md`.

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

## What is deliberately not editable

- No free color fields in the admin, on purpose. Arbitrary hex values would
  bypass the contrast gate. If a real owner need arises for individual-token
  editing, add a per-token input **backed by the same contrast check** —
  do not ship raw hex inputs.
- No per-page palettes. If a single page needs a different palette, build a
  separate preset, not a page-specific override.
