// One-shot migration: convert the home page typed collection (copy_home) to rich-text
// headings and media-backed background images. HISTORICAL — an early WP-port one-shot (2026-11). public/media/ exists again as the
// static route (Path A). Do not re-run against current content.
//
// What it does, local only (never prod):
//   1. Reads the live copy_home "main" entry.
//   2. Wraps the 14 plain-string heading/eyebrow fields in a single-block Portable Text array.
//   3. Uploads the 7 fixed media files from public/media/ to the local media library
//      (idempotent — the server dedupes by content hash).
//   4. PUTS the updated entry (heading PTs + 7 image values) to the local D1.
//   5. Rewrites the copy_home block in seed/seed.json so a fresh install matches:
//      heading fields become portableText (data = the same PT arrays) and the image
//      fields become $media references to the same files.
//
// Run with the dev server on :3000:
//   node scripts/migrate-home-rich-copy.mjs [--dry-run]
//
// The script is fail-loud: a missing/changed structure throws rather than mis-mapping copy.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LOCAL = "http://127.0.0.1:3000";
const dryRun = process.argv.includes("--dry-run");

// 14 plain-string fields that become portableText (headings + hero eyebrow).
const HEADING_FIELDS = [
	"hero_eyebrow",
	"hero_title",
	"intro_h2",
	"about_h2",
	"services_heading",
	"card_1_heading",
	"card_2_heading",
	"card_3_heading",
	"paradigm_h2",
	"faq_h2",
	"faq_h3",
	"practices_h2",
	"practices_list_h3",
	"practices_not_h3",
];

// 7 background photos: [field, file, alt]
const IMAGE_FIELDS = [
	["hero_image", "public/media/rainbow-hands-with-fingers-homepage.webp", "Hands glimmering in rainbow awesomeness."],
	["about_image", "public/media/Screen-Shot-2025-01-03-at-11.37.11-AM.webp", "Liz trekking it through the mountains."],
	["paradigm_image", "public/media/IMG_7173-3.jpg", ""],
	["practices_image", "public/media/pexels-alliefeeley-20671757-scaled.jpg", "An image with a note - You are enough."],
	["card_1_image", "public/media/coffee-and-laptop-1.webp", ""],
	["card_2_image", "public/media/Final-Family-Con.webp", ""],
	["card_3_image", "public/media/Final-Training-arc.webp", ""],
];

const IMAGE_FIELD_LABELS = {
	hero_image: "Hero photo",
	about_image: "About photo",
	paradigm_image: "Shifting the Paradigm photo",
	practices_image: "Practices photo",
	card_1_image: "Card 1 photo",
	card_2_image: "Card 2 photo",
	card_3_image: "Card 3 photo",
};

function assert(cond, msg) {
	if (!cond) throw new Error(`migrate-home-rich-copy: ${msg}`);
}

const isPT = (v) => Array.isArray(v) && v[0] && typeof v[0] === "object" && v[0]._type === "block";

const pt = (text, marks = []) => [
	{
		_type: "block",
		_key: "k1",
		style: "normal",
		markDefs: [],
		children: [{ _type: "span", _key: "k1s1", text, marks: [...marks] }],
	},
];

// ---------- fetch live entry ----------
const bypassRes = await fetch(`${LOCAL}/_emdash/api/setup/dev-bypass?token=1&content=0`, { method: "POST" });
const bypass = await bypassRes.json();
const token = bypass?.data?.token;
assert(token, "could not mint local token — is the dev server running on :3000?");

const entryRes = await fetch(`${LOCAL}/_emdash/api/content/copy_home/main`, {
	headers: { Authorization: `Bearer ${token}` },
});
const entryJson = await entryRes.json();
const item = entryJson?.data?.item;
assert(item, "copy_home main entry not found — has the local entry been seeded already?");
const entryId = item.id;
assert(entryId, "copy_home main entry has no id");
const data = item.data ?? {};
console.log(`copy_home main entry: id=${entryId} status=${item.status}`);

// ---------- apply schema changes (idempotent) ----------
// Headings: string -> portableText. Images: 7 new image fields.
const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

async function fieldExists(slug) {
	const res = await fetch(`${LOCAL}/_emdash/api/schema/collections/copy_home/fields/${slug}`, { headers: { Authorization: `Bearer ${token}` } });
	return res.ok;
}

async function getField(slug) {
	const res = await fetch(`${LOCAL}/_emdash/api/schema/collections/copy_home/fields/${slug}`, { headers: { Authorization: `Bearer ${token}` } });
	if (!res.ok) return null;
	const json = await res.json();
	return json?.data?.item ?? null;
}

if (dryRun) {
	console.log("dry-run: skipping schema changes");
} else {
	const auth = { Authorization: `Bearer ${token}` };
	const original = {}; // slug -> original field metadata (for rollback)
	const applied = []; // fields deleted but not yet confirmed re-created (for rollback)
	try {
		// string -> portableText is blocked by the registry (column type TEXT -> JSON),
		// so the documented manual path is delete + recreate. Metadata is captured first.
		for (const field of HEADING_FIELDS) {
			const existing = await getField(field);
			if (!existing) throw new Error(`schema: field ${field} not found in copy_home`);
			if (existing.type === "portableText") {
				console.log(`  schema: ${field} already portableText (skip)`);
				continue;
			}
			assert(existing.type === "string", `schema: ${field} is type ${existing.type}, expected string`);
			original[field] = { label: existing.label, required: existing.required === true, sortOrder: existing.sortOrder };
			console.log(`  schema: ${field}: delete (string -> portableText)`);
			const del = await fetch(`${LOCAL}/_emdash/api/schema/collections/copy_home/fields/${field}`, {
				method: "DELETE",
				headers: auth,
			});
			const delJson = await del.json();
			assert(del.ok && delJson?.success, `schema: DELETE ${field} failed: HTTP ${del.status} ${JSON.stringify(delJson)}`);
			applied.push(field);
			const post = await fetch(`${LOCAL}/_emdash/api/schema/collections/copy_home/fields`, {
				method: "POST",
				headers,
				body: JSON.stringify({
					slug: field,
					label: existing.label,
					type: "portableText",
					required: original[field].required,
					sortOrder: original[field].sortOrder,
				}),
			});
			const postJson = await post.json();
			assert(post.ok && postJson?.success, `schema: POST ${field} failed: HTTP ${post.status} ${JSON.stringify(postJson)}`);
			console.log(`  schema: ${field} re-created as portableText`);
		}
		for (const [field] of IMAGE_FIELDS) {
			if (await fieldExists(field)) {
				console.log(`  schema: ${field} already exists (skip)`);
				continue;
			}
			const res = await fetch(`${LOCAL}/_emdash/api/schema/collections/copy_home/fields`, {
				method: "POST",
				headers,
				body: JSON.stringify({
					slug: field,
					label: IMAGE_FIELD_LABELS[field],
					type: "image",
				}),
			});
			const json = await res.json();
			assert(res.ok && json?.success, `schema: POST ${field} failed: HTTP ${res.status} ${JSON.stringify(json)}`);
			console.log(`  schema: added ${field} (image)`);
		}
	} catch (err) {
		// Roll back: recreate the deleted fields as strings with their original
		// metadata, then restore the entry's original heading data.
		console.error(`schema apply failed: ${err.message}`);
		for (const field of applied.reverse()) {
			try {
				const snap = original[field];
				await fetch(`${LOCAL}/_emdash/api/schema/collections/copy_home/fields`, {
					method: "POST",
					headers,
					body: JSON.stringify({ slug: field, label: snap.label, type: "string", required: snap.required, sortOrder: snap.sortOrder }),
				});
				console.log(`  rollback: re-created ${field} as string`);
			} catch (e) { console.error(`  rollback: could not restore ${field}: ${e.message}`); }
		}
		try {
			await fetch(`${LOCAL}/_emdash/api/content/copy_home/${entryId}`, {
				method: "PUT",
				headers,
				body: JSON.stringify({ data }),
			});
			console.log("  rollback: entry re-PUT with original heading data");
		} catch (e) { console.error(`  rollback: entry restore failed: ${e.message}`); }
		throw new Error(`${err.message} (rollback attempted — see above)`);
	}
}

// ---------- convert headings ----------
const next = { ...data };
for (const field of HEADING_FIELDS) {
	const v = next[field];
	if (isPT(v)) {
		console.log(`  ${field}: already Portable Text (skip)`);
		continue;
	}
	assert(typeof v === "string" && v.trim(), `${field}: expected a non-blank string, got ${typeof v}`);
	// practices_not_h3 rendered bolded before; fold the bold into the content so it
	// survives the string→PT conversion (and shows in the visitor HTML too).
	next[field] = field === "practices_not_h3" ? pt(v.trim(), ["strong"]) : pt(v.trim());
	console.log(`  ${field}: wrapped string (${v.trim().length} chars)`);
}

// ---------- upload images ----------
const imageData = {};
for (const [field, file] of IMAGE_FIELDS) {
	const local = resolve(ROOT, file);
	const bytes = await readFileSync(local);
	const alt = altOf(file);
	let value;
	if (dryRun) {
		value = { provider: "local", alt, width: 0, height: 0, meta: { storageKey: "<dry-run>" } };
		console.log(`  ${field}: dry-run upload (${file})`);
	} else {
		const form = new FormData();
		form.append("file", new Blob([bytes]), file.split("/").pop());
		if (alt) form.append("alt", alt);
		const res = await fetch(`${LOCAL}/_emdash/api/media`, {
			method: "POST",
			headers: { Authorization: `Bearer ${token}` },
			body: form,
		});
		const json = await res.json();
		assert(res.ok && json?.success, `${field}: media upload failed — HTTP ${res.status} ${JSON.stringify(json)}`);
		const rec = json.data.item;
		assert(rec && typeof rec.id === "string", `${field}: upload returned no item id`);
		value = {
			id: rec.id,
			provider: "local",
			src: rec.url,
			alt: rec.alt ?? alt,
			width: rec.width,
			height: rec.height,
		};
		console.log(`  ${field}: media ${rec.id} (${rec.filename})`);
	}
	imageData[field] = value;
	next[field] = value;
}

function altOf(file) {
	const row = IMAGE_FIELDS.find((r) => r[1] === file);
	return row ? row[2] : "";
}

// ---------- PUT the entry ----------
if (dryRun) {
	console.log("dry-run: not PUTting to local D1");
} else {
	const put = await fetch(`${LOCAL}/_emdash/api/content/copy_home/${entryId}`, {
		method: "PUT",
		headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
		body: JSON.stringify({ data: next }),
	});
	const putJson = await put.json();
	assert(put.ok && putJson?.success, `PUT entry failed: HTTP ${put.status} ${JSON.stringify(putJson)}`);
	console.log("local copy_home: entry updated");

	// Promote the draft revision the PUT creates to live. Without this the
	// migrated content sits in an unpublished draft and the public site renders
	// the empty live entry (500).
	const publish = await fetch(`${LOCAL}/_emdash/api/content/copy_home/${entryId}/publish`, {
		method: "POST",
		headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
		body: JSON.stringify({}),
	});
	const publishJson = await publish.json();
	assert(publish.ok && publishJson?.success, `publish entry failed: HTTP ${publish.status} ${JSON.stringify(publishJson)}`);
	console.log("local copy_home: entry published");
}

// ---------- rewrite the seed copy_home block ----------
// The seed's demo entry mirrors the live entry, but images use $media references
// (so a fresh install uploads them) instead of live media-record values.
const seedImages = {};
for (const [field, file, alt] of IMAGE_FIELDS) {
	const seedValue = { $media: { file } };
	if (alt) seedValue.$media.alt = alt;
	seedImages[field] = seedValue;
}

const seedData = { ...next };
for (const [field] of IMAGE_FIELDS) seedData[field] = seedImages[field];

const seedPath = resolve(ROOT, "seed/seed.json");
let seed = readFileSync(seedPath, "utf8");

// 1. Field types: the 14 heading fields become portableText.
for (const field of HEADING_FIELDS) {
	const slug = `"slug": "${field}"`;
	const at = seed.indexOf(slug);
	assert(at !== -1, `seed: could not find ${slug} in the collections section`);
	// stay inside the copy_home collection only (it comes after the first "copy_home")
	const collectionsAt = seed.indexOf('"collections":');
	assert(at > collectionsAt, `seed: ${slug} not inside collections section`);
	const typeAt = seed.indexOf('"type": "string"', at);
	if (typeAt === -1 || typeAt >= at + 400) {
		// already converted (its own type reads "portableText") or the structure changed
		const anyTypeAt = seed.indexOf('"type": "', at);
		assert(anyTypeAt !== -1 && anyTypeAt < at + 400, `seed: could not find type for ${field}`);
		continue;
	}
	seed = seed.slice(0, typeAt) + '"type": "portableText"' + seed.slice(typeAt + '"type": "string"'.length);
}

// 2. Add the 7 image fields at the end of the copy_home fields array.
const copyHomeFieldsAt = seed.indexOf('"slug": "copy_home"');
assert(copyHomeFieldsAt !== -1, "seed: copy_home not found");
const fieldsAt = seed.indexOf('"fields": [', copyHomeFieldsAt);
assert(fieldsAt !== -1, "seed: copy_home fields array not found");
let depth = 0;
let inStr = false;
let esc = false;
let arrayStart = -1;
let arrayEnd = -1;
for (let i = fieldsAt; i < seed.length; i++) {
	const ch = seed[i];
	if (inStr) {
		if (esc) esc = false;
		else if (ch === "\\") esc = true;
		else if (ch === '"') inStr = false;
		continue;
	}
	if (ch === '"') inStr = true;
	else if (ch === "[") { depth++; if (arrayStart === -1) arrayStart = i; }
	else if (ch === "]") { depth--; if (depth === 0) { arrayEnd = i; break; } }
}
assert(arrayEnd !== -1 && arrayStart !== -1, "seed: could not match copy_home fields array");

const existing = seed.slice(arrayStart, arrayEnd + 1);
if (!existing.includes('"hero_image"')) {
	const insert =
		",\n" +
		IMAGE_FIELDS.map(([field]) => {
			const label = IMAGE_FIELD_LABELS[field];
			return `\t\t\t{\n\t\t\t\t"slug": "${field}",\n\t\t\t\t"label": "${label}",\n\t\t\t\t"type": "image"\n\t\t\t}`;
		}).join(",\n");
	// existing ends with "]" (the fields array); drop it, keep everything before it.
	const inner = existing.trimEnd().slice(0, -1).trimEnd();
	const newFields = inner + insert + "\n\t\t]";
	seed = seed.slice(0, arrayStart) + newFields + seed.slice(arrayEnd + 1);
	console.log("seed: added 7 image fields to copy_home");
} else {
	console.log("seed: image fields already present (skip)");
}

// 3. Rewrite the copy_home demo entry in the content section.
const oldBlockStart = seed.indexOf('\t\t"copy_home": [');
assert(oldBlockStart !== -1, "seed: copy_home demo entry block not found in content section");
const arrayStart2 = seed.indexOf("[", oldBlockStart);
let depth2 = 0; inStr = false; esc = false;
let arrayEnd2 = -1;
for (let i = arrayStart2; i < seed.length; i++) {
	const ch = seed[i];
	if (inStr) {
		if (esc) esc = false;
		else if (ch === "\\") esc = true;
		else if (ch === '"') inStr = false;
		continue;
	}
	if (ch === '"') inStr = true;
	else if (ch === "[") depth2++;
	else if (ch === "]") { depth2--; if (depth2 === 0) { arrayEnd2 = i; break; } }
}
assert(arrayEnd2 !== -1, "seed: could not match copy_home demo entry array");
let cut = arrayEnd2 + 1;
if (seed[cut] === ",") cut++;
if (seed[cut] === "\n") cut++;
const block = '\t\t"copy_home": [\n' + JSON.stringify(
	{ id: "copy_home_main", slug: "main", status: "published", data: seedData },
	null,
	"\t",
)
	.split("\n")
	.map((l) => "\t" + l)
	.join("\n") + "\n\t],\n";
seed = seed.slice(0, oldBlockStart) + block + seed.slice(cut);

const wantSeedFile = process.argv.includes("--seed-out")
	? process.argv[process.argv.indexOf("--seed-out") + 1]
	: null;
if (wantSeedFile) {
	writeFileSync(wantSeedFile, seed);
	console.log(`seed written to ${wantSeedFile}`);
} else if (dryRun) {
	console.log("dry-run: not writing seed/seed.json");
} else {
	writeFileSync(seedPath, seed);
	console.log("seed/seed.json: demo entry rewritten (heading PTs + $media images)");
}
