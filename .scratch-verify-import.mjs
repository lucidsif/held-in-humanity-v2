import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
const db = new DatabaseSync('.scratch/d1-scratch.sqlite');
const sql = readFileSync('.scratch-import-prod.sql', 'utf8');
try {
  db.exec(sql);
  const pages = db.prepare('SELECT COUNT(*) c FROM ec_pages').get().c;
  const menus = db.prepare('SELECT COUNT(*) c FROM _emdash_menus').get().c;
  const items = db.prepare('SELECT COUNT(*) c FROM _emdash_menu_items').get().c;
  const tax = db.prepare('SELECT COUNT(*) c FROM taxonomies').get().c;
  console.log('after import: pages=' + pages, 'menus=' + menus, 'items=' + items, 'taxonomies=' + tax);
  for (const m of db.prepare('SELECT name FROM _emdash_menus').all()) console.log('  menu:', m.name);
  for (const s of db.prepare('SELECT slug FROM ec_pages ORDER BY slug LIMIT 20').all()) console.log('  page:', s.slug);
} catch (e) {
  console.error('IMPORT FAILED:', e.message);
  process.exit(1);
}
