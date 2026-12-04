// Spec: about-and-approach → Puck document.
// Reads the live `pages` entry from the local D1, maps its three top-level blocks to
// HomeHero (hero) / SplitSection (approach) / PlateSection (language note), restores
// the two external links the native PT lost, and returns the Puck document.
// The native `pages` entry remains the fallback authority (see lib-visual-page.mjs).
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fetchLocalEntry, LOCAL_ORIGIN } from "../lib-visual-page.mjs";
import {
	assert, ptText, childrenOf, isHeading, findHeading, ptBodyHtml,
	siteMedia, validatePuckDoc, linkRestore,
} from "../lib-puck-build.mjs";

export const slug = "about-and-approach";
export const description = "Neuro-affirming support and co-advocacy by and for autistic and disabled people.";

const ROOT = resolve(new URL("../..", import.meta.url).pathname);

export default async function build() {
	const entry = await fetchLocalEntry("pages", slug);
	assert(entry?.status === "published", `${slug} is not published (status=${entry?.status})`);
	const blocks = Array.isArray(entry?.data?.content) ? entry.data.content : [];
	assert(blocks.length === 3, `expected 3 top-level blocks, got ${blocks.length}`);

	// ---- block 1: hero ----
	const hero = blocks[0];
	assert(hero?._type === "row", `block 1: expected a row, got ${hero?._type}`);
	assert(hero?.hero === true, "block 1: expected hero:true");
	const heroChildren = childrenOf(hero, "hero");
	const heroHeadingBlock = findHeading(heroChildren, "h1", "hero");
	const heroMedia = hero.media;
	const heroSrc = siteMedia(heroMedia?.src, "hero media");
	assert(existsSync(resolve(ROOT, "public", heroSrc.replace(/^\//, ""))), `hero image missing on disk: ${heroSrc}`);
	assert(heroMedia?.alt && String(heroMedia.alt).trim(), "hero: expected an alt text");
	const heroBody = await ptBodyHtml(heroChildren.filter((b) => b !== heroHeadingBlock), "hero");

	// ---- block 2: approach ----
	const approach = blocks[1];
	assert(approach?._type === "row", `block 2: expected a row, got ${approach?._type}`);
	const approachChildren = childrenOf(approach, "approach");
	const approachHeadingBlock = findHeading(approachChildren, "h2", "approach");
	const approachMedia = approach.media;
	const approachSrc = siteMedia(approachMedia?.src, "approach media");
	assert(existsSync(resolve(ROOT, "public", approachSrc.replace(/^\//, ""))), `approach image missing on disk: ${approachSrc}`);
	assert(approachMedia?.alt && String(approachMedia.alt).trim(), "approach: expected an alt text");
	const approachBodyRaw = await ptBodyHtml(approachChildren.filter((b) => b !== approachHeadingBlock), "approach");
	// The WP reference links "disability justice" — the native PT lost the anchor, so the
	// Puck doc restores it. Fail loudly if a content edit breaks the match.
	const approachBody = linkRestore(
		approachBodyRaw,
		"practices of disability justice",
		'practices of <a href="https://www.sinsinvalid.org/blog/10-principles-of-disability-justice">disability justice</a>',
		"approach",
	);

	// ---- block 3: note on language ----
	const note = blocks[2];
	assert(note?._type === "band", `block 3: expected a band, got ${note?._type}`);
	const noteChildren = childrenOf(note, "note");
	const noteHeadingBlock = findHeading(noteChildren, "h2", "note");
	const noteBlocks = noteChildren.filter((b) => b !== noteHeadingBlock);
	assert(noteBlocks.length >= 2, "note: expected at least 2 non-heading blocks");
	// The WP reference links the last paragraph to the Significance of Semantics article.
	// The native PT lost the anchor — restore it as an inline link inside the body — the same citation pattern the Approach section uses (a standalone section link now renders as a button).
	const noteLinkLabel = "The Significance of Semantics: Person-First Language: Why It Matters";
	const noteLinkHref = "https://www.autistichoya.com/2011/08/significance-of-semantics-person-first.html";
	const noteLinkText = ptText(noteBlocks[noteBlocks.length - 1], "note link");
	assert(noteLinkText === noteLinkLabel, `note link text mismatch: got "${noteLinkText}"`);
	const noteBody = await ptBodyHtml(noteBlocks.slice(0, -1), "note") + `<p><a href="${noteLinkHref}">${noteLinkLabel}</a></p>`;

	const puckData = {
		root: {},
		content: [
			{
				id: "about-hero",
				type: "HomeHero",
				props: {
					eyebrow: "", // no eyebrow on this page (WP has none) — locked out on purpose
					heading: ptText(heroHeadingBlock, "hero heading"),
					lede: heroBody,
					ctaLabel: "",
					ctaHref: "",
					mediaSrc: heroSrc,
					mediaAlt: String(heroMedia.alt).trim(),
					surface: "navy",
					textScale: "default",
					spacing: "default",
					width: "default",
				},
			},
			{
				id: "about-approach",
				type: "SplitSection",
				props: {
					heading: ptText(approachHeadingBlock, "approach heading"),
					body: approachBody,
					mediaSrc: approachSrc,
					mediaAlt: String(approachMedia.alt).trim(),
					mediaSide: "left",
					surface: "default",
					textScale: "default",
					spacing: "default",
					width: "default",
					linkLabel: "",
					linkHref: "",
				},
			},
			{
				id: "about-note",
				type: "PlateSection",
				props: {
					heading: ptText(noteHeadingBlock, "note heading"),
					anchorId: "",
					body: noteBody,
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

	return { title: entry.data?.title ?? "About & Approach", description, puckData };
}
