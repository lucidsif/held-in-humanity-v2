/**
 * Content shape detection for the live-editor hybrid.
 *
 * Pages are stored in the `content` (portableText) field as an array of
 * blocks. Two shapes exist:
 *
 *  - flat:  only standard Portable Text blocks (`block` with a standard
 *           style: normal / h1..h6 / blockquote). No custom layout blocks.
 *           These pages render as ONE top-level <PortableText> so the
 *           in-place editor hydrates the whole document at the top level.
 *
 *  - nested: any custom block (band / row / cards / figure / cols / cta /
 *           contact_form), whose children are standard PT. These pages keep
 *           their custom layout chrome in src/components/PageContent.astro
 *           and stay form-edited in the admin (v1).
 *
 * The split is deterministic and meant for offline tests — it does not
 * decide whether a page is "good" or "bad", only which renderer it takes.
 */

/** Standard top-level PT block types. Anything else = nested. */
const STANDARD_TYPES = new Set(["block", "list"]);

export function isFlatContent(value: unknown): boolean {
	const blocks = Array.isArray(value) ? value : value != null ? [value] : [];
	if (blocks.length === 0) return true;
	return blocks.every(
		(b) =>
			b != null &&
			typeof b === "object" &&
			STANDARD_TYPES.has((b as { _type?: string })._type ?? "block") &&
			!Array.isArray((b as { columns?: unknown }).columns) &&
			!(b as { media?: unknown }).media,
	);
}
