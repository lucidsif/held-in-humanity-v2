// Owner-run: registers the visual_pages collection in an ALREADY-SEEDED EmDash instance.
//
// The seed (seed/seed.json) only applies on first boot — it never re-applies to an
// initialized database, and the CLI's `schema create` / `add-field` under-specify the
// collection: no titleField, no no-scheduling support flag, no widget binding, no
// maxLength validation. Result: the sync dies with HTTP 400 "title: unknown field"
// (missing title field) or the admin shows a raw JSON textarea instead of the Puck canvas.
//
// This script makes the shape deterministic:
//   - collects the desired state (DESIRED below, the single source of truth),
//   - reads the live collection (404 = missing),
//   - prints a drift report,
//   - with --apply, creates/tops-off everything and re-PUTs the collection + fields.
//
// It NEVER deletes anything, never drops fields or entries, and never reorders fields.
// Change the DESIRED constants here if the shape should change — never just the live DB.
//
// It also owns the collection's admin sidebar `group` (DESIRED_GROUP below):
// `copy_home` used to supply the "Page copy" section and is retired (seed no
// longer declares it); without the group here, visual_pages — and the Docs
// plugin, which sits in the same section — would file under Uncategorized.
//
// Usage (owner terminal, with production EMDASH_TOKEN exported):
//   pnpm run content:ensure-visual-pages-schema            # dry run — read + report only
//   pnpm run content:ensure-visual-pages-schema --apply   # create missing pieces + apply
//   pnpm run content:ensure-visual-pages-schema --url http://127.0.0.1:3000 --apply   # local dev
const PROD_DEFAULT = "https://held-in-humanity.c4at.workers.dev";
const COLLECTION = "visual_pages";

// ---- Desired shape (single source of truth — keep in sync with seed/seed.json) ----
const DESIRED_DESCRIPTION = "Drag-and-drop pages built with WCAG-locked Held in Humanity sections (emdash-plugin-puck). Served at /visual/<slug>/ with 0 KB visitor React.";
const DESIRED_SUPPORTS = ["drafts", "revisions", "no-scheduling"];
// The admin sidebar section this collection files under. Persistent schema state
// (validated/persisted by the installed EmDash schema API); owned here since the
// copy_home retirement so the section survives on visual_pages alone.
const DESIRED_GROUP = "Page copy";
const DESIRED_TITLE_FIELD = "title";
const DESIRED_FIELDS = {
	title: { label: "Page title (browser tab)", type: "string", required: true, validation: { maxLength: 60 } },
	description: { label: "Page description (search results)", type: "string", validation: { maxLength: 160 } },
	puck_data: { label: "Visual layout", type: "json", widget: "puck:canvas" },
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
	console.log("Usage: node scripts/data/ensure-visual-pages-schema.mjs [--apply] [--url <origin>]");
	console.log("Default URL: production. Requires EMDASH_TOKEN in the environment.");
	process.exit(0);
}

// Local dev (localhost / 127.0.0.1): mint a dev-bypass token, same as the sync script.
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
		console.error(`Usage: node scripts/data/ensure-visual-pages-schema.mjs [--apply] [--url <origin>]`);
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

async function getCollection() {
	try {
		const json = await api(args.url, token, "GET", `/schema/collections/${enc(COLLECTION)}`);
		return json?.data?.item ?? null;
	} catch {
		return null; // 404/other = collection absent
	}
}

async function getFields() {
	try {
		const json = await api(args.url, token, "GET", `/schema/collections/${enc(COLLECTION)}/fields`);
		return json?.data?.items ?? [];
	} catch {
		return [];
	}
}

const collection = await getCollection();
const fields = collection ? await getFields() : [];
const fieldBySlug = new Map(fields.map((f) => [f.slug, f]));

const plan = [];

if (!collection) {
	plan.push(`CREATE collection "${COLLECTION}" (${DESIRED_DESCRIPTION})`);
	for (const [slug, desired] of Object.entries(DESIRED_FIELDS)) {
		plan.push(`CREATE field "${slug}" (${desired.type}${desired.required ? ", required" : ""}${desired.widget ? `, widget ${desired.widget}` : ""}${desired.validation ? `, validation ${JSON.stringify(desired.validation)}` : ""})`);
	}
} else {
	for (const [slug, desired] of Object.entries(DESIRED_FIELDS)) {
		const f = fieldBySlug.get(slug);
		if (!f) {
			plan.push(`CREATE field "${slug}" (${desired.type}${desired.required ? ", required" : ""}${desired.widget ? `, widget ${desired.widget}` : ""}${desired.validation ? `, validation ${JSON.stringify(desired.validation)}` : ""})`);
			continue;
		}
		if (desired.widget && f.widget !== desired.widget) {
			plan.push(`UPDATE field "${slug}": widget ${JSON.stringify(f.widget)} -> ${JSON.stringify(desired.widget)}`);
		}
		if (desired.validation && JSON.stringify(f.validation ?? {}) !== JSON.stringify(desired.validation)) {
			plan.push(`UPDATE field "${slug}": validation ${JSON.stringify(f.validation ?? {})} -> ${JSON.stringify(desired.validation)}`);
		}
		if (desired.required !== undefined && f.required !== desired.required) {
			plan.push(`UPDATE field "${slug}": required ${f.required} -> ${desired.required}`);
		}
	}
	if (collection.titleField !== DESIRED_TITLE_FIELD) {
		plan.push(`UPDATE collection: titleField ${JSON.stringify(collection.titleField ?? null)} -> ${JSON.stringify(DESIRED_TITLE_FIELD)}`);
	}
	if (JSON.stringify(collection.supports ?? []) !== JSON.stringify(DESIRED_SUPPORTS)) {
		plan.push(`UPDATE collection: supports ${JSON.stringify(collection.supports ?? [])} -> ${JSON.stringify(DESIRED_SUPPORTS)}`);
	}
	if (collection.group !== DESIRED_GROUP) {
		plan.push(`UPDATE collection: group ${JSON.stringify(collection.group ?? null)} -> ${JSON.stringify(DESIRED_GROUP)}`);
	}
}

console.log(`${args.apply ? "APPLY" : "DRY RUN"}: ensure visual_pages schema (${args.url})`);
if (plan.length === 0) {
	console.log("  already in the desired state — nothing to do");
	process.exit(0);
}
for (const line of plan) console.log(`  ${line}`);
if (!args.apply) {
	console.log(`\n${plan.length} change(s) pending. Nothing written. Re-run with --apply to write.`);
	process.exit(0);
}

const done = [];
try {
	let collectionId = collection?.id;
	if (!collection) {
		const created = await api(args.url, token, "POST", "/schema/collections", {
			label: "Visual pages (Puck)",
			labelSingular: "Visual page",
			description: DESIRED_DESCRIPTION,
			supports: DESIRED_SUPPORTS,
			group: DESIRED_GROUP,
			routable: true,
			hasSeo: false,
		});
		collectionId = created?.data?.item?.id ?? created?.data?.id ?? created?.item?.id;
		assert(collectionId, "collection creation did not return an id");
		done.push("CREATE collection");
		console.log(`  applied: create collection (id=${collectionId})`);
	}

	for (const [slug, desired] of Object.entries(DESIRED_FIELDS)) {
		const existing = fieldBySlug.get(slug);
		if (!existing) {
			const field = await api(args.url, token, "POST", `/schema/collections/${enc(COLLECTION)}/fields`, {
				slug,
				label: desired.label,
				type: desired.type,
				...(desired.required !== undefined ? { required: desired.required } : {}),
				...(desired.widget ? { widget: desired.widget } : {}),
				...(desired.validation ? { validation: desired.validation } : {}),
			});
			assert(field?.success !== false, `field create ${slug} failed: ${JSON.stringify(field)}`);
			done.push(`CREATE field ${slug}`);
			console.log(`  applied: create field "${slug}"`);
			continue;
		}
		const patch = {};
		if (desired.widget && existing.widget !== desired.widget) patch.widget = desired.widget;
		if (desired.validation && JSON.stringify(existing.validation ?? {}) !== JSON.stringify(desired.validation)) patch.validation = desired.validation;
		if (desired.required !== undefined && existing.required !== desired.required) patch.required = desired.required;
		if (Object.keys(patch).length === 0) continue;
		const res = await api(args.url, token, "PUT", `/schema/collections/${enc(COLLECTION)}/fields/${enc(slug)}`, patch);
		assert(res?.success !== false, `field update ${slug} failed: ${JSON.stringify(res)}`);
		done.push(`UPDATE field ${slug}`);
		console.log(`  applied: update field "${slug}" -> ${JSON.stringify(patch)}`);
	}

	// Collection-level: titleField (after fields exist) + supports + sidebar group.
	if (!collection
		|| collection.titleField !== DESIRED_TITLE_FIELD
		|| JSON.stringify(collection.supports ?? []) !== JSON.stringify(DESIRED_SUPPORTS)
		|| collection.group !== DESIRED_GROUP) {
		const res = await api(args.url, token, "PUT", `/schema/collections/${enc(COLLECTION)}`, {
			titleField: DESIRED_TITLE_FIELD,
			supports: DESIRED_SUPPORTS,
			group: DESIRED_GROUP,
		});
		assert(res?.success !== false, `collection update failed: ${JSON.stringify(res)}`);
		done.push("UPDATE collection");
		console.log(`  applied: update collection (titleField=${DESIRED_TITLE_FIELD}, supports=${JSON.stringify(DESIRED_SUPPORTS)}, group=${JSON.stringify(DESIRED_GROUP)})`);
	}
} catch (err) {
	console.error(`failed: ${err.message}`);
	console.error(`completed before failure: ${done.length ? done.join(", ") : "(none)"}`);
	process.exit(1);
}

console.log(`done (${done.length} change(s)).`);
console.log("verify with:");
console.log(`  npx emdash schema get visual_pages --json -u ${args.url} -t \"$EMDASH_TOKEN\"`);
