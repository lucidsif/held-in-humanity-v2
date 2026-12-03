#!/usr/bin/env node
// scripts/probe-routes.mjs — probe every route in the shared list against a
// running server. Reusable mechanism for "what does the site actually serve?"
// — prints status + Location + <title> per route and exits 1 when any route
// does not match its expected status/redirect.
//
// Usage: node scripts/probe-routes.mjs [BASE_URL]
//   BASE_URL defaults to $BASE or http://127.0.0.1:3000.
//
// The route list lives in scripts/lib/routes.mjs — this probe reads it so the
// harnesses and the probe can never drift apart.

import { ROUTES } from "./lib/routes.mjs";

const BASE = (process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : process.env.BASE || "http://127.0.0.1:3000").replace(/\/$/, "");

let failures = 0;
for (const r of ROUTES) {
  const p = typeof r === "string" ? r : r.path;
  const want = typeof r === "string" ? 200 : (r.status ?? 200);
  const wantLoc = typeof r === "string" ? null : r.location ?? null;
  let res;
  try {
    res = await fetch(BASE + p, { redirect: "manual" });
  } catch (e) {
    console.log(` ERR  ${p} — ${e.message}`);
    failures++;
    continue;
  }
  const loc = res.headers.get("location");
  const locPath = loc ? new URL(loc, BASE).pathname : null;
  const title = (typeof want === "number" && res.status === 200 ? await res.text().catch(() => "") : "").match(/<title>([^<]*)<\/title>/)?.[1] ?? "";
  let ok = res.status === want;
  if (wantLoc !== null) ok = ok && locPath === new URL(wantLoc, BASE).pathname;
  if (!ok) failures++;
  const mark = ok ? " OK" : "FAIL";
  console.log(`${mark}  ${p} → ${res.status}${locPath ? ` → ${locPath}` : ""}${title ? `  <${title}>` : ""}`);
}
console.log(failures ? `\n${failures} route(s) failed` : "\nALL ROUTES MATCH");
process.exit(failures ? 1 : 0);
