#!/usr/bin/env node
// Deterministic knowledge-graph generator for held-in-humanity-emdash.
// Outputs Understand-Anything-compatible `.understand-anything/knowledge-graph.json`
// with exact file nodes, exported symbols, real import edges, architectural layers, and a guided tour.
// Zero LLM tokens, <100ms runtime — safe to re-run after every change.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const outDir = path.join(root, ".understand-anything");
const outPath = path.join(outDir, "knowledge-graph.json");

const SCAN_DIRS = ["src", "plugins", "scripts"];
const TOP_FILES = ["astro.config.mjs", "wrangler.jsonc", "seed/seed.json"];
const CODE_EXTS = new Set([".ts", ".tsx", ".astro", ".mjs", ".js"]);

function walk(dir, acc = []) {
	if (!fs.existsSync(dir)) return acc;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) walk(full, acc);
		else if (CODE_EXTS.has(path.extname(entry.name))) acc.push(full);
	}
	return acc;
}

function rel(absPath) {
	return path.relative(root, absPath).split(path.sep).join("/");
}

function getGitHead() {
	try {
		return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
	} catch {
		return "unknown";
	}
}

function extractLeadingComment(text) {
	const lines = text.split("\n").slice(0, 12);
	const comments = [];
	for (const raw of lines) {
		const line = raw.trim();
		if (line === "---" || line === "" || line.startsWith("#!")) continue;
		if (line.startsWith("//") || line.startsWith("/*")) comments.push(line.replace(/^\/\/\s?/, "").replace(/^\/\*\s?/, ""));
		else break;
	}
	return comments.join(" ").slice(0, 240);
}

function extractExports(text) {
	const out = new Set();
	for (const m of text.matchAll(/export\s+(?:async\s+)?(?:function|const|let|class|type|interface)\s+([A-Za-z0-9_]+)/g)) {
		out.add(m[1]);
	}
	return [...out].slice(0, 16);
}

function extractRelativeImports(text) {
	const specs = new Set();
	for (const m of text.matchAll(/(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?["'](\.[^"']+)["']/g)) {
		specs.add(m[1]);
	}
	return [...specs];
}

function resolveImport(fromAbs, spec) {
	const base = path.resolve(path.dirname(fromAbs), spec);
	const candidates = [
		base,
		`${base}.ts`,
		`${base}.tsx`,
		`${base}.astro`,
		`${base}.mjs`,
		`${base}.js`,
		path.join(base, "index.ts"),
		path.join(base, "index.astro"),
		path.join(base, "index.mjs"),
	];
	for (const c of candidates) {
		if (fs.existsSync(c) && fs.statSync(c).isFile()) return rel(c);
	}
	return null;
}

function classifyLayer(id) {
	if (id === "src/worker.ts" || id === "wrangler.jsonc" || id === "astro.config.mjs") return "edge-runtime";
	if (id.startsWith("plugins/") || id.startsWith("src/plugins/")) return "admin-plugins";
	if (id.startsWith("src/pages/")) return "pages-routes";
	if (id.startsWith("src/puck/") || id === "src/components/PuckRenderer.astro" || id === "src/lib/puck-sanitize.ts") return "visual-editor";
	if (id.startsWith("src/components/") || id.startsWith("src/layouts/") || id.startsWith("src/scripts/") || id.startsWith("src/styles/")) return "ui-components";
	if (id.startsWith("src/lib/") || id.startsWith("src/utils/") || id.startsWith("src/data/") || id === "seed/seed.json" || id === "src/live.config.ts") return "domain-data";
	return "ops-scripts";
}

function nodeType(id) {
	if (id === "wrangler.jsonc" || id === "astro.config.mjs") return "config";
	if (id === "seed/seed.json") return "schema";
	if (id.startsWith("src/pages/")) return "endpoint";
	return "file";
}

const files = [
	...TOP_FILES.map((f) => path.join(root, f)).filter((f) => fs.existsSync(f)),
	...SCAN_DIRS.flatMap((d) => walk(path.join(root, d))),
];
const seen = new Set();
const uniqueFiles = files.filter((f) => {
	const r = rel(f);
	if (seen.has(r)) return false;
	seen.add(r);
	return true;
});

const nodes = [];
const edges = [];
const layerMembers = {
	"edge-runtime": [],
	"pages-routes": [],
	"ui-components": [],
	"visual-editor": [],
	"domain-data": [],
	"admin-plugins": [],
	"ops-scripts": [],
};

for (const absPath of uniqueFiles) {
	const id = rel(absPath);
	const text = fs.readFileSync(absPath, "utf8");
	const lines = text.split("\n").length;
	const ext = path.extname(id);
	const exportsList = CODE_EXTS.has(ext) ? extractExports(text) : [];
	const comment = CODE_EXTS.has(ext) ? extractLeadingComment(text) : "";
	const layer = classifyLayer(id);
	layerMembers[layer].push(id);

	nodes.push({
		id,
		type: nodeType(id),
		name: path.basename(id),
		filePath: id,
		layer,
		lines,
		exports: exportsList,
		summary:
			comment ||
			(exportsList.length > 0
				? `Exports: ${exportsList.join(", ")}`
				: `${nodeType(id)} in ${layer} (${lines} lines)`),
		tags: [layer, ext.replace(".", "") || "file"],
		complexity: lines > 250 ? "high" : lines > 80 ? "medium" : "low",
	});

	if (CODE_EXTS.has(ext)) {
		for (const spec of extractRelativeImports(text)) {
			const target = resolveImport(absPath, spec);
			if (target && seen.has(target)) {
				edges.push({ source: id, target, type: "dependency", description: `imports ${spec}` });
			}
		}
	}
}

// Key cross-boundary runtime edges not expressed as static JS imports
const semanticEdges = [
	{ source: "wrangler.jsonc", target: "src/worker.ts", type: "infrastructure", description: "Worker entrypoint and Cloudflare bindings (DB, MEDIA, SESSION, EMAIL, LOADER)" },
	{ source: "astro.config.mjs", target: "plugins/contact-form/descriptor.mjs", type: "structure", description: "Registers sandboxed contact-form plugin via sandboxRunner: sandbox()" },
	{ source: "plugins/contact-form/descriptor.mjs", target: "plugins/contact-form/plugin.mjs", type: "structure", description: "Sandboxed plugin entrypoint" },
	{ source: "src/components/ContactForm.astro", target: "plugins/contact-form/plugin.mjs", type: "data-flow", description: "Public form POSTs to /_emdash/api/plugins/contact-form/submit" },
	{ source: "src/puck/config.tsx", target: "src/components/PuckRenderer.astro", type: "structure", description: "Hand-mirrored component-by-component — a fix in one is half done" },
	{ source: "scripts/puck/check.mjs", target: "src/puck/config.tsx", type: "structure", description: "Enforces the WCAG-locked invariants (token selects, one H1 hero, unique props.id)" },
	{ source: "scripts/docs-check.mjs", target: "src/plugins/docs.mjs", type: "structure", description: "Route map keys must match the docs/*.html files" },
	{ source: "scripts/docs-check.mjs", target: "src/plugins/docs-admin.tsx", type: "structure", description: "Admin DOCS keys must match the docs/*.html files" },
	{ source: "scripts/release/verify.mjs", target: "scripts/release/smoke.mjs", type: "structure", description: "Runs the read-only smoke check after a release" },
	{ source: "scripts/release/verify.mjs", target: "scripts/release/audit-seo-perf.mjs", type: "structure", description: "Runs the read-only SEO/perf audit after a release" },
	{ source: "scripts/lib/routes.mjs", target: "src/pages/visual/[slug].astro", type: "structure", description: "Lists one /visual/<slug> preview route per Puck-managed page" },
	{ source: "seed/seed.json", target: "src/lib/visual-page.ts", type: "data-flow", description: "visual_pages collection schema (title, description, puck_data) with the demo seed" },
];
for (const e of semanticEdges) {
	if (seen.has(e.source) && seen.has(e.target)) edges.push(e);
}

const layers = [
	{ id: "edge-runtime", name: "Edge Runtime & Config", description: "Cloudflare Worker wrapper, Astro/EmDash adapter setup, bindings, CSP/HSTS, edge cache, sandboxed plugins", nodes: layerMembers["edge-runtime"] },
	{ id: "pages-routes", name: "Pages & Routes", description: "Server-rendered Astro routes — home, [slug], visual preview, posts, taxonomy", nodes: layerMembers["pages-routes"] },
	{ id: "ui-components", name: "UI Components & Layouts", description: "Base layout, header/footer, Puck renderer, ContactForm, theme and chrome CSS", nodes: layerMembers["ui-components"] },
	{ id: "visual-editor", name: "Puck Visual Editor", description: "Locked WCAG Puck config, pure SSR PuckRenderer, sanitizer, checker", nodes: layerMembers["visual-editor"] },
	{ id: "domain-data", name: "Domain, Loaders & Seed", description: "EmDash loaders, copy/contact rules, media dimensions, seed schema, identity", nodes: layerMembers["domain-data"] },
	{ id: "admin-plugins", name: "Plugins & Admin", description: "Sandboxed contact-form plugin, native docs + visual-editor admin plugins", nodes: layerMembers["admin-plugins"] },
	{ id: "ops-scripts", name: "Checks, Builds & Releases", description: "docs-check, puck-check, perf-gate, smoke, verify, test harnesses, generators", nodes: layerMembers["ops-scripts"] },
];

const tour = [
	{ step: 1, title: "Edge Entry & Bindings", nodes: ["wrangler.jsonc", "src/worker.ts", "astro.config.mjs"], summary: "Follow how every request hits Cloudflare Workers: www→apex 301, anonymous-GET edge HTML cache, noindex drop, HSTS/CSP, and the LOADER/DB/R2/KV/EMAIL bindings." },
	{ step: 2, title: "Astro SSR & Editable Content", nodes: ["src/pages/index.astro", "src/pages/[slug].astro", "src/lib/visual-page.ts", "seed/seed.json"], summary: "See how every page is server-rendered (output: server), how the home page renders from the Puck entry with a native rollback chain, and how the seed creates the demo site." },
	{ step: 3, title: "Puck Visual Editor & SSR Renderer", nodes: ["src/puck/config.tsx", "src/components/PuckRenderer.astro", "scripts/puck/check.mjs", "src/lib/puck-sanitize.ts"], summary: "Trace how visual_pages entries are locked to WCAG-safe components in the admin and rendered 0 KB client React by the pure SSR renderer." },
	{ step: 4, title: "Sandboxed Contact Form Pipeline", nodes: ["src/components/ContactForm.astro", "plugins/contact-form/descriptor.mjs", "plugins/contact-form/plugin.mjs", "src/lib/contact.ts"], summary: "Trace a contact POST from the zero-JS form → same-origin/honeypot/validation → KV rate limit → contact_messages D1 + owner notification." },
	{ step: 5, title: "Checks, Guards & Release", nodes: ["scripts/docs-check.mjs", "scripts/release/verify.mjs", "scripts/release/perf-gate.mjs", "scripts/puck/check.mjs"], summary: "Learn how docs-check, puck-check and the release perf gate (performance/accessibility/best-practices required at 100; SEO 100 indexable, 69 noindex — follows the live indexing mode) gate every release, plus the read-only verify pipeline." },
];

const graph = {
	version: "1.0.0",
	project: {
		name: "held-in-humanity-emdash",
		description: "Held in Humanity — WCAG 2.2 AA Astro 7 + EmDash 1.6 + Cloudflare Workers site with a WCAG-locked Puck visual editor, sandboxed contact-form plugin, and a docs tree served in the admin.",
		languages: ["TypeScript", "Astro", "JavaScript", "CSS", "JSON"],
		frameworks: ["Astro 7", "EmDash 1.6", "Cloudflare Workers", "Puck 0.23"],
		analyzedAt: new Date().toISOString(),
		gitCommitHash: getGitHead(),
	},
	nodes,
	edges,
	layers,
	tour,
};

fs.mkdirSync(outDir, { recursive: true });

// --check: verify the committed graph matches a fresh build of the working
// tree (ignoring the volatile analyzedAt / gitCommitHash stamps). Exits 0 when
// skipped: with a dirty tree under the scanned paths a fresh build reflects
// uncommitted edits, not the committed state — the pre-commit hook rebuilds
// then, and tests/graph.test.mjs guards the clean-tree case.
if (process.argv.includes("--check")) {
	const scanned = ["src", "plugins", "scripts", "astro.config.mjs", "wrangler.jsonc", "seed/seed.json"];
	const dirty = execFileSync("git", ["status", "--porcelain", "--", ...scanned], { cwd: root, encoding: "utf8" }).trim();
	if (dirty) {
		console.log("graph-check: skipped — working tree dirty under scanned paths; the pre-commit hook rebuilds at commit time");
		process.exit(0);
	}
	const stable = (g) => {
		const c = structuredClone(g);
		delete c.project.analyzedAt;
		delete c.project.gitCommitHash;
		return JSON.stringify(c, null, 2);
	};
	if (!fs.existsSync(outPath)) {
		console.error("graph-check: FAILED — .understand-anything/knowledge-graph.json is missing. Run: pnpm graph:build");
		process.exit(1);
	}
	let committed;
	try {
		committed = JSON.parse(fs.readFileSync(outPath, "utf8"));
	} catch (err) {
		console.error("graph-check: FAILED — committed graph is not valid JSON: " + err.message);
		process.exit(1);
	}
	if (stable(committed) === stable(graph)) {
		console.log("graph-check: PASS — knowledge graph matches the working tree");
	} else {
		console.error("graph-check: FAILED — knowledge graph is stale. Run: pnpm graph:build");
		process.exit(1);
	}
} else {
	fs.writeFileSync(outPath, JSON.stringify(graph, null, 2) + "\n", "utf8");
	console.log("Wrote " + rel(outPath) + ": " + nodes.length + " nodes, " + edges.length + " edges, " + layers.length + " layers, " + tour.length + " tour steps (commit " + graph.project.gitCommitHash + ")");
}
