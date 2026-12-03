#!/usr/bin/env node
// scripts/snapshot.mjs — server-rendered HTML snapshot test.
//
// Fetches every published route from a running dev server and compares the
// HTML against committed baselines (scripts/baselines/html/). Catches
// structural regressions: missing blocks, dropped images, changed copy,
// broken links. It is a dev-mode harness: baselines are captured from
// `pnpm dev`, so run the dev server before `pnpm test`.
//
// Volatile-but-inert output is normalised before comparison (see normalize):
//   - origin (http://127.0.0.1:<port>)   → http://__server__
//   - pnpm store dir hashes (per-install) → .pnpm/__DIR__/node_modules/
//   - Astro scoped-CSS ids (:global(.x-abc123), --container-cid) — regenerated
//     per build from an unstable set order in emdash's dev plugin
//   - absolute repo path inside data-vite-dev-id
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
    .replace(/\/Users\/[A-Za-z0-9_.-]+\/[^\s"']*?held-in-humanity-emdash\//g, "__REPO__/");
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
      const html = normalize(await res.text(), BASE);
      const file = path.join(DIR, key + ".html");
      if (MODE === "save") {
        mkdirSync(DIR, { recursive: true });
        writeFileSync(file, html);
        htmlOk = true;
      } else {
        let saved = null;
        try { saved = normalize(readFileSync(file, "utf8"), BASE); } catch {}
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
