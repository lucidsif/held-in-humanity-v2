#!/usr/bin/env node
// scripts/test.mjs — the site's test entry point (`pnpm test`).
//
// Requires a running dev server (`pnpm dev`) — the harnesses are dev-mode by
// design (see scripts/snapshot.mjs for what that buys and costs).
//
//   pnpm test          run: snapshot check → nav behavior → axe (A/AA)
//   pnpm test:save     re-save the HTML baselines (review the git diff!)
//
// BASE env var overrides the server origin (default http://127.0.0.1:4321).

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://127.0.0.1:4321").replace(/\/$/, "");

async function reachable() {
  try {
    const res = await fetch(BASE + "/", { redirect: "follow" });
    return res.ok;
  } catch {
    return false;
  }
}

const steps = [
  ["HTML snapshots (structure/links/images/copy)", path.join(__dirname, "snapshot.mjs")],
  ["Internal links & CTAs resolve", path.join(__dirname, "links.mjs")],
  ["Nav keyboard/click behavior (WP hestia-child port)", path.join(__dirname, "nav-behavior.mjs")],
  ["axe-core WCAG 2 A/AA on every route", path.join(__dirname, "axe.mjs")],
];

let anyFail = false;
const results = [];

// Fail fast with a hint rather than three cryptic failures.
if (!(await reachable())) {
  console.error(`No dev server at ${BASE} — start it first: pnpm dev`);
  console.error(`(or point the tests elsewhere: BASE=http://127.0.0.1:4322 pnpm test)`);
  process.exit(2);
}

for (const [label, script] of steps) {
  console.log(`\n=== ${label} ===`);
  const r = spawnSync(process.execPath, [script, BASE], { stdio: "inherit" });
  const ok = r.status === 0;
  results.push({ label, ok });
  if (!ok) anyFail = true;
}

console.log("\n=== summary ===");
for (const { label, ok } of results) console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
process.exit(anyFail ? 1 : 0);
