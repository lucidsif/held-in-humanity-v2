#!/usr/bin/env node
// scripts/migrate-images-webp.mjs — rewrite Puck image refs in the local D1 to
// the display-sized .webp versions (the build-time seed already references
// .webp after scripts/media-webp.mjs). Idempotent: only entries whose
// puck_data still references a .jpg/.jpeg/.png get rewritten (PUT + publish).
//
// Usage: node scripts/migrate-images-webp.mjs [--dry-run]
import { mintToken } from "./lib-visual-page.mjs";

const LOCAL = process.env.VISUAL_PAGE_LOCAL || "http://127.0.0.1:3000";
const DRY = process.argv.includes("--dry-run");

const token = await mintToken(LOCAL);
const listRes = await fetch(`${LOCAL}/_emdash/api/content/visual_pages?limit=50`, {
	headers: { Authorization: `Bearer ${token}` },
});
const list = await listRes.json();
const items = (list?.data?.items ?? []).filter((e) => e.status === "published");

let changed = 0;
for (const entry of items) {
	const before = JSON.stringify(entry.data);
	// Rewrite any .jpg/.jpeg/.png media refs to the sibling .webp version.
	const after = before.replace(/\/media\/([\w.-]+)\.(?:jpe?g|png)/gi, (m, stem) => `/media/${stem}.webp`);
	if (after === before) continue;
	const nextData = JSON.parse(after);
	changed += 1;
	console.log(`${DRY ? "would update" : "updating"} ${entry.slug} (id=${entry.id})`);
	if (DRY) continue;
	const put = await fetch(`${LOCAL}/_emdash/api/content/visual_pages/${entry.id}`, {
		method: "PUT",
		headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
		body: JSON.stringify({ data: nextData }),
	});
	if (!put.ok) {
		const text = await put.text();
		throw new Error(`PUT ${entry.slug} failed — HTTP ${put.status} ${text.slice(0, 300)}`);
	}
	const pub = await fetch(`${LOCAL}/_emdash/api/content/visual_pages/${entry.id}/publish`, {
		method: "POST",
		headers: { Authorization: `Bearer ${token}` },
	});
	if (!pub.ok) throw new Error(`publish ${entry.slug} failed — HTTP ${pub.status}`);
	console.log(`  published ${entry.slug}`);
}

console.log(`${changed} entr${changed === 1 ? "y" : "ies"} updated${DRY ? " (dry run)" : ""}`);
