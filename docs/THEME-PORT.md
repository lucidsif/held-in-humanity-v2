# Theme port brief — Hestia + hestia-child → Astro/EmDash

Held in Humanity. Status: **navbar + home pass complete** (font match,
row media widths, footer menu — all verified against the reference).
This is the reference document for the port. Read it before touching styles;
update it whenever a decision changes (status line, intentional-differences
list, task list). It exists because the last pass drifted from the reference
for reasons that were never written down.
Repeatable compare/measure process: `.agents/skills/reference-fidelity-port/`.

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
2. **Stored settings beat rendered inference — and the render can lie.**
   The customizer CSS in `reference/screens/wp/home.html` is the actual
   source of the font and heading rules. It declared `Open Sans` for body
   and headings via a Google Fonts link — but the Nov-6 capture machine
   could not fetch that webfont, so the screenshots show the browser's
   default **serif** (Times) fallback, which looked like "the theme loads
   no fonts". A connected browser on the WP site renders Open Sans. The
   navbar is the one exception — Hestia hardcodes a Roboto chain that
   falls back to Helvetica/Arial **sans**. **Resolution (client, 2026-11-07):**
   match the live WP → load the self-hosted OFL Open Sans woff2 from
   `public/fonts/` via `@font-face` in `theme.css`. Rule for future
   reference work: when a screenshot and the stored settings disagree,
   suspect a fetch failure in the capture environment before concluding
   the site "doesn't use" the resource. When a value is in doubt, measure
   the 1280px screenshot (it is 1:1) instead of guessing from a
   thumbnail.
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
| Self-host the webfont the theme loaded from a third party | **Done** — OFL Open Sans 300/400/500/700 woff2 in `public/fonts/` + `@font-face` in `theme.css` | The guide assumes the font is actually served; here the capture failed to fetch it, which initially looked like "no webfont". Client confirmed: match the live WP (Open Sans). |
| Native disclosure instead of JS menu toggle | **Done** (APG disclosure, `src/scripts/disclosure-nav.ts`) | Agreed. |
| Focus visibility, prefers-reduced-motion | **Done** (double ring, motion query) | Agreed. |
| Reserve image aspect ratios | Not done yet (task below) | TODO. |

## Intentional differences (decisions — don't "fix" these without a change here)

1. **Open Sans is loaded (self-hosted), not the serif fallback.** The
   serif in the reference screenshots was a capture-environment artefact
   (failed Google Fonts fetch); the live WP site — and the client's browser
   — renders Open Sans for body and headings. Constraint (per the guide):
   self-hosted, source-controlled files only — no runtime CDN, no
   build-time provider fetch. `fonts: false` in `astro.config.mjs`
   enforces the build side; the files live in `public/fonts/` (OFL
   licence).
2. **Navy-band h1/h2 are sans mint `#defce4`** (the two SOW headline rows),
   while h3/h4 stay serif cream. Matches the reference render.
3. **Mobile: row images go full-bleed** edge-to-edge above the copy
   (matches the 390px reference; Hestia behaves the same via its layout
   classes).
4. **Container 1090px** (Hestia), not the 1170px the earlier port used.
   Wide variant 1262px for the services card row.
5. **a11y improvements over live WP are kept** (child-theme layer): focus
   double ring, keyboard disclosure nav, skip link, `prefers-reduced-motion`,
   and form input borders at 1.4.11 contrast (WP measured
   rgba(0,0,0,0.25) = 1.9:1; the port uses rgba(0,0,0,0.45) ≈ 4.8:1).
6. **Content gaps stay with content, not CSS**: bullets, the support-someone
   button, the voucher paragraph (see principle 3).
7. **390-px mobile screenshots lie about width — don't "fix" what you see
   there.** Headless Chrome clamps the layout viewport to ~500px despite
   `--window-size=390`, then crops the capture to 390: any full-width element
   appears to run off the right edge (seen on the /contact form, 2026-11-09).
   CDP rect probes (`.scratch/probe-layout.mjs`) verified the form fills its
   container exactly at every width — 20px gutters both sides, no element
   past `innerWidth`. Verify mobile layout with the probe, not the 390 shots.
8. **The gray strip at the bottom of the reference captures is not part of
   the WP site — don't port it.** `home-1280.png` ends with a 37px #e5e5e5
   full-width strip (and `home-390.png` shows ~14,000px of it below the
   content), but #e5e5e5 appears in none of the delivered WP HTML or any
   archived CSS — it is the capture tool's below-content fill. The port
   originally reproduced it as `.site-footer__bottom`; removed 2026-11-09
   after the client flagged it on the live site. The 37px it occupied is kept
   as `.site-footer` bottom padding.
9. **The nav focus double ring overshoots the open dropdown panel by 16px.**
   The ring is a box-shadow on the focused anchor, so with a submenu open,
   the outer black ring crosses the white panel's edge by its 16px margin on
   all four sides. The reference child theme's ring technique (2px currentColor
   outline, offset 3px, on `#main-navigation .dropdown-menu a:focus-visible`)
   overshoots the same way — the ring belongs to the focused link, not the
   panel. Not a bug; don't clip it to the panel.

## Measured reference values (quick lookup)

| Value | Desktop 1280 | Mobile 390 |
|---|---|---|
| Navbar height | ~75–80px, fixed, navy | same, hamburger |
| Container | 1090px, 20px gutter | ~350px content width |
| Band padding | ~96px block | ~60px |
| Body | Open Sans 400, 18px / 1.55, `#00193e` on light bands | same |
| Headings | Open Sans 700; h1 42, h2 37, h3 27, h4 22 | h1 34, h2 30, h3 24, h4 20 |
| Navy-band headings | h1/h2 sans mint #defce4; h3/h4 cream | same |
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
      (cleanup pass: converted to `Cards.astro` / `Cta.astro`, React removed
      — see Follow-up fixes)
- [x] `chrome.css` — navbar restyle: 75px height, 1090 container, link
      styles (14px-ish Roboto-fallback sans, spacing), SOW-style wordmark,
      disclosure caret SVG, hover/focus states, mobile drawer
- [x] `Header.astro` — drop scoped `<style>` overrides that fight
      `chrome.css`; caret markup + aria wiring for the disclosure
- [x] `PageContent.astro` — card column layout/styles, wide band for
      services, cta row spacing
- [x] `Footer.astro` — drop the extra `<hr>` (not in reference)
- [x] Build + screenshot parity: headless Chrome (throwaway profile,
      cleaned up after) at 1280 and 390 vs `reference/screens/wp/home-*.png`
- [x] Font match: self-hosted Open Sans (client confirmed 2026-11-07)
- [x] Row media widths: per-row `--media-w` in content (Liz 318, books
      440, tree 378) + CSS default `minmax(280px, 460px)` media track
- [x] Footer menu: no underline at rest, 14px, tighter padding
- [ ] Keyboard pass: disclosure open/close/focus return, skip link,
      double ring on navy + cream bands, reduced motion (documented in
      `docs/ACCESSIBILITY.md`; do a live pass before client handoff)
- [ ] (optional, later) reserve image aspect ratios to kill CLS — measure
      `public/media/*`, add width/height
- [ ] (optional, later) apply the same reference-fidelity process to the
      other ported pages (about, accessibility, contact, …) — the skill in
      `.agents/skills/reference-fidelity-port/` is written for this

## Follow-up fixes (post home pass)

- [x] **React removed** (cleanup pass) — `Cards.tsx`/`Cta.tsx` converted to
      `.astro` components (identical markup, no state). Verified: `pnpm build`,
      HTML snapshot baselines, axe, and the `scripts/nav-behavior.mjs` suite
      (41 checks, desktop + mobile) all pass.
- [x] **…but the `@astrojs/react` integration had to stay** — the assumption
      that the two static components were React's only consumer was wrong:
      the EmDash admin UI is itself React and refuses to hydrate without the
      integration (`@astrojs/react is not registered … page stays on
      "Loading EmDash…"`; dev even 500s without it). So `react()`, `react`,
      `react-dom` remain in `astro.config.mjs`/`package.json` — they power
      the admin, not the site pages. The `.astro` conversion of the two
      components stands and is still a win (site content ships no React
      hydration). If a future EmDash release decouples its admin from the
      integration, revisit removal.
- [x] **Mobile burger tap reset submenu rows** — the port's outside-click
      close handler was not gated to desktop, and the burger (`#nav-toggle`)
      sits outside `#site-nav`, so on mobile every burger tap ran
      `closeAll()` and wiped open rows (state lost on panel reopen). Gated
      the handler to `isDesktop()`; mobile close paths are now Escape,
      focusin-outside, and the burger toggle itself (reference model).
      Found by the behavior suite's "reopened panel: state restored" check.
- [x] **Nav script modernized + behavior-locked** (cleanup pass) —
      `src/scripts/disclosure-nav.ts` rewritten as modern typed TS with the
      same hooks/keys/focus moves; `scripts/nav-behavior.mjs` (CDP, desktop +
      mobile) pins the keyboard contract, including the intentional
      desktop-only ArrowLeft/Right/Escape semantics. See `docs/ACCESSIBILITY.md`.
- [x] **Footer "strip" removed** — the 37px bottom strip ported from
      `home-1280.png` turned out to be a capture artefact (intentional
      difference 8). Dropped `.site-footer__bottom` and `--footer-strip`
      (2026-11-09, client-flagged).
- [x] **Mobile submenu double-toggle** — a tap on a Services/About toggle ran
      both the mobile handler (expand) and the desktop handler (which read
      `aria-expanded="true"` and closed it). Gated the desktop click/keydown
      handlers to `isDesktop()` (`src/scripts/disclosure-nav.ts`). See
      `docs/ACCESSIBILITY.md`.
- [x] **Contact form inline** — the `/contact` form was hard-appended at the
      bottom by `[slug].astro`, detached from the copy. It's now a
      `contact_form` block in the page content, placed right after "Send a
      Note" (WP order). `ContactForm.astro` is unchanged. Block model:
      `docs/SITE-ARCHITECTURE.md`.
- [x] **Contact form invisible** — `ContactForm.astro` referenced CSS vars
      that were never defined (`--line`, `--muted`, `--space-4`, `--space-6`)
      and a nonexistent `btn--primary` class: inputs rendered borderless and
      unspaced, and the submit button was plain text. Defined `--line`/
      `--muted` in the theme tokens (values from the WPForms field CSS in the
      reference HTML; border strengthened for WCAG 1.4.11 — see intentional
      difference 5), switched submit to the site's existing `btn--flat`,
      added 24px field spacing (WP value); keyboard focus keeps the
      site-wide amber/black double ring from theme.css. The `contact_form`
      block in `PageContent.astro` was also rendering full-bleed (no
      `.container`, flush against the viewport edge while every other band
      sits in the gutter) — now wrapped in `band band--white` +
      `.container` like the other blocks. Note:
      the reference screenshots show the WP form region blank (capture
      artefact), so the stored HTML's field CSS is the ground truth here.
- [x] **therapeutic-art content** (data, not style) — the top navy section had
      lost its painting block and was duplicated 3× with the intro paragraph
      and "Reach out" button missing. Rebuilt as one `row` (image left, clean
      copy right, button) and dropped the two spurious duplicate white bands.
      Now 2 sections, matching the reference.
- [x] **Dropdown focus ring wrapped only the option's text** — with a submenu
      open, keyboard focus on an option showed the double ring around a box the
      width of the *text*, sitting left of the option row (client-reported,
      2026-11-09, live site). Root cause: the desktop top-row rule
      `.nav-menu .nav-item > a` (specificity 0,2,1) also matched the *nested*
      submenu anchors and out-matched the option rule `.dropdown-menu li a`
      (0,1,2), so each option shrank to its text width (`inline-flex`,
      `8px 24px`, 133px wide) instead of a block filling the 250px panel —
      the cream highlight had the same leak. The row rule (display/padding,
      hover-underline, aria-current) is now scoped to direct children
      (`.nav-menu > .nav-item > …`); options are full-width blocks again and
      the ring wraps the whole option. The 16px ring overshoot past the panel
      edge remains — see intentional difference 9. Verified with the CDP
      geometry probe (`.scratch/focus-probe.mjs` @1280: option anchor
      `display:block`, w = panel w, 8/16px box-shadow rings on the full row).
      Mobile menu is untouched (its base row rule still applies to the
      options; the mobile ring already tracked the full-width rows).

## Verification

- Dev server: `pnpm dev` → `http://localhost:4321/` (picks up edits live).
  A static `dist/` preview is a build artifact — it only changes after
  `pnpm build`; don't read it as "the port wasn't updated".
- Parity screenshots: compare against `reference/screens/wp/home-1280.png`
  and `home-390.png` region by region (nav, hero, each band, footer).
- Any new visual difference discovered → record it in § intentional
  differences first, then implement.
