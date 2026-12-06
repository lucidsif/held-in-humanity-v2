// Spec: values → Puck document.
// The page is a single navy band with the h1 "Values" followed by a 2-column
// text grid holding 12 heading+paragraph pairs (6 per column). The WP reference
// uses a medium teal for the h2s; the audited mint stands in for it (see
// docs/THEME-PORT.md intentional differences).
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

	const items = [];
	for (const [headingBlock, bodyBlocks] of values) {
		const label = ptText(headingBlock, "value heading");
		items.push({ heading: label, body: await ptBodyHtml(bodyBlocks, label) });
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
				surface: "navy",
				headingColor: "mint-soft",
				textScale: "default",
				spacing: "default",
				width: "default",
			},
		},
		{
			id: "values-grid",
			type: "ColsSection",
			props: {
				heading: "",
				columns: "2",
				items,
				surface: "navy",
				headingColor: "mint",
				textScale: "default",
				spacing: "default",
				width: "default",
			},
		},
	];

	validatePuckDoc({ slug, content });
	return { title: entry.data?.title ?? "Values", description, puckData: { root: {}, content } };
}
