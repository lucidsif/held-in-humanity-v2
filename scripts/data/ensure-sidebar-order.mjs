// Owner-run: sets admin sidebar order (sortOrder) + priority/fallback descriptions
// on the live collections of an ALREADY-SEEDED EmDash instance.
//
// The seed (seed/seed.json) only applies on first boot — it never re-applies to an
// initialized database. This script pushes the same sidebar order to a running instance
// via the schema API (PUT /schema/collections/<slug> accepts sortOrder and description).
//
// Desired sidebar (keep in sync with seed/seed.json):
//   0 posts  2 contact_messages  3 visual_pages  4 pages  5 site_theme
// (slot 1 is unused — copy_home was retired; the numbers are deliberately not renumbered.)
// i.e. Visual pages (Puck) sits right below Contact Messages and above Pages, and the
// two page collections say which one to prioritize (visual_pages) and which is the
// fallback (pages).
//
// Usage (owner terminal, with production EMDASH_TOKEN exported):
//   pnpm run content:ensure-sidebar-order            # dry run — read + report only
//   pnpm run content:ensure-sidebar-order --apply    # write
//   pnpm run content:ensure-sidebar-order --url http://127.0.0.1:3000 --apply   # local dev
//
// It only PUTs label/description/sortOrder. It never deletes, renames slugs, or
// touches fields or entries.
const PROD_DEFAULT = "https://held-in-humanity.c4at.workers.dev";

// ---- Desired sidebar state (single source of truth — keep in sync with seed/seed.json) ----
const DESIRED = {
	posts:            { sortOrder: 0 },
	contact_messages: { sortOrder: 2 },
	visual_pages: {
		sortOrder: 3,
		description: "PRIORITY — use this to edit any page. Drag-and-drop pages built with WCAG-locked Held in Humanity sections (emdash-plugin-puck). Served at /visual/<slug>/ with 0 KB visitor React.",
	},
	pages: {
		sortOrder: 4,
		description: "Fallback / rollback only. Every published page is Puck-managed — edit it in Visual pages (Puck). Use this collection only to roll a page back to form-based content, or for a page that has no Puck version yet.",
	},
	site_theme:       { sortOrder: 5 },
};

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

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const enc = encodeURIComponent;

async function api(origin, token, method, path, body) {
	const res = await fetch(`${origin}/_emdash/api${path}`, {
		method,
		headers: {
			Authorization: `Bearer ${token}`,
			...(body ? { "Content-Type": "application/json" } : {}),
		},
		body: body ? JSON.stringify(body) : undefined,
	});
	const text = await res.text();
	let bodyJson;
	try { bodyJson = text ? JSON.parse(text) : {}; } catch { throw new Error(`${method} ${path} -> HTTP ${res.status} (non-JSON)`); }
	if (!res.ok) throw new Error(`${method} ${path} -> HTTP ${res.status} ${text}`);
	return bodyJson;
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
	console.log("Usage: node scripts/data/ensure-sidebar-order.mjs [--apply] [--url <origin>]");
	console.log("Default URL: production. Requires EMDASH_TOKEN in the environment (localhost uses dev-bypass).");
	process.exit(0);
}

// Local dev (localhost / 127.0.0.1): mint a dev-bypass token, same as the other data scripts.
// Production (and any other origin): require EMDASH_TOKEN in the environment.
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
		console.log("Usage: node scripts/data/ensure-sidebar-order.mjs [--apply] [--url <origin>]");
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

const list = await api(args.url, token, "GET", "/schema/collections");
const items = list?.data?.items ?? [];
const bySlug = new Map(items.map((c) => [c.slug, c]));

const plan = [];
const missing = [];
for (const [slug, desired] of Object.entries(DESIRED)) {
	const live = bySlug.get(slug);
	if (!live) { missing.push(slug); continue; }
	const patch = {};
	if (live.sortOrder !== desired.sortOrder) patch.sortOrder = `${JSON.stringify(live.sortOrder ?? null)} -> ${desired.sortOrder}`;
	if (desired.description !== undefined && live.description !== desired.description) patch.description = "set priority/fallback description";
	if (Object.keys(patch).length === 0) continue;
	plan.push({ slug, desired, patch });
}

console.log(`${args.apply ? "APPLY" : "DRY RUN"}: ensure admin sidebar order (${args.url})`);
if (missing.length) {
	console.log(`  note: collection(s) not found on this instance, skipped: ${missing.join(", ")}`);
}
if (plan.length === 0) {
	console.log("  already in the desired state — nothing to do");
	process.exit(0);
}
for (const { slug, patch } of plan) {
	console.log(`  ${slug}: ${Object.entries(patch).map(([k, v]) => `${k} ${v}`).join("; ")}`);
}
if (!args.apply) {
	console.log(`\n${plan.length} collection(s) pending. Nothing written. Re-run with --apply to write.`);
	process.exit(0);
}

const done = [];
try {
	for (const { slug, desired } of plan) {
		const body = { sortOrder: desired.sortOrder };
		if (desired.description !== undefined) body.description = desired.description;
		const res = await api(args.url, token, "PUT", `/schema/collections/${enc(slug)}`, body);
		assert(res?.success !== false, `collection update ${slug} failed: ${JSON.stringify(res)}`);
		done.push(slug);
		console.log(`  applied: ${slug}`);
	}
} catch (err) {
	console.error(`failed: ${err.message}`);
	console.error(`completed before failure: ${done.length ? done.join(", ") : "(none)"}`);
	process.exit(1);
}

console.log(`done (${done.length} collection(s) updated).`);
console.log("verify: admin sidebar order, or:");
console.log(`  npx emdash schema get visual_pages --json -u ${args.url} -t "$EMDASH_TOKEN" | head`);
