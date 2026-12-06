#!/usr/bin/env node
// scripts/release/perf-gate.mjs — deterministic perf gate for the live site.
//
// The playbook's Lighthouse step used to be "run the command, look at the
// number" — which left 100 to chance. This gate makes it a checked contract:
//
//   node scripts/release/perf-gate.mjs --url <live> [--runs 2] [--preset both]
//
// It runs /usr/local/bin/lighthouse-safe N times per viewport (warm re-run for
// determinism), parses the summary JSON, and exits 1 unless every score is 100
// in BOTH viewports — performance, accessibility, best-practices and SEO. A
// four-score pass in one viewport is not a pass; the contract is 4x100 in
// both. The healthy envelope is advisory: metrics are printed and flagged
// when outside the envelope, but never fail the gate.
//
// It never deploys, writes, or logs visitor data. Exit codes:
//   0 = pass (all 4 scores 100 in both viewports)
//   1 = fail (any score below 100 or the wrapper refused the target)
//   2 = usage error
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
	const i = args.indexOf(name);
	return i !== -1 && args[i + 1] ? args[i + 1] : fallback;
};
const url = flag("--url", null);
const runs = Math.max(1, Number.parseInt(flag("--runs", "2"), 10) || 2);
// --preset mobile|desktop|both (default both). The 4x100 contract is
// measured across both viewports — the gate fails if either side regresses.
const preset = flag("--preset", "both");

if (!url) {
	console.error("Usage: node scripts/release/perf-gate.mjs --url <base> [--runs 2] [--preset mobile|desktop|both]");
	process.exit(2);
}
const BASE = url.replace(/\/$/, "");
try {
	const u = new URL(BASE);
	if (!/^https?:$/.test(u.protocol)) throw new Error("protocol");
} catch {
	console.error(`--url must be a valid http(s) URL, got: ${BASE}`);
	process.exit(2);
}
if (!/^(mobile|desktop|both)$/.test(preset)) {
	console.error(`--preset must be 'mobile', 'desktop', or 'both', got: ${preset}`);
	process.exit(2);
}
const presets = preset === "both" ? ["mobile", "desktop"] : [preset];

const LIGHTHOUSE = process.env.LIGHTHOUSE_SAFE ?? "/usr/local/bin/lighthouse-safe";

// Healthy envelope (measured on this site, 2026-12-05 — see
// docs/wp-vs-emdash.html). ADVISORY ONLY (owner decision 2026-12-06): scores
// are the contract; metrics are flagged when outside the envelope but never
// fail the gate — cold/first-touch runs otherwise fail on knife-edge metric
// readings while the four scores stay 100.
const ENVELOPE = {
	fcp_ms: 1200,
	lcp_ms: 1600,
	tbt_ms: 50,
	cls: 0.02,
	si_ms: 2500,
	ttfb_ms: 2000, // diagnostic — reported, not gated
};

const SCORE_KEYS = ["performance", "accessibility", "best-practices", "seo"];

const failures = [];
const results = [];

for (const presetLabel of presets) {
	for (let i = 1; i <= runs; i += 1) {
		console.log(`\n=== Run ${i}/${runs} (${presetLabel}): ${BASE} ===`);
		const r = spawnSync(LIGHTHOUSE, [BASE, "--preset", presetLabel, "--summary-only"], {
			cwd: process.cwd(),
			encoding: "utf8",
			timeout: 5 * 60 * 1000,
		});

		if (r.error || r.status !== 0) {
			const detail = (r.stdout || "").trim() || (r.stderr || "").trim() || (r.error?.message ?? "unknown");
			console.log(`wrapper refused/failed (run ${i}/${presetLabel}): ${detail}`);
			failures.push(`lighthouse-safe run ${i}/${presetLabel} refused or failed: ${detail}`);
			results.push(null);
			continue;
		}

		let report;
		try {
			report = JSON.parse(r.stdout);
		} catch {
			console.log(`could not parse wrapper output (run ${i}/${presetLabel})`);
			failures.push(`lighthouse-safe run ${i}/${presetLabel} returned unparseable output`);
			results.push(null);
			continue;
		}
		results.push(report);

		const s = report.scores ?? {};
		const m = report.metrics ?? {};
		console.log(`performance=${s.performance ?? "?"} accessibility=${s.accessibility ?? "?"} best-practices=${s["best-practices"] ?? "?"} seo=${s.seo ?? "?"}`);
		console.log(`fcp=${m.fcp_ms ?? "?"} ms  lcp=${m.lcp_ms ?? "?"} ms  tbt=${m.tbt_ms ?? "?"} ms  cls=${m.cls ?? "?"}  si=${m.si_ms ?? "?"} ms  ttfb=${m.ttfb_ms ?? "?"} ms`);
		const issues = (report.top_issues ?? []).map((t) => `${t.id}(${t.displayValue ?? "no value"})`).join(", ");
		if (issues) console.log(`insight-level findings (not score-affecting): ${issues}`);

		for (const key of SCORE_KEYS) {
			if (s[key] !== 100) {
				failures.push(`run ${i}/${presetLabel}: ${key} ${s[key] ?? "?"} < 100 (required)`);
			}
		}
		for (const key of ["fcp_ms", "lcp_ms", "tbt_ms", "cls", "si_ms"]) {
			const v = m[key];
			if (typeof v === "number" && v > ENVELOPE[key]) {
				console.log(`  (advisory) run ${i}/${presetLabel}: metric ${key}=${v} is outside the healthy envelope (${ENVELOPE[key]}) — not gated`);
			}
		}
	}
}

console.log("\n=== Summary ===");
if (failures.length > 0) {
	for (const f of failures) console.error(`FAIL: ${f}`);
	console.error(
		`\nDeterministic perf gate FAILED (${failures.length} finding(s)).\n` +
			`Do NOT ship on a cold/chance reading. If the wrapper refused the target, run the same command from the host terminal (host path documented in docs/RELEASE-PLAYBOOK.md).`
	);
	process.exit(1);
}
console.log(`PASS — ${runs}/${runs} run(s) per viewport, all 4 scores 100 in both viewports (metrics advisory only — see above).`);
console.log("Re-run after each deploy; the live score is the real signal — do not bust the edge cache to chase a cold 99.");
process.exit(0);
