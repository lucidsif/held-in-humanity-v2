// Spec: mutual-aid-fund → Puck document.
// The page is a single navy row: left media, h1 "Mutual Aid Fund", two paragraphs,
// and a flat CTA ("Contribute" -> https://donorbox.org/mutualaidfund). Maps to a
// HomeHero (media left, cream/navy surface, flat primary CTA). The native pages
// entry remains the fallback authority.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fetchLocalEntry } from "../lib-visual-page.mjs";
import {
	assert, ptText, childrenOf, findHeading, ptBodyHtml,
	siteMedia, validatePuckDoc,
} from "../lib-puck-build.mjs";

export const slug = "mutual-aid-fund";
export const description = "Mutual Aid Fund — redistributing wealth to offer accessible services.";

const ROOT = resolve(new URL("../..", import.meta.url).pathname);

export default async function build() {
	const entry = await fetchLocalEntry("pages", slug);
	assert(entry?.status === "published", `${slug} is not published (status=${entry?.status})`);
	const blocks = Array.isArray(entry?.data?.content) ? entry.data.content : [];
	assert(blocks.length === 1, `expected 1 top-level block, got ${blocks.length}`);

	const row = blocks[0];
	assert(row?._type === "row", `expected a row, got ${row?._type}`);
	const rowChildren = childrenOf(row, "row");
	const h1Block = findHeading(rowChildren, "h1", "hero");
	const ctaChild = row.children.find((c) => c?._type === "cta" || c?._type === "cta_block");
	assert(ctaChild, "expected a cta child block");
	const ctaItem = (ctaChild.items ?? [])[0];
	assert(ctaItem?.href, "expected a CTA item");

	const bodyBlocks = rowChildren.filter((b) => b !== h1Block && b?._type === "block");
	assert(bodyBlocks.length === 2, `expected 2 prose blocks, got ${bodyBlocks.length}`);
	assert(ctaItem.href.startsWith("https://donorbox.org/"), `unexpected CTA href: ${ctaItem.href}`);

	const heroMedia = row.media;
	const heroSrc = siteMedia(heroMedia?.src, "hero media");
	assert(existsSync(resolve(ROOT, "public", heroSrc.replace(/^\//, ""))), `hero image missing on disk: ${heroSrc}`);
	assert(heroMedia?.alt && String(heroMedia.alt).trim(), "hero: expected an alt text");

	const puckData = {
		root: {},
		content: [
			{
				id: "mutual-aid-hero",
				type: "HomeHero",
				props: {
					eyebrow: "",
					heading: ptText(h1Block, "hero heading"),
					lede: await ptBodyHtml(bodyBlocks, "hero lede"),
					ctaLabel: String(ctaItem.label ?? "").trim(),
					ctaHref: String(ctaItem.href).trim(),
					mediaSrc: heroSrc,
					mediaAlt: String(heroMedia.alt).trim(),
					mediaSide: "left",
					surface: "navy",
					textScale: "default",
					spacing: "default",
					width: "default",
				},
			},
		],
	};

	validatePuckDoc({ slug, content: puckData.content });
	return { title: entry.data?.title ?? "Mutual Aid Fund", description, puckData };
}
