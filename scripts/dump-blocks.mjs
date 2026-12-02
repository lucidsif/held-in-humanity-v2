#!/usr/bin/env node
// Dump a page's block structure (top-level blocks + band/row children) from a local D1.
// Usage: node scripts/dump-blocks.mjs <slug> [--d1 <path>]
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";

const slug = process.argv[2];
const args = process.argv.slice(3);
const d1Idx = args.indexOf("--d1");
const dbPath =
	d1Idx !== -1
		? args[d1Idx + 1]
		: join(
				process.cwd(),
				".wrangler/state/v3/d1/miniflare-D1DatabaseObject/e7352547963de7050bd7d94658afc4fe78b61811b7815da12d90be8e863abf4d.sqlite"
			);

const db = new DatabaseSync(dbPath, { readOnly: true });
const row = db.prepare("SELECT content FROM ec_pages WHERE slug = ?").get(slug);
if (!row) {
	console.error("no page with slug:", slug);
	process.exit(1);
}
const parsed = JSON.parse(row.content);
for (const b of parsed) {
	const type = b._type;
	if (type === "band") {
		const attrs = Object.keys(b)
			.filter((k) => !["_type", "_key", "children"].includes(k))
			.map((k) => `${k}=${JSON.stringify(b[k])}`)
			.join(" ");
		console.log(`BAND ${b._key} variant=${b.variant} ${attrs}`);
		for (const c of b.children || []) {
			if (c._type === "block") {
				const text = (c.children || []).map((x) => x.text || "").join(" ");
				console.log(`   block ${c._key} ${c.style} hc=${c.headingColor || "-"} tc=${c.textColor || "-"} | ${text.slice(0, 90)}`);
			} else if (c._type === "cta") {
				console.log(`   cta ${c._key} ${(c.items || []).map((i) => i.label).join(", ")}`);
			} else if (c._type === "cards") {
				console.log(`   cards ${c._key} ${(c.columns || []).length} cols`);
			} else {
				console.log(`   ${c._type} ${c._key}`);
			}
		}
	} else if (type === "row") {
		const attrs = Object.keys(b)
			.filter((k) => !["_type", "_key", "children"].includes(k))
			.map((k) => `${k}=${JSON.stringify(b[k])}`)
			.join(" ");
		console.log(`ROW ${b._key} ${attrs}`);
		for (const c of b.children || []) {
			if (c._type === "block") {
				const text = (c.children || []).map((x) => x.text || "").join(" ");
				console.log(`   block ${c._key} ${c.style} hc=${c.headingColor || "-"} tc=${c.textColor || "-"} | ${text.slice(0, 90)}`);
			} else if (c._type === "cta") {
				console.log(`   cta ${c._key} ${(c.items || []).map((i) => i.label).join(", ")}`);
			}
		}
	} else {
		console.log(`TOP ${type} ${b._key}`);
	}
}
db.close();
