/**
 * Shared content normalization for the Held in Humanity page renderers
 * (PageContent.astro for nested-container pages, FlatPageContent.astro for
 * top-level flat pages). Kept pure and framework-free so it is unit-testable.
 */

// a11y #9 — guarantee exactly one <h1> per page. EmDash renders a text block's
// style "h1".."h6" as the matching <h1>..</h6>. The Elementor export left
// several body blocks styled h1 (therapeutic-art: 4, family-education: 2) and
// none on privacy-policy (it starts at h3). WP's theme always showed the page's
// top heading as the single H1 and the rest as sub-headings, so: promote the
// first h1/h2 (or the first heading of any level, if the page has neither) to
// h1, and demote every other h1 to h2. Result: one H1, valid descending order.
export function* headingBlocks(blocks: any[]): Generator<any> {
	for (const b of blocks) {
		if (!b || typeof b !== "object") continue;
		if (b._type === "band" || b._type === "row" || b._type === "figure") {
			yield* headingBlocks(b.children || []);
		} else if (b._type === "cols") {
			for (const col of b.columns || [])
				yield* headingBlocks(Array.isArray(col) ? col : col.blocks || []);
		} else if (b._type === "block" && /^h[1-6]$/.test(b.style || "")) {
			yield b;
		}
	}
}

/** Lift legacy mixed-marks spans (the Elementor/WP export wrote
 * marks: ["link", {type, _key, href, ...}] — a bare string plus the markDef
 * object in the same marks array) into the canonical Portable Text shape:
 * bare decorators kept as-is, and the def moved into the block's markDefs
 * with the span's marks reduced to the def's _key. Without this,
 * astro-portabletext's isPortableTextSpan rejects the span (marks must be
 * strings) and it renders via the unknown-type fallback — an invisible
 * <span data-portabletext-unknown="type"> that silently drops the link. */
export function normalizeLegacyMarks(node: any): void {
	if (!node || typeof node !== "object") return;
	if (node._type === "band" || node._type === "row" || node._type === "figure") {
		for (const child of node.children || []) normalizeLegacyMarks(child);
		return;
	}
	if (node._type === "cols") {
		for (const col of node.columns || []) {
			const blocks = Array.isArray(col) ? col : col?.blocks;
			for (const child of blocks || []) normalizeLegacyMarks(child);
		}
		return;
	}
	if (node._type === "block" && Array.isArray(node.children)) {
		for (const span of node.children) {
			if (!span || !Array.isArray(span.marks)) continue;
			if (!span.marks.some((m: any) => typeof m !== "string")) continue;
			const newDefs: any[] = [];
			const newMarks: string[] = [];
			for (const entry of span.marks) {
				if (typeof entry === "string") {
					// The bare "link" string is the type label of the embedded def —
					// redundant; the def carries the type.
					if (entry !== "link") newMarks.push(entry);
				} else if (entry && typeof entry === "object") {
					const { type, _type, ...rest } = entry;
					const defType = _type ?? type;
					const key = entry._key;
					if (!defType || typeof key !== "string") continue;
					newDefs.push({ _type: defType, _key: key, ...rest });
					newMarks.push(key);
				}
			}
			if (!newDefs.length) continue;
			node.markDefs = [...(node.markDefs ?? []), ...newDefs];
			span.marks = newMarks;
		}
	}
}

/**
 * Normalize flat shapes produced by admin-inserted blocks (visual-editor plugin):
 * - figure / row carry `media` as a bare URL string (media_picker stores a string);
 *   the renderer expects `media: { src, alt }` with the alt text as a sibling.
 * - cards carry flat per-column fields (`image` as a URL string, `cta_label` /
 *   `cta_href` / `cta_style` at the top level of each column) instead of the
 *   nested `{ image: { src, alt }, cta: { label, href, style } }` the renderer
 *   expects. Existing content already uses the nested shape, so this is a
 *   no-op for everything already in the database.
 */
export function normalizePluginShapes(blocks: any[]) {
	for (const b of blocks || []) {
		if (!b || typeof b !== "object") continue;
		if (b._type === "figure" || b._type === "row") {
			if (typeof b.media === "string") {
				b.media = { src: b.media, alt: b.alt ?? "" };
				delete b.alt;
			}
			normalizePluginShapes(b.children || []);
		} else if (b._type === "cards") {
			for (const col of b.columns || []) {
				if (!col || typeof col !== "object") continue;
				if (typeof col.image === "string") {
					col.image = { src: col.image, alt: col.image_alt ?? "" };
					delete col.image_alt;
				}
				if (col.cta_href || col.cta_label) {
					col.cta = {
						label: col.cta_label ?? "",
						href: col.cta_href ?? "",
						...(col.cta_style ? { style: col.cta_style } : {}),
					};
					delete col.cta_label;
					delete col.cta_href;
					delete col.cta_style;
				}
			}
		} else if (b._type === "band") {
			normalizePluginShapes(b.children || []);
		} else if (b._type === "cols") {
			for (const c of b.columns || [])
				normalizePluginShapes(Array.isArray(c) ? c : c.blocks || []);
		}
	}
}

// Symbol key EmDash attaches edit metadata to a Portable Text array (see
// query.ts: EMDASH_EDIT = Symbol.for("__emdash")). structuredClone drops
// symbol-keyed properties, so the metadata must be carried across the
// clone manually — otherwise the flat renderer hands an edit-free array to
// <PortableText> and the in-place live editor silently never mounts.
const EMDASH_EDIT = Symbol.for("__emdash");

export function normalizeContent(value: unknown): any {
	if (value == null) return value;
	// Carry the edit metadata descriptor across the clone (it is non-enumerable
	// and symbol-keyed, so structuredClone drops it silently).
	const editDesc =
		value && typeof value === "object"
			? Object.getOwnPropertyDescriptor(value, EMDASH_EDIT)
			: undefined;
	const clone = structuredClone(value);
	if (editDesc) {
		Object.defineProperty(clone, EMDASH_EDIT, editDesc);
	}
	const arr: any[] = Array.isArray(clone) ? clone : [clone];
	for (const b of arr) normalizeLegacyMarks(b);
	normalizePluginShapes(arr);
	const heads = Array.from(headingBlocks(arr));
	if (heads.length) {
		const promote =
			heads.find((h) => h.style === "h1" || h.style === "h2") || heads[0];
		for (const h of heads) if (h.style === "h1") h.style = "h2";
		promote.style = "h1";
	}
	return clone;
}
