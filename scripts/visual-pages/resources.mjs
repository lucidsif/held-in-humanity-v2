// Spec: resources → Puck document.
// The page is an h1 "Frequently Asked Questions" band followed by 5 FAQ sections.
// Two FAQ sections span a heading band and a body band (kept as one PlateSection
// each). Maps to a HeroBand (h1) plus 5 PlateSections (heading + body as rich text).
// The WP reference links "Beyond Coercion and Institutionalization…"; the native PT
// lost the anchor — the Puck doc restores it, failing loudly if the text drifts.
// The native pages entry remains the fallback authority.
import { fetchLocalEntry } from "../lib-visual-page.mjs";
import {
	assert, ptText, childrenOf, findHeading, ptBodyHtml, linkRestore, validatePuckDoc,
} from "../lib-puck-build.mjs";

export const slug = "resources";
export const description = "Frequently asked questions about support sessions, expressive art, and the work.";

export default async function build() {
	const entry = await fetchLocalEntry("pages", slug);
	assert(entry?.status === "published", `${slug} is not published (status=${entry?.status})`);
	const blocks = Array.isArray(entry?.data?.content) ? entry.data.content : [];
	assert(blocks.length === 8, `expected 8 top-level blocks, got ${blocks.length}`);

	// ---- block 0: h1 ----
	const heroBand = blocks[0];
	assert(heroBand?._type === "band", `block 0: expected a band, got ${heroBand?._type}`);
	const heroChildren = childrenOf(heroBand, "hero");
	const h1Block = findHeading(heroChildren, "h1", "hero");
	assert(heroChildren.filter((b) => b !== h1Block).length === 0, "hero: expected only an h1");

	// ---- block 1: FAQ 1 (h2 + 4 prose, merged) ----
	const faq1Children = childrenOf(blocks[1], "FAQ 1");
	const faq1Heading = findHeading(faq1Children, "h2", "FAQ 1");
	const faq1Body = faq1Children.filter((b) => b !== faq1Heading);
	assert(faq1Body.length === 4, `FAQ 1: expected 4 body blocks, got ${faq1Body.length}`);

	// ---- blocks 2+3: FAQ 2 (h2 band + body band) ----
	const faq2Heading = findHeading(childrenOf(blocks[2], "FAQ 2"), "h2", "FAQ 2");
	const faq2Body = childrenOf(blocks[3], "FAQ 2 body");
	assert(faq2Body.length === 3, `FAQ 2: expected 3 body blocks, got ${faq2Body.length}`);

	// ---- blocks 4+5: FAQ 3 (h2 band + body band) ----
	const faq3Heading = findHeading(childrenOf(blocks[4], "FAQ 3"), "h2", "FAQ 3");
	const faq3Body = childrenOf(blocks[5], "FAQ 3 body");
	assert(faq3Body.length === 3, `FAQ 3: expected 3 body blocks, got ${faq3Body.length}`);

	// ---- blocks 6+7: FAQ 4 and FAQ 5 (h2 + body in one band each) ----
	const faq4Children = childrenOf(blocks[6], "FAQ 4");
	const faq4Heading = findHeading(faq4Children, "h2", "FAQ 4");
	const faq4Body = faq4Children.filter((b) => b !== faq4Heading);
	assert(faq4Body.length === 1, `FAQ 4: expected 1 body block, got ${faq4Body.length}`);

	const faq5Children = childrenOf(blocks[7], "FAQ 5");
	const faq5Heading = findHeading(faq5Children, "h2", "FAQ 5");
	const faq5Body = faq5Children.filter((b) => b !== faq5Heading);
	assert(faq5Body.length === 1, `FAQ 5: expected 1 body block, got ${faq5Body.length}`);

	const faq2BodyRaw = await ptBodyHtml(faq2Body, "FAQ 2 body");
	const faq2BodyHtml = linkRestore(
		faq2BodyRaw,
		"Beyond Coercion and Institutionalization: People with Intellectual and Developmental Disabilities and the Need for Improved Behavior Support Services",
		'<a href="https://autisticadvocacy.org/2024/05/beyond-coercion-and-institutionalization/">Beyond Coercion and Institutionalization: People with Intellectual and Developmental Disabilities and the Need for Improved Behavior Support Services</a>',
		"FAQ 2",
	);

	const faqs = [
		[faq1Heading, faq1Body, null],
		[faq2Heading, null, faq2BodyHtml],
		[faq3Heading, faq3Body, null],
		[faq4Heading, faq4Body, null],
		[faq5Heading, faq5Body, null],
	];

	const content = [
		{
			id: "faq-hero",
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
	for (const [headingBlock, bodyBlocks, prebuiltBody] of faqs) {
		const label = ptText(headingBlock, "FAQ heading");
		content.push({
			id: `faq-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48)}`,
			type: "PlateSection",
			props: {
				heading: label,
				anchorId: "",
				body: prebuiltBody ?? await ptBodyHtml(bodyBlocks, label),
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
	return { title: entry.data?.title ?? "FAQs", description, puckData: { root: {}, content } };
}
