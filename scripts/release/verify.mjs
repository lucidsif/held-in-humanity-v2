#!/usr/bin/env node
// scripts/release/verify.mjs — one-command read-only live release verification.
//
// Runs the two live read-only checks this project uses after every deploy
// (smoke + audit), prints the manual follow-ups (Lighthouse, owner pass) and
// exits non-zero on any failure. It NEVER deploys, writes, queries, or logs
// visitor data — every check is a plain GET.
//
// Usage:
//   node scripts/release/verify.mjs --url <base> [--lighthouse]
//
//   --url         the deployed site to verify (required)
//   --lighthouse  also print print-ready Lighthouse commands for the URL
//
// Exit code: 0 = all checks passed, 1 = a check failed, 2 = usage error.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const url = (() => {
	const i = args.indexOf("--url");
	return i !== -1 && args[i + 1] ? args[i + 1] : null;
})();
const PRINT_LH = args.includes("--lighthouse");
if (!url) {
	console.error("Usage: node scripts/release/verify.mjs --url <base> [--lighthouse]");
	process.exit(2);
}
const BASE = url.replace(/\/$/, "");
try {
	new URL(BASE);
} catch {
	console.error(`--url must be a valid http(s) URL, got: ${BASE}`);
	process.exit(2);
}
const ROOT = resolve(import.meta.dirname, "..", "..");

function run(label, script, argv) {
	console.log(`\n=== ${label} ===`);
	const r = spawnSync("node", [resolve(ROOT, script), ...argv], {
		cwd: ROOT,
		stdio: "inherit",
		env: process.env,
	});
	if (r.error) {
		console.error(`${label} failed to launch: ${r.error.message}`);
		return 1;
	}
	return r.status ?? 1;
}

console.log(`Verifying ${BASE} (read-only; no writes, no deploys).`);
const smoke = run("Smoke — status / title / editor markers / indexing mode", "scripts/release/smoke.mjs", ["--url", BASE]);
const audit = run("Audit — SEO + performance (meta, canonical, og, JSON-LD, perf hints)", "scripts/release/audit-seo-perf.mjs", ["--url", BASE]);

if (PRINT_LH) {
	console.log(`\nLighthouse (run where headless Chrome is allowed, e.g. the host terminal):`);
	console.log(`  /usr/local/bin/lighthouse-safe ${BASE} --preset mobile --summary-only`);
	console.log(`  /usr/local/bin/lighthouse-safe ${BASE} --preset desktop --summary-only`);
	console.log(`Note: a cold first-visit score can read 99 while warm-cache runs read 100.`);
	console.log(`The warm number is the real signal; do not chase the cold one by busting the edge cache.`);
}

console.log(`\n=== Summary ===`);
if (smoke === 0 && audit === 0) {
	console.log("All live checks passed.");
	console.log("Next: (1) Lighthouse if available, (2) record the result in docs/CLOUDFLARE-MIGRATION.md,");
	console.log("      (3) re-run the offline checks (pnpm test:offline && pnpm build) and commit the docs update.");
	console.log("The deploy itself stays owner-only (wrangler login, R2/D1/KV, deploy).");
	process.exit(0);
}
const failed = [];
if (smoke !== 0) failed.push("smoke FAILED");
if (audit !== 0) failed.push("audit FAILED");
console.error(failed.join("; "));
console.error("Fix the failed checks; if the fix is code, the re-deploy is owner-run, then re-verify.");
process.exit(1);
