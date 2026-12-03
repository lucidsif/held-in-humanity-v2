// Spec: therapeutic-art → Puck document.
// Two rows:
//   1) navy row (media left) — h1 "Individual Expressive Art Sessions",
//      h2 "For Children, Teens, and Adults", two paragraphs + 4 bullets, flat CTA
//      "Reach out" → /contact. Maps to a HomeHero (eyebrow carries the h2's role —
//      the kit has no sub-heading slot; an eyebrow line is the honest equivalent).
//   2) cream row (media right) — h2 "Neurodefiance: Expressive Art for Autistic Folks"
//      + one paragraph. Maps to a SplitSection.
// The native pages entry remains the fallback authority.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fetchLocalEntry } from "../lib-visual-page.mjs";
import {
	assert, ptText, childrenOf, findHeading, ptBodyHtml,
	siteMedia, validatePuckDoc,
} from "../lib-puck-build.mjs";

export const slug = "therapeutic-art";
export const description = "Expressive art sessions for children, teens, and adults — and a neuro-affirming space for autistic folks.";

const ROOT = resolve(new URL("../..", import.meta.url).pathname);

export default async function build() {
	const entry = await fetchLocalEntry("pages", slug);
	assert(entry?.status === "published", `${slug} is not published (status=${entry?.status})`);
	const blocks = Array.isArray(entry?.data?.content) ? entry.data.content : [];
	assert(blocks.length === 2, `expected 2 top-level blocks, got ${blocks.length}`);

	// ---- row 1: hero ----
	const row1 = blocks[0];
	assert(row1?._type === "row", `block 1: expected a row, got ${row1?._type}`);
	const row1Children = childrenOf(row1, "row 1");
	const heroH1 = findHeading(row1Children, "h1", "hero");
	const heroH2 = findHeading(row1Children, "h2", "hero subheading");
	const ctaChild = row1.children.find((c) => c?._type === "cta" || c?._type === "cta_block");
	assert(ctaChild, "row 1: expected a cta child block");
	const ctaItem = (ctaChild.items ?? [])[0];
	assert(ctaItem?.href, "row 1: expected a CTA item");
	assert(ctaItem.href === "/contact", `row 1: unexpected CTA href: ${ctaItem.href}`);

	const prose = row1Children.filter((b) => b?._type === "block" && b !== heroH1 && b !== heroH2);
	const heroSrc = siteMedia(row1.media?.src, "hero media");
	assert(existsSync(resolve(ROOT, "public", heroSrc.replace(/^\//, ""))), `hero image missing on disk: ${heroSrc}`);
	assert(row1.media?.alt && String(row1.media.alt).trim(), "hero: expected an alt text");

	// ---- row 2: neurodefiance ----
	const row2 = blocks[1];
	assert(row2?._type === "row", `block 2: expected a row, got ${row2?._type}`);
	const row2Children = childrenOf(row2, "row 2");
	const splitH2 = findHeading(row2Children, "h2", "neurodefiance");
	const splitProse = row2Children.filter((b) => b?._type === "block" && b !== splitH2);
	assert(splitProse.length === 1, `row 2: expected 1 prose block, got ${splitProse.length}`);
	const splitSrc = siteMedia(row2.media?.src, "neurodefiance media");
	assert(existsSync(resolve(ROOT, "public", splitSrc.replace(/^\//, ""))), `neurodefiance image missing on disk: ${splitSrc}`);
	assert(row2.media?.alt && String(row2.media.alt).trim(), "neurodefiance: expected an alt text");

	const puckData = {
		root: {},
		content: [
			{
				id: "therapeutic-hero",
				type: "HomeHero",
				props: {
					eyebrow: ptText(heroH2, "hero subheading"),
					heading: ptText(heroH1, "hero heading"),
					lede: await ptBodyHtml(prose, "hero lede"),
					ctaLabel: String(ctaItem.label ?? "").trim(),
					ctaHref: String(ctaItem.href).trim(),
					mediaSrc: heroSrc,
					mediaAlt: String(row1.media.alt).trim(),
					mediaSide: "left",
					surface: "navy",
					textScale: "default",
					spacing: "default",
					width: "default",
				},
			},
			{
				id: "therapeutic-neurodefiance",
				type: "SplitSection",
				props: {
					heading: ptText(splitH2, "neurodefiance heading"),
					body: await ptBodyHtml(splitProse, "neurodefiance body"),
					mediaSrc: splitSrc,
					mediaAlt: String(row2.media.alt).trim(),
					mediaSide: "right",
					surface: "default",
					textScale: "default",
					spacing: "default",
					width: "default",
					linkLabel: "",
					linkHref: "",
				},
			},
		],
	};

	validatePuckDoc({ slug, content: puckData.content });
	return { title: entry.data?.title ?? "Individual Expressive Art Sessions", description, puckData };
}
