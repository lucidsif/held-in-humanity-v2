// Spec: accessibility → Puck document.
// The page content is a single navy band: h1 "Accessibility", an intro paragraph,
// h2 "Disclaimer", a disclaimer paragraph. Maps to a HeroBand (heading + lede) and a
// PlateSection (disclaimer h2 + body). The native pages entry remains the fallback authority.
import { fetchLocalEntry } from "../lib-visual-page.mjs";
import {
	assert, ptText, childrenOf, findHeading, ptBodyHtml,
} from "../lib-puck-build.mjs";

export const slug = "accessibility";
export const description = "Held in Humanity's accessibility commitment and disclaimer.";

export default async function build() {
	const entry = await fetchLocalEntry("pages", slug);
	assert(entry?.status === "published", `${slug} is not published (status=${entry?.status})`);
	const blocks = Array.isArray(entry?.data?.content) ? entry.data.content : [];
	assert(blocks.length === 1, `expected 1 top-level block, got ${blocks.length}`);
	const band = blocks[0];
	assert(band?._type === "band", `expected a band, got ${band?._type}`);
	const children = childrenOf(band, "band");

	const h1Block = findHeading(children, "h1", "hero");
	const h2Block = findHeading(children, "h2", "disclaimer");
	const prose = children.filter((b) => b !== h1Block && b !== h2Block);
	assert(prose.length === 2, `expected 2 prose blocks, got ${prose.length}`);
	const [introBlock, disclaimerBlock] = prose;

	const puckData = {
		root: {},
		content: [
			{
				id: "accessibility-hero",
				type: "HeroBand",
				props: {
					heading: ptText(h1Block, "hero heading"),
					lede: await ptBodyHtml([introBlock], "hero lede"),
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
			{
				id: "accessibility-disclaimer",
				type: "PlateSection",
				props: {
					heading: ptText(h2Block, "disclaimer heading"),
					anchorId: "",
					body: await ptBodyHtml([disclaimerBlock], "disclaimer body"),
					surface: "navy",
					align: "left",
					textScale: "default",
					spacing: "default",
					width: "default",
					linkLabel: "",
					linkHref: "",
				},
			},
		],
	};

	return { title: entry.data?.title ?? "Accessibility", description, puckData };
}
