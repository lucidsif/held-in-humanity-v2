#!/usr/bin/env node
// Portable deterministic WCAG 2.2 AA & 0 KB visitor-JS guardrail checker for emdash-plugin-puck projects.
// Usage: node scripts/puck/check.mjs (or `pnpm run puck:check`)
// Exit 0 when all invariants pass; exit 1 with actionable messages on any violation.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { colorAllowed } from "../lib-puck-build.mjs";

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));

const BANNED_FREEFORM_FIELDS = [
	/\b(?:textColor|bgColor|backgroundColor|hexColor|customCss|inlineStyle|fontSize|fontFamily)\s*:\s*\{/,
];

const HERO_TYPES = new Set(["HomeHero", "HeroBand"]);

export function runPuckChecks(root = ROOT) {
	const errors = [];
	const warnings = [];
	const read = (rel) => readFileSync(resolve(root, rel), "utf8");
	const has = (rel) => existsSync(resolve(root, rel));

	// 1. astro.config.mjs must register emdash-plugin-puck and pin @puckeditor/core in optimizeDeps
	if (has("astro.config.mjs")) {
		const astroCfg = read("astro.config.mjs");
		if (!astroCfg.includes("emdash-plugin-puck")) {
			errors.push(`[config] astro.config.mjs does not register "emdash-plugin-puck".`);
		}
		if (!astroCfg.includes("@puckeditor/core")) {
			errors.push(`[config] astro.config.mjs must include "@puckeditor/core" in vite.optimizeDeps.include to avoid Vite 504 Outdated Optimize Dep.`);
		}
	}

	// 2. src/puck/config.tsx WCAG-locked invariants
	const registeredComponents = new Set();
	if (!has("src/puck/config.tsx")) {
		errors.push(`[puck] Missing src/puck/config.tsx.`);
	} else {
		const cfgSrc = read("src/puck/config.tsx");
		for (const re of BANNED_FREEFORM_FIELDS) {
			if (re.test(cfgSrc)) {
				errors.push(`[wcag] src/puck/config.tsx defines a banned freeform styling prop (${re}). Use audited surface/scale/spacing token selects instead.`);
			}
		}
		if (cfgSrc.includes('type: "richtext"')) {
			if (!cfgSrc.includes("heading: false")) {
				errors.push(`[wcag] src/puck/config.tsx uses richtext without locking heading: false (arbitrary headings inside body break outline).`);
			}
			if (!cfgSrc.includes("underline: false")) {
				errors.push(`[wcag] src/puck/config.tsx uses richtext without locking underline: false (underlined non-links confuse readers).`);
			}
			if (!cfgSrc.includes("textAlign: false")) {
				errors.push(`[wcag] src/puck/config.tsx uses richtext without locking textAlign: false.`);
			}
		}
		// Extract registered component names from `PerennialPuckProps` or `components: { ... }`
		const compBlockMatch = cfgSrc.match(/components:\s*\{([\s\S]*)$/);
		if (compBlockMatch) {
			for (const m of compBlockMatch[1].matchAll(/^\t\t([A-Z][A-Za-z0-9]+):\s*\{/gm)) {
				registeredComponents.add(m[1]);
			}
		}
	}

	// 3. Public Astro SSR renderer must stay 0 KB visitor React and sanitize richtext
	if (has("src/components/PuckRenderer.astro")) {
		const rendererSrc = read("src/components/PuckRenderer.astro");
		if (rendererSrc.includes("@puckeditor/core") || rendererSrc.includes("client:load")) {
			errors.push(`[perf] src/components/PuckRenderer.astro imports @puckeditor/core or hydrates a client island; public visitors must receive 0 KB client React.`);
		}
		if (!rendererSrc.includes("sanitizePuckHtml")) {
			errors.push(`[security] src/components/PuckRenderer.astro must sanitize richtext HTML via sanitizePuckHtml().`);
		}
	}

	// 4. Seeded visual_pages entries must have valid Puck JSON, <= 1 H1 hero, registered types, and no unsafe markup
	if (has("seed/seed.json")) {
		const seed = JSON.parse(read("seed/seed.json"));
		const col = (seed.collections ?? []).find((c) => c.slug === "visual_pages");
		if (!col) {
			errors.push(`[seed] Missing "visual_pages" collection in seed/seed.json.`);
		} else {
			const puckField = (col.fields ?? []).find((f) => f.widget === "puck:canvas");
			if (!puckField) {
				errors.push(`[seed] Collection "visual_pages" has no field with widget: "puck:canvas".`);
			}
		}
		const entries = seed.content?.visual_pages ?? [];
		for (const entry of entries) {
			const slug = entry.slug ?? "?";
			const puck = entry.data?.puck_data;
			if (!puck || typeof puck !== "object" || !Array.isArray(puck.content)) {
				errors.push(`[seed] visual_pages/${slug}.puck_data must be a Puck object with a content array.`);
				continue;
			}
			let heroCount = 0;
			const seenIds = new Set();
			for (const item of puck.content) {
				if (HERO_TYPES.has(item.type)) heroCount++;
				if (registeredComponents.size > 0 && !registeredComponents.has(item.type)) {
					errors.push(`[seed] visual_pages/${slug} references unregistered Puck component "${item.type}".`);
				}
				// Puck stores item ids inside props — a top-level id leaves props.id undefined,
				// which crashes the outline (s.indicator.position on null) and breaks selection.
				if (typeof item?.props?.id !== "string" || !item.props.id.trim()) {
					errors.push(`[seed] visual_pages/${slug} (${item?.type}) is missing props.id — Puck shape is { type, props: { id, ... } }.`);
				} else if (seenIds.has(item.props.id)) {
					errors.push(`[seed] visual_pages/${slug} has duplicate props.id "${item.props.id}".`);
				} else {
					seenIds.add(item.props.id);
				}
				if (item?.id !== undefined) {
					errors.push(`[seed] visual_pages/${slug} (${item?.type}) has a top-level id "${item.id}" — ids live in props.id, not at the item root.`);
				}
				const serialized = JSON.stringify(item.props ?? {});
				if (/<script\b|javascript:/i.test(serialized)) {
					errors.push(`[security] visual_pages/${slug} (${item.type}) contains disallowed script or javascript: URL.`);
				}
				const surf = item?.props?.surface ?? "default";
				for (const role of ["headingColor", "bodyColor"]) {
					const val = item?.props?.[role];
					if (!val || val === "inherit") continue;
					if (!colorAllowed(val, surf, role === "headingColor" ? "heading" : "body")) {
						errors.push(`[wcag] visual_pages/${slug} (${item.type}) uses "${val}" for ${role} on a "${surf}" surface — audited tokens only.`);
					}
				}
			}
			if (heroCount > 1) {
				errors.push(`[wcag] visual_pages/${slug} has ${heroCount} H1 hero blocks (at most 1 H1 allowed per page).`);
			}
		}
	}

	return { errors, warnings, registeredComponents: [...registeredComponents] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const { errors, warnings, registeredComponents } = runPuckChecks();
	for (const w of warnings) console.warn(`WARN  ${w}`);
	if (errors.length > 0) {
		for (const e of errors) console.error(`FAIL  ${e}`);
		console.error(`\npuck:check failed with ${errors.length} error(s).`);
		process.exit(1);
	}
	console.log(`PASS  puck:check (${registeredComponents.length} WCAG-locked components, ${warnings.length} warning(s))`);
}
