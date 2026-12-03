#!/usr/bin/env node
// scripts/check-images.mjs — every <img> on every 200 route must resolve.
//
// The page screenshots can hide broken/missing images (lazy-loaded images
// never enter the viewport in a full-page capture). This check fetches each
// page, extracts <img src> and <source src> (webp + fallback images), and
// requires every one to answer 200 with an image content-type.
//
// Usage: node scripts/check-images.mjs [BASE_URL]

import { ROUTES } from "./lib/routes.mjs";

const BASE = (process.argv[2] || process.env.BASE || "http://127.0.0.1:3000").replace(/\/$/, "");

const seen = new Map(); // url → status (cached per check run)
let failures = 0;
let images = 0;

async function checkImage(src, fromRoute) {
  const url = src.startsWith("http") ? src : BASE + (src.startsWith("/") ? src : "/" + src);
  if (seen.has(url)) return;
  let res;
  try {
    res = await fetch(url, { method: "GET", redirect: "follow" });
  } catch (e) {
    console.log(`FAIL  ${fromRoute} — ${src} — fetch error: ${e.message}`);
    seen.set(url, null);
    failures++;
    return;
  }
  const ct = res.headers.get("content-type") || "";
  const ok = res.status === 200 && ct.startsWith("image/");
  seen.set(url, res.status);
  if (!ok) {
    console.log(`FAIL  ${fromRoute} — ${src} — ${res.status} (${ct || "no content-type"})`);
    failures++;
  }
}

for (const route of ROUTES) {
  const p = typeof route === "string" ? route : route.path;
  const status = typeof route === "string" ? 200 : route.status;
  if (status !== 200) continue;
  const res = await fetch(BASE + p, { redirect: "follow" });
  if (res.status !== 200) {
    console.log(`FAIL  ${p} — page returned ${res.status}`);
    failures++;
    continue;
  }
  const html = await res.text();
  const srcs = new Set();
  for (const m of html.matchAll(/<img\b[^>]*?\bsrc="([^"]+)"/g)) srcs.add(m[1]);
  for (const m of html.matchAll(/<source\b[^>]*?\bsrcset="([^"]+)"/g)) {
    for (const piece of m[1].split(",")) {
      const url = piece.trim().split(/\s+/)[0];
      if (url) srcs.add(url);
    }
  }
  for (const src of srcs) {
    images++;
    await checkImage(src, p);
  }
  console.log(`ok    ${p} — ${srcs.size} image(s)`);
}

console.log(`\n${images} <img> references checked, ${failures} failure(s)`);
process.exit(failures ? 1 : 0);
