// Site-wide design system: the palette the site and the Puck canvas both follow.
// One `site_theme` entry, one `palette` preset, no free color fields.
//
// Design rules: docs/DESIGN-SYSTEM.md.
//
// Every value in src/styles/theme.css is a default-preset token; any OTHER
// preset must be picked in the admin (site_theme → palette) and re-themes
// the whole site. Palettes are contrast-verified by tests/design-system.test.mjs
// — do not add a palette that fails those pairs.
import { getEmDashEntry } from "emdash";

export interface DesignPaletteTokens {
	navy: string;
	navyDeep: string;
	navyHover: string;
	cream: string;
	white: string;
	mint: string;
	mintSoft: string;
	teal: string;
	tealDeep: string;
	greenSoft: string;
	tealDeepText: string;
	ink: string;
	inkSoft: string;
	link: string;
	linkOnDark: string;
}

export interface DesignPalette {
	id: string;
	label: string;
	description: string;
	tokens: DesignPaletteTokens;
}

/**
 * Preset palettes. "heritage" is the site's own brand (the exact token values
 * in theme.css, with the two WCAG-failing values corrected). No palette is
 * ever generated at render time or from arbitrary input — only the presets
 * here are selectable, and every one passes the contrast pairs below.
 */
export const DESIGN_PALETTES: readonly DesignPalette[] = [
	{
		id: "heritage",
		label: "Heritage navy (default)",
		description:
			"The site's own brand: navy, cream, mint, and the WCAG-AA-safe teal/green family.",
		tokens: {
			navy: "#00193e",
			navyDeep: "#06014a",
			navyHover: "#1b155b",
			cream: "#f9f6ef",
			white: "#ffffff",
			mint: "#defce4",
			mintSoft: "#defc9c",
			teal: "#247277",
			tealDeep: "#2a7e82",
			greenSoft: "#437a38",
			tealDeepText: "#247277",
			ink: "#00193e",
			inkSoft: "#3c4858",
			link: "#00193e",
			linkOnDark: "#f9f6ef",
		},
	},
	{
		id: "high-contrast",
		label: "High contrast",
		description:
			"Maximum contrast: near-black ink, near-white paper, pure black-blue bands.",
		tokens: {
			navy: "#050b18",
			navyDeep: "#030810",
			navyHover: "#1c2a4e",
			cream: "#faf8f2",
			white: "#ffffff",
			mint: "#a9f5c0",
			mintSoft: "#d9f2a1",
			teal: "#1d5e63",
			tealDeep: "#1d5e63",
			greenSoft: "#2f6b28",
			tealDeepText: "#1d5e63",
			ink: "#050b18",
			inkSoft: "#1f2937",
			link: "#050b18",
			linkOnDark: "#faf8f2",
		},
	},
	{
		id: "warm-bark",
		label: "Warm bark",
		description:
			"Earth-tone variant: deep coffee bands, warm cream paper, sage accents.",
		tokens: {
			navy: "#2b1e12",
			navyDeep: "#1e140c",
			navyHover: "#4a3120",
			cream: "#f6f1e7",
			white: "#fffdf9",
			mint: "#d9f0c2",
			mintSoft: "#f2e4a6",
			teal: "#1f5c50",
			tealDeep: "#2a7e82",
			greenSoft: "#437a38",
			tealDeepText: "#1f5c50",
			ink: "#2b1e12",
			inkSoft: "#4d4136",
			link: "#2b1e12",
			linkOnDark: "#f6f1e7",
		},
	},
];

export const DEFAULT_PALETTE_ID = "heritage";
export const DESIGN_PALETTE_IDS = DESIGN_PALETTES.map((p) => p.id);

/** Coerce an arbitrary stored value to a valid palette id (falls back to default). */
export function normalizePaletteId(raw: unknown): string {
	const id = typeof raw === "string" ? raw.trim() : "";
	return DESIGN_PALETTE_IDS.includes(id) ? id : DEFAULT_PALETTE_ID;
}

export function getDesignPalette(id: string): DesignPalette {
	return DESIGN_PALETTES.find((p) => p.id === id) ?? DESIGN_PALETTES[0];
}

/**
 * The `:root` declaration block for a palette. Empty for the default preset —
 * theme.css already carries it, and a zero-byte style tag keeps the default
 * site byte-for-byte unchanged.
 */
export function buildDesignCss(id: string): string {
	const normalized = normalizePaletteId(id);
	if (normalized === DEFAULT_PALETTE_ID) return "";
	const tokens = getDesignPalette(normalized).tokens;
	const lines = Object.entries(tokens).map(([name, value]) => `\t--${tokenName(name)}: ${value};`);
	return `:root {\n${lines.join("\n")}\n}`;
}

function tokenName(raw: string): string {
	// The preview/override uses hyphenated custom property names matching theme.css.
	return raw
		.replace(/([A-Z])/g, (m) => `-${m.toLowerCase()}`);
}

/** What the public site needs for the current palette. */
export interface DesignSystem {
	paletteId: string;
	label: string;
	css: string;
	cacheHint?: unknown;
}

/**
 * Load the site_theme entry ("main") and build the CSS override.
 * Never throws: any DB problem or missing entry falls back to the default
 * palette, so a broken theme can never take the site down.
 */
export async function loadDesignSystem(): Promise<DesignSystem> {
	let raw: unknown = DEFAULT_PALETTE_ID;
	let cacheHint: unknown;
	try {
		const { entry, error, cacheHint: hint } = await getEmDashEntry("site_theme", "main");
		if (!error && entry) {
			raw = (entry as { data?: { palette?: unknown } }).data?.palette ?? DEFAULT_PALETTE_ID;
			cacheHint = hint;
		}
	} catch {
		// Singleton missing or the query failed — render the default palette.
	}
	const paletteId = normalizePaletteId(raw);
	return {
		paletteId,
		label: getDesignPalette(paletteId).label,
		css: buildDesignCss(paletteId),
		cacheHint,
	};
}
