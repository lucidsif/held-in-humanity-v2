# Theme port brief — Hestia + hestia-child → Astro/EmDash

Held in Humanity. Status: **navbar + home pass in progress.**
This is the reference document for the port. Read it before touching styles;
update it whenever a decision changes (status line, intentional-differences
list, task list). It exists because the last pass drifted from the reference
for reasons that were never written down.

## Source and target

- **Source of truth:** the live WordPress site as archived in `reference/`
  (gitignored): `reference/screens/wp/home.html` (incl. the customizer CSS
  block — the *stored settings*), `reference/wp/hestia/` + `reference/wp/hestia-child/`
  (Tawsif's own child theme, the a11y layer), `reference/wp/css-resolved/`,
  and 1:1 screenshots `home-1280.png` / `home-390.png`.
- **Target:** Astro + EmDash with our own semantic DOM
  (`band` / `container` / `row-2col` / `card`) and two stylesheets:
  `src/styles/theme.css` (tokens, type, bands, buttons, a11y base) and
  `src/styles/chrome.css` (navbar + footer).
- **Fidelity bar:** pixel-faithful to the reference *render*, except the
  intentional differences below. The hestia-child a11y layer (focus double
  ring, disclosure nav, skip link) is the client's own work — it is ported,
  never regressed.

## Principles learned the hard way (this pass)

1. **Stored settings beat rendered inference.** The customizer CSS in
   `reference/screens/wp/home.html` is the actual source of the font and
   heading rules. When a value is in doubt, measure the 1280px screenshot
   (it is 1:1) instead of guessing from a thumbnail.
2. **The biggest trap: the reference loads no webfonts at all.** The
   customizer declares `body, ul, h1..h6 { font-family: Open Sans }` but no
   Open Sans `@font-face` is ever served, so every visitor sees the browser
   default **serif** (Times) for body copy and headings. The navbar is the
   one exception — Hestia hardcodes a Roboto chain that falls back to
   Helvetica/Arial **sans**. Our port declares the same chains and lets the
   same fallback happen; the earlier port self-hosted Open Sans, which is
   exactly why "it looks different". The `public/fonts/open-sans-*` files
   stay in place unused, pending the client decision below.
3. **Content is not style.** Several home-page gaps are PT data gaps, not
   CSS: the "Do you support someone?" wire button + voucher paragraph,
   bullet lists rendered as plain paragraphs, and `cards` blocks nested
   inside a `band` (which the renderer wasn't descending into — now fixed
   by `src/components/Cards.tsx` registered in `PageContent.astro`).
4. **Do not vendor Hestia's CSS.** It is page-builder CSS aimed at
   Hestia's DOM (`.container` in their sense, `.main-nav-list`, SOW block
   classes…) — hundreds of KB we don't need. We own our DOM, so the port
   is token + component CSS. Auditability is preserved by this file's
   intentional-differences list and per-section "extracted from…" comments
   in the CSS.

## Divergence from go-for-launch Track 8 (WordPress→EmDash guide)

| Guide says | We do | Why |
|---|---|---|
| Vendor the source stylesheet unmodified + overrides file | Purpose-built token CSS | ~7 pages, one layout; a full Hestia vendor ships unused SOW/Elementor rules for every visitor. Every visual decision is still traceable — to this file, not to a diff against 200 KB of vendor CSS. **Known residual risk:** long-tail states (hover, open dropdowns, form focus) that the archive doesn't exercise. Mitigation: pixel-diff + keyboard pass on every change; any missed state is added to our CSS and logged here. |
| Reproduce the framework's DOM/class names exactly | Keep our semantic DOM | That rule exists so vendored CSS hits the right selectors. We don't vendor, so it doesn't bind. |
| Read stored settings, not the rendered page | **Done** — customizer CSS + hestia-child files read directly; pixel measurements where settings are silent | Agreed with the guide. |
| Self-host the webfont the theme loaded from a third party | **N/A — the theme loads none** | The guide assumes a third-party font is actually served. Ours is declared-but-never-loaded; porting the *render* means porting the fallback. Flagged to client (§ differences, #1). |
| Native disclosure instead of JS menu toggle | **Done** (APG disclosure, `src/scripts/disclosure-nav.ts`) | Agreed. |
| Focus visibility, prefers-reduced-motion | **Done** (double ring, motion query) | Agreed. |
| Reserve image aspect ratios | Not done yet (task below) | TODO. |

## Intentional differences (decisions — don't "fix" these without a change here)

1. **Serif body = the browser fallback, on purpose.** We reproduce what
   visitors actually see on the WP site. **Client decision open:** keep the
   fallback, self-host a real serif, or ship the *declared* Open Sans
   (what Hestia's author probably intended). Default until told: port
   fidelity (fallback). **Constraint if a font is chosen (per the guide):**
   self-hosted, source-controlled files only — no runtime CDN and no
   build-time provider fetch. `fonts: false` in `astro.config.mjs` already
   enforces the build side; the files go in `public/fonts/`.
2. **Navy-band h1/h2 are sans mint `#defce4`** (the two SOW headline rows),
   while h3/h4 stay serif cream. Matches the reference render.
3. **Mobile: row images go full-bleed** edge-to-edge above the copy
   (matches the 390px reference; Hestia behaves the same via its layout
   classes).
4. **Container 1090px** (Hestia), not the 1170px the earlier port used.
   Wide variant 1262px for the services card row.
5. **a11y improvements over live WP are kept** (child-theme layer): focus
   double ring, keyboard disclosure nav, skip link, `prefers-reduced-motion`.
6. **Content gaps stay with content, not CSS**: bullets, the support-someone
   button, the voucher paragraph (see principle 3).

## Measured reference values (quick lookup)

| Value | Desktop 1280 | Mobile 390 |
|---|---|---|
| Navbar height | ~75–80px, fixed, navy | same, hamburger |
| Container | 1090px, 20px gutter | ~350px content width |
| Band padding | ~96px block | ~60px |
| Body | serif 18px / 1.55, `#00193e` on light bands | same |
| Headings | serif 700; h1 42, h2 37, h3 27, h4 22 | h1 34, h2 30, h3 24, h4 20 |
| Navy-band headings | h1/h2 sans mint #defce4; h3/h4 serif cream | same |
| Buttons | flat navy (16px 30px padding, 15px text), wire 2px navy, cream on navy | same, stacked |
| Links | navy, underlined 1px, offset 3px; hover thickens underline | same |

(Values live as tokens in `src/styles/theme.css`; this table is the
"where it came from" record.)

## Task list — navbar + home pass

- [x] Recover ground truth: customizer CSS, hestia-child files, pixel
      measurements of `home-1280.png` / `home-390.png`
- [x] `theme.css` pass 1 — tokens, font fallback decision, headings,
      bands, buttons, mobile full-bleed (committed as `wip(restyle)`)
- [x] `src/components/Cards.tsx` — inner React renderer; registers the
      missing `cards` PT component so the services band renders
- [ ] `chrome.css` — navbar restyle: 75px height, 1090 container, link
      styles (14px-ish Roboto-fallback sans, spacing), SOW-style wordmark,
      disclosure caret SVG, hover/focus states, mobile drawer
- [ ] `Header.astro` — drop scoped `<style>` overrides that fight
      `chrome.css`; caret markup + aria wiring for the disclosure
- [ ] `PageContent.astro` — card column layout/styles, wide band for
      services, cta row spacing
- [ ] `Footer.astro` — drop the extra `<hr>` (not in reference)
- [ ] Build + screenshot parity: headless Chrome (throwaway profile,
      cleaned up after) at 1280 and 390 vs `reference/screens/wp/home-*.png`
- [ ] Keyboard pass: disclosure open/close/focus return, skip link,
      double ring on navy + cream bands, reduced motion
- [ ] **Client decision:** § differences #1 (serif fallback vs real font)
- [ ] (optional, later) reserve image aspect ratios to kill CLS — measure
      `public/media/*`, add width/height

## Verification

- Dev server: `pnpm dev` → `http://localhost:4321/` (picks up edits live).
  A static `dist/` preview is a build artifact — it only changes after
  `pnpm build`; don't read it as "the port wasn't updated".
- Parity screenshots: compare against `reference/screens/wp/home-1280.png`
  and `home-390.png` region by region (nav, hero, each band, footer).
- Any new visual difference discovered → record it in § intentional
  differences first, then implement.
