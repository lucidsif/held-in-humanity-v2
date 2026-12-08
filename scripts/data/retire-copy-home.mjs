// Owner-run: retires the legacy `copy_home` typed-copy collection from a running EmDash instance.
//
// `copy_home` was the original typed-copy home page. It is superseded by the
// Puck-managed `visual_pages` home page and has been removed from seed/seed.json
// (a seed never re-applies to an initialized database, so the live collection
// must be dropped by hand). This script deletes it from the live schema.
//
// Steps (in order, both idempotent):
//   1. Ensures `visual_pages` keeps the admin sidebar group "Page copy" by
//      delegating to ensure-visual-pages-schema.mjs (the single owner of that
//      desired state). Order matters: with copy_home gone, visual_pages is the
//      only collection in the section — setting the group first keeps the
//      "Page copy" section (and the Docs plugin page, which joins it) intact.
//   2. DELETEs the `copy_home` collection via the schema API with force=true
//      (EmDash refuses to drop a collection that has content; the legacy
//      "main" entry is exactly that, and it is the content being retired).
//      The delete cascades relations and drops the content table server-side.
//
// Nothing else is touched. Run dry first — it lists the entries that will be
// destroyed — then re-run with --apply.
//
// Usage (owner terminal):
//   pnpm run content:retire-copy-home            # dry run — read + report only
//   pnpm run content:retire-copy-home --apply    # drop the collection
//   pnpm run content:retire-copy-home --url http://127.0.0.1:3000 --apply   # local dev

const PROD_DEFAULT = "https://held-in-humanity.c4at.workers.dev";
const COLLECTION = "copy_home";

function parseArgs(argv) {
	const args = { url: PROD_DEFAULT, apply: false, help: false };
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (a === "--") continue;
		else if (a === "--apply") args.apply = true;
		else if (a === "--url") args.url = argv[++i] ?? PROD_DEFAULT;
		else if (a === "--help" || a === "-h") args.help = true;
		else throw new Error(`Unknown argument: ${a}`);
	}
	return args;
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
	console.log("Usage: node scripts/data/retire-copy-home.mjs [--apply] [--url <origin>]");
	console.log("Default URL: production. Requires EMDASH_TOKEN in the environment for non-local origins.");
	process.exit(0);
}

// Local dev (localhost / 127.0.0.1): mint a dev-bypass token, same as the sibling data scripts.
// Production (and any other origin): require EMDASH_TOKEN in the environment.
// NOTE: dev-bypass deletes every previous dev-bypass token when minting a new one, so any
// subprocess that dev-bypasses (ensure-visual-pages-schema) invalidates this token — re-resolve
// after subprocesses run.
async function resolveToken() {
	const host = new URL(args.url).hostname;
	if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]") {
		let bypassRes;
		try {
			bypassRes = await fetch(`${args.url}/_emdash/api/setup/dev-bypass?token=1&content=0`, { method: "POST" });
		} catch (err) {
			console.error(`could not reach the local dev server at ${args.url} (${err.message}). Start it first: pnpm dev`);
			process.exit(1);
		}
		const json = await bypassRes.json().catch(() => null);
		const token = json?.data?.token ?? json?.token;
		if (!token) {
			console.error(`local dev-bypass token not minted (HTTP ${bypassRes.status}). Is the dev server running (pnpm dev)?`);
			process.exit(1);
		}
		return token;
	}
	const token = process.env.EMDASH_TOKEN;
	if (!token || !token.startsWith("ec_pat_")) {
		console.error("EMDASH_TOKEN is missing or not a production ec_pat_ API token (from the admin Settings -> API tokens page). Never export it in a shell you do not control.");
		console.error("Usage: node scripts/data/retire-copy-home.mjs [--apply] [--url <origin>]");
		process.exit(1);
	}
	return token;
}

let token;
try {
	token = await resolveToken();
} catch (err) {
	console.error(`could not resolve a token: ${err.message}`);
	process.exit(1);
}

const enc = encodeURIComponent;

async function api(method, path, body) {
	const res = await fetch(`${args.url}/_emdash/api${path}`, {
		method,
		headers: {
			Authorization: `Bearer ${token}`,
			...(body ? { "Content-Type": "application/json" } : {}),
		},
		body: body ? JSON.stringify(body) : undefined,
	});
	const text = await res.text();
	let json;
	try { json = text ? JSON.parse(text) : {}; } catch { throw new Error(`${method} ${path} -> HTTP ${res.status} (non-JSON)`); }
	if (!res.ok) throw new Error(`${method} ${path} -> HTTP ${res.status} ${text}`);
	return json;
}

// Step 0 — read the live state.
let collection = null;
try {
	const json = await api("GET", `/schema/collections/${enc(COLLECTION)}`);
	collection = json?.data?.item ?? null;
} catch {
	// 404 = already retired.
}

const entries = collection
	? (await api("GET", `/content/${enc(COLLECTION)}?limit=100`))?.data?.items ?? []
	: [];

// Step 1 — keep the "Page copy" sidebar section alive on visual_pages (delegated:
// ensure-visual-pages-schema.mjs owns that desired state and is idempotent).
const { spawnSync } = await import("node:child_process");
const { fileURLToPath } = await import("node:url");
const path = await import("node:path");
const ensureScript = path.join(path.dirname(fileURLToPath(import.meta.url)), "ensure-visual-pages-schema.mjs");
const ensureArgs = [ensureScript, "--url", args.url];
if (args.apply) ensureArgs.push("--apply");

console.log(`${args.apply ? "APPLY" : "DRY RUN"}: retire copy_home (${args.url})`);
if (!collection) {
	console.log(`  collection "${COLLECTION}" is already gone — nothing to delete`);
} else {
	console.log(`  collection "${COLLECTION}" exists; ${entries.length} entr(ies) will be DESTROYED:`);
	for (const e of entries) console.log(`    - ${e.slug} (id=${e.id}, status=${e.status ?? "?"})`);
}
console.log(`  step 1: ${args.apply ? "ensure" : "would ensure"} visual_pages sidebar group via ensure-visual-pages-schema.mjs`);
console.log(args.apply
	? `  step 2: DELETE /schema/collections/${COLLECTION}?force=true`
	: `  step 2: would DELETE /schema/collections/${COLLECTION}?force=true`);

if (!args.apply) {
	console.log("\nNothing written. Re-run with --apply to retire the collection.");
	process.exit(0);
}

// Step 1 — group first (so the section is never momentarily unowned).
const ensureRun = spawnSync(process.execPath, ensureArgs, { stdio: "inherit" });
if (ensureRun.status !== 0) {
	console.error("ensure-visual-pages-schema failed — copy_home NOT deleted. Fix the schema first, then re-run.");
	process.exit(1);
}
// The subprocess dev-bypassed on its own, which revoked our token (dev-bypass keeps one
// active token). Re-resolve: fresh dev-bypass token locally, EMDASH_TOKEN unchanged in prod.
token = await resolveToken();

// Step 2 — drop the collection (force: it has the legacy "main" entry by design).
try {
	await api("DELETE", `/schema/collections/${enc(COLLECTION)}?force=true`);
} catch (err) {
	const msg = err.message;
	if (msg.includes("404")) {
		console.log(`  "${COLLECTION}" was already gone by the time we deleted it — done`);
		process.exit(0);
	}
	console.error(`delete failed: ${msg}`);
	process.exit(1);
}

// Verify.
try {
	await api("GET", `/schema/collections/${enc(COLLECTION)}`);
	console.error(`DELETE reported success but GET /schema/collections/${COLLECTION} still resolves — check the admin manually.`);
	process.exit(1);
} catch {
	// 404 = gone. That is the expected end state.
}

console.log(`done: "${COLLECTION}" retired, ${entries.length} entr(ies) destroyed.`);
console.log("verify in the admin sidebar: Visual pages (Puck) + Docs remain under \"Page copy\"; copy_home is gone.");