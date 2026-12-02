#!/usr/bin/env node
// scripts/reseed-local-content.mjs — content-only prod → local import (remote D1 → local miniflare D1).
//
// Re-seeds the local D1 so local dev mirrors production after the owner edits
// production content. One-way: production → local. Local edits never leave
// this machine — local state is never deployed, and the only prod-write paths
// are the admin UI against production (host terminal) or the SQL import —
// never a script like this one.
//
// Content-only allowlist — mirrors scripts/import-local-content.mjs and the
// production import in docs/CLOUDFLARE-MIGRATION.md:
//   - ec_pages (all rows — includes the homepage-2 entry)
//   - taxonomies (category taxonomy)
//   - _emdash_menus + _emdash_menu_items (the main menu only)
//   - options (site:title, site:tagline)
// Skipped: contact_messages (visitor PII), users/auth, posts, media records.
//
// Prerequisites (run from the host terminal — the pi-t3 sandbox cannot reach
// the remote D1):
//   npx wrangler d1 execute held-in-humanity-db --remote --env production \
//     --command "SELECT id, slug, status, title, content, created_at, updated_at, published_at, scheduled_at, version, locale, deleted_at, live_revision_id, draft_revision_id, translation_group, primary_byline_id, author_id FROM ec_pages" --json \
//     > .scratch/prod-pages.json
//   npx wrangler d1 execute held-in-humanity-db --remote --env production \
//     --command "SELECT id, name, slug, label, parent_id, data, locale, translation_group, sort_order FROM taxonomies" --json \
//     > .scratch/prod-taxonomies.json
//   npx wrangler d1 execute held-in-humanity-db --remote --env production \
//     --command "SELECT id, name, label, created_at, updated_at, locale, translation_group FROM _emdash_menus WHERE name = 'main'" --json \
//     > .scratch/prod-menus.json
//   npx wrangler d1 execute held-in-humanity-db --remote --env production \
//     --command "SELECT id, menu_id, parent_id, sort_order, type, reference_collection, reference_id, custom_url, label, title_attr, target, css_classes, created_at, locale, translation_group FROM _emdash_menu_items WHERE menu_id IN (SELECT id FROM _emdash_menus WHERE name = 'main')" --json \
//     > .scratch/prod-menu-items.json
//   npx wrangler d1 execute held-in-humanity-db --remote --env production \
//     --command "SELECT name, value FROM options WHERE name IN ('site:title', 'site:tagline')" --json \
//     > .scratch/prod-options.json
//
// Usage: node scripts/reseed-local-content.mjs [--dry-run]
//
// Idempotent: re-running deletes and re-inserts the imported rows in one
// transaction. A backup of the local D1 is written to .scratch/ before any
// write.

import { DatabaseSync } from "node:sqlite";
import { readdirSync, mkdirSync, cpSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
// Overridable for testing: point at a scratch state dir instead of .wrangler/state.
const STATE_DIR = process.env.EMDASH_LOCAL_STATE_DIR || join(ROOT, ".wrangler", "state", "v3", "d1", "miniflare-D1DatabaseObject");
const BACKUP_DIR = join(ROOT, ".scratch");
const dryRun = process.argv.includes("--dry-run");

// ---- locate the local D1 that actually holds the EmDash schema ----
// The miniflare state directory can hold several .sqlite files; pick the one
// that has the ec_pages table (empty shells from preview/dev runs are ignored).
let candidates = [];
try {
	candidates = readdirSync(STATE_DIR).filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite");
} catch {
	console.error(`No local D1 directory found at ${STATE_DIR}. Start the dev server first (pnpm dev), then re-run.`);
	process.exit(1);
}
if (candidates.length === 0) {
	console.error(`No local D1 found in ${STATE_DIR}. Start the dev server first (pnpm dev), then re-run.`);
	process.exit(1);
}
const real = [];
for (const f of candidates) {
	const path = join(STATE_DIR, f);
	try {
		const db = new DatabaseSync(path, { readOnly: true });
		const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'ec_pages'").all();
		db.close();
		if (tables.length) real.push(path);
	} catch {
		// unreadable / empty file — ignore
	}
}
if (real.length !== 1) {
	console.error(
		`Expected exactly one local D1 with an ec_pages table; found ${real.length}: ${real.map((p) => p.split("/").pop()).join(", ") || "(none)"}. Aborting.`
	);
	process.exit(1);
}
const NEW_DB = real[0];

// ---- load the prod dumps ----
function loadDump(name) {
	const file = join(ROOT, ".scratch", name);
	let parsed;
	try {
		parsed = JSON.parse(readFileSync(file, "utf8"));
	} catch (err) {
		console.error(`Cannot read prod dump ${file} — run the wrangler command shown at the top of this script first. (${err.message})`);
		process.exit(1);
	}
	// wrangler --json prints an array of per-statement result objects; tolerate
	// a bare object with `results`, or a bare row array.
	const rows = Array.isArray(parsed)
		? Array.isArray(parsed[0]?.results)
			? parsed[0].results
			: Array.isArray(parsed[0])
				? parsed[0]
				: (parsed[0]?.results ?? parsed)
		: Array.isArray(parsed.results)
			? parsed.results
			: Array.isArray(parsed)
				? parsed
				: [];
	if (!Array.isArray(rows)) {
		console.error(`Prod dump ${file} did not contain a row array — see the parser in scripts/reseed-local-content.mjs.`);
		process.exit(1);
	}
	return rows;
}

const pages = loadDump("prod-pages.json");
const taxonomy = loadDump("prod-taxonomies.json");
const menus = loadDump("prod-menus.json");
const menuItems = loadDump("prod-menu-items.json");
const options = loadDump("prod-options.json");

console.log(`Prod dump: ${pages.length} pages, ${taxonomy.length} taxonomy rows, ${menus.length} main menu, ${menuItems.length} menu items, ${options.length} settings`);
console.log(`Target local D1: ${NEW_DB}`);
if (dryRun) {
	console.log("[dry-run] nothing written");
	process.exit(0);
}

// ---- safety backup of the local D1 ----
mkdirSync(BACKUP_DIR, { recursive: true });
const backup = join(BACKUP_DIR, `local-d1.backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.sqlite`);
cpSync(NEW_DB, backup);
console.log(`Backed up local D1 → ${backup}`);

const newDb = new DatabaseSync(NEW_DB);
newDb.exec("BEGIN");
try {
	// Pages: the fresh D1 holds the previously-imported rows, so clear and re-insert.
	newDb.exec("DELETE FROM ec_pages");
	const insPage = newDb.prepare(`INSERT INTO ec_pages
		(id, slug, status, title, content, created_at, updated_at, published_at, scheduled_at, version, locale, deleted_at, live_revision_id, draft_revision_id, translation_group, primary_byline_id, author_id)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
	for (const p of pages) {
		insPage.run(p.id, p.slug, p.status, p.title, p.content, p.created_at, p.updated_at, p.published_at, p.scheduled_at, p.version, p.locale, p.deleted_at, p.live_revision_id, p.draft_revision_id, p.translation_group, p.primary_byline_id, p.author_id);
	}

	// Settings: insert/replace only the two site settings (skip auth/setup state).
	const delOpt = newDb.prepare("DELETE FROM options WHERE name = ?");
	const insOpt = newDb.prepare("INSERT INTO options (name, value) VALUES (?, ?)");
	for (const o of options) {
		delOpt.run(o.name);
		insOpt.run(o.name, o.value);
	}

	// Taxonomy: replace the local seed's taxonomy with production's.
	newDb.exec("DELETE FROM taxonomies");
	const insTax = newDb.prepare(
		"INSERT INTO taxonomies (id, name, slug, label, parent_id, data, locale, translation_group, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
	);
	for (const t of taxonomy) {
		insTax.run(t.id, t.name, t.slug, t.label, t.parent_id, t.data, t.locale, t.translation_group, t.sort_order);
	}

	// Menus: drop the demo "primary" menu and any previously-imported main menu,
	// re-insert only production's main menu.
	newDb.exec("DELETE FROM _emdash_menu_items WHERE menu_id IN (SELECT id FROM _emdash_menus WHERE name = 'main')");
	newDb.exec("DELETE FROM _emdash_menu_items WHERE menu_id NOT IN (SELECT id FROM _emdash_menus WHERE name = 'main')");
	newDb.exec("DELETE FROM _emdash_menus WHERE name <> 'main'");
	newDb.exec("DELETE FROM _emdash_menus WHERE name = 'main'");
	const insMenu = newDb.prepare(
		"INSERT INTO _emdash_menus (id, name, label, created_at, updated_at, locale, translation_group) VALUES (?, ?, ?, ?, ?, ?, ?)"
	);
	const insItem = newDb.prepare(
		"INSERT INTO _emdash_menu_items (id, menu_id, parent_id, sort_order, type, reference_collection, reference_id, custom_url, label, title_attr, target, css_classes, created_at, locale, translation_group) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
	);
	for (const m of menus) {
		insMenu.run(m.id, m.name, m.label, m.created_at, m.updated_at, m.locale, m.translation_group);
	}
	for (const it of menuItems) {
		insItem.run(it.id, it.menu_id, it.parent_id, it.sort_order, it.type, it.reference_collection, it.reference_id, it.custom_url, it.label, it.title_attr, it.target, it.css_classes, it.created_at, it.locale, it.translation_group);
	}

	newDb.exec("COMMIT");
} catch (err) {
	newDb.exec("ROLLBACK");
	throw err;
}
newDb.close();
console.log(`Re-seeded ${pages.length} pages, ${menuItems.length} menu items, ${options.length} settings → ${NEW_DB}`);
