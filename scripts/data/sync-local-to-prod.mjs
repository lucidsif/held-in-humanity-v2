// Owner-run: syncs published local CMS content from http://localhost:3000 to production
// (https://held-in-humanity.c4at.workers.dev) over the EmDash REST API.
// Draft pages are NEVER synced. Posts are synced only when published posts exist (currently none).
//
// Prerequisite: production's visual_pages collection must exist with the full
// shape (titleField, supports, puck:canvas widget, maxLength validation).
// `emdash schema create` + `add-field` does NOT produce that shape — run
//   pnpm run content:ensure-visual-pages-schema -- --apply
// first (dry-run by default, prints what would change).
//
// Dry run by default; pass --apply to write. With --pull, mirrors production -> local.
//
// Usage (owner terminal, with the dev server running on :3000 and production EMDASH_TOKEN exported):
//   pnpm run content:sync-prod              # dry run (local -> prod)
//   pnpm run content:sync-prod --apply   # write + publish to production
//   pnpm run content:pull-prod              # dry run (prod -> local)
//   pnpm run content:pull-prod --apply   # mirror production -> local
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const enc = encodeURIComponent;

const LOCAL_DEFAULT = "http://localhost:3000";
const PROD_DEFAULT = "https://held-in-humanity.c4at.workers.dev";

// Generic collections table -- re-point this at the typed collections after Phase 2
// (see docs/visual-editor.html). "pages" holds the 16 published/draft native pages;
// "visual_pages" holds the published Puck-managed pages (the primary editor surface,
// visual editor). No posts exist yet, so the posts section below is skipped when
// nothing is published.
const COLLECTIONS = [
	{ slug: "pages", mode: "list" },
	{ slug: "visual_pages", mode: "list" },
];

function parseArgs(argv) {
	const args = { local: LOCAL_DEFAULT, target: PROD_DEFAULT, apply: false, posts: true, pull: false, only: null };
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (a === "--") continue;
		if (a === "--apply") args.apply = true;
		else if (a === "--pull") args.pull = true;
		else if (a === "--no-posts") args.posts = false;
		else if (a === "--only") args.only = (argv[++i] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
		else if (a === "--local") args.local = argv[++i] ?? LOCAL_DEFAULT;
		else if (a === "--url") args.target = argv[++i] ?? PROD_DEFAULT;
		else if (a === "--help" || a === "-h") args.help = true;
		else throw new Error(`Unknown argument: ${a}`);
	}
	return args;
}

async function getLocalToken(localOrigin) {
	const res = await fetch(`${localOrigin}/_emdash/api/setup/dev-bypass?token=1&content=0`, { method: "POST" });
	if (res.ok) {
		const json = await res.json();
		const token = json?.data?.token ?? json?.token;
		if (token) return token;
	}
	const cachePath = resolve(ROOT, ".wrangler/agent-tokens.json");
	if (existsSync(cachePath)) {
		const cache = JSON.parse(readFileSync(cachePath, "utf8"));
		const cached = cache[localOrigin]?.token ?? cache[localOrigin];
		if (typeof cached === "string" && cached.startsWith("ec_pat_")) return cached;
	}
	throw new Error(`Could not mint local token from ${localOrigin} (HTTP ${res.status}). Is the dev server running (pnpm dev on :3000)?`);
}

function makeApi(origin, token) {
	return async (method, path, body) => {
		const res = await fetch(`${origin}/_emdash/api${path}`, {
			method,
			headers: {
				Authorization: `Bearer ${token}`,
				...(body ? { "Content-Type": "application/json" } : {}),
			},
			body: body ? JSON.stringify(body) : undefined,
		});
		const text = await res.text();
		let json;
		try {
			json = text ? JSON.parse(text) : {};
		} catch {
			throw new Error(`${method} ${origin}/_emdash/api${path} -> HTTP ${res.status} (non-JSON)`);
		}
		if (!res.ok || json.success === false) {
			throw new Error(`${method} ${origin}/_emdash/api${path} -> HTTP ${res.status}: ${JSON.stringify(json)}`);
		}
		return json.data;
	};
}

function stripSystem(data) {
	const out = {};
	for (const [k, v] of Object.entries(data ?? {})) {
		if (k === "id" || k === "terms") continue;
		out[k] = v;
	}
	return out;
}

function walkTerms(list, visit) {
	for (const t of list ?? []) {
		visit(t);
		if (t.children?.length) walkTerms(t.children, visit);
	}
}

async function main() {
	const args = parseArgs(process.argv.slice(2));
	if (args.help) {
		console.log("Usage: pnpm run content:sync-prod [--apply] [--no-posts] [--local http://localhost:3000] [--url https://held-in-humanity.c4at.workers.dev]");
		return;
	}

	const prodToken = process.env.EMDASH_TOKEN;
	if (!prodToken || !prodToken.startsWith("ec_pat_")) {
		throw new Error("EMDASH_TOKEN must be set to a production ec_pat_ API token (from https://held-in-humanity.c4at.workers.dev/_emdash/admin -> Settings -> API tokens).");
	}

	const localToken = await getLocalToken(args.local);
	const localApi = makeApi(args.local, localToken);
	const prodApi = makeApi(args.target, prodToken);

	const srcOrigin = args.pull ? args.target : args.local;
	const dstOrigin = args.pull ? args.local : args.target;
	const srcApi = args.pull ? prodApi : localApi;
	const dstApi = args.pull ? localApi : prodApi;

	const cols = args.only
		? COLLECTIONS.filter((c) => args.only.includes(c.slug))
		: COLLECTIONS;

	console.log(`${args.apply ? "APPLY" : "DRY RUN"} sync ${srcOrigin} -> ${dstOrigin}`);

	// 1. Copy & structured collections
	for (const { slug: col } of cols) {
		const srcList = await srcApi("GET", `/content/${enc(col)}?limit=100`);
		const srcItems = (srcList?.items ?? []).filter((e) => e.status === "published");
		const dstList = await dstApi("GET", `/content/${enc(col)}?limit=100`);
		const dstBySlug = new Map((dstList?.items ?? []).map((e) => [e.slug, e]));
		// Also include drafts & trashed entries so we restore/update instead of hitting 409 SLUG_CONFLICT.
		const dstTrashedBySlug = new Map();
		for (const st of ["draft", "trashed"]) {
			try {
				const extra = await dstApi("GET", `/content/${enc(col)}?status=${st}&limit=100`);
				for (const e of extra?.items ?? []) {
					if (st === "trashed") dstTrashedBySlug.set(e.slug, e);
					else if (!dstBySlug.has(e.slug)) dstBySlug.set(e.slug, e);
				}
			} catch {
				// ignore if status filter unsupported
			}
		}

		for (const item of srcItems) {
			let existing = dstBySlug.get(item.slug);
			const trashed = !existing ? dstTrashedBySlug.get(item.slug) : undefined;
			if (!existing && !trashed) {
				try {
					const found = await dstApi("GET", `/content/${enc(col)}/${enc(item.slug)}`);
					existing = found?.item ?? found;
				} catch {
					// 404 means it truly does not exist yet
				}
			}
			const data = stripSystem(item.data);
			const verb = trashed ? "restore, update" : existing ? "update" : "create";
			console.log(`  ${args.apply ? "did" : "would"} ${verb} & publish ${col}/${item.slug}`);
			if (args.apply) {
				let id;
				if (trashed) {
					await dstApi("POST", `/content/${enc(col)}/${enc(trashed.id)}/restore`);
					await dstApi("PUT", `/content/${enc(col)}/${enc(trashed.id)}`, { data });
					id = trashed.id;
				} else if (existing) {
					await dstApi("PUT", `/content/${enc(col)}/${enc(existing.id)}`, { data });
					id = existing.id;
				} else {
					try {
						const created = await dstApi("POST", `/content/${enc(col)}`, { slug: item.slug, data });
						id = created.item?.id ?? created.id;
					} catch (err) {
						if (!String(err.message).includes("SLUG_CONFLICT")) throw err;
						await dstApi("POST", `/content/${enc(col)}/${enc(item.slug)}/restore`);
						const restored = await dstApi("GET", `/content/${enc(col)}/${enc(item.slug)}`);
						id = restored?.item?.id ?? restored?.id;
						if (!id) throw err;
						await dstApi("PUT", `/content/${enc(col)}/${enc(id)}`, { data });
					}
				}
				await dstApi("POST", `/content/${enc(col)}/${enc(id)}/publish`);
			}
		}
	}

	// 2. Published blog posts + tags (push direction only; drafts are strictly excluded).
	// This site has zero published posts today — skip the section unless published posts exist.
	if (args.posts && !args.pull && (!args.only || args.only.includes("posts"))) {
		const localPostsRes = await localApi("GET", "/content/posts?limit=100");
		const publishedPosts = (localPostsRes?.items ?? []).filter((p) => p.status === "published");
		const skippedDrafts = (localPostsRes?.items ?? []).filter((p) => p.status !== "published");
		if (publishedPosts.length === 0) {
			console.log(`  posts: none published — section skipped (${skippedDrafts.length} draft post(s) present)`);
			console.log(args.apply ? "\nDone syncing local published content to production." : "\nDry run complete (nothing written). Re-run with --apply to push.");
			return;
		}
		console.log(`  posts: ${publishedPosts.length} published to sync, ${skippedDrafts.length} draft(s) skipped (${skippedDrafts.map((d) => d.slug).join(", ") || "none"})`);

		// Collect local tag definitions
		const localTermsRes = await localApi("GET", "/taxonomies/tag/terms?includeCounts=false");
		const localTermBySlug = new Map();
		walkTerms(localTermsRes?.terms ?? localTermsRes?.items ?? [], (t) => localTermBySlug.set(t.slug, t));

		// Read full details (including terms) for each published post.
		const postDetails = [];
		const neededTagSlugs = new Set();
		for (const p of publishedPosts) {
			const detail = await localApi("GET", `/content/posts/${enc(p.slug)}`);
			const item = detail?.item ?? p;
			const tagTerms = item.taxonomies?.tag ?? item.data?.terms?.tag ?? item.terms?.tag ?? [];
			const tagSlugs = tagTerms.map((t) => (typeof t === "string" ? t : t.slug)).filter(Boolean);
			for (const s of tagSlugs) neededTagSlugs.add(s);
			postDetails.push({ item, tagSlugs });
		}

		// Ensure needed tag terms exist on production
		const prodTermsRes = await prodApi("GET", "/taxonomies/tag/terms?includeCounts=false");
		const prodKnownTags = new Set();
		walkTerms(prodTermsRes?.terms ?? prodTermsRes?.items ?? [], (t) => prodKnownTags.add(t.slug));

		for (const slug of neededTagSlugs) {
			if (prodKnownTags.has(slug)) continue;
			const label = localTermBySlug.get(slug)?.label ?? slug;
			console.log(`  ${args.apply ? "did" : "would"} create tag term "${slug}" (${label})`);
			if (args.apply) {
				await prodApi("POST", "/taxonomies/tag/terms", { slug, label });
			}
		}

		const prodPostsRes = await prodApi("GET", "/content/posts?limit=100");
		const prodPostBySlug = new Map((prodPostsRes?.items ?? []).map((p) => [p.slug, p]));

		for (const { item, tagSlugs } of postDetails) {
			const existing = prodPostBySlug.get(item.slug);
			const data = stripSystem(item.data);
			const payload = { data, taxonomies: { tag: tagSlugs } };
			if (item.seo) payload.seo = item.seo;
			const verb = existing ? "update" : "create";
			console.log(`  ${args.apply ? "did" : "would"} ${verb} & publish posts/${item.slug} (tags: ${tagSlugs.join(", ") || "none"})`);
			if (args.apply) {
				let id;
				if (existing) {
					await prodApi("PUT", `/content/posts/${enc(existing.id)}`, payload);
					id = existing.id;
				} else {
					const created = await prodApi("POST", "/content/posts", { ...payload, slug: item.slug, status: "draft" });
					id = created.item?.id ?? created.id;
				}
				const pub = item.publishedAt ? { publishedAt: item.publishedAt } : undefined;
				await prodApi("POST", `/content/posts/${enc(id)}/publish`, pub);
			}
		}
	}

	console.log(args.apply ? "\nDone syncing local published content to production." : "\nDry run complete (nothing written). Re-run with --apply to push.");
}

main().catch((err) => {
	console.error(`content:sync-prod: ${err.message}`);
	process.exit(1);
});
