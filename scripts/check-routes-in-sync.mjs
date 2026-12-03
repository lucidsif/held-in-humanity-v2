#!/usr/bin/env node
// scripts/check-routes-in-sync.mjs — every database entry is covered by the
// shared route list (scripts/lib/routes.mjs), or is an intended redirect.
//
// Catches the two drift directions the harnesses can't see:
//   - a published page with no route entry (invisible to tests), and
//   - a published/draft slug in the route list that no longer exists.
//
// Pages are expected to be covered by:
//   published + not homepage-2 → a plain-string (200) entry… or an explicit
//     301/404 with a note (homepage-2 is the documented 301).
//   draft → a { path, status: 404 } entry.
//
// Usage: node scripts/check-routes-in-sync.mjs [--db data.db]

import { execFileSync } from "node:child_process";
import { ROUTES } from "./lib/routes.mjs";

const dbIdx = process.argv.indexOf("--db");
const DB = (dbIdx === -1 ? "data.db" : process.argv[dbIdx + 1]);
const sql = (q) =>
  execFileSync("sqlite3", [DB, q], { encoding: "utf8" }).trim().split("\n").filter(Boolean);

const pages = sql("SELECT slug, status FROM ec_pages").map((line) => {
  const [slug, status] = line.split("|");
  return { slug, status };
});
const entries = ROUTES.map((r) => (typeof r === "string" ? { path: r, status: 200 } : r));
const byPath = new Map(entries.map((e) => [e.path, e]));
const KNOWN_NEGATIVE_PATHS = new Set([
  "/posts/does-not-exist",
  "/category/does-not-exist",
  "/tag/uncategorized",
  "/visual/does-not-exist",
  "/404",
]); // deliberately-negative routes — not backed by any database row.

let failures = 0;

// (a) published/draft pages → route coverage
for (const { slug, status } of pages) {
  const path = `/${slug}`;
  const entry = byPath.get(path);
  if (status === "published") {
    if (!entry) {
      console.log(`FAIL  ${path} — published page has no route entry`);
      failures++;
    } else if (entry.status !== 200 && slug !== "homepage-2") {
      console.log(`FAIL  ${path} — published page wired to status ${entry.status} (expected 200)`);
      failures++;
    } else if (slug === "homepage-2" && !(entry && entry.status === 301)) {
      console.log(`FAIL  /homepage-2 — homepage entry must 301 to /`);
      failures++;
    }
  } else {
    if (!entry || entry.status !== 404) {
      console.log(`FAIL  ${path} — draft page has no 404 route entry`);
      failures++;
    }
  }
}

// (b) route entries → backing database rows
for (const entry of entries) {
  const path = typeof entry === "string" ? entry : entry.path;
  const status = typeof entry === "string" ? 200 : entry.status;
  if (path === "/" || path === "/posts" || path === "/category/uncategorized" || path.startsWith("/visual/")) continue; // static/index/preview routes — visual previews carry their rows in the visual_pages collection (miniflare/D1), not ec_pages
  if (path === "/homepage-2") continue; // documented 301 homepage redirect — checked in direction (a)
  if (KNOWN_NEGATIVE_PATHS.has(path)) continue;
  const slug = path.replace(/^\//, "");
  const row = pages.find((p) => p.slug === slug);
  if (!row) {
    console.log(`FAIL  ${path} — no database row for this slug`);
    failures++;
  } else if (status !== 200 && row.status !== "draft") {
    console.log(`FAIL  ${path} — route expects ${status} but the page is ${row.status}`);
    failures++;
  } else if (status === 200 && row.status !== "published") {
    console.log(`FAIL  ${path} — route expects 200 but the page is ${row.status}`);
    failures++;
  }
}

console.log(failures ? `\n${failures} route(s) drifted from the database` : "\nall routes in sync with the database");
process.exit(failures ? 1 : 0);
