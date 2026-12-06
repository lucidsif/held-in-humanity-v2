// One-shot (idempotent) migration: every image referenced by seed/seed.json —
// Puck JSON mediaSrc/imageSrc strings and copy_home $media file refs — is
// uploaded into the EmDash media library (idempotent — the server dedupes by
// content hash). The live local D1 entries are rewritten to point at the
// stored media route; the seed is rewritten to carry no image files — the
// fresh-clone demo ships without images (content + media live in the
// library, imported via the admin or a D1/R2 export — see docs/fresh-clone.md).
//
// Also rewrites src/data/media-dimensions.json to be keyed by storageKey so
// the LCP width/height contract keeps working against the media route.
//
// One-shot: the public/media files were deleted after this ran clean (git
// history retains them; the library is the source of truth). This script
// is committed as a record of the migration — re-running it against a
// fresh checkout fails because the source files are no longer present.
//
// Usage:
//   node scripts/migrate-media-to-library.mjs [--dry-run] [--url <baseUrl>]
// Default base URL is the local dev server on 127.0.0.1:3000. Do NOT point
// this at production without the owner's say-so — the D1 rewrite below is
// local-only by design; production content is edited in the admin.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const urlIdx = args.indexOf("--url");
const LOCAL = urlIdx !== -1 ? args[urlIdx + 1].replace(/\/$/, "") : "http://127.0.0.1:3000";
const SEED_PATH = resolve(ROOT, "seed/seed.json");
const DIMS_PATH = resolve(ROOT, "src/data/media-dimensions.json");

const assert = (cond, msg) => { if (!cond) throw new Error(`migrate-media: ${msg}`); };

const seed = JSON.parse(readFileSync(SEED_PATH, "utf8"));
const visualEntries = (seed.content?.visual_pages ?? []);
const copyEntries = (seed.content?.copy_home ?? []);
assert(visualEntries.length === 12, `expected 12 visual_pages in seed, found ${visualEntries.length}`);
assert(copyEntries.length === 1, `expected 1 copy_home entry in seed, found ${copyEntries.length}`);

// ---- collect referenced files ----
const refs = new Map(); // basename -> { alt? }

for (const entry of visualEntries) {
	const walk = (node) => {
		if (node === null || node === undefined) return;
		if (typeof node === "string") {
			if (node.startsWith("/media/")) refs.set(node.slice("/media/".length), { alt: "" });
			return;
		}
		if (Array.isArray(node)) return node.forEach(walk);
		if (typeof node === "object") {
			for (const [, v] of Object.entries(node)) walk(v);
		}
	};
	walk(entry.data?.puck_data);
}
for (const entry of copyEntries) {
	for (const [field, value] of Object.entries(entry.data ?? {})) {
		const file = value?.$media?.file;
		if (file) {
			const basename = file.split("/").pop();
			refs.set(basename, { alt: value.$media.alt ?? "" });
		}
	}
}
console.log(`Referenced files in seed: ${refs.size}`);

// ---- mint token ----
const bypassRes = await fetch(`${LOCAL}/_emdash/api/setup/dev-bypass?token=1&content=0`, { method: "POST" });
const bypass = await bypassRes.json();
const token = bypass?.data?.token;
assert(token, "could not mint dev-bypass token — is the dev server running?");

// ---- upload each referenced file (idempotent by content hash) ----
const mediaMap = new Map(); // basename -> { url, id, storageKey, width, height, alt, bytes }
for (const [basename, { alt }] of refs) {
	const filePath = resolve(ROOT, "public/media", basename);
	const bytes = readFileSync(filePath); // fails loudly if a referenced file is missing
	if (dryRun) {
		mediaMap.set(basename, { url: `/_emdash/api/media/file/<dry-run-${basename}>`, id: "dry", storageKey: null, width: null, height: null, alt, bytes: bytes.length });
		console.log(`  [dry-run] ${basename} (${bytes.length}B)`);
		continue;
	}
	const form = new FormData();
	form.append("file", new Blob([bytes]), basename);
	if (alt) form.append("alt", alt);
	const res = await fetch(`${LOCAL}/_emdash/api/media`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
	const json = await res.json();
	assert(res.ok && json?.success, `upload failed for ${basename} — HTTP ${res.status} ${JSON.stringify(json)}`);
	const item = json?.data?.item;
	assert(item && typeof item.id === "string", `upload returned no item id for ${basename}: ${JSON.stringify(json)}`);
	const storageKey = item?.meta?.storageKey ?? item?.storageKey ?? item?.url?.split("/").pop();
	mediaMap.set(basename, { url: item.url ?? `/_emdash/api/media/file/${storageKey}`, id: item.id, storageKey, width: item.width ?? null, height: item.height ?? null, alt: item.alt ?? alt, bytes: bytes.length });
	console.log(`  ${basename} -> ${item.url}${json?.data?.deduplicated ? " (deduped)" : ""}`);
}

// ---- rewrite local D1 visual_pages entries ----
const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
for (const entry of visualEntries) {
	const slug = entry.slug;
	const get = await fetch(`${LOCAL}/_emdash/api/content/visual_pages/${encodeURIComponent(slug)}`, { headers });
	const getJson = await get.json();
	const live = getJson?.data?.item;
	assert(getJson?.success && live, `visual_pages/${slug}: not found (HTTP ${get.status})`);
	const data = live.data ?? {};
	const puck = data.puck_data;
	let changed = 0;
	const rewriteString = (s) => {
		if (!s.startsWith("/media/")) return s;
		const basename = s.slice("/media/".length);
		const rec = mediaMap.get(basename);
		if (!rec) return s;
		changed++;
		return rec.url;
	};
	const walk = (node) => {
		if (typeof node === "string") return rewriteString(node);
		if (Array.isArray(node)) return node.map(walk);
		if (node && typeof node === "object") {
			const out = { ...node };
			for (const [k, v] of Object.entries(node)) out[k] = walk(v);
			return out;
		}
		return node;
	};
	const newPuck = walk(puck);
	if (dryRun) {
		console.log(`  [dry-run] visual_pages/${slug}: ${changed} puck_data ref(s) would be rewritten`);
		continue;
	}
	if (changed === 0) {
		console.log(`  visual_pages/${slug}: 0 refs to rewrite`);
		continue;
	}
	const put = await fetch(`${LOCAL}/_emdash/api/content/visual_pages/${live.id}`, {
		method: "PUT",
		headers,
		body: JSON.stringify({ data: { ...data, puck_data: newPuck } }),
	});
	const putJson = await put.json();
	assert(putJson?.success, `visual_pages/${slug}: PUT failed — HTTP ${put.status} ${JSON.stringify(putJson)}`);
	console.log(`  visual_pages/${slug}: ${changed} ref(s) rewritten`);
}

// ---- rewrite local D1 copy_home entry ----
const copyEntry = copyEntries[0];
const getCopy = await fetch(`${LOCAL}/_emdash/api/content/copy_home/main`, { headers });
const getCopyJson = await getCopy.json();
const copyLive = getCopyJson?.data?.item;
assert(getCopyJson?.success && copyLive, "copy_home main entry not found");
const copyData = copyLive.data ?? {};
let imageRewrites = 0;
const newCopyData = { ...copyData };
for (const [field, value] of Object.entries(copyData)) {
	const file = value?.$media?.file ?? (typeof value === "string" && value.startsWith("/media/") ? value : null);
	if (file === null) continue;
	const basename = file.split("/").pop();
	const rec = mediaMap.get(basename);
	assert(rec, `copy_home image ${field}: no media record for ${basename}`);
	if (dryRun) {
		imageRewrites++;
		continue;
	}
	newCopyData[field] = {
		id: rec.id,
		provider: "local",
		src: rec.url,
		alt: (value?.$media?.alt) ?? rec.alt ?? "",
		width: rec.width ?? undefined,
		height: rec.height ?? undefined,
	};
	// drop empty optional values
	for (const key of ["alt", "width", "height"]) if (newCopyData[field][key] === undefined || newCopyData[field][key] === "") delete newCopyData[field][key];
	imageRewrites++;
}
// $media objects are not plain strings — handle the seed's $media form
for (const [field, value] of Object.entries(copyData)) {
	if (value && typeof value === "object" && !value.$media && value.provider === "local" && typeof value.src === "string" && value.src.startsWith("/_emdash/api/media/file/")) {
		// already migrated — nothing to do
		continue;
	}
}
if (dryRun) {
	console.log(`  [dry-run] copy_home: ${imageRewrites} image field(s) would be rewritten`);
} else if (imageRewrites > 0) {
	const putCopy = await fetch(`${LOCAL}/_emdash/api/content/copy_home/${copyLive.id}`, {
		method: "PUT",
		headers,
		body: JSON.stringify({ data: newCopyData }),
	});
	const putJson = await putCopy.json();
	assert(putJson?.success, `copy_home: PUT failed — HTTP ${putCopy.status} ${JSON.stringify(putJson)}`);
	console.log(`  copy_home: ${imageRewrites} image field(s) rewritten`);
}

// ---- rewrite the seed (fresh-clone skeleton: no media files) ----
const newSeed = JSON.parse(JSON.stringify(seed));
for (const entry of newSeed.content.visual_pages) {
	const walk = (node) => {
		if (typeof node === "string" && node.startsWith("/media/")) return "";
		if (Array.isArray(node)) return node.map(walk);
		if (node && typeof node === "object") {
			const out = { ...node };
			for (const [k, v] of Object.entries(node)) out[k] = walk(v);
			return out;
		}
		return node;
	};
	entry.data.puck_data = walk(entry.data.puck_data);
}
for (const entry of newSeed.content.copy_home) {
	for (const [field, value] of Object.entries(entry.data)) {
		if (typeof value === "object" && value !== null && value.$media) delete entry.data[field];
	}
}
if (dryRun) {
	console.log("\n[dry-run] seed would be rewritten: Puck image props emptied, copy_home $media refs dropped");
} else {
	writeFileSync(SEED_PATH, JSON.stringify(newSeed, null, "\t") + "\n");
	console.log(`\nseed/seed.json: Puck mediaSrc emptied, copy_home $media refs dropped`);
}

// ---- regenerate the dimensions manifest (keyed by storageKey) ----
const dims = {};
for (const [basename, rec] of mediaMap) {
	// placeholder key in dry-run; real uploads carry a storageKey
	const key = rec.storageKey ?? `<dry-run-${basename}>`;
	if (rec.width && rec.height) dims[key] = { w: rec.width, h: rec.height, bytes: rec.bytes };
}
if (dryRun) {
	console.log("[dry-run] media-dimensions.json would be regenerated from the media library");
} else {
	writeFileSync(DIMS_PATH, JSON.stringify(dims, null, 2) + "\n");
	console.log(`media-dimensions.json: ${Object.keys(dims).length} entr(ies) keyed by storageKey`);
}

if (dryRun) {
	console.log("\nDry run — no files were written or changed in D1.");
}
