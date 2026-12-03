---
name: reference-fidelity-port
description: Match a page in this EmDash port to its archived WordPress reference (screenshots + HTML in reference/screens/wp/). Use when asked to fix visual drift on any ported page (home, about, bio, services, contact, ...), to verify a page matches WP, or to port a new WP page and check it. Do not trigger for backend/data fixes unrelated to appearance, or for styling work with no reference screenshot.
---

# Reference-fidelity port (Held in Humanity)

Goal: the built page looks the same as the archived WP render, **reasonably
close — not 99%**: if a pixel-perfect match needs a hacky or brittle change
(overly specific selectors, magic-number hacks, structural rewrites for one
pixel), stop and note the residual difference in `docs/THEME-PORT.md`
instead.

## Ground truth (in this order)

1. `reference/screens/wp/<page>.html` — stored settings (customizer CSS
   block wins over what the render shows).
2. `reference/screens/wp/<page>-1280.png` — 1:1 pixels; measure here.
3. `reference/screens/wp/<page>-390.png` — mobile.
4. `docs/THEME-PORT.md` — decisions + intentional differences. Read the
   intentional-differences list first; do not "fix" those.

**Trap (cost a full pass):** the capture machine could not fetch the
Google-hosted Open Sans, so reference screenshots show a serif fallback.
A value that is in the HTML but not in the screenshot is usually a capture
fetch failure — check the HTML before concluding the site doesn't use it.

## Loop

1. **Build**: `npx astro build`.
2. **Shoot**: `bash .agents/skills/reference-fidelity-port/scripts/shoot.sh`
   (needs command approval: headless Chrome throwaway profile + temp server
   on 127.0.0.1:4401; it prints the port owner pid — verify it's the
   command's own server, stale servers from other sessions squat ports).
   Outputs `/tmp/after-home-1280-full.png` + `/tmp/after-home-390.png`
   (pass OUT paths for other pages; add the URL path to the script's Chrome
   line or shoot the page route).
3. **Align sections**: run `band_scan.py` on both images; match navy/cream/
   white band boundaries. Page heights drift, so compare by band start, not
   absolute y.
4. **Compare region by region**:
   `python3 .../scripts/compare.py /tmp/after-...png 3200 4400 /tmp/c.png reference/screens/wp/home-1280.png`
   (mine left, red separator, reference right). Look at the saved PNG, don't
   guess from coordinates.
5. **Measure before coding** for anything geometric: heading font size/line
   pitch from row-sums of dark-pixel counts, image bounds, container edges
   (see the measuring one-liners in this file's history — PIL,
   `im.getpixel`, threshold on navy/white).
6. **Apply in the right layer**:
   - tokens/layout → `src/styles/theme.css` (keep the "extracted from…"
     comment with the measurement);
   - nav/footer → `src/styles/chrome.css`;
   - per-page geometry that belongs to content (image width/height, media
     side, band variant) → content fields, not CSS. Rows read
     `mediaWidth`/`mediaSide`/`mediaHeight` from the page JSON — for Puck-managed pages (every published page, see `docs/SITE-ARCHITECTURE.md` → Puck layer), copy geometry into the page's Puck entry content (`ec_visual_pages.puck_data`) — it is the live content, not the `pages` fallback. For native fallback pages, `ec_pages.content` (JSON array of blocks — see `docs/SITE-ARCHITECTURE.md` #block-model). For native pages: edit the JSON in python, `UPDATE ec_pages SET content=...`.
7. **Rebuild, re-shoot, re-compare** the changed regions only.
8. **Commit in phases** (one logical change per commit), restart the dev
   server (official way: `pnpm dev` on port 3000 — needs a login PATH;
   `nohup: pnpm: No such file` means the shell lacks the nvm bin dir).
   In dev mode the worker skips the edge cache (see `src/worker.ts`), so a
   change re-renders fresh — but if you ever see `x-edge-cache: HIT` on an
   anonymous GET, the cache guard was removed or bypassed; check it first.
9. **Record** any new intentional difference or residual gap in
   `docs/THEME-PORT.md` before finishing.

## Images & media (every page that ships photography)

Photos ship display-sized WebP, never the originals:

- Add the file to `public/media/`, then run `node scripts/media-webp.mjs`
  (2x display width, q82) and `node scripts/media-dimensions.mjs` (the
  width/height manifest `src/data/media-dimensions.json`).
- Re-sync refs: seed (`seed/seed.json`) and the local D1 Puck entries
  (`node scripts/migrate-images-webp.mjs` / `scripts/migrate-copy-images-webp.mjs`)
  must point at the `.webp` version, or `<img>`s render a 404.
- Never hand-edit image dimensions/filenames in markup — the manifest is
  the source of truth.

## Sandbox gotchas (this box)

- Loopback TCP (curl to 127.0.0.1) and Chrome are sandbox-blocked →
  request command approval for the shoot script; don't loop retrying.
- `kill` on processes from other sessions' sandboxes → `Operation not
  permitted`; request approval.
- Never `find /` or `grep -r` from `/` or `~` (see global AGENTS rule 6).
- Headless Chrome: always `--user-data-dir=$(mktemp -d)` and kill+rm on
  exit (shoot.sh's trap does this); leaked profiles fill the disk.
