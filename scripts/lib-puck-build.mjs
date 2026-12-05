// Shared builder mechanics for generating a WCAG-locked Puck visual page from a
// live `pages` entry (the block-array shape in the pages collection).
//
// The generic CLI is scripts/generate-puck-page.mjs — specs live in
// scripts/visual-pages/<slug>.mjs and export { slug?, description?, default build }.
// This library provides only the mechanics: PT accessors, HTML body building (via the
// site's real renderBlocks renderer), validation (registered components / one hero /
// no unsafe markup / no freeform styling props) and the seed entry assembly.
// It never writes to the local D1 itself — that stays in lib-visual-page.mjs.
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function assert(cond, msg) {
	if (!cond) throw new Error(`puck-build: ${msg}`);
}

// ---------- PT accessors ----------

/** Flatten one portable-text block to plain text. */
export function ptText(block, label) {
	assert(block && typeof block === "object", `${label}: expected a PT block`);
	const out = (block.children ?? [])
		.map((c) => (typeof c?.text === "string" ? c.text : ""))
		.join("")
		.trim();
	assert(out, `${label}: expected non-empty text`);
	return out;
}

/** Validate + return a block's children array. */
export function childrenOf(block, label) {
	assert(Array.isArray(block?.children), `${label}: expected a children array`);
	return block.children;
}

export function isBullet(block) {
	return block?.listItem === "bullet";
}

export function isHeading(block) {
	return /^h[1-6]$/.test(block?.style ?? "");
}

export function findHeading(blocks, style, label) {
	const match = blocks.find((b) => b?.style === style);
	assert(match, `${label}: expected a ${style} block`);
	return match;
}

// ---------- HTML building (the site's real renderer) -----------

let _richPromise = null;
async function rich() {
	if (!_richPromise) _richPromise = import("../src/lib/rich.ts");
	return _richPromise;
}

/**
 * Build a rich-text HTML fragment from a portable-text block array, in source order.
 * Uses the site's renderBlocks (paragraphs + bullet lists + strong/em/code/safe links).
 * Heading blocks are passed through as <p> — specs handle section headings separately
 * and should strip them before calling this.
 */
export async function ptBodyHtml(blocks, label) {
	assert(Array.isArray(blocks), `${label}: expected a block array`);
	const { renderBlocks } = await rich();
	const html = renderBlocks(blocks, { collection: "pages", field: label });
	assert(html, `${label}: expected a non-empty body`);
	return html;
}

/** Apply a spec-specific link restore to body HTML, with a loud failure if it can't match. */
export function linkRestore(html, from, to, label) {
	assert(html.includes(from), `${label}: expected body to include "${from}"`);
	return html.replace(from, to);
}

// ---------- Puck document assembly + validation -----------

/** Registered Puck component names, from src/puck/config.tsx (same rule as scripts/puck/check.mjs). */
export function registeredComponents() {
	const configSrc = readFileSync(resolve(ROOT, "src", "puck", "config.tsx"), "utf8");
	const names = new Set([...configSrc.matchAll(/^\t\t([A-Z][A-Za-z0-9]+):\s*\{/gm)].map((m) => m[1]));
	assert(names.size > 0, "no registered Puck components found in src/puck/config.tsx");
	return names;
}

const FREEFORM_PROPS = /textColor|bgColor|backgroundColor|hexColor|customCss|inlineStyle|fontSize|fontFamily/i;

// Audited text-color/surface pairings — the same allowlist the canvas
// (src/puck/config.tsx) and the public renderer (src/components/PuckRenderer.astro)
// enforce. Mint/mint-soft only exist on navy; teal/green only on light surfaces;
// green body copy is rejected on the teal band (4.18:1 is under the 4.5:1 body bar).
// Fail loudly here rather than let the renderer silently drop a color.
export const LIGHT_SURFACES = new Set(["default", "card", "teal"]);
export const HEADING_COLOR_OK = {
	teal: LIGHT_SURFACES,
	green: LIGHT_SURFACES,
	mint: new Set(["navy"]),
	"mint-soft": new Set(["navy"]),
};
export const BODY_COLOR_OK = {
	teal: LIGHT_SURFACES,
	green: new Set(["default", "card"]),
	mint: new Set(["navy"]),
	"mint-soft": new Set(["navy"]),
};

export function colorAllowed(color, surface, role) {
	if (!color || color === "inherit") return true;
	const ok = (role === "heading" ? HEADING_COLOR_OK : BODY_COLOR_OK)[color];
	return !!ok && ok.has(surface);
}

/** Validate a Puck document: registered components, exactly one H1 hero, no unsafe markup, no freeform styling props, and only audited text-color/surface pairings. */
export function validatePuckDoc({ slug, content }) {
	assert(Array.isArray(content) && content.length > 0, `${slug}: expected a non-empty content array`);
	const registered = registeredComponents();
	const heroCount = content.filter((c) => c?.type === "HomeHero" || c?.type === "HeroBand").length;
	assert(heroCount === 1, `${slug}: expected exactly one hero block (HomeHero/HeroBand), got ${heroCount}`);
	for (const item of content) {
		assert(item && typeof item === "object", `${slug}: expected content item objects`);
		assert(registered.has(item.type), `${slug}: unregistered Puck component "${item.type}"`);
		const serialized = JSON.stringify(item.props ?? {});
		assert(!/<script\b|javascript:/i.test(serialized), `${slug}: ${item.type} contains unsafe markup`);
		assert(!FREEFORM_PROPS.test(serialized), `${slug}: ${item.type} contains a freeform styling prop`);
		const surf = item.props?.surface ?? "default";
		for (const role of ["headingColor", "bodyColor"]) {
			const val = item.props?.[role];
			if (!val || val === "inherit") continue;
			if (!colorAllowed(val, surf, role === "headingColor" ? "heading" : "body")) {
				throw new Error(`puck-build: ${slug}: ${item.type} uses "${val}" for ${role} on a "${surf}" surface — only audited pairings are allowed`);
			}
		}
	}
}

/**
 * Move a spec's top-level item `id` into `props.id` (the Puck-canonical shape:
 * { type, props: { id, ... } }). Puck's editor reads item ids from `props.id`
 * (walkAppState -> props.id); a top-level id leaves props.id undefined, which
 * crashes the outline (`s.indicator.position` on null) and breaks selection.
 * Fails loudly on a missing or duplicate id, or on a props.id that conflicts.
 */
export function normalizePuckContent(slug, content) {
	assert(Array.isArray(content) && content.length > 0, `${slug}: expected a non-empty content array`);
	const seen = new Set();
	return content.map((item, index) => {
		assert(item && typeof item === "object", `${slug} item[${index}]: expected an object`);
		assert(typeof item.id === "string" && item.id.trim(), `${slug} item[${index}] (${item.type}): missing top-level id`);
		const id = item.id.trim();
		assert(!seen.has(id), `${slug} item[${index}] (${item.type}): duplicate id "${id}"`);
		seen.add(id);
		assert(item.props && typeof item.props === "object" && !Array.isArray(item.props), `${slug} item[${index}] (${item.type}): expected a props object`);
		if (item.props.id !== undefined && item.props.id !== id) {
			throw new Error(`puck-build: ${slug} item[${index}] (${item.type}): props.id "${item.props.id}" conflicts with top-level id "${id}" — specs must not write ids in two places`);
		}
		return { type: item.type, props: { ...item.props, id } };
	});
}

/** Assemble the visual_pages entry (seed + D1) for a slug. */
export function puckEntry({ slug, title, description, puckData }) {
	assert(slug && /^[a-z0-9-]+$/.test(slug), `unexpected slug "${slug}"`);
	assert(title && String(title).trim(), "expected a non-empty title");
	assert(Array.isArray(puckData?.content) && puckData.content.length > 0, "expected puck_data.content to be a non-empty array");
	return {
		id: `visual_${slug.replace(/-/g, "_")}_main`,
		slug,
		status: "published",
		data: {
			title: String(title).trim(),
			description: String(description ?? "").trim(),
			puck_data: { root: {}, content: normalizePuckContent(slug, puckData.content) },
		},
	};
}

/** Assert a media src is site-relative; returns it trimmed. Exercises the local media check in tests. */
export function siteMedia(src, label) {
	const s = String(src ?? "").trim();
	assert(s, `${label}: expected a media src`);
	assert(s.startsWith("/"), `${label}: media src must be site-relative, got ${s}`);
	// The native pages entries still reference the WP-imported .jpg/.jpeg/.png;
	// prefer the display-sized .webp sibling (see scripts/media-webp.mjs).
	const stem = s.replace(/\.(?:jpe?g|png)$/i, "");
	if (stem !== s) {
		const webp = `${stem}.webp`;
		if (existsSync(resolve(ROOT, "public", webp.replace(/^\//, "")))) return webp;
	}
	return s;
}
