#!/usr/bin/env node
// scripts/release/release.mjs — the single release entry point.
//
// Runs the whole RELEASE-PLAYBOOK sequence in order, stopping only at the
// one step that is owner-only by policy (the deploy — wrangler auth, D1/R2,
// DNS are the owner's surface). Everything else is automated:
//
//   PRE    test:offline → typecheck → docs:check → build
//          → serve the production build → full test suite against it
//   HANDOFF  owner runs `pnpm run deploy` in their own terminal; this
//          script pauses and waits for confirmation
//   POST   verify.mjs (smoke + audit) → perf gate (4x100 both viewports)
//          → prints the close-the-loop checklist (docs recording, commit)
//
// Usage:
//   node scripts/release/release.mjs                     interactive full sequence
//   node scripts/release/release.mjs --pre               preflight only
//   node scripts/release/release.mjs --post              live verification only
//
// Options:
//   --url <base>        live URL to verify (default: the workers.dev site)
//   --base <url>        use an already-running preview server instead of
//                       starting one (assistant path: start it via devserver)
//   --skip-preview      skip the preview + BASE test step
//   --no-perf-gate      skip the lighthouse perf gate
//
// Exit codes: 0 = everything that ran passed, 1 = a step failed, 2 = usage.
import { spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..", "..");
const DEFAULT_LIVE_URL = "https://held-in-humanity.c4at.workers.dev";

const argv = process.argv.slice(2);
function flag(name) {
	return argv.includes(name);
}
function value(name) {
	const i = argv.indexOf(name);
	return i !== -1 && argv[i + 1] ? argv[i + 1] : null;
}

const mode = flag("--post") ? "post" : flag("--pre") ? "pre" : "full";
const liveUrl = (value("--url") ?? DEFAULT_LIVE_URL).replace(/\/$/, "");
const externalBase = value("--base");
const skipPreview = flag("--skip-preview");
const noPerfGate = flag("--no-perf-gate");
const interactive = mode === "full" && process.stdin.isTTY;

// ---------- plumbing ----------
const steps = [];
function step(label, fn) {
	steps.push({ label, fn });
}
function header(text) {
	console.log(`\n\x1b[1m── ${text} ${"─".repeat(Math.max(0, 60 - text.length))}\x1b[0m`);
}
function fail(label, err) {
	console.error(`\n\x1b[31mRELEASE STOPPED: ${label} failed.\x1b[0m`);
	console.error(err && err.message ? err.message : String(err));
	console.error("Fix the cause and re-run from the same point. Do not ship red checks.");
	process.exit(1);
}
function run(cmd, args, opts = {}) {
	console.log(`\n$ ${cmd} ${args.join(" ")}`);
	const r = spawnSync(cmd, args, {
		cwd: ROOT,
		stdio: "inherit",
		env: process.env,
		shell: false,
		...opts,
	});
	if (r.error) throw new Error(`${cmd} failed to launch: ${r.error.message}`);
	if (r.status !== 0) throw new Error(`${cmd} exited ${r.status}`);
}
function ask(question) {
	const rl = createInterface({ input: process.stdin, output: process.stdout });
	return new Promise((res) => rl.question(question, (a) => {
		rl.close();
		res(a.trim());
	}));
}
async function freePort() {
	return new Promise((res, rej) => {
		const srv = createServer();
		srv.once("error", rej);
		srv.listen(0, "127.0.0.1", () => {
			const { port } = srv.address();
			srv.close(() => res(port));
		});
	});
}
async function waitForServer(url, timeoutMs = 30000) {
	const t0 = Date.now();
	while (Date.now() - t0 < timeoutMs) {
		try {
			const r = await fetch(url);
			if (r.status < 500) return true;
		} catch {}
		await sleep(500);
	}
	return false;
}

// ---------- PRE ----------
let previewChild = null;
function cleanupPreview() {
	if (previewChild && previewChild.exitCode === null) {
		previewChild.kill("SIGTERM");
		previewChild = null;
	}
}
process.on("exit", cleanupPreview);
process.on("SIGINT", () => {
	cleanupPreview();
	process.exit(130);
});

async function preflight() {
	header("PRE 1/5 — offline tests");
	run("pnpm", ["test:offline"]);

	header("PRE 2/5 — typecheck");
	run("pnpm", ["typecheck"]);

	header("PRE 3/5 — docs guard");
	run("pnpm", ["docs:check"]);

	header("PRE 4/5 — production build");
	run("pnpm", ["build"]);

	if (skipPreview) {
		header("PRE 5/5 — preview suite: SKIPPED (--skip-preview)");
		return;
	}

	header("PRE 5/5 — full test suite against the production build");
	let base = externalBase;
	if (base) {
		console.log(`Using already-running preview server: ${base}`);
	} else {
		const port = await freePort();
		base = `http://127.0.0.1:${port}`;
		console.log(`Starting astro preview on ${base} ...`);
		previewChild = spawn("npx", ["astro", "preview", "--port", String(port), "--host", "127.0.0.1"], {
			cwd: ROOT,
			stdio: ["ignore", "pipe", "inherit"],
		});
		if (!(await waitForServer(base))) {
			cleanupPreview();
			throw new Error(`preview server never came up on ${base}`);
		}
	}
	try {
		run("pnpm", ["test"], { env: { ...process.env, BASE: base } });
	} finally {
		if (!externalBase) cleanupPreview();
	}
}

// ---------- POST ----------
async function postDeploy() {
	header(`POST 1/2 — live verification (smoke + audit) of ${liveUrl}`);
	run("node", [resolve(ROOT, "scripts/release/verify.mjs"), "--url", liveUrl]);

	if (noPerfGate) {
		header("POST 2/2 — perf gate: SKIPPED (--no-perf-gate)");
	} else {
		header(`POST 2/2 — perf gate (lighthouse 4x100, both viewports) on ${liveUrl}`);
		run("pnpm", ["run", "perf:gate", "--", "--url", liveUrl]);
	}

	header("Close the loop (manual — assistant or owner)");
	console.log(`1. Record the live version + result in docs/CLOUDFLARE-MIGRATION.md`);
	console.log(`   and update the production-state section in docs/SITE-ARCHITECTURE.md.`);
	console.log(`2. The deploy overwrote dist/ — re-run pnpm build if you need local preview.`);
	console.log(`3. Commit the docs update with an explicit pathspec.`);
	console.log(`Reminder: apex deploy (heldinhumanity.com) stays owner-deferred.`);
}

// ---------- main ----------
(async () => {
	console.log(`held-in-humanity release sequence (mode: ${mode}${interactive ? ", interactive" : ""})`);
	try {
		if (mode !== "post") await preflight();
		if (mode === "pre") {
			header("Pre-flight passed — deploy is owner-only");
			console.log("Next (owner, in their own terminal):");
			console.log("  pnpm run deploy");
			console.log("Then verify with:");
			console.log(`  node scripts/release/release.mjs --post --url ${liveUrl}`);
			process.exit(0);
		}
		if (interactive) {
			header("HANDOFF — owner deploy");
			console.log("In YOUR terminal (not this one), run:");
			console.log(`\n    cd ${ROOT} && pnpm run deploy\n`);
			console.log("This script never deploys: wrangler auth, D1/R2 and DNS are owner surface.");
			const ok = await ask("Press Enter once the deploy has finished ...");
			if (ok.toLowerCase() === "q") {
				console.log("Aborted before live verification.");
				process.exit(0);
			}
		}
		await postDeploy();
		header("RELEASE COMPLETE");
		process.exit(0);
	} catch (err) {
		fail(mode === "post" ? "live verification" : "pre-flight", err);
	}
})();