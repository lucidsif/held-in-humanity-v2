#!/usr/bin/env node
// scripts/release/smoke.mjs — read-only live check of a deployed (or preview) copy.
// One pass/fail line per check; exits 1 on any failure.
// Usage: pnpm run smoke --url <base>   (default http://127.0.0.1:3000)
//
// The check functions are pure (status, headers, body) so they can be tested
// on fixture HTML; only the CLI part fetches. It never sends anything but a
// plain GET, never sends a query string, and never logs a visitor's text.
import { ROUTES } from "../lib/routes.mjs";

const EDITOR_MARKERS = ["data-emdash-ref", "data-copy-kind", "emdash-toolbar", "data-emdash-edit"];
const TITLE_MARKERS = ["Held in Humanity"];

// Routes with a non-200 expectation (drafts) appear in ROUTES with a status.
export const expectStatus = ({ status }, want) =>
	status === want ? [] : [`status ${status || "no response"}, want ${want}`];

export const missingTitle = (body, wanted) =>
	wanted.filter((m) => !body.includes(m)).map((m) => `missing title marker "${m}"`);

export const editorMarkup = (body) =>
	EDITOR_MARKERS.filter((m) => body.includes(m)).map((m) => `contains editor marker ${m}`);

// Indexing mode is owned by EmDash's `site:staging` setting (admin: Settings),
// not by the worker: the site is intentionally noindex until the owner flips
// it. Report the detected mode; never fail on either state.
export const indexingMode = (body) =>
	/<meta[^>]+name="robots"[^>]+noindex/i.test(body) ? "noindex (staging)" : "indexable";

const args = process.argv.slice(2);
const urlArg = args.includes("--url") ? args[args.indexOf("--url") + 1] : null;
const BASE = (urlArg || process.env.BASE || "http://127.0.0.1:3000").replace(/\/$/, "");

async function fetchRoute(path) {
	try {
		const res = await fetch(`${BASE}${path}`, { redirect: "manual", signal: AbortSignal.timeout(15000) });
		const body = await res.text();
		return { status: res.status, headers: res.headers, body };
	} catch (err) {
		return { status: 0, body: "", headers: { get: () => null }, error: err instanceof Error ? err.message : String(err) };
	}
}

const results = [];
let failures = 0;
let mode = null;

for (const entry of ROUTES) {
	const path = typeof entry === "string" ? entry : entry.path;
	const want = typeof entry === "object" && entry.status ? entry.status : 200;
	const got = await fetchRoute(path);
	const problems = [];
	problems.push(...expectStatus(got, want));
	if (want === 200) {
		problems.push(...missingTitle(got.body, TITLE_MARKERS));
		problems.push(...editorMarkup(got.body));
		if (mode === null && !got.error) mode = indexingMode(got.body);
	}
	if (problems.length) {
		failures++;
		results.push({ path, pass: false, problems });
	} else {
		results.push({ path, pass: true, problems: [] });
	}
}

for (const r of results) {
	if (r.pass) console.log(`PASS ${r.path}`);
	else console.log(`FAIL ${r.path} — ${r.problems.join("; ")}`);
}

if (failures) {
	console.error(`\n${failures}/${results.length} routes failed.`);
	process.exit(1);
}
console.log(`\nIndexing mode: ${mode ?? "(unknown)"} — flipped only via EmDash's site:staging setting, not code.`);
console.log(`All ${results.length} routes pass against ${BASE}.`);
