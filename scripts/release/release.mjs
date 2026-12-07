#!/usr/bin/env node
// scripts/release/release.mjs — the single release entry point.
//
// Runs the whole RELEASE-PLAYBOOK sequence in one terminal:
//
//   PRE    test:offline → typecheck → docs:check → build
//          → serve the production build → full test suite against it
//   DEPLOY the owner-confirmed deploy (`pnpm run deploy`, wrangler with the
//          owner's credentials) — see policy below
//   POST   verify.mjs (smoke + audit) → perf gate (4x100 both viewports)
//          → prints the close-the-loop checklist (docs recording, commit)
//
// Deploy policy (owner-only): the deploy touches production, so the script
// deploys ONLY when the owner confirms it in an interactive terminal
// (stdin is a TTY and Enter is pressed), or when `--deploy` is passed
// explicitly. A non-interactive run — the assistant path — never deploys.
//
// Usage:
//   pnpm release                          full sequence, asks to deploy here
//   node scripts/release/release.mjs --pre    preflight only
//   node scripts/release/release.mjs --post   live verification only
//
// Options:
//   --url <base>        live URL to verify (default: the workers.dev site)
//   --base <url>        use an already-running preview server instead of
//                       starting one (assistant path: start it via devserver)
//   --skip-preview      skip the preview + BASE test step
//   --no-perf-gate      skip the lighthouse perf gate
//   --deploy            deploy without asking (explicit opt-in, non-interactive)
//   --no-deploy         skip the deploy and verify the current live site
//                       (old handoff behaviour)
//
// Exit codes: 0 = everything that ran passed, 1 = a step failed, 2 = usage.
import { spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { resolve } from "node:path";
import fs from "node:fs";

const ROOT = resolve(import.meta.dirname, "..", "..");
const DEFAULT_LIVE_URL = "https://held-in-humanity.c4at.workers.dev";

// ---------- run log ----------
// Every run is tee'd to .scratch/release-<stamp>.log (ANSI stripped) so the
// full transcript — especially the wrangler deploy output carrying the new
// version ID — survives terminal truncation, scrollback loss, and agent
// output caps. .scratch/ is gitignored.
const LOG_STAMP = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const LOG_PATH = resolve(ROOT, ".scratch", `release-${LOG_STAMP}.log`);
fs.mkdirSync(resolve(ROOT, ".scratch"), { recursive: true });
const logStream = fs.createWriteStream(LOG_PATH, { flags: "a" });
const stripAnsi = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, "");
// Tee this process's own output (console.log/header/fail) into the log.
for (const stream of [process.stdout, process.stderr]) {
	const orig = stream.write.bind(stream);
	stream.write = (chunk, ...rest) => {
		logStream.write(stripAnsi(typeof chunk === "string" ? chunk : chunk.toString()));
		return orig(chunk, ...rest);
	};
}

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
// Deploy decision: explicit --deploy wins; --no-deploy restores the old
// handoff (no deploy here); otherwise interactive runs ask, and
// non-interactive (assistant) runs never deploy.
const deployRequested = mode === "full" && (flag("--deploy") ? true : flag("--no-deploy") ? false : interactive);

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
	console.error(`Full run log: ${LOG_PATH}`);
	process.exit(1);
}
// Streaming run: child output is echoed live to the terminal AND appended to
// the run log (spawnSync+inherit would bypass the log — the wrangler deploy
// version ID lives exactly in that child output). Returns a promise.
function run(cmd, args, opts = {}) {
	console.log(`\n$ ${cmd} ${args.join(" ")}`);
	const env = opts.env ?? process.env;
	// Children now see a pipe, not a TTY; keep their colors when the owner
	// runs this interactively.
	const runEnv = process.stdin.isTTY ? { ...env, FORCE_COLOR: env.FORCE_COLOR ?? "1" } : env;
	return new Promise((res, rej) => {
		const child = spawn(cmd, args, {
			cwd: ROOT,
			shell: false,
			stdio: ["inherit", "pipe", "pipe"],
			...opts,
			env: runEnv,
		});
		const echo = (buf, stream) => {
			// stream.write is the log-tee from the setup above — don't also
			// write to logStream here or every line lands twice.
			stream.write(buf);
		};
		if (child.stdout) child.stdout.on("data", (b) => echo(b, process.stdout));
		if (child.stderr) child.stderr.on("data", (b) => echo(b, process.stderr));
		child.on("error", (e) => rej(new Error(`${cmd} failed to launch: ${e.message}`)));
		child.on("close", (status) =>
			status === 0 ? res() : rej(new Error(`${cmd} exited ${status}`)),
		);
	});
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
// Prefer /usr/local/sbin/devserver when present: it tracks the preview, so the
// server shows in the T3 active-servers panel and can always be stopped —
// unlike a raw `npx astro preview`, whose detached daemon survives SIGTERM on
// the wrapper and becomes an invisible orphan (2026-12-06 incident, pid 99084).
const DEVSERVER = "/usr/local/sbin/devserver";
let previewChild = null;
let previewDevserverPort = null;

function portAvailable(port) {
	return new Promise((res) => {
		const srv = createServer();
		srv.once("error", () => res(false));
		srv.listen(port, "127.0.0.1", () => srv.close(() => res(true)));
	});
}

// First bindable port from `devserver ports` (its list is permitted+free ports).
async function devserverFreePort() {
	if (!fs.existsSync(DEVSERVER)) return null;
	try {
		const r = spawnSync(DEVSERVER, ["ports"], { cwd: ROOT, encoding: "utf8", timeout: 15_000 });
		if (r.status !== 0) return null;
		for (const p of (r.stdout || "").trim().split(/\s+/).slice(0, 20)) {
			if (/^\d+$/.test(p) && (await portAvailable(Number(p)))) return Number(p);
		}
	} catch {}
	return null;
}

function cleanupPreview() {
	if (previewDevserverPort) {
		// devserver-tracked: `stop` kills the tracked process and attributes the
		// port holder, so no orphan can survive this run.
		try {
			spawnSync(DEVSERVER, ["stop", String(previewDevserverPort)], { cwd: ROOT, stdio: "ignore", timeout: 30_000 });
		} catch {}
		previewDevserverPort = null;
		return;
	}
	if (previewChild && previewChild.exitCode === null) {
		previewChild.kill("SIGTERM");
		previewChild = null;
	}
	// Best-effort: astro 7's preview daemon can detach from the npx wrapper
	// (e.g. a slow cold start), survive the kill, and hold the lock for the
	// next run. `astro preview stop` clears it when called from the context
	// that started it (the owner's terminal); from a sandbox it gets
	// permission-denied, which is harmless here.
	try {
		spawnSync("npx", ["astro", "preview", "stop"], { cwd: ROOT, stdio: "ignore", timeout: 15_000 });
	} catch {}
}
process.on("exit", cleanupPreview);
process.on("SIGINT", () => {
	cleanupPreview();
	process.exit(130);
});

async function preflight() {
	header("PRE 1/5 — offline tests");
	await run("pnpm", ["test:offline"]);

	header("PRE 2/5 — typecheck");
	await run("pnpm", ["typecheck"]);

	header("PRE 3/5 — docs guard");
	await run("pnpm", ["docs:check"]);

	header("PRE 4/5 — production build");
	await run("pnpm", ["build"]);

	if (skipPreview) {
		header("PRE 5/5 — preview suite: SKIPPED (--skip-preview)");
		return;
	}

	header("PRE 5/5 — full test suite against the production build");
	let base = externalBase;
	if (base) {
		console.log(`Using already-running preview server: ${base}`);
	} else {
		const devPort = await devserverFreePort();
		if (devPort) {
			base = `http://127.0.0.1:${devPort}`;
			console.log(`Starting astro preview via devserver on ${base} ...`);
			const r = spawnSync(
				DEVSERVER,
				["start", "--port", String(devPort), "--", "npx", "astro", "preview", "--port", String(devPort), "--host", "127.0.0.1"],
				{ cwd: ROOT, stdio: "inherit", timeout: 120_000 },
			);
			if (r.status === 0) {
				previewDevserverPort = devPort;
			} else {
				console.log("devserver start failed — falling back to a direct npx astro preview.");
			}
		}
		if (!previewDevserverPort) {
			const port = await freePort();
			base = `http://127.0.0.1:${port}`;
			console.log(`Starting astro preview on ${base} ...`);
			previewChild = spawn("npx", ["astro", "preview", "--port", String(port), "--host", "127.0.0.1"], {
				cwd: ROOT,
				stdio: ["ignore", "pipe", "pipe"],
			});
			// Drain the child's output into the run log + terminal: an undrained
			// pipe both hides the real startup error and can wedge the child.
			for (const [stream, out] of [[previewChild.stdout, process.stdout], [previewChild.stderr, process.stderr]]) {
				stream.on("data", (b) => {
					out.write(b);
				});
			}
		}
		if (!(await waitForServer(base))) {
			cleanupPreview();
			throw new Error(
				`preview server never came up on ${base} — check the run log above; a stale daemon\n` +
					`can block a new server. Diagnose with \`devserver orphans\` (or\n` +
					`\`npx astro preview status\`). Workaround: verify against a running\n` +
					`one with --base <url>.`,
			);
		}
	}
	try {
		await run("pnpm", ["test"], { env: { ...process.env, BASE: base } });
	} finally {
		if (!externalBase) cleanupPreview();
	}
}

// ---------- POST ----------
async function postDeploy() {
	header(`POST 1/2 — live verification (smoke + audit) of ${liveUrl}`);
	await run("node", [resolve(ROOT, "scripts/release/verify.mjs"), "--url", liveUrl]);

	if (noPerfGate) {
		header("POST 2/2 — perf gate: SKIPPED (--no-perf-gate)");
	} else {
		header(`POST 2/2 — perf gate (lighthouse 4x100, both viewports) on ${liveUrl}`);
		await run("pnpm", ["run", "perf:gate", "--", "--url", liveUrl]);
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
	console.log(`Full run log: ${LOG_PATH}`);
	try {
		if (mode !== "post") await preflight();
		if (mode === "pre") {
			header("Pre-flight passed");
			console.log("Deploy now, in this same terminal:");
			console.log("  pnpm release            (asks before deploying)");
			console.log(`Verify an existing live deploy with:  pnpm release --post --url ${liveUrl}`);
			process.exit(0);
		}
		if (deployRequested) {
			header("DEPLOY — production");
			if (interactive) {
				console.log("The deploy runs right here: `pnpm run deploy` (wrangler uses your own credentials).");
				const ok = await ask("Deploy to production now? Enter = deploy, q = abort ...");
				if (ok.toLowerCase() === "q") {
					console.log("Aborted before deploy.");
					process.exit(0);
				}
			}
			await run("pnpm", ["run", "deploy"]);
		} else if (mode === "full") {
			console.log("\nNote: no deploy in this run (non-interactive, or --no-deploy). Verifying the current live site.");
		}
		await postDeploy();
		header("RELEASE COMPLETE");
		console.log(`Full run log: ${LOG_PATH}`);
		process.exit(0);
	} catch (err) {
		fail(mode === "post" ? "live verification" : "pre-flight", err);
	}
})();