#!/usr/bin/env node
// scripts/release/perf-gate.mjs — deterministic perf gate for the live site.
//
// The playbook's Lighthouse step used to be "run the command, look at the
// number" — which left 100 to chance. This gate makes it a checked contract:
//
//   node scripts/release/perf-gate.mjs --url <live> [--runs 2] [--preset both]
//
// It runs /usr/local/bin/lighthouse-safe N times per viewport and re-runs any
// viewport that reads below its required values (up to maxRuns total), parsing
// the summary JSON. The contract is the BEST valid run per viewport: a cold
// 99 that a warm re-run answers with 100 is chance, not a regression (owner,
// 2026-12-07); a run that never reaches the contract in maxRuns tries fails
// the gate. Scores must meet their required value in BOTH viewports —
// performance, accessibility and best-practices must be 100; SEO depends on
// the live indexing mode: 100 when
// the site is indexable, 69 when it is noindex (staging mode — EmDash's
// site:staging setting; the crawlability audit cannot pass on a noindex page,
// and the deterministic noindex reading observed on this site is 69,
// 2026-12-07). The mode is read from the live page before the runs; if it
// cannot be read, the gate fails closed and requires SEO 100. Override with
// --seo-required <n>. A four-score pass in one viewport is not a pass; the
// contract covers both. The healthy envelope is advisory: metrics are printed
// and flagged when outside the envelope, but never fail the gate.
//
//   --max-runs <n>  attempts per viewport before a viewport is failed (default
//                  3). Re-runs exist because Lighthouse readings fluctuate:
//                  one viewport below contract is retried, and the best valid
//                  run stands. A persistently sub-100 viewport still fails.
//
// It never deploys, writes, or logs visitor data. Exit codes:
//   0 = pass (all 4 scores at their required values in both viewports)
//   1 = fail (any score below its required value, or the wrapper refused)
//   2 = usage error
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
	const i = args.indexOf(name);
	return i !== -1 && args[i + 1] ? args[i + 1] : fallback;
};
const url = flag("--url", null);
const runs = Math.max(1, Number.parseInt(flag("--runs", "2"), 10) || 2);
const maxRuns = Math.max(runs, Number.parseInt(flag("--max-runs", "3"), 10) || 3);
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

// Read the live robots policy — same detection as smoke.mjs's indexingMode
// (duplicated here rather than imported: smoke.mjs is a script, not a module).
// Fail-closed: an unreadable mode gates SEO at 100, never at the lenient value.
async function detectIndexingMode(base) {
	try {
		const res = await fetch(`${base}/`, { redirect: "follow", signal: AbortSignal.timeout(20000) });
		const body = await res.text();
		return /<meta[^>]+name="robots"[^>]+noindex/i.test(body) ? "noindex" : "indexable";
	} catch (err) {
		console.log(`could not read indexing mode from ${base}/: ${err.message} — gating SEO at 100 (fail closed)`);
		return "indexable";
	}
}

const mode = await detectIndexingMode(BASE);
const seoRequiredFlag = flag("--seo-required", null);
const SEO_REQUIRED_WHEN_NOINDEX = 69;
let seoRequired;
if (seoRequiredFlag !== null) {
	seoRequired = Number.parseInt(seoRequiredFlag, 10);
	if (!Number.isFinite(seoRequired)) {
		console.error(`--seo-required must be a number, got: ${seoRequiredFlag}`);
		process.exit(2);
	}
	console.log(`SEO requirement: ${seoRequired} (--seo-required override)`);
} else {
	seoRequired = mode === "noindex" ? SEO_REQUIRED_WHEN_NOINDEX : 100;
	console.log(
		`Indexing mode: ${mode} — SEO requirement: ${seoRequired}` +
			(mode === "noindex" ? " (noindex/staging: the crawlability audit cannot pass by design)" : "")
	);
}

const failures = [];
const results = [];

for (const presetLabel of presets) {
	let i = 0;
	while (i < maxRuns) {
		i += 1;
		console.log(`\n=== Run ${i}/${maxRuns} (${presetLabel}): ${BASE} ===`);
		const r = spawnSync(LIGHTHOUSE, [BASE, "--preset", presetLabel, "--summary-only"], {
			cwd: process.cwd(),
			encoding: "utf8",
			timeout: 5 * 60 * 1000,
		});

		if (r.error || r.status !== 0) {
			const detail = (r.stdout || "").trim() || (r.stderr || "").trim() || (r.error?.message ?? "unknown");
			console.log(`wrapper refused/failed (run ${i}/${presetLabel}): ${detail}`);
			if (i >= maxRuns) failures.push(`lighthouse-safe run ${i}/${presetLabel} refused or failed: ${detail}`);
			results.push(null);
			continue;
		}

		let report;
		try {
			report = JSON.parse(r.stdout);
		} catch {
			console.log(`could not parse wrapper output (run ${i}/${presetLabel})`);
			if (i >= maxRuns) failures.push(`lighthouse-safe run ${i}/${presetLabel} returned unparseable output`);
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

		const scoreGaps = [];
		for (const key of SCORE_KEYS) {
			const required = key === "seo" ? seoRequired : 100;
			if (s[key] !== required) {
				scoreGaps.push(`${key} ${s[key] ?? "?"} ≠ ${required} (required${key === "seo" && seoRequired !== 100 ? " — site is noindex/staging" : ""})`);
			}
		}
		if (scoreGaps.length > 0 && i < maxRuns) {
			// Below contract — a cold/chance reading. Retry this viewport;
			// only a run that never meets the contract within maxRuns fails.
			console.log(`  below contract (${scoreGaps.join("; ")}) — re-running this viewport (${i + 1}/${maxRuns})`);
			continue;
		}
		for (const gap of scoreGaps) {
			failures.push(`run ${i}/${presetLabel}: ${gap}`);
		}
		for (const key of ["fcp_ms", "lcp_ms", "tbt_ms", "cls", "si_ms"]) {
			const v = m[key];
			if (typeof v === "number" && v > ENVELOPE[key]) {
				console.log(`  (advisory) run ${i}/${presetLabel}: metric ${key}=${v} is outside the healthy envelope (${ENVELOPE[key]}) — not gated`);
			}
		}
		break;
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
console.log(
	`PASS — 4-score contract met in both viewports (up to ${maxRuns} attempt(s) per viewport; best valid run stands) ` +
		`(performance/accessibility/best-practices 100, seo ${seoRequired}${mode === "noindex" ? " — noindex/staging" : ""}; metrics advisory only — see above).`
);
console.log("Re-run after each deploy; the live score is the real signal — do not bust the edge cache to chase a cold 99.");
process.exit(0);
