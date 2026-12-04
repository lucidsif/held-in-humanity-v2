# Accessibility

Target: **WCAG 2.x AA**. The client wrote their own accessibility layer on
the original WordPress site (the `hestia-child` theme); that layer was
ported as first-class features, and the port keeps everything it had plus
several improvements. Anything in this file that says "ported" came from
the client's child theme, not from us.

## What is implemented

### Keyboard

- **Skip link** — "Skip to content" is the first focusable element on every
  page (`Base.astro` → `#main`); visible only on focus. *(ported)*
- **Disclosure navigation** — the primary menu is a native
  [APG disclosure](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/)
  pattern, not a JS hover menu: each submenu is a real `<button>` with
  `aria-expanded`/`aria-controls`; CSS opens the panel; the vanilla script
  (`src/scripts/disclosure-nav.ts`) handles Escape, arrow keys, and focus
  return. Mobile hamburger is the same contract. The desktop click/keydown
  handlers are gated to `isDesktop()`, so a mobile tap/Enter runs only the
  mobile handler — without the gate, both handlers fired and the second read
  `aria-expanded="true"` and closed the submenu the first had just opened.
  The same gate applies to the outside-click close handler, because the
  burger (`#nav-toggle`) sits outside `#site-nav`: ungated, every burger tap
  on mobile ran `closeAll()` and reset all open submenu rows. Mobile close
  paths are Escape, focus-in outside the menu, and the burger toggle.
  *(ported — this was the
  main accessibility improvement over the stock Hestia hover menu.)*
- **Focus visibility** — one standard double ring (2px rings / 8px total,
  thickness the `--focus-ring-width` token) on links, buttons, form fields
  and disclosure `<summary>` toggles, tuned per background (light bands and
  navy bands); a `@supports not selector(:focus-visible)` fallback for older
  engines.
  In the open desktop dropdown, the ring follows the **entire option row**:
  submenu anchors are blocks filling the 250px panel, so both the ring and
  the cream highlight light up the whole option. This regressed silently in
  an earlier pass — the top-level row rule (`.nav-menu .nav-item > a`,
  specificity 0,2,1) out-matched the option rule and shrank each option to
  its text width, so the ring wrapped only the text, offset left of the
  option. Fixed by scoping the row rule to direct children
  (`.nav-menu > .nav-item > …`, `src/styles/chrome.css`, 2026-11-09); the
  CDP probe `.scratch/focus-probe.mjs` pins the geometry (option anchor
  `display:block`, width = panel width, 8px box-shadow rings). The black
  ring overshoots the panel edge by its 8px on all sides — the reference
  child theme's ring behaves the same (see intentional difference 9 in
  `docs/THEME-PORT.md`). *(ported)*
- All interactive elements are real `<a>`/`<button>`/`<form>` elements —
  no `div onclick` widgets anywhere in the ported UI.

### Structure & semantics

- **One H1 per page, valid heading order.** The Elementor export left
  several pages with multiple H1s (or starting at H3);
  `PageContent.astro` promotes the page's first heading to H1 and demotes
  the rest so the document outline is always clean.
- Landmarks: `<header>`, `<nav aria-label="Primary">`, `<main id="main">`,
  `<footer>`; footer menu and every list keep `role="list"` (Safari +
  VoiceOver drops list semantics on `list-style: none`). Each `<li>` carries an
  explicit `role="listitem"` alongside it — desktop VoiceOver announces the item
  number off the parent `role="list"`, but mobile (iOS) VoiceOver does not number
  items from the implicit `<li>` role alone; the explicit roles are what make the
  announcement ("1 of N") consistent across both.
- Colour bands are `section`s with semantic class names, not decorative
  divs.

### Colour & type

- Tokens in `src/styles/theme.css`: navy `#00193e`, cream `#f9f6ef`,
  mint `#defce4`. Navy-on-cream and cream-on-navy both clear 4.5:1 for
  body text; the mint headline rows clear it as large text.
- Two WP-carryover tokens failed AA on cream and were strengthened (2026-12,
  design-system pass): teal `#7ac1c5` (1.90:1) → `#247277` (5.19:1), and
  green-soft `#defc9c` (1.05:1) → `#437a38` (4.77:1). See
  `docs/DESIGN-SYSTEM.md`.
- Open Sans (OFL, self-hosted) 18px/1.55 body — same as the live WP site.
- Meaning is never conveyed by colour alone (bold/underline carry the
  distinction in the ported body styles).

### Motion

- `@media (prefers-reduced-motion: reduce)` disables the transition
  effects. *(ported)*

### Forms

- The only form (`/contact`, `ContactForm.astro`) uses a real `<label>`
  per field, required markers, and a visible error/confirmation region.
- Input boundaries meet WCAG 1.4.11: 1px border at `rgba(0,0,0,0.45)`
  (~4.8:1 on white — WP's own `rgba(0,0,0,0.25)` measured value was 1.9:1 and
  fails). Keyboard focus on inputs shows the same standard site-wide double
  ring (2px rings / 8px total) as links and buttons (2.4.7).

## What to check when adding or changing a block

1. It is reachable by keyboard (Tab through; no dead-ends).
2. Every image has alt text; decorative images get `alt=""`.
3. New headings keep one-H1 order (the normaliser helps, but don't fight
   it).
4. Text on the new background keeps 4.5:1 (check navy/cream/mint first).
5. Any JS added must respect `prefers-reduced-motion` and not trap focus.
6. Re-run the verification below.

## Verification (do this before handoff)

- **Keyboard pass** (not yet done live — tracked in
  `docs/THEME-PORT.md`): skip link → nav disclosure open/close/Escape/
  arrow keys → focus return → form fields → footer; double ring visible on
  every background.
- **Screen reader pass**: VoiceOver (macOS) or NVDA on the home + one
  content page: landmarks announced, one H1, lists announced as lists.
- **Contrast**: automated (axe or browser devtools) on every band colour
  pair.
- **Reduced motion**: OS setting on — no transitions.
- **Links**: `node scripts/links.mjs [URL]` follows every internal href on
  all live pages (nav, footer, cards, CTAs, content) and requires a 200 —
  external links are counted, not followed. This is the check that caught
  the dead `/about` hero CTA and the two host-stripped external CTA URLs
  (content fixes 2026-11-13).
- **Automated suite**: `pnpm test` (`node scripts/test.mjs`, `BASE=…` to
  point at another server) runs, in order: HTML snapshot check against
  `scripts/baselines/html/`, the link-resolution pass, nav behavior
  (`scripts/nav-behavior.mjs` — desktop disclosure keyboard/click contract
  **and** a mobile 390×844 section whose regression guard asserts the band
  media does not cover the header and the burger is the topmost element at
  its centre — the 2026-11-13 “mobile nav is gone” guard), and axe-core
  A/AA on every route. Run it after any header/nav/CSS change.

## Divergence note (honest gap)

The original WP site's *rendered* body/headings fell back to a browser
serif because its Google Fonts request failed on the capture machine; a
connected browser shows Open Sans there. We match the live (Open Sans)
render — this is a visual improvement over the archived screenshots, not a
regression. Full context: `docs/THEME-PORT.md` principle 2.
