#!/usr/bin/env node
// .scratch-build-import.mjs — generate the production import SQL file.
// Source: data.db (the real client content). Target: the production D1, via
// wrangler d1 execute --remote --env production --file.
//
// Imports: ec_pages (16), _emdash_menus ("main" only), _emdash_menu_items,
// taxonomies ("category"). Skips: users/auth/setup state (admin already claimed
// on 2026-11-30), site settings (claimed admin already set title/tagline),
// media records (static files in public/media).
import { DatabaseSync } from 'node:sqlite';
import { writeFileSync } from 'node:fs';

const SQL_PATH = '.scratch-import-prod.sql';
const esc = (v) => {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return String(v);
  return `'${String(v).replace(/'/g, "''")}'`;
};
// content is JSON — escape as a string (SQLite will store the text as json-typed).
const stmt = (sql, args) => `${sql}`;
const pages = new DatabaseSync('data.db').prepare(
  'SELECT id, slug, status, title, content, created_at, updated_at, published_at, scheduled_at, version, locale, deleted_at, live_revision_id, draft_revision_id, translation_group, primary_byline_id, author_id FROM ec_pages'
).all();
const taxonomy = new DatabaseSync('data.db').prepare(
  'SELECT id, name, slug, label, parent_id, data, locale, translation_group, sort_order FROM taxonomies'
).all();
const mainMenu = new DatabaseSync('data.db').prepare(
  "SELECT id, name, label, created_at, updated_at, locale, translation_group FROM _emdash_menus WHERE name = 'main'"
).all();
const menuItems = new DatabaseSync('data.db').prepare(
  "SELECT mi.id, mi.menu_id, mi.parent_id, mi.sort_order, mi.type, mi.reference_collection, mi.reference_id, mi.custom_url, mi.label, mi.title_attr, mi.target, mi.css_classes, mi.created_at, mi.locale, mi.translation_group FROM _emdash_menu_items mi JOIN _emdash_menus m ON m.id = mi.menu_id WHERE m.name = 'main'"
).all();

let sql = '';
sql += 'DELETE FROM _emdash_menu_items;\n';
sql += 'DELETE FROM _emdash_menus WHERE name <> \'main\';\n';
sql += 'DELETE FROM taxonomies;\n';
sql += 'DELETE FROM ec_pages;\n';
for (const p of pages) {
  sql += `INSERT INTO ec_pages (id, slug, status, title, content, created_at, updated_at, published_at, scheduled_at, version, locale, deleted_at, live_revision_id, draft_revision_id, translation_group, primary_byline_id, author_id) VALUES (${esc(p.id)}, ${esc(p.slug)}, ${esc(p.status)}, ${esc(p.title)}, ${esc(p.content)}, ${esc(p.created_at)}, ${esc(p.updated_at)}, ${esc(p.published_at)}, ${esc(p.scheduled_at)}, ${esc(p.version)}, ${esc(p.locale)}, ${esc(p.deleted_at)}, ${esc(p.live_revision_id)}, ${esc(p.draft_revision_id)}, ${esc(p.translation_group)}, ${esc(p.primary_byline_id)}, ${esc(p.author_id)});\n`;
}
for (const t of taxonomy) {
  sql += `INSERT INTO taxonomies (id, name, slug, label, parent_id, data, locale, translation_group, sort_order) VALUES (${esc(t.id)}, ${esc(t.name)}, ${esc(t.slug)}, ${esc(t.label)}, ${esc(t.parent_id)}, ${esc(t.data)}, ${esc(t.locale)}, ${esc(t.translation_group)}, ${esc(t.sort_order)});\n`;
}
for (const m of mainMenu) {
  // The remote already has a 'main'-named menu? No: remote has only demo 'primary'.
  // Delete any pre-existing 'main' row (leftover) then insert fresh.
  sql += `DELETE FROM _emdash_menu_items WHERE menu_id IN (SELECT id FROM _emdash_menus WHERE name = 'main');\n`;
  sql += `DELETE FROM _emdash_menus WHERE name = 'main';\n`;
  sql += `INSERT INTO _emdash_menus (id, name, label, created_at, updated_at, locale, translation_group) VALUES (${esc(m.id)}, ${esc(m.name)}, ${esc(m.label)}, ${esc(m.created_at)}, ${esc(m.updated_at)}, ${esc(m.locale)}, ${esc(m.translation_group)});\n`;
}
for (const it of menuItems) {
  sql += `INSERT INTO _emdash_menu_items (id, menu_id, parent_id, sort_order, type, reference_collection, reference_id, custom_url, label, title_attr, target, css_classes, created_at, locale, translation_group) VALUES (${esc(it.id)}, ${esc(it.menu_id)}, ${esc(it.parent_id)}, ${esc(it.sort_order)}, ${esc(it.type)}, ${esc(it.reference_collection)}, ${esc(it.reference_id)}, ${esc(it.custom_url)}, ${esc(it.label)}, ${esc(it.title_attr)}, ${esc(it.target)}, ${esc(it.css_classes)}, ${esc(it.created_at)}, ${esc(it.locale)}, ${esc(it.translation_group)});\n`;
}
writeFileSync(SQL_PATH, sql);
console.log(`wrote ${SQL_PATH}`);
console.log(`pages=${pages.length} taxonomy=${taxonomy.length} menus=${mainMenu.length} items=${menuItems.length}`);
