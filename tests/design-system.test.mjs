import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
	DESIGN_PALETTES,
	DEFAULT_PALETTE_ID,
	DESIGN_PALETTE_IDS,
	buildDesignCss,
	getDesignPalette,
	normalizePaletteId,
} from "../src/lib/design-system.ts";

// Solid contrast math (WCAG relative luminance + contrast ratio). Values
// may be 3-char hex (#000) as well as 6-char — normalise first.
const luminance = (hex) => {
	let c = hex.replace("#", "").trim();
	if (c.length === 3) c = [...c].map((ch) => ch + ch).join("");
	const [r, g, b] = [
		parseInt(c.slice(0, 2), 16) / 255,
		parseInt(c.slice(2, 4), 16) / 255,
		parseInt(c.slice(4, 6), 16) / 255,
	].map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrastRatio = (a, b) => {
	const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (l1 + 0.05) / (l2 + 0.05);
};

const PAIRS = [
	["ink on cream", (t) => [t.ink, t.cream], 4.5],
	["ink on white", (t) => [t.ink, t.white], 4.5],
	["ink-soft on cream", (t) => [t.inkSoft, t.cream], 4.5],
	["navy on cream (large headings)", (t) => [t.navy, t.cream], 3],
	["link-on-dark on navy", (t) => [t.linkOnDark, t.navy], 4.5],
	["white on navy", (t) => [t.white, t.navy], 4.5],
	["mint on navy", (t) => [t.mint, t.navy], 4.5],
	["mint-soft on navy (large headings)", (t) => [t.mintSoft, t.navy], 3],
	["teal on cream (body + headings)", (t) => [t.teal, t.cream], 4.5],
	["teal-deep on cream (large headings)", (t) => [t.tealDeep, t.cream], 3],
	["teal-deep-text on cream (body)", (t) => [t.tealDeepText, t.cream], 4.5],
	["teal-deep-text on white (body)", (t) => [t.tealDeepText, t.white], 4.5],
	["green-soft on cream (body + headings)", (t) => [t.greenSoft, t.cream], 4.5],
	["green-soft on navy (large headings)", (t) => [t.greenSoft, t.navy], 3],
];

describe("design-system presets", () => {
	test("every preset passes WCAG AA for the pairs the design system renders", () => {
		for (const palette of DESIGN_PALETTES) {
			for (const [label, getPair, minRatio] of PAIRS) {
				const [fg, bg] = getPair(palette.tokens);
				const actual = contrastRatio(fg, bg);
				assert.ok(
					actual >= minRatio,
					`${palette.id}: ${label} is ${actual.toFixed(2)}:1 (needs >= ${minRatio}:1)`,
				);
			}
		}
	});

	test("ids are unique and include the default", () => {
		const ids = DESIGN_PALETTES.map((p) => p.id);
		assert.equal(new Set(ids).size, ids.length);
		assert.ok(DESIGN_PALETTE_IDS.includes(DEFAULT_PALETTE_ID));
	});
});

describe("normalizePaletteId", () => {
	test("passes through valid ids and coerces anything else to the default", () => {
		assert.equal(normalizePaletteId("heritage"), "heritage");
		assert.equal(normalizePaletteId("high-contrast"), "high-contrast");
		assert.equal(normalizePaletteId("warm-bark"), "warm-bark");
		assert.equal(normalizePaletteId("high-contrast "), "high-contrast"); // trim
		assert.equal(normalizePaletteId("totally-bogus"), DEFAULT_PALETTE_ID);
		assert.equal(normalizePaletteId(42), DEFAULT_PALETTE_ID);
		assert.equal(normalizePaletteId(undefined), DEFAULT_PALETTE_ID);
		assert.equal(normalizePaletteId(null), DEFAULT_PALETTE_ID);
	});
});

describe("buildDesignCss", () => {
	test("emits nothing for the default palette (theme.css already carries it)", () => {
		assert.equal(buildDesignCss(DEFAULT_PALETTE_ID), "");
		assert.equal(buildDesignCss("heritage"), "");
	});

	test("emits a full :root override for non-default palettes", () => {
		const css = buildDesignCss("high-contrast");
		assert.ok(css.startsWith(":root {"));
		assert.ok(css.endsWith("}"));
		for (const [name, value] of Object.entries(getDesignPalette("high-contrast").tokens)) {
			const hyphenated = name.replace(/([A-Z])/g, (m) => `-${m.toLowerCase()}`);
			assert.ok(css.includes(`--${hyphenated}: ${value};`), `missing --${hyphenated}`);
		}
	});

	test("emits nothing for an unknown id (it is coerced to default)", () => {
		assert.equal(buildDesignCss("not-a-palette"), "");
	});
});

describe("seed collections", () => {
	const seed = JSON.parse(readFileSync(new URL("../seed/seed.json", import.meta.url), "utf8"));
	const siteTheme = seed.collections.find((c) => c.slug === "site_theme");

	test("site_theme exists as a single-entry, non-routable collection", () => {
		assert.ok(siteTheme, "site_theme collection is missing from seed.json");
		assert.equal(siteTheme.routable, false);
		const entry = (seed.content?.site_theme ?? [])[0];
		assert.ok(entry, "site_theme has no seed entry");
		assert.equal(entry.slug, "main");
		assert.equal(entry.status, "published");
	});

	test("the palette field is a select whose options are exactly the known presets", () => {
		const palette = siteTheme.fields.find((f) => f.slug === "palette");
		assert.ok(palette, "palette field is missing");
		assert.equal(palette.type, "select");
		assert.deepEqual(
			palette.options.map((o) => o.value),
			[...DESIGN_PALETTE_IDS],
		);
		assert.equal(palette.options.length, DESIGN_PALETTES.length);
	});

	test("the seed's palette entry matches the default preset", () => {
		const entry = (seed.content?.site_theme ?? [])[0];
		assert.equal(entry.data.palette, DEFAULT_PALETTE_ID);
	});
});

describe("theme.css is the default preset", () => {
	// theme.css is the static default stylesheet for the site; if someone
	// edits it without updating the heritage preset (or vice versa), the
	// design-system override would not match what visitors get.
	const css = readFileSync(new URL("../src/styles/theme.css", import.meta.url), "utf8");
	const rootBlock = css.match(/:root\s*{([\s\S]*?)}/);
	assert.ok(rootBlock, "theme.css has no :root block");
	const themeVars = Object.fromEntries(
		[...rootBlock[1].matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map(([, name, value]) => [
			name,
			value.trim(),
		]),
	);

	test("the heritage preset matches the live :root values", () => {
		const heritage = getDesignPalette(DEFAULT_PALETTE_ID);
		for (const [key, value] of Object.entries(heritage.tokens)) {
			const hyphenated = key.replace(/([A-Z])/g, (m) => `-${m.toLowerCase()}`);
			assert.equal(
				themeVars[hyphenated],
				value,
				`theme.css --${hyphenated} drifted from the heritage preset (or the preset is missing the token)`,
			);
		}
	});
});

describe("focus-ring tokens", () => {
	// The double focus ring is the one site-wide focus indicator. Thickness
	// and colours are owner-tunable tokens (docs/DESIGN-SYSTEM.md); this gate
	// keeps a bad edit from shipping a ring that is invisible or too thin.
	const css = readFileSync(new URL("../src/styles/theme.css", import.meta.url), "utf8");
	const rootBlock = css.match(/:root\s*{([\s\S]*?)}/);
	assert.ok(rootBlock, "theme.css has no :root block");
	const themeVars = Object.fromEntries(
		[...rootBlock[1].matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map((match) => [
			match[1],
			match[2].trim(),
		]),
	);

	test("thickness is standard (>=2px per ring, 8px total, WCAG 2.4.11)", () => {
		const width = themeVars["focus-ring-width"];
		assert.ok(width, "theme.css is missing --focus-ring-width");
		const px = parseFloat(width);
		assert.ok(
			Number.isFinite(px) && px >= 2,
			`--focus-ring-width is ${width} — WCAG 2.4.11 wants >=2px of visible ring per ring (2px = 8px total)`,
		);
	});

	test("the inner ring clears 3:1 on navy (the navy-band ring)", () => {
		const inner = themeVars["focus-ring-inner"];
		const navy = themeVars["navy"];
		assert.ok(inner && navy, "theme.css is missing --focus-ring-inner or --navy");
		assert.ok(
			contrastRatio(inner, navy) >= 3,
			`--focus-ring-inner ${inner} on navy ${navy} is ${contrastRatio(inner, navy).toFixed(2)}:1 (needs >= 3:1)`,
		);
	});

	test("the outer ring clears 3:1 on cream and white (the light-band ring)", () => {
		const outer = themeVars["focus-ring-outer"];
		const cream = themeVars["cream"];
		const white = themeVars["white"];
		assert.ok(outer && cream && white, "theme.css is missing --focus-ring-outer/--cream/--white");
		assert.ok(
			contrastRatio(outer, cream) >= 3,
			`--focus-ring-outer ${outer} on cream ${cream} is ${contrastRatio(outer, cream).toFixed(2)}:1 (needs >= 3:1)`,
		);
		assert.ok(
			contrastRatio(outer, white) >= 3,
			`--focus-ring-outer ${outer} on white ${white} is ${contrastRatio(outer, white).toFixed(2)}:1 (needs >= 3:1)`,
		);
	});

	test("every preset's mint clears 3:1 on its own navy (the mint override on navy bands)", () => {
		for (const palette of DESIGN_PALETTES) {
			const { mint, navy } = palette.tokens;
			assert.ok(
				contrastRatio(mint, navy) >= 3,
				`${palette.id}: mint ${mint} on navy ${navy} is ${contrastRatio(mint, navy).toFixed(2)}:1 (needs >= 3:1)`,
			);
		}
	});
});
