#!/usr/bin/env node
// scripts/test.mjs — the site's test entry point (`pnpm test`).
//
// Requires a running dev server (`pnpm dev`) — the harnesses are dev-mode by
// design (see scripts/snapshot.mjs for what that buys and costs).
//
//   pnpm test          run: snapshot check → nav behavior → axe (A/AA)
//   pnpm test:save     re-save the HTML baselines (review the git diff!)
//
// BASE env var overrides the server origin. Default matches the pinned
// server.port in astro.config.mjs (3000); this project must never use 4321,
// which belongs to the other project. PORT is honored so a devserver-run
// block of this test keeps working when the server was started on a custom
// port, and the server (host+port) and the tests can't disagree silently.

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || "3000"; // must match server.port in astro.config.mjs
const BASE = (process.env.BASE || `http://127.0.0.1:${PORT}`).replace(/\/$/, "");

async function reachable() {
  try {
    const res = await fetch(BASE + "/", { redirect: "follow" });
    return res.ok;
  } catch {
    return false;
  }
}

// Each step knows its own argv convention; BASE is also exported via env
// so harnesses that read process.env.BASE (snapshot, nav-behavior) resolve
// it even when they do not take argv.
const steps = [
  ["Route list ↔ database sync", path.join(__dirname, "check-routes-in-sync.mjs"), []],
  ["HTML snapshots (structure/links/images/copy)", path.join(__dirname, "snapshot.mjs"), ["check", BASE]],
  ["Internal links & CTAs resolve", path.join(__dirname, "links.mjs"), [BASE]],
  ["All images resolve (img + picture sources)", path.join(__dirname, "check-images.mjs"), [BASE]],
  ["Nav keyboard/click behavior (WP hestia-child port)", path.join(__dirname, "nav-behavior.mjs"), []],
  ["axe-core WCAG 2 A/AA on every route", path.join(__dirname, "axe.mjs"), [BASE]],
];

let anyFail = false;
const results = [];

// The sync check is offline by design (no server) — run it before the
// server-reachable gate so drift can't hide behind a missing server.
{
  const [label, script, args] = steps.shift();
  console.log(`\n=== ${label} ===`);
  const r = spawnSync(process.execPath, [script, ...args], {
    stdio: "inherit",
    env: { ...process.env, BASE },
  });
  const ok = r.status === 0;
  results.push({ label, ok });
  if (!ok) anyFail = true;
}

// Fail fast with a hint rather than three cryptic failures.
if (!(await reachable())) {
  console.error(`No dev server at ${BASE} — start it first: pnpm dev`);
  console.error(`(or point the tests elsewhere: BASE=http://127.0.0.1:3000 pnpm test)`);
  process.exit(2);
}

for (const [label, script, args] of steps) {
  console.log(`\n=== ${label} ===`);
  const r = spawnSync(process.execPath, [script, ...args], {
    stdio: "inherit",
    env: { ...process.env, BASE },
  });
  const ok = r.status === 0;
  results.push({ label, ok });
  if (!ok) anyFail = true;
}

console.log("\n=== summary ===");
for (const { label, ok } of results) console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
process.exit(anyFail ? 1 : 0);
