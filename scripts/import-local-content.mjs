#!/usr/bin/env node
// scripts/import-local-content.mjs — content-only local import (Node data.db → Cloudflare local D1).
//
// Imports the real client content into the FRESH local D1 miniflare created by
// `pnpm dev` (so the site renders the actual site, not the starter seed).
//
// Content-only: pages, the real "main" menu, site settings (title/tagline),
// the category taxonomy. Skips:
//   - contact_messages (visitor PII — never imported here)
//   - users, credentials, passkeys, setup state (auth — fresh on first deploy)
//   - demo seed content (starter "About" page, "Welcome" post, "primary" menu)
//   - media records (the live route is static public/media/ files — shipped with the
//     build; see docs/SITE-ARCHITECTURE.md. New uploads via the admin go to the media
//     library — see scripts/migrate-media-to-library.mjs)
//
// Usage: node scripts/import-local-content.mjs [--dry-run]
//
// Idempotent: re-running deletes and re-inserts the imported rows (pages,
// main menu, settings, taxonomy) inside one transaction.

import { DatabaseSync } from "node:sqlite";
import { readdirSync, mkdirSync, cpSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OLD_DB = join(ROOT, "data.db");
const NEW_STATE_DIR = join(ROOT, ".wrangler", "state", "v3", "d1", "miniflare-D1DatabaseObject");
const dryRun = process.argv.includes("--dry-run");

// ---- locate the new local D1 ----
let files = [];
try {
	files = readdirSync(NEW_STATE_DIR).filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite");
} catch {
	console.error(`No local D1 directory found at ${NEW_STATE_DIR}. Start the dev server first (pnpm dev), then re-run.`);
	process.exit(1);
}
if (files.length === 0) {
	console.error(`No local D1 found in ${NEW_STATE_DIR}. Start the dev server first (pnpm dev), then re-run.`);
	process.exit(1);
}
const NEW_DB = join(NEW_STATE_DIR, files[0]);

// ---- safety backup of the old DB ----
const backupDir = join(ROOT, ".scratch");
mkdirSync(backupDir, { recursive: true });
const backup = join(backupDir, `data.db.bak-import-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}`);
console.log(`Backing up old data.db → ${backup}`);
cpSync(OLD_DB, backup);

const old = new DatabaseSync(OLD_DB);
const newDb = new DatabaseSync(NEW_DB);

const pages = old.prepare(
	"SELECT id, slug, status, title, content, created_at, updated_at, published_at, scheduled_at, version, locale, deleted_at, live_revision_id, draft_revision_id, translation_group, primary_byline_id, author_id FROM ec_pages",
).all();
const taxonomy = old.prepare(
	"SELECT id, name, slug, label, parent_id, data, locale, translation_group, sort_order FROM taxonomies",
).all();
const mainMenu = old.prepare(
	"SELECT id, name, label, created_at, updated_at, locale, translation_group FROM _emdash_menus WHERE name = 'main'",
).all();
const menuItems = old.prepare(
	"SELECT id, menu_id, parent_id, sort_order, type, reference_collection, reference_id, custom_url, label, title_attr, target, css_classes, created_at, locale, translation_group FROM _emdash_menu_items WHERE menu_id IN (SELECT id FROM _emdash_menus WHERE name = 'main')",
).all();
const settings = old.prepare(
	"SELECT name, value FROM options WHERE name IN ('site:title', 'site:tagline')",
).all();

console.log(`Importing: ${pages.length} pages, ${taxonomy.length} taxonomy, ${mainMenu.length} main menu, ${menuItems.length} menu items, ${settings.length} settings`);
if (dryRun) {
	console.log("[dry-run] nothing written");
	process.exit(0);
}

newDb.exec("BEGIN");
try {
	// Pages: the fresh D1 holds only previously-imported rows, so clear and re-insert.
	newDb.exec("DELETE FROM ec_pages");
	const insPage = newDb.prepare(`INSERT INTO ec_pages
		(id, slug, status, title, content, created_at, updated_at, published_at, scheduled_at, version, locale, deleted_at, live_revision_id, draft_revision_id, translation_group, primary_byline_id, author_id)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
	for (const p of pages) {
		insPage.run(p.id, p.slug, p.status, p.title, p.content, p.created_at, p.updated_at, p.published_at, p.scheduled_at, p.version, p.locale, p.deleted_at, p.live_revision_id, p.draft_revision_id, p.translation_group, p.primary_byline_id, p.author_id);
	}

	// Options: insert/replace the two settings only (skip auth/setup state).
	const delOpt = newDb.prepare("DELETE FROM options WHERE name = ?");
	const insOpt = newDb.prepare("INSERT INTO options (name, value) VALUES (?, ?)");
	for (const o of settings) {
		delOpt.run(o.name);
		insOpt.run(o.name, o.value);
	}

	// Taxonomy: replace the fresh seed's demo category with the real one.
	newDb.exec("DELETE FROM taxonomies");
	const insTax = newDb.prepare(
		"INSERT INTO taxonomies (id, name, slug, label, parent_id, data, locale, translation_group, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
	);
	for (const t of taxonomy) {
		insTax.run(t.id, t.name, t.slug, t.label, t.parent_id, t.data, t.locale, t.translation_group, t.sort_order);
	}

	// Menus: drop the demo "primary" menu and its items, import only "main".
	// Also drop the previously-imported "main" menu (and its items) so re-runs
	// are idempotent — the docs promise this, and the earlier version only
	// deleted non-main rows, so a second run failed on the main menu's
	// UNIQUE constraint.
	newDb.exec("DELETE FROM _emdash_menu_items WHERE menu_id IN (SELECT id FROM _emdash_menus WHERE name = 'main')");
	newDb.exec("DELETE FROM _emdash_menu_items WHERE menu_id NOT IN (SELECT id FROM _emdash_menus WHERE name = 'main')");
	newDb.exec("DELETE FROM _emdash_menus WHERE name <> 'main'");
	newDb.exec("DELETE FROM _emdash_menus WHERE name = 'main'");
	const insMenu = newDb.prepare(
		"INSERT INTO _emdash_menus (id, name, label, created_at, updated_at, locale, translation_group) VALUES (?, ?, ?, ?, ?, ?, ?)",
	);
	const insItem = newDb.prepare(
		"INSERT INTO _emdash_menu_items (id, menu_id, parent_id, sort_order, type, reference_collection, reference_id, custom_url, label, title_attr, target, css_classes, created_at, locale, translation_group) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
	);
	for (const m of mainMenu) {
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
console.log(`Imported ${pages.length} pages, ${menuItems.length} menu items, ${settings.length} settings → ${NEW_DB}`);
