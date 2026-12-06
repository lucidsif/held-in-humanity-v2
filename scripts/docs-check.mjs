#!/usr/bin/env node
/**
 * docs-check — offline guard for the in-admin docs system.
 *
 * Checks the invariants of the docs tree so it can be reused in any EmDash
 * project that serves docs/ inside the admin:
 *   - every docs/*.html is registered in docs.mjs AND docs-admin.tsx (same keys)
 *   - no stale references to known-retired files (VISUAL-EDITOR.md,
 *     CONTENT-EDITING.md, ACCESSIBILITY.md, site-architecture.src.html)
 *   - each HTML doc is accessible: lang, charset, viewport, description,
 *     title, one h1, main landmark, sticky nav with a label, focus-visible styling,
 *     prefers-reduced-motion, no relative hrefs (srcDoc iframes cannot resolve them)
 *   - every sticky-nav anchor resolves to an id inside the same document
 *   - docs/README.md exists (repo-side master index)
 *
 * CLI:  node scripts/docs-check.mjs
 * Tests: import { runDocsChecks } — used by tests/docs.test.mjs
 *
 * Exit 0 = clean; exit 1 = findings printed.
 */
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const RETIRED = [
	"VISUAL-EDITOR.md",
	"CONTENT-EDITING.md",
	"ACCESSIBILITY.md",
	"site-architecture.src.html",
];

const HTML_PATTERNS = [
	/<html lang="en"/,
	/<meta charset="?["']?utf-8/i,
	/<meta name="viewport"[^>]*width=device-width/,
	/<meta name="description" content="[^"]+"/i,
	/<title>[^<]+<\/title>/i,
	/<main[\s>]/,
	/<h1[\s>]/i,
	/<nav[^>]*aria-label="[^"]+"/,
	/focus-visible/,
	/prefers-reduced-motion/,
];

export async function runDocsChecks(root = ROOT) {
	const failures = [];
	const ok = (cond, msg) => { if (!cond) failures.push(msg); };

	const docsDir = path.join(root, "docs");
	const htmlFiles = (await readdir(docsDir)).filter((f) => f.endsWith(".html")).sort();

	// --- HTML files all registered in both docs-plugin lists ---
	const docsMjs = await readFile(path.join(root, "src", "plugins", "docs.mjs"), "utf8");
	const docsAdmin = await readFile(path.join(root, "src", "plugins", "docs-admin.tsx"), "utf8");
	const mjsKeys = [...docsMjs.matchAll(/^\t"([a-z0-9-]+)":\s*\{/gm)].map((m) => m[1]);
	const adminKeys = [...docsAdmin.matchAll(/key:\s*"([a-z0-9-]+)"/g)].map((m) => m[1]);

	const allowedKeys = htmlFiles.map((f) => f.replace(/\.html$/, ""));
	ok(mjsKeys.length === allowedKeys.length && mjsKeys.every((k) => allowedKeys.includes(k)),
		`docs.mjs route map keys [${mjsKeys}] must equal the html files in docs/ [${allowedKeys}]`);
	ok(adminKeys.length === allowedKeys.length && adminKeys.every((k) => allowedKeys.includes(k)),
		`docs-admin.tsx DOCS keys [${adminKeys}] must equal the html files in docs/ [${allowedKeys}]`);

	// --- per-file accessibility + structural checks ---
	for (const file of htmlFiles) {
		const rel = `docs/${file}`;
		const html = await readFile(path.join(docsDir, file), "utf8");
		for (const pattern of HTML_PATTERNS) {
			ok(pattern.test(html), `${rel}: missing required pattern ${pattern}`);
		}

		const h1Count = (html.match(/<h1[\s>]/gi) ?? []).length;
		ok(h1Count === 1, `${rel}: must have exactly one <h1> (found ${h1Count})`);

		const navMatch = html.match(/<nav[^>]*aria-label="[^"]+"[^>]*>([\s\S]*?)<\/nav>/);
		if (navMatch) {
			const anchorIds = [...navMatch[1].matchAll(/href="#([\w-]+)"/g)].map((m) => m[1]);
			for (const id of anchorIds) {
				ok(new RegExp(`id="${id}"`).test(html), `${rel}: nav anchor #${id} has no matching id in the document`);
			}
		}

		// Relative hrefs: a same-directory docs link ("handoff.html") is allowed — it
		// works natively from the filesystem and any static server, and the admin
		// iframe intercepts those clicks (see docs-admin.tsx). Subpaths ("../x"),
		// root paths ("/x") and other relative URLs still cannot resolve inside the
		// srcDoc iframe; http(s), # anchors, # and data: are fine.
		const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
		// NOTE: do not "simplify" these into one combined anchored regex. In this
		// sandboxed shell, anchored regexes containing scheme separators ("://", "data:")
		// misbehave (verified 2026-12-06: /^(ftp)$/.test("ftp://x") === false while
		// /^(ftp)/.test("ftp://x") === true). Start-anchored patterns work; keep them.
		const HREF_SCHEME = /^(data:|https?:|file:|#)/;
		const HREF_SIBLING = /^[a-z0-9-]+\.html$/;
		for (const href of hrefs) {
			ok(HREF_SCHEME.test(href) || HREF_SIBLING.test(href),
				`${rel}: relative href "${href}" will not resolve inside the admin iframe — use a sibling doc link (x.html), an # anchor, or plain text cross-references`);
		}
	}

	// --- retired files: no references left anywhere in the repo docs ---
	const searchDirs = ["docs", ".agents", "scripts", "src", "tests"];
	const textFiles = [];
	for (const dir of searchDirs) {
		let entries = [];
		try { entries = await readdir(path.join(root, dir), { withFileTypes: true, recursive: true }); } catch { continue; }
		for (const e of entries) {
			if (e.isFile() && /\.(md|mjs|ts|tsx|json|html)$/.test(e.name)) {
				const relPath = path.join(dir, e.parentPath ?? "", e.name).replace(/^\.\//, "");
				textFiles.push(path.join(root, relPath));
			}
		}
	}
	for (const file of textFiles) {
		let content;
		try { content = await readFile(file, "utf8"); } catch { continue; }
		for (const retired of RETIRED) {
			ok(!content.includes(retired),
				`${path.relative(root, file)}: stale reference to retired file "${retired}"`);
		}
	}

	ok(existsSync(path.join(root, "docs", "README.md")),
		"docs/README.md (repo-side master index) is missing — create it");

	return { ok: failures.length === 0, failures };
}

// CLI mode
if (process.argv[1] && process.argv[1].endsWith("docs-check.mjs")) {
	const { ok, failures } = await runDocsChecks();
	if (ok) {
		console.log("docs-check: PASS — all docs invariants hold");
		process.exit(0);
	}
	console.error(`docs-check: ${failures.length} finding(s)`);
	for (const f of failures) console.error(`  - ${f}`);
	process.exit(1);
}
