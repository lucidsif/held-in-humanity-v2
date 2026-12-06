#!/usr/bin/env node
/**
 * Rebuild the EmDash search (FTS) index on a live site.
 *
 * Why this exists: production content was imported directly into the remote
 * D1 via host-terminal SQL, which bypasses the application-layer FTS
 * maintenance — so the search index shipped empty. (It also self-heals: the
 * first GET /_emdash/api/search triggers ensureSearchHealthy(), which rebuilds
 * missing/empty indexes once per worker lifetime. This script is the explicit,
 * verifiable path instead of waiting for a search request.)
 *
 * Usage:
 *   EMDASH_TOKEN=<admin token> node scripts/release/reindex-search.mjs [--url <base>]
 *
 *   --url <base>       site base URL (default: the workers.dev site)
 *
 * The token needs the `search:manage` permission (the admin login token has
 * it). Collections without searchable fields (copy_home, contact_messages,
 * site_theme, visual_pages) are reported as skipped, not errors.
 */

const DEFAULT_LIVE_URL = "https://held-in-humanity.c4at.workers.dev";
// Collections with searchable fields in seed/seed.json (title, content).
// Others are still attempted so newly-added searchable collections get picked up.
const COLLECTIONS = ["posts", "pages", "visual_pages"];

function arg(flag) {
  const i = process.argv.indexOf(flag);
  return i > -1 ? process.argv[i + 1] : undefined;
}

const base = (arg("--url") ?? DEFAULT_LIVE_URL).replace(/\/$/, "");
const token = process.env.EMDASH_TOKEN;
if (!token) {
  console.error("EMDASH_TOKEN is required (admin token with search:manage).");
  console.error("Get one from the admin UI: profile → API tokens, or `npx emdash login --url <site>`.");
  process.exit(1);
}

async function api(path, init = {}) {
  const res = await fetch(`${base}/_emdash/api/${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  let body;
  try {
    body = await res.json();
  } catch {
    body = { error: { code: "PARSE", message: `non-JSON response (HTTP ${res.status})` } };
  }
  return { status: res.status, body };
}

function unwrapped(body) {
  return body?.data ?? body;
}

let failed = false;

// 1. Stats before.
const before = await api("search/stats");
if (before.status === 200) {
  console.log("Index stats BEFORE:", JSON.stringify(unwrapped(before.body)));
} else {
  console.warn(`stats GET failed (HTTP ${before.status}): ${JSON.stringify(before.body)}`);
}

// 2. Rebuild each collection.
for (const collection of COLLECTIONS) {
  const { status, body } = await api("search/rebuild", {
    method: "POST",
    body: JSON.stringify({ collection }),
  });
  const data = unwrapped(body);
  if (status === 200) {
    console.log(`rebuild ${collection}: indexed ${data?.indexed ?? "?"} rows`);
  } else if (data?.code === "NO_SEARCHABLE_FIELDS" || data?.code === "SEARCH_NOT_ENABLED") {
    console.log(`rebuild ${collection}: skipped (${data.code})`);
  } else {
    failed = true;
    console.error(`rebuild ${collection}: FAILED (HTTP ${status}) ${JSON.stringify(body)}`);
  }
}

// 3. Stats after — prove the index is populated.
const after = await api("search/stats");
if (after.status === 200) {
  console.log("Index stats AFTER: ", JSON.stringify(unwrapped(after.body)));
} else {
  failed = true;
  console.error(`stats GET failed (HTTP ${after.status}): ${JSON.stringify(after.body)}`);
}

if (failed) {
  console.error("\nreindex-search: FAILED — see the errors above.");
  process.exit(1);
}
console.log("\nreindex-search: done.");
