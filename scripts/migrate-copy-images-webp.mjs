#!/usr/bin/env node
// Rewrite copy_home image refs (and any .jpg/.jpeg/.png media refs) to .webp
// in the local D1, then publish. Dry-run by default.
import { mintToken } from "./lib-visual-page.mjs";

const LOCAL = process.env.VISUAL_PAGE_LOCAL || "http://127.0.0.1:3000";
const DRY = !process.argv.includes("--apply");

const token = await mintToken(LOCAL);
const listRes = await fetch(`${LOCAL}/_emdash/api/content/copy_home?limit=10`, {
	headers: { Authorization: `Bearer ${token}` },
});
const list = await listRes.json();
const items = list?.data?.items ?? [];
console.log(`copy_home items: ${items.length}`);

for (const entry of items) {
	const before = JSON.stringify(entry.data ?? entry);
	const after = before.replace(/\/media\/([\w.-]+)\.(?:jpe?g|png)/gi, (m, stem) => `/media/${stem}.webp`);
	if (after === before) { console.log(`no refs to rewrite for ${entry.slug}`); continue; }
	const next = JSON.parse(after);
	console.log(`${DRY ? "would update" : "updating"} ${entry.slug}`);
	if (DRY) continue;
	const put = await fetch(`${LOCAL}/_emdash/api/content/copy_home/${entry.id}`, {
		method: "PUT",
		headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
		body: JSON.stringify({ data: next }),
	});
	if (!put.ok) throw new Error(`PUT failed — HTTP ${put.status} ${(await put.text()).slice(0, 300)}`);
	const pub = await fetch(`${LOCAL}/_emdash/api/content/copy_home/${entry.id}/publish`, {
		method: "POST",
		headers: { Authorization: `Bearer ${token}` },
	});
	if (!pub.ok) throw new Error(`publish failed — HTTP ${pub.status}`);
	console.log(`  published ${entry.slug}`);
}
console.log(`${DRY ? "dry run" : "done"}`);
