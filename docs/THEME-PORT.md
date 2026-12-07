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
2. **Navy-band h2 is WP teal `#7ac1c5`** (`--teal-on-navy` — the reference
   teal fails on cream at 1.90:1 but measures 8.49:1 on navy, so navy bands
   use the reference colour verbatim; changed 2026-12-07, previously cream
   `#f9f6ef` — see Follow-up fixes). Navy-hero h1 stays cream; mint remains
   for eyebrows, links and card h3s; h3/h4 stay serif cream.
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
9. **The nav focus double ring overshoots the open dropdown panel by 8px.**
   The ring is a box-shadow on the focused anchor, so with a submenu open,
   the outer black ring crosses the white panel's edge by its 8px margin on
   all four sides. The standard double-ring thickness (2px rings + 2px gaps,
   8px total, since the 2026-12 bump from the WP child theme's 4px rings).
   The reference child theme's ring technique (2px currentColor
   outline, offset 3px, on `#main-navigation .dropdown-menu a:focus-visible`)
   overshoots the same way — the ring belongs to the focused link, not the
   panel. Not a bug; don't clip it to the panel.
10. **Contact form fields are single-line (2026-07-18).** The reference
    renders *every* field — Message and Access needs included — as a single
    underline (measured in `reference/screens/wp/contact-1280.png`), so the
    port uses a single-line `input` for Message and a 1-row (resizable)
    `textarea` for Access needs. Don't "fix" this back to a tall textarea
    without re-measuring against the reference.
11. **Contact name field uses two real labels (2026-07-18).** WP has one
    `Name (Required) *` label over First/Last *placeholders*; the port keeps
    separate `First name` / `Last name` labels — an a11y improvement in the
    same class as intentional difference 5 (labels, not placeholders).

## Measured reference values (quick lookup)

| Value | Desktop 1280 | Mobile 390 |
|---|---|---|
| Navbar height | ~75–80px, fixed, navy | same, hamburger |
| Container | 1090px, 20px gutter | ~350px content width |
| Band padding | ~96px block | ~60px |
| Body | Open Sans 400, 18px / 1.55, `#00193e` on light bands | same |
| Headings | Open Sans 700; h1 42, h2 37, h3 27, h4 22 | h1 34, h2 30, h3 24, h4 20 |
| Navy-band headings | h2 teal #7ac1c5 (WP ref, 2026-12-07); h1 cream on navy heroes; h3/h4 cream | same |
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
- [x] Footer menu — mobile stacks vertically (owner directive 2026-12-01):
      one link per row, centered; top padding tightened from 64px to 32px
      below 768px (desktop keeps the reference edge-to-edge row + 64px).
      Deviates from the reference mobile capture deliberately.
- [ ] Keyboard pass: disclosure open/close/focus return, skip link,
      double ring on navy + cream bands, reduced motion (documented in
      `docs/accessibility.html`; do a live pass before client handoff)
- [x] ~~reserve image aspect ratios~~ — done: the dimensions manifest
      (`src/data/media-dimensions.json`, regenerated from the static
      `public/media/` files by `scripts/media-dimensions.mjs` — the static route, Path A) puts width/height on every img
- [ ] (optional, later) apply the same reference-fidelity process to the
      other ported pages (about, accessibility, contact, …) — the skill in
      `.agents/skills/reference-fidelity-port/` is written for this

## Follow-up fixes (post home pass)

- [x] **Mobile: “nav and hamburger gone” (regression, root-caused and fixed)** — at ≤767px the hero photo rendered *over the white site header* on every hero page (home, MAF, therapeutic-art, …), covering the brand and the nav toggle — `elementFromPoint` at the burger centre returned the `<img>`, so real clicks never reached the toggle and the menu looked gone. Root cause (in `src/styles/theme.css`): the shared mobile bleed rule lifts band media to the band's top edge with `margin-top: calc(-1 * var(--band-pad-top, 96px))` (−60px at ≤767px, matching the flat mobile band padding) — correct for normal bands, but `.band--hero` hard-codes `padding-top: 0` (its top edge *is* the header's bottom), so the negative margin pulled the photo up **over the entire header** instead. Fix: inside the ≤991px media, `.band--hero .row-media { margin-top: 0 }` — the hero photo bleeds by zero and starts flush directly below the white header, exactly as `reference/screens/wp/home-390.png` and `mutual-aid-fund-390.png` show (photo top at the header's bottom edge, no overlap, no gap). Verified against both reference crops at 390 and against live geometry (hero media top == header bottom). Guard: the mobile (390×844) section of `scripts/nav-behavior.mjs` (run by `pnpm test`) asserts the band media does not cover the header and `elementFromPoint` at the burger centre returns the burger — this exact regression now fails the suite. (2026-11-13)
- [x] **Dead hero CTA `/about` (content, fixed in data.db)** — the home hero's wire CTA “About Held in Humanity” pointed at `/about`, which never existed (WP: 404; our `[slug].astro` has no such page; the nav “About” is a dropdown parent with no link). Fixed in `data.db` (`ec_pages`, `homepage-2`, the `c4at_buttons` hero block) to `/about-and-approach` — the first child of the nav “About” dropdown, so CTA and menu now land on the same page. This was the only internal link in any page content that pointed at a non-existent route; `scripts/links.mjs` (part of `node scripts/test.mjs`) now guards against a repeat. The nav dropdown parent remains a linkless disclosure button (APG-correct, unchanged). (2026-11-13)
- [x] **Truncated external CTA URLs (content, fixed in data.db — found by the links regression test)** — the EmDash content import stripped the protocol+host off two external CTA URLs, turning them into dead relative links: the MAF “Contribute” button pointed at `/mutualaidfund` (WP: `https://donorbox.org/mutualaidfund`) and the contact “Schedule” button at `/schedule/d46d3685` (WP: `https://app.acuityscheduling.com/schedule/d46d3685`, `new_window: true`). `panels_data` (the original SiteOrigin JSON) always held the true URLs, so `content` was restored from it; the `cta` block model gained an optional `target` field rendered as `target="_blank" rel="noopener"` (set on Schedule, matching WP `new_window`). Both now open in the live site; `scripts/links.mjs` external links are format-checked and the snapshot baselines were re-saved. (2026-11-13)
- [x] **Header made full-bleed (matched to WordPress)** — at wide viewports
      the EmDash navbar sat centered (brand ~x142 / nav ~x1358 at 1500px) while
      the reference sat brand-to-far-left / nav-to-far-right. Root cause:
      `.site-header__inner { max-width: 1260px; margin-inline: auto }` capped
      and centred the header above 1260px. WordPress/Hestia wraps brand + nav in
      a `.container` that the site's custom CSS forces to `width: 100%`
      (site-wide `.container { width: 100% }`), so the header is full-bleed at
      every width. Confirmed on the live WP site (brand-left x15, nav-right
      x785 at logical-800 / x1265 at 1280 / x1485 at 1500 — edges to the very
      margins). Fix: removed `max-width` + `margin-inline: auto` from
      `chrome.css` `.site-header__inner`, leaving `padding-inline: 22px`
      (brand-left x22, matching the reference). At 1280 the two were already
      near-equal (nav-right 1248 on both) so the regression only showed above
      1260px. NOTE: the dev server served a stale bundle after this edit
      (`max-width:1260px` still in served CSS until a fresh `pnpm dev`); a
      plain `touch`/cache clear did not bust it — restart the dev server.
      (2026-11-12)
- [x] **CTA hover/focus resolved to the exact SiteOrigin wire widget** — the
      four home-page CTAs had "wrong" interaction colors: flat CTAs filled
      dark navy on hover; wire just tinted; cards added a faint navy shadow.
      Root cause was a mismatch with the real WordPress SOW buttons, parsed
      from the resolved WP CSS on the home page.

      - **flat** (`--btn-flat`, e.g. "Free Consultation", "More FAQs", "More
        about me"): WP base is a solid dark fill with cream text (`#00193e` /
        cream); the SOW hover resolves to `#ffffff` fill / `#06014a` (navy-deep)
        text. **Now:** flat fills white on hover/focus with navy-deep text (was
        `--navy`-fill + white). `theme.css` `.btn--flat`.
      - **wire** (`--btn-wire`, hero "About Held in Humanity"): base is
        transparent with a `2px` navy-deep border + `#06014a` text; hover is a
        solid `#06014a` fill + white. **Now:** wire solid-fills navy-deep /
        white (was a `rgba` tint). `theme.css` `.btn--wire`.
      - **card / "Explore Individual Support"**: resolves to the SOW flat
        widget in the *indigo* family — resolved hover was `#1b155b` fill /
        white, not plain navy. **Now:** card hover/fill is `#1b155b` /
        white (a `--navy-hover` token). `theme.css` `.cards .btn--flat:focus`.
      - **flat on navy band** ("More about me", band background `#00193e`): base
        cream fill + `#00193e` text; hover `#ffffff` fill + `#06014a` text
        (guard rule `.band--navy .btn--flat:focus`). `theme.css`.

      Verification: the port's resting + hover/focus `background-color`/`color`
      were read via the headless CDP on a fresh `pnpm dev` (DevTools
      `getComputedStyle` can't read `:focus` transitions synchronously, so a
      real `click()` + `focus()` after `transition: none` was used). All four
      now match the WP reference within the port tolerance. (2026-11-12)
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
      desktop-only ArrowLeft/Right/Escape semantics. See `docs/accessibility.html`.
- [x] **Footer "strip" removed** — the 37px bottom strip ported from
      `home-1280.png` turned out to be a capture artefact (intentional
      difference 8). Dropped `.site-footer__bottom` and `--footer-strip`
      (2026-11-09, client-flagged).
- [x] **Mobile submenu double-toggle** — a tap on a Services/About toggle ran
      both the mobile handler (expand) and the desktop handler (which read
      `aria-expanded="true"` and closed it). Gated the desktop click/keydown
      handlers to `isDesktop()` (`src/scripts/disclosure-nav.ts`). See
      `docs/accessibility.html`.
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
      the ring wraps the whole option. The 8px ring overshoot past the panel
      edge remains — see intentional difference 9. Verified with the CDP
      geometry probe (`.scratch/focus-probe.mjs` @1280: option anchor
      `display:block`, w = panel w, 8px box-shadow rings on the full row).
      Mobile menu is untouched (its base row rule still applies to the
      options; the mobile ring already tracked the full-width rows).

### Mobile sweep 2026-07-18 (all 10 reference pages @390)

All 16 `*-390.png` reference captures re-compared page by page (home,
about, bio, MAF, therapeutic-art, values, contact, family-education,
teen-and-adult, resources, post, search, 404, privacy, accessibility,
archive). Three real gaps found and fixed:

| Fix | What changed |
|---|---|
| Mobile hero: navy strip above full-bleed image | The ≤991px full-bleed rule moved the image above the copy but the band's top padding (e.g. MAF `padTop: 65`) still painted a navy strip between header and image. `.row-media` now cancels it: `margin-top: calc(-1 * var(--band-pad-top, 96px))` (theme.css, mobile block). Verified flush against the 390 references on home, about, MAF, therapeutic-art, bio. |
| Contact: name fields stacked on mobile | `minmax(200px,1fr)` forced one column at 390 (WP renders First/Last side-by-side). Now `minmax(140px,1fr)` + `min-width: 0` on the row inputs (the input's ~170px intrinsic width otherwise sets the auto track minimum). Verified side-by-side at a true 390 viewport (CDP probe: 163px + 163px tracks). |
| Content: "Support Sessionswith a Disability Doula" | The teen-and-adult H2 span pair was missing the space the WP source keeps at the end of the `<strong>` span ("Support Sessions "). Span text corrected in `data.db` (content, not CSS). |

Note: the "contact form missing on mobile" report was not reproducible —
the form is the page's second block and renders at 390 in every capture
(built server and dev). Most likely a stale browser state or a pre-fix
build on the reporter's side; the two fixes above are the only mobile
gaps the sweep found.

### Navy-band H2 → WP reference teal `#7ac1c5` (2026-12-07)

The values page's 12 plate H2s rendered cream `#f9f6ef` (`.puck-band--navy h2`
was cream) while the WP reference uses teal `#7ac1c5`. The reference teal was
earlier rejected as a global swap because it fails on cream (1.90:1) — but on
navy `#00193e` it measures 8.49:1, so the navy-band exception can carry the
reference colour verbatim. Added the `--teal-on-navy: #7ac1c5` token
(`theme.css` — navy surfaces only; deliberately **not** part of the palette
preset registry, same class as the focus rings) and `.puck-band--navy h2`
now uses it (`puck.css`). Blast radius: values plates + home navy-band H2s;
H2s on cream/teal bands stay navy, body cream and mint eyebrows/links/card h3s
untouched. Verified: contrast pairs pass (teal/navy 8.49:1, cream/navy
16.10:1), light-band cascade unchanged, `pnpm test:offline` +
`pnpm typecheck` + `pnpm docs:check` green.

### Values page rebuilt into the Puck layer (2026-12-04)

The values page (12 heading+body pairs in 2 columns, navy band, h1) now renders through the Puck layer as a navy `HeroBand` + a new `ColsSection` component (the `ColsItemProps[]` array, canvas-unlocked, chunks column-major so pairs never split across columns — `col 1 = first ceil(N / cols) pairs`). Measured: headings `mint` (15.84:1 on navy), h1 `mint-soft` (15.32:1), 12 h2s render 2 columns side-by-side at 1280px and one stacked column on mobile. The native `cols` block path (below) is unchanged and kept as the rollback fallback; the native content matches the reference column structure (verified 6 pairs per column).

### Fidelity pass 2026-07-18 (home / MAF / values / contact @1280 + mobile)

Band-scan pass (`.agents/skills/reference-fidelity-port/`) against
`reference/screens/wp/*.png`. Verified captures: `.scratch/screens/`
(`verify4-values`, `verify5-home`, `verify5-maf`, `verify6-contact`,
`verify6-maf`).

| Fix | What changed |
|---|---|
| Home: Shifting-the-Paradigm empty band | Dropped `padBottom: 400` on the row — the port drew ~420px of empty navy band below the text; WP ends 65px after it. |
| MAF: hero photo geometry | Hero row `mediaWidth: 324`, `gap: 102`, `padTop: 65`, `padBottom: 110` — photo box measured 324×239 at x100–423, title at x525 in the reference. (First measured as 370/135; re-measured against the re-capture and corrected.) |
| Values: new `cols` block | The single 25-child navy band was split into an H1 band + a `cols` block (gap 130, pad 32/121) holding the two value columns. `cols` is a new content block type — see the block-model table in `docs/SITE-ARCHITECTURE.md`. |
| Values + Contact: compact type | New `band--type-compact` scale (h1 36 / h2 32 / p 15 — measured; these pages use a compact scale vs the home's 64/40), opt-in via `bandType: "compact"`. |
| Renderer: `0` padding dropped | `padTop`/`padBottom` of `0` were silently dropped by a truthy check in `PageContent.astro`; now `typeof === "number"`. Root cause of the values hairline: `padBottom: 0` never applied, so the last column's 1rem margin-bottom collapsed through the band and painted a 1px hairline at the band edge. `.band > .container { display: flow-root }` also stops the collapse. |
| Contact: two-column form layout | Rebuilt as `cols` (widths 47/44, inset 2.8, cream): form column left, centered sidebar right (`Email Us` / email / `Book an Appointment` / flat-navy `Schedule`). Layout source: `reference/screens/wp/contact-1280.png`. |
| Cols grid specificity bug | `.cols-inner` (0,1,0) never applied as a grid because `.band > .container { display: flow-root }` (0,2,0, the hairline fix) overrode it — the cols block rendered as a single stacked column on values and contact. Fix: `.band > .container.cols-inner { display: grid }` (0,3,0). Verified by re-shot: values and contact both render 2-col grids at 1280px, matching the WP reference column structure. |
| Contact: form restyle | Underline fields (border-bottom only, no boxes), italic placeholders, `1.1rem` field gap, blue `#066ab1` `SUBMIT` (12px / 26px uppercase, right-aligned). See intentional differences 10–11. |
| Content: removed invented copy | An earlier draft added a "Our appointments are held over video call…" paragraph to the contact sidebar; it is not in the reference (`grep`-verified against `reference/screens/wp/contact.html`) and was removed. |

**Residual (logged, not fixed):** band heights still differ from WP by up to
~160px — values +113, contact +129, home's final navy band (Shifting the
Paradigm) −157. Two causes: (1) the reference's serif type (the fetch-failure
artefact, see intentional difference 1) wrapped onto more lines, so reference
band *content* is taller/shorter than Open Sans at the same box — the Shifting
band's paddings match (text ends 91px above the band edge in both; first text
within 24px) but its text block is 139px taller in the reference; (2) contact's
extra height is form internals: the port keeps two real name labels and slightly
taller field/gap metrics than WP's single-label + placeholders (intentional
differences 10–11). Per-band paddings can't compensate (1) without hardcoding
line-wrap-specific offsets. Heading *positions* match within 1–5px after the
pass (values H1 139–167 in both; contact H1 128–155 vs 128–157, intro −3px,
"Send a Note" −5px). Home's other bands sit within ±70px of the reference.

**Residual (logged, not fixed) — hero h1 layout:** both heroes use the real
reference photos (`rainbow-hands-with-fingers-homepage.png` on home;
`children-playing-in-forest-accessibility-scaled.jpg` on family-education)
with the WP overlay treatment (full-bleed image, 0.76 opacity, 255px @1280 /
200px @390). In WP the family-education h1 ("Find authentic access") is
text *overlaid on* the hero photo (compact ~255px band); in the port the h1
is a standalone block below the hero figure, so the family-education page
renders taller than the reference while section order and content match.
Closing this needs the h1 moved inside the hero block (a content-model change).
(The `"Find authentic access"` typo in that H1 was fixed in content on 2026-07-14.)

### Parity pass 2026-11-30 (all pages, desktop + mobile)

A full desktop+mobile sweep (12 published pages) against the WP references.
All pages render 200, 0 error spans, no dead internal links, external URLs
match the reference. Findings and fixes:

| Fix | What changed |
|---|---|
| Legacy mixed-marks spans silently dropped links | The content stored links as `marks: ["link", { _key, type, href }]` — a bare string + the def object in the same marks array. astro-portabletext's isPortableTextSpan rejected it (marks must be strings), so every linked span rendered via the unknown-type fallback (an invisible `<span data-portabletext-unknown>` that swallowed the link) — visible on privacy-policy (TermsFeed generator + cookies links). Added `normalizeLegacyMarks` in `PageContent.astro` that lifts each mixed-marks span into the canonical shape (bare decorators kept, def moved into the block's markDefs, marks reduced to the def's `_key`). All linked spans render now. |
| Stale local D1 sync | The local `.wrangler` D1 pre-dated the data.db fixes, so it held the legacy shape + stripped CTA/external hrefs. Re-ran `scripts/import-local-content.mjs` after fixing it (below). data.db is authoritative; the local D1 is a dev cache. |
| Import not idempotent | `scripts/import-local-content.mjs` only deleted non-main menus, so a second run died on the main menu's `UNIQUE(name, locale)` constraint. Now deletes the previously-imported main menu + its items before inserting — re-runs are safe (verified twice). |
| Heading colors never applied | The `heading-color heading-color--<name>` class was set by PageContentBlock but the `.heading-color` rules lived in a scoped `<style>` block in PageContent.astro, which never reaches headings rendered through astro-portabletext (no data-astro-cid). Rules moved to global `theme.css` with enough specificity to beat `.band--navy h2` (`.heading-color.heading-color--<name>`, 0,2,0) — now `--teal` (#7ac1c5) and `--green` (#defc9c) subheads render on values, family-education, mutual-aid-fund, accessibility, resources, about-and-approach. Content patched in data.db to match the reference (9 teal h2s on values; green h1s on MAF/accessibility/family-education/about/resources; 3 teal h3 rate headings on family-education; 2 green h2s on resources). |
| Contact: Access-needs clipped | WP renders Access needs as a single-line `wpforms-field-text` input (one-line placeholder). The port used a textarea with rows=1, which clipped the two-line placeholder. Now an `<input type="text">`. Also set the form input font-size to 14px (WP wpforms `form-control` rule — the base body size 18px wrapped the placeholder). |
| Home hero CTA alignment | The home hero's wire CTA ("About Held in Humanity") rendered left-aligned in the copy column; the WP reference centres it (SOW `align-center`). The `home` content (`ec_pages`, `homepage-2`) said `align: "left"`; patched to `"center"` in data.db. All five home CTAs now render centered (`.cta--center`, global in theme.css). |

**Home page checked at three widths** (desktop 1280, wide 1500, mobile 390): hero overlay, About band (centered), The Liz band (mint heading, navy bg, centered CTA), Services cards (heading/body/arch image/CTA, stacked at mobile, centered CTAs), books image, Shifting the Paradigm, FAQs (navy CTA), Neurodiversity band, navy footer — all match the reference structure and section order at every width. At 1500px the header is full-bleed (brand-left, nav-right) as in the reference; the CTA row stays centered in the copy column. Mobile card images are lazy-loaded (`loading="lazy"`) so they appear empty in a fixed full-page capture — they render fine once scrolled to (verified via CDP scroll). The `.cta` rules moved from PageContent.astro's scoped `<style>` to global `theme.css` for the same reason as heading colors (scoped styles never reach astro-portabletext) — the snapshot baselines were re-saved after reviewing that diff.

Residual (logged, not fixed): family-education hero h1 — see the hero h1 layout residual above. Note the local dev D1 is a cache — production (remote D1) still holds the pre-fix content/links and needs its own re-import/publish.

### Individual Support (TAS) re-port 2026-11-30 (desktop + mobile)

The `/teen-and-adult-services` page was rebuilt from the WP reference
(`reference/screens/wp/teen-and-adult-services.html`) to match it section by section:

- **Dark-overlay hero** — the WP hero ("Explore Support or Identity") is a
  full-bleed dark photo with a centered white heading on a scrim. This is a
  new `figure` variant: `hero: true` + non-empty `children` renders
  `.hero--overlay` (dark scrim, cream centered heading) and heading children
  are promoted to a single h1 by the content normalizer as elsewhere. The
  heading rules stay GLOBAL in `theme.css` (they render through
  astro-portabletext — scoped styles never reach them). The WP reference
  photo is not in the media library (the 2024-09-25 capture predates the media
  migration), so the scrim renders over a plain dark background — the
  light-scrim treatment matches, the photo is the residual.
- **Teal bands** — new `band--teal` variant (#d3edea, the SOW "mint") for
  "Common areas for exploration", "Why peer support?", "Who is this for?" and
  "Identity Consultation vs. Diagnosis"; adjacent teal sections use
  padTop/padBottom 0/40/70 to read as one continuous region (reference
  panels `pg-1873-3..5`).
- **Cols with per-column alignment** — the cols block accepts `{align, blocks}`
  columns; the reference centers the 50%:50% left-cell headings ("Common
  areas", "Why peer support?") and leaves the right cell left-aligned.
- **Body-text tint (`textColor`)** — new field on any non-heading block or
  listItem, rendered as `text-color text-color--<name>` (global rules in
  `theme.css`). Used for the teal-deep quote on the cream band and the teal
  bullets on the navy row. AA fix: the reference `#2a7e82` body text is
  4.42:1 on cream (fails AA), so `.text-color--teal-deep` uses the new
  `--teal-deep-text: #247277` (5.2:1) — headings keep the reference color.
- **Nav hover-open** — the desktop nav now opens on row hover (the WP
  hestia/hestia-child :hover trigger), with the focus-within guard and the
  explicit-open-wins rule. New behavior tests in `scripts/nav-behavior.mjs`
  (hover, keyboard-focus suppression, explicit-open wins).
- **Old 'empty cream band' fix** — the h2/paragraph split in the old content
  (an h2 in one band, the paragraphs in an adjacent empty band) is now a
  single cream band; teal bands carry the reference paddings (100/0/50/70/
  50/70) so the page no longer has a tall empty gap.

**Verified:** desktop 1280 and mobile 390 (hero, teal bands, quote band, navy
row, pricing band, footer all render correctly); regression suite green
(axe 0 violations, links pass, nav checks pass incl. the hover contracts);
snapshot baselines re-saved after reviewing the diff (TAS content + CSS only,
no other page content changed). Content lives in `data.db` (ec_pages); the
local D1 was re-imported from it (`node scripts/import-local-content.mjs`) —
the local dev D1 is again a cache; production (remote D1) still needs its own
re-import.

### Desktop hover-open — behavior notes

Hover-open is a CSS-only visual layer (`:hover` on the `.nav-item` opens the
panel); it does not touch `aria-expanded`, announcements, or Escape. The
reference behavior is kept exactly: plain hover opens, keyboard-focus-wins
(focus-within suppresses the hover trigger), explicit open always wins.
Keyboard and touch paths are unchanged.

## Verification

- Regression suite: `node scripts/test.mjs [URL]` (axe, mobile-390 geometry
  incl. the header-overlap guard, keyboard, link resolution) — see
  `docs/SITE-ARCHITECTURE.md` § Regression tests.
- Dev server: `pnpm dev` → `http://127.0.0.1:3000/` (picks up edits live; host+port pinned in `astro.config.mjs` — 4321 belongs to another project).
  A static `dist/` preview is a build artifact — it only changes after
  `pnpm build`; don't read it as "the port wasn't updated".
- Parity screenshots: compare against `reference/screens/wp/home-1280.png`
  and `home-390.png` region by region (nav, hero, each band, footer).
- Any new visual difference discovered → record it in § intentional
  differences first, then implement.
