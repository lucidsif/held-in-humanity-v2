// Spec: values → Puck document.
// The page is a navy band with the h1 "Values" followed by a 2-column cols block
// holding 12 heading+paragraph pairs (6 per column). The kit has no 2-column text
// grid, so it maps to a HeroBand (h1) plus 12 PlateSections (one per value),
// keeping heading and body in a single section each.
// The native pages entry remains the fallback authority.
import { fetchLocalEntry } from "../lib-visual-page.mjs";
import {
	assert, ptText, childrenOf, findHeading, ptBodyHtml, validatePuckDoc,
} from "../lib-puck-build.mjs";

export const slug = "values";
export const description = "The values that guide Held in Humanity's work with autistic and disabled people.";

export default async function build() {
	const entry = await fetchLocalEntry("pages", slug);
	assert(entry?.status === "published", `${slug} is not published (status=${entry?.status})`);
	const blocks = Array.isArray(entry?.data?.content) ? entry.data.content : [];
	assert(blocks.length === 2, `expected 2 top-level blocks, got ${blocks.length}`);

	// ---- band 1: h1 ----
	const band = blocks[0];
	assert(band?._type === "band", `block 1: expected a band, got ${band?._type}`);
	const bandChildren = childrenOf(band, "band");
	const h1Block = findHeading(bandChildren, "h1", "hero");
	const other = bandChildren.filter((b) => b !== h1Block);
	assert(other.length === 0, `band 1: expected only an h1, got ${other.length} extra blocks`);

	// ---- cols: 6 pairs per column ----
	const cols = blocks[1];
	assert(cols?._type === "cols", `block 2: expected a cols block, got ${cols?._type}`);
	const columns = Array.isArray(cols?.columns) ? cols.columns : [];
	assert(columns.length === 2, `expected 2 columns, got ${columns.length}`);

	const values = [];
	for (const col of columns) {
		const blocks = Array.isArray(col) ? col : (Array.isArray(col?.blocks) ? col.blocks : []);
		let currentHeading = null;
		let currentBody = [];
		for (const b of blocks) {
			if (b?._type === "block" && b?.style === "h2") {
				if (currentHeading) { values.push([currentHeading, currentBody]); }
				currentHeading = b;
				currentBody = [];
			} else if (b?._type === "block") {
				assert(currentHeading, "prose block before any heading");
				currentBody.push(b);
			}
		}
		if (currentHeading) { values.push([currentHeading, currentBody]); }
	}
	assert(values.length === 12, `expected 12 values, got ${values.length}`);
	for (const [h, body] of values) {
		assert(body.length === 1, `value "${ptText(h, "value heading")}": expected 1 body block, got ${body.length}`);
	}

	const content = [
		{
			id: "values-hero",
			type: "HeroBand",
			props: {
				heading: ptText(h1Block, "hero heading"),
				lede: "",
				ctaLabel: "",
				ctaHref: "",
				secondaryLabel: "",
				secondaryHref: "",
				align: "left",
				textScale: "default",
				spacing: "default",
				width: "default",
			},
		},
	];
	for (const [headingBlock, bodyBlocks] of values) {
		const label = ptText(headingBlock, "value heading");
		content.push({
			id: `values-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}`,
			type: "PlateSection",
			props: {
				heading: label,
				anchorId: "",
				body: await ptBodyHtml(bodyBlocks, label),
				surface: "navy",
				align: "left",
				textScale: "default",
				spacing: "default",
				width: "default",
				linkLabel: "",
				linkHref: "",
			},
		});
	}

	validatePuckDoc({ slug, content });
	return { title: entry.data?.title ?? "Values", description, puckData: { root: {}, content } };
}
