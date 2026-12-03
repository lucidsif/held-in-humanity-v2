#!/usr/bin/env node
// scripts/links.mjs — internal link + CTA regression harness.
//
// The HTML snapshot baselines prove structure, not navigation: a CTA can
// point at a route that 404s and the snapshot still passes if the baseline
// is re-saved over it (2026-11-13: the home hero CTA pointed at /about, a
// route that never existed — every click was a dead end). This harness
// instead follows every internal href on every route and requires it to
// resolve, plus asserts CTA anchors behave like links at all:
//
//   - every internal href (nav, footer, cards, CTAs, content) resolves
//     to a 200 after redirects — 404s (e.g. the old /about) fail loudly
//     with the anchor text and the page that links it;
//   - no `javascript:` or empty-href links anywhere;
//   - every button-styled anchor (a.btn) has a real href (not "#" / empty)
//     and a non-empty accessible name (text or aria-label) — a CTA must
//     go somewhere and be announced by name;
//   - the home hero CTA specifically: "About Held in Humanity" must link
//     to /about-and-approach (owner-verified destination).
//
// External http(s), mailto: and tel: links are allowed and counted, not
// followed (network flakiness is not a content regression).
//
// Usage: node scripts/links.mjs [BASE_URL]
//        (BASE_URL defaults to $BASE or http://127.0.0.1:3000)

import { ROUTES } from "./lib/routes.mjs";

const BASE = (process.argv[2] || process.env.BASE || "http://127.0.0.1:3000").replace(/\/$/, "");

let failures = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${name} — ${
      ok ? "ok" : `actual ${JSON.stringify(actual)} ≠ expected ${JSON.stringify(expected)}`
    }`
  );
}
function fail(name, detail) {
  failures++;
  console.log(`FAIL  ${name} — ${detail}`);
}
function log(name, detail) {
  console.log(`ok    ${name} — ${detail}`);
}

function decode(s) {
  return s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
}

function anchorText(html, i) {
  // i points at href= inside the <a>; find the matching closing tag and
  // strip tags — anchors here contain no nested anchors.
  const close = html.indexOf("</a>", i);
  if (close === -1) return "";
  const inner = html.slice(html.indexOf(">", i) + 1, close);
  return decode(inner.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim().slice(0, 60);
}

function ariaLabel(html, i) {
  const close = html.indexOf(">", i);
  const attrs = html.slice(html.lastIndexOf("<a", i), close === -1 ? i + 200 : close);
  const m = attrs.match(/aria-label="([^"]*)"/);
  return m ? m[1] : null;
}

// --- collect ---
const internal = new Map(); // path -> Set("page: text")
let external = 0, mailTel = 0, fragOnly = 0;
const jsOrEmpty = [];
const btnIssues = [];

for (const route of ROUTES) {
  const p = typeof route === "string" ? route : route.path;
  const want = typeof route === "string" ? 200 : route.status;
  const wantLocation = typeof route === "string" ? null : (route.location ?? null);
  // Redirect routes are fetched manually so the 301 (and Location) is what we
  // see — a followed redirect would mask the assertion.
  const res = await fetch(BASE + p, { redirect: want === 200 ? "follow" : "manual" });
  if (res.status !== want) {
    fail(`route ${p}`, `status ${res.status}, want ${want} (link check skipped)`);
    continue;
  }
  if (wantLocation !== null) {
    const loc = res.headers.get("location");
    if (!loc || new URL(loc, BASE).pathname !== new URL(wantLocation, BASE).pathname) {
      fail(`route ${p}`, `location ${loc || "(none)"}, want ${wantLocation}`);
      continue;
    }
  }
  if (want !== 200) continue; // draft-404/redirect routes have no content to check
  const html = await res.text();

  // Every <a ... href="..."> in the served HTML.
  for (const m of html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/g)) {
    const href = decode(m[1]);
    const text = anchorText(html, m.index);
    const label = ariaLabel(html, m.index);
    const name = text || label;
    if (href.startsWith("http://") || href.startsWith("https://")) {
      external++;
    } else if (href.startsWith("mailto:") || href.startsWith("tel:")) {
      mailTel++;
    } else if (href.startsWith("javascript:")) {
      jsOrEmpty.push(`${p}: "${text}" href=javascript:…`);
    } else if (!href || href === "#" || href.startsWith("#")) {
      fragOnly++;
      if (fragOnly <= 3) log(`in-page/empty href (${p})`, `"${text}" href="${href}"`);
    } else if (href.startsWith("/")) {
      const path = href.split("#")[0].split("?")[0];
      if (!internal.has(path)) internal.set(path, new Set());
      internal.get(path).add(`${p}: “${text || label || "(no name)"}”`);
    } else {
      jsOrEmpty.push(`${p}: unrecognised href "${href}" (“${text}”)`);
    }
  }

  // CTA anchors specifically: a.btn must be a real, named link.
  for (const m of html.matchAll(/<a\b[^>]*class="[^"]*\bbtn\b[^"]*"[^>]*>/g)) {
    const open = m[0];
    const hm = open.match(/href="([^"]*)"/);
    const href = hm ? decode(hm[1]) : null;
    const text = anchorText(html, m.index);
    const label = ariaLabel(html, m.index);
    const problems = [];
    if (!href || href === "#" || href.startsWith("#")) problems.push("href missing or in-page-only");
    else if (href.startsWith("javascript:")) problems.push("javascript: href");
    if (!text && !label) problems.push("no accessible name");
    if (problems.length) btnIssues.push(`${p}: CTA “${text || label || "(unnamed)"}” — ${problems.join("; ")}`);
  }
}

log("external links (allowed, not followed)", external);
log("mailto:/tel: links (allowed)", mailTel);
log("in-page fragment/empty hrefs", fragOnly);
check("no javascript: or malformed hrefs", jsOrEmpty.length, 0);
for (const d of jsOrEmpty) fail("malformed href", d);
check("every CTA (a.btn) is a real, named link", btnIssues.length, 0);
for (const d of btnIssues) fail("CTA", d);

// --- resolve every internal target exactly once ---
const results = new Map();
for (const path of [...internal.keys()].sort()) {
  const res = await fetch(BASE + path, { redirect: "follow" });
  results.set(path, res.status);
}
let dead = 0;
for (const [path, status] of results) {
  if (status === 200) {
    log(`resolves ${path}`, `→ 200 (${internal.get(path).size} link site${internal.get(path).size > 1 ? "s" : ""})`);
  } else {
    dead++;
    fail(`resolves ${path}`, `→ ${status}; linked from: ${[...internal.get(path)].join("; ")}`);
  }
}
check("all internal links resolve", dead, 0);

// --- owner-verified CTA destination ---
const home = await (await fetch(BASE + "/", { redirect: "follow" })).text();
const hero = [...home.matchAll(/<a\b[^>]*class="[^"]*\b(?:btn--wire|puck-btn)\b[^"]*"[^>]*>/g)].map((m) => {
  const hm = m[0].match(/href="([^"]*)"/);
  return { text: anchorText(home, m.index), href: hm ? decode(hm[1]) : null };
});
const aboutCta = hero.find((b) => b.text === "About Held in Humanity");
check("home hero CTA “About Held in Humanity” exists", aboutCta !== undefined, true);
check("home hero CTA links to /about-and-approach", aboutCta ? aboutCta.href : null, "/about-and-approach");

console.log(failures === 0 ? "\nALL LINK CHECKS PASSED" : `\n${failures} LINK CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
