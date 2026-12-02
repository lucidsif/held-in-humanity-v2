// Shared builder mechanics for generating a WCAG-locked Puck visual page from a
// live `pages` entry (the block-array shape in the pages collection).
//
// The generic CLI is scripts/generate-puck-page.mjs — specs live in
// scripts/visual-pages/<slug>.mjs and export { slug?, description?, default build }.
// This library provides only the mechanics: PT accessors, HTML body building (via the
// site's real renderBlocks renderer), validation (registered components / one hero /
// no unsafe markup / no freeform styling props) and the seed entry assembly.
// It never writes to the local D1 itself — that stays in lib-visual-page.mjs.
import { readFileSync } from "node:fs";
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

/** Validate a Puck document: registered components, exactly one H1 hero, no unsafe markup, no freeform styling props. */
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
	}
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
			puck_data: { root: {}, content: puckData.content },
		},
	};
}

/** Assert a media src is site-relative; returns it trimmed. Exercises the local media check in tests. */
export function siteMedia(src, label) {
	const s = String(src ?? "").trim();
	assert(s, `${label}: expected a media src`);
	assert(s.startsWith("/"), `${label}: media src must be site-relative, got ${s}`);
	return s;
}
