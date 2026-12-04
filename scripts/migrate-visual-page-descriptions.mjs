// One-shot migration: update the live `visual_pages` descriptions for the three
// pages whose seed copy improved in f0b0ad9 (bio / mutual-aid-fund / accessibility).
//
// The seed is a first-boot bootstrap that never re-applies to an initialized DB,
// so the improved descriptions live in the seed only — this script is what
// actually pushes them into the live local content (the dev server on :3000).
//
// What it does, local only (never prod):
//   1. Mints a dev-bypass token from the local dev server.
//   2. Reads the three entries (verified by slug + expected title).
//   3. Snapshots the current descriptions to a recovery file.
//   4. PUTs the new description and publishes the draft revision.
//
// Usage (with the dev server on :3000):
//   node scripts/migrate-visual-page-descriptions.mjs          # dry run
//   node scripts/migrate-visual-page-descriptions.mjs --apply  # write + publish
//
// It is fail-loud: any mismatch (missing entry, wrong title, old value not the
// long-known old one) throws before anything is written. Nothing here touches
// production.
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LOCAL = "http://127.0.0.1:3000";
const dryRun = !process.argv.includes("--apply");

// Exactly the strings committed in seed/seed.json (f0b0ad9). Re-check them
// against the seed before trusting this script.
const TARGETS = [
	{
		slug: "bio",
		title: "Who We Are",
		description:
			"Who We Are — Liz is a disability doula, community care worker and advocate, offering neuro-affirming support for autistic and disabled people.",
	},
	{
		slug: "mutual-aid-fund",
		title: "Mutual Aid Fund",
		description:
			"Mutual Aid Fund — community care through redistribution of individualized wealth, offering reduced rates to people with less financial means.",
	},
	{
		slug: "accessibility",
		title: "Accessibility",
		description:
			"Accessibility — Held in Humanity commits to continuously improving the accessibility of this site and its services, for everyone who uses them.",
	},
];

// The old descriptions, exactly what production/local live today (verified live
// on 2026-12-03). If an entry no longer carries its old description, something
// changed and we must not clobber it silently.
const EXPECTED_OLD = new Map([
	["bio", "Liz — Disability Doula, Community Care Worker, and Advocate."],
	["mutual-aid-fund", "Mutual Aid Fund — redistributing wealth to offer accessible services."],
	["accessibility", "Held in Humanity's accessibility commitment and disclaimer."],
]);

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

function stripSystem(data) {
	const out = {};
	for (const [k, v] of Object.entries(data ?? {})) {
		if (k === "id" || k === "terms") continue;
		out[k] = v;
	}
	return out;
}

async function api(token, method, path, body) {
	const res = await fetch(`${LOCAL}/_emdash/api${path}`, {
		method,
		headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
		body: body ? JSON.stringify(body) : undefined,
	});
	const text = await res.text();
	let json;
	try { json = text ? JSON.parse(text) : {}; } catch { throw new Error(`${method} ${path} -> HTTP ${res.status} (non-JSON)`); }
	if (!res.ok) throw new Error(`${method} ${path} -> HTTP ${res.status} ${text}`);
	return json;
}

const bypassRes = await fetch(`${LOCAL}/_emdash/api/setup/dev-bypass?token=1&content=0`, { method: "POST" });
const bypass = await bypassRes.json();
const token = bypass?.data?.token ?? bypass?.token;
assert(token, "could not mint local dev-bypass token — is the dev server running on :3000?");

const recovery = {};
const actions = [];
for (const target of TARGETS) {
	const entryRes = await api(token, "GET", `/content/visual_pages/${encodeURIComponent(target.slug)}`);
	const item = entryRes?.data?.item ?? entryRes?.item ?? entryRes;
	assert(item, `${target.slug}: entry not found`);
	const data = item.data ?? {};
	assert(data.title === target.title, `${target.slug}: expected title ${JSON.stringify(target.title)}, got ${JSON.stringify(data.title)}`);
	const old = data.description ?? "";
	const expectedOld = EXPECTED_OLD.get(target.slug);
	assert(old === expectedOld, `${target.slug}: description is ${JSON.stringify(old)}, expected old ${JSON.stringify(expectedOld)} — refusing to clobber an entry that changed since this script was written`);
	assert(target.description.length <= 160, `${target.slug}: new description is ${target.description.length} chars (max 160)`);
	recovery[target.slug] = { title: data.title, oldDescription: old };
	actions.push({ target, item, data });
}

if (dryRun) {
	console.log(`dry-run (no writes). ${actions.length} entry(ies) would be updated:\n`);
	for (const { target, item, data } of actions) {
		console.log(`  ${target.slug} (id=${item.id})`);
		console.log(`    old ${data.description.length} chars: ${JSON.stringify(data.description)}`);
		console.log(`    new ${target.description.length} chars: ${JSON.stringify(target.description)}\n`);
	}
	console.log("nothing written. Re-run with --apply to write + publish.");
	process.exit(0);
}

// Write the recovery snapshot first — if any later write fails, the old values
// are on disk.
const recoveryPath = join(ROOT, ".tmp-visual-page-descriptions.json");
writeFileSync(recoveryPath, JSON.stringify(recovery, null, 2) + "\n");
console.log(`recovery snapshot written (old descriptions, not the new): ${recoveryPath}`);

const done = [];
try {
	for (const { target, item, data } of actions) {
		const next = stripSystem({ ...data, description: target.description });
		const put = await api(token, "PUT", `/content/visual_pages/${encodeURIComponent(item.id)}`, { data: next });
		assert(put?.success !== false, `${target.slug}: PUT failed: ${JSON.stringify(put)}`);
		const pub = await api(token, "POST", `/content/visual_pages/${encodeURIComponent(item.id)}/publish`, {});
		assert(pub?.success !== false, `${target.slug}: publish failed: ${JSON.stringify(pub)}`);
		done.push(target.slug);
		console.log(`  updated + published: ${target.slug} (id=${item.id})`);
	}
} catch (err) {
	console.error(`failed: ${err.message}`);
	console.error(`completed before failure: ${done.length ? done.join(", ") : "(none)"}`);
	console.error(`recovery snapshot: ${recoveryPath}`);
	process.exit(1);
}

console.log(`done (${done.length}/${actions.length} published).`);
console.log(`recovery snapshot (old descriptions): ${recoveryPath} — delete it once you have verified the new descriptions render`);
