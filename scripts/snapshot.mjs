#!/usr/bin/env node
// scripts/snapshot.mjs — server-rendered HTML snapshot test.
//
// Fetches every published route from a running server and compares the
// HTML against committed baselines (scripts/baselines/html/). Catches
// structural regressions: missing blocks, dropped images, changed copy,
// broken links.
//
// It is NOT a CSS comparison: the dev server and the production build emit
// inline <style> blocks in different orders and partitionings, so style
// blocks are stripped before comparison — CSS regressions are caught by
// rendering and the axe tests, not by text matching.
//
// Baselines are captured from the production build (`astro preview`, see
// docs/SITE-ARCHITECTURE.md) — the dev server is held by another session
// and renders the same markup in a different shape (dev-mode module tags).
// Either server works; the normalize step canonicalizes both so baselines
// captured from one match a check run against the other.
//
// Volatile-but-inert output is normalised before comparison (see normalize):
//   - origin (http://127.0.0.1:<port>)   → http://__server__
//   - pnpm store dir hashes (per-install) → .pnpm/__DIR__/node_modules/
//   - Astro scoped-CSS ids (:global(.x-abc123), --container-cid) — regenerated
//     per build from an unstable set order in emdash's dev plugin
//   - dev-server module/style script tags (build: hashed assets) — stripped/masked
// Re-baseline with: pnpm test:save   (review the diff before committing)
//
// Usage: node scripts/snapshot.mjs save|check [BASE_URL]
//        (BASE_URL defaults to $BASE or http://127.0.0.1:3000)

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROUTES } from "./lib/routes.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MODE = process.argv[2] || "check";
const BASE = (process.argv[3] || process.env.BASE || "http://127.0.0.1:3000").replace(/\/$/, "");
const DIR = path.join(__dirname, "baselines", "html");

// (ROUTES imported from ./lib/routes.mjs — shared with links.mjs)

function slug(p) {
  return p === "/" ? "home" : p.replace(/\W/g, "");
}

// Environment noise that is not a content regression. Keep this list minimal
// and documented — every entry is a known, inert variance.
function normalize(html, base) {
  return html
    .replace(new RegExp(base.replace(/[.:]/g, (m) => "\\" + m), "g"), "http://__server__")
    .replace(/\.pnpm\/[^\s"<>]+?\/node_modules\//g, ".pnpm/__DIR__/node_modules/")
    .replace(/\bx-[a-f0-9]{6,8}/g, "x-______")
    .replace(/data-astro-cid-[a-z0-9]+/g, "data-astro-cid-______")
    .replace(/--container-cid:\s*[^;"}]+/g, "--container-cid:______")
    .replace(/\/Users\/[A-Za-z0-9_.-]+\/[^\s"']*?held-in-humanity-emdash\//g, "__REPO__/")
    // dev-server inline-style tags carry a data-vite-dev-id path; the build
    // output has a bare <style> — mask the attribute so baselines captured
    // from either server agree.
    .replace(/<style data-vite-dev-id="[^"]*">/g, "<style>")
    // Drop dev-server plumbing scripts the build never emits — the vite
    // client, dev-module .css hooks, and dev ?astro style-module hooks.
    .replace(/<script type="module" src="(?:\/@vite\/client|[^"]*\.css|[^"]*\?astro[^"]*type=style[^"]*)"[^>]*>(?:[\s\S]*?<\/script>)?/g, "")
    // The contact-form handler is build-INLINED but the dev server emits it
    // as a dev-module script tag (type=script) — canonicalise the dev tag to
    // the same inline marker so baselines captured from either server match.
    .replace(
      /<script type="module" src="[^"]*\/ContactForm\.astro\?astro&type=script[^"]*"[^>]*><\/script>/g,
      '<script type="module">__INLINE_MODULE__</script>'
    )
    // The real module script (Header/nav behavior) has a different URL in dev
    // (relative dev id) vs the build (hashed asset) — mask the src. Inline
    // module scripts are build-inlined while the dev server emits them as
    // dev-module script tags — mask the body too.
    .replace(/(<script type="module" src=")[^"]*(")/g, "$1__MODULE__$2")
    .replace(/<script type="module">[\s\S]*?<\/script>/g, "<script type=\"module\">__INLINE_MODULE__</script>");
}

// The dev server and the production preview emit inline <style> blocks in
// different orders and with different partitions (23 per-module tags in dev
// vs 2 built chunks in the build). The CSS content is otherwise identical,
// so compare style-free HTML — CSS regressions are caught by rendering and
// the axe tests, not by text matching.
function normalizeStyleOrder(html) {
  return html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "");
}

// First content difference between two normalised strings (LCS-free, good
// enough for a diff report; the baselines are same-shape HTML).
function firstDiff(a, b, maxLen = 10) {
  const n = Math.min(a.length, b.length);
  let start = 0;
  while (start < n && a[start] === b[start]) start++;
  if (start === n) {
    if (a.length === b.length) return null;
    start = Math.max(0, Math.min(a.length, b.length) - 80);
  }
  const ctx = 60;
  const from = Math.max(0, start - ctx);
  const take = Math.min(maxLen, 200);
  return { at: start, a: a.slice(from, from + take + ctx), b: b.slice(from, from + take + ctx) };
}

function stripComments(html) {
  return html.replace(/<!--[\s\S]*?-->/g, "");
}

async function main() {
  let failures = 0;
  const seen = new Set();

  for (const route of ROUTES) {
    const { path: p, status = 200, location, note } = typeof route === "string" ? { path: route } : route;
    const key = slug(p);
    seen.add(key);
    // Redirect routes are fetched manually so the 301 (and its Location) is
    // what we see — a followed redirect would land on the target with 200 and
    // make the assertion meaningless.
    const res = await fetch(BASE + p, { redirect: status === 200 ? "follow" : "manual" });
    const statusOk = res.status === status;
    let locationOk = true;
    if (location !== undefined && location !== null) {
      const loc = res.headers.get("location");
      locationOk = loc !== null && new URL(loc, BASE).pathname === new URL(location, BASE).pathname;
    }
    let htmlOk = true; // 404/301 routes: status IS the check
    if (status === 200) {
      const html = normalizeStyleOrder(normalize(await res.text(), BASE));
      const file = path.join(DIR, key + ".html");
      if (MODE === "save") {
        mkdirSync(DIR, { recursive: true });
        writeFileSync(file, html);
        htmlOk = true;
      } else {
        let saved = null;
        try { saved = normalizeStyleOrder(normalize(readFileSync(file, "utf8"), BASE)); } catch {}
        htmlOk = saved !== null && saved === html;
        if (saved !== null && saved !== html) {
          const d = firstDiff(saved, html);
          console.log(`  ~ first diff at char ${d.at}`);
          console.log(`    baseline: …${JSON.stringify(d.a.slice(-160))}`);
          console.log(`    current : …${JSON.stringify(d.b.slice(-160))}`);
        } else if (saved === null) {
          console.log(`  ~ no baseline at ${file} (run: pnpm test:save)`);
        }
      }
    }
    const ok = statusOk && locationOk && htmlOk;
    if (!ok) failures++;
    console.log(
      `${ok ? "PASS" : "FAIL"}  ${p}  [${res.status}${statusOk ? "" : " want " + status}${locationOk ? "" : " want location " + location}]${
        htmlOk === null ? "" : htmlOk ? "" : " html-changed"
      }${note ? "  (" + note + ")" : ""}`
    );
  }

  // Fail loudly if a baseline file exists for a route that is no longer in the
  // route list (content was removed from the harness without intent).
  for (const f of readdirSync(DIR)) {
    if (!seen.has(f.replace(/\.html$/, ""))) {
      console.log(`FAIL  stale baseline not in route list: ${f}`);
      failures++;
    }
  }

  if (failures) {
    console.log(`\n${failures} snapshot failure(s)`);
    process.exit(1);
  }
  console.log(MODE === "save" ? "\nbaselines saved" : "\nall snapshots match");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
