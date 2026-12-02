// Spec: bio → Puck document.
// Reads the live `pages` entry from the local D1 and maps its six top-level blocks
// to HomeHero (hero) / SplitSection (Her Why) / SplitSection (The Journey) /
// PlateSection (Credentials) / SplitSection (Crosby) / CtaSection (Get In Touch).
//
// The native `pages` entry remains the fallback authority (see lib-visual-page.mjs).
// Alt text for the hero and section images is NOT in the native entry (it is empty
// or a placeholder); honest alt text was drafted from the images and is flagged for
// owner review in the report — the Puck editor requires alt text, so the spec
// refuses to build the page without it.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fetchLocalEntry } from "../lib-visual-page.mjs";
import {
	assert, ptText, childrenOf, findHeading, ptBodyHtml, siteMedia,
} from "../lib-puck-build.mjs";

export const slug = "bio";
export const description = "Liz — Disability Doula, Community Care Worker, and Advocate.";

const ROOT = resolve(new URL("../..", import.meta.url).pathname);
const escapeText = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Escape + wrap one line as a bold paragraph. */
function strongPara(text) {
	return `<p><strong>${escapeText(text)}</strong></p>`;
}

export default async function build() {
	const entry = await fetchLocalEntry("pages", slug);
	assert(entry?.status === "published", `${slug} is not published (status=${entry?.status})`);
	const blocks = Array.isArray(entry?.data?.content) ? entry.data.content : [];
	assert(blocks.length === 6, `expected 6 top-level blocks, got ${blocks.length}`);

	// ---- block 0: hero (Liz) ----
	const hero = blocks[0];
	assert(hero?._type === "row", `block 0: expected a row, got ${hero?._type}`);
	const heroChildren = childrenOf(hero, "hero");
	const heroH1 = findHeading(heroChildren, "h1", "hero h1");
	const heroTaglineBlock = findHeading(heroChildren, "h2", "hero tagline");
	const heroBodyBlocks = heroChildren.filter((b) => b !== heroH1 && b !== heroTaglineBlock);
	assert(heroBodyBlocks.length === 2, `hero: expected 2 paragraphs, got ${heroBodyBlocks.length}`);
	const heroSrc = siteMedia(hero.media?.src, "hero media");
	assert(existsSync(resolve(ROOT, "public", heroSrc.replace(/^\//, ""))), `hero image missing on disk: ${heroSrc}`);
	const heroBody = await ptBodyHtml(heroBodyBlocks, "hero body");
	const heroLede = strongPara(ptText(heroTaglineBlock, "hero tagline")) + heroBody;
	const heroAlt = "Portrait of Liz outdoors in a high mountain valley, with snow-patched peaks behind her";

	// ---- block 1: Her Why (cream, media right) ----
	const why = blocks[1];
	assert(why?._type === "row", `block 1: expected a row, got ${why?._type}`);
	assert(why?.variant === "cream", "block 1: expected a cream variant");
	const whyChildren = childrenOf(why, "Her Why");
	const whyH2 = findHeading(whyChildren, "h2", "Her Why");
	const whyBodyBlocks = whyChildren.filter((b) => b !== whyH2);
	assert(whyBodyBlocks.length === 2, `Her Why: expected 2 paragraphs, got ${whyBodyBlocks.length}`);
	const whySrc = siteMedia(why.media?.src, "Her Why media");
	assert(existsSync(resolve(ROOT, "public", whySrc.replace(/^\//, ""))), `Her Why image missing on disk: ${whySrc}`);
	const whyBody = await ptBodyHtml(whyBodyBlocks, "Her Why body");
	const whyAlt = "Liz sitting on red wooden deck steps with a young person using a letter-grid communication board";

	// ---- block 2: The Journey (navy, media left) ----
	const journey = blocks[2];
	assert(journey?._type === "row", `block 2: expected a row, got ${journey?._type}`);
	assert(journey?.variant === "navy", "block 2: expected a navy variant");
	const journeyChildren = childrenOf(journey, "The Journey");
	const journeyH2 = findHeading(journeyChildren, "h2", "The Journey");
	const journeyBodyBlocks = journeyChildren.filter((b) => b !== journeyH2);
	assert(journeyBodyBlocks.length === 1, `The Journey: expected 1 paragraph, got ${journeyBodyBlocks.length}`);
	const journeySrc = siteMedia(journey.media?.src, "The Journey media");
	assert(existsSync(resolve(ROOT, "public", journeySrc.replace(/^\//, ""))), `The Journey image missing on disk: ${journeySrc}`);
	const journeyBody = await ptBodyHtml(journeyBodyBlocks, "The Journey body");
	const journeyAlt = "Liz standing under crisscrossing laser beams in a dark outdoor space, one arm raised, head tipped back";

	// ---- block 3: Credentials (cream band) ----
	const creds = blocks[3];
	assert(creds?._type === "band", `block 3: expected a band, got ${creds?._type}`);
	assert(creds?.variant === "cream", "block 3: expected a cream variant");
	const credChildren = childrenOf(creds, "Credentials");
	const credH2 = findHeading(credChildren, "h2", "Credentials");
	const credBlocks = credChildren.filter((b) => b !== credH2);
	const credLabels = credBlocks.map((b) => ptText(b, "credential"));
	// The education list is followed by a subheading + internship list; the native PT
	// loses the bullet structure, so the spec re-adds it (and the strong subhead).
	assert(credLabels[5] === "Training Internships", `Credentials: expected "Training Internships" at index 5, got "${credLabels[5]}"`);
	const credentialsBody = [
		"<ul>",
		...credLabels.slice(0, 5).map((label) => `<li>${escapeText(label)}</li>`),
		"</ul>",
		strongPara("Training Internships"),
		"<ul>",
		...credLabels.slice(6).map((label) => `<li>${escapeText(label)}</li>`),
		"</ul>",
	].join("");

	// ---- block 4: Crosby (navy, media right) ----
	const crosby = blocks[4];
	assert(crosby?._type === "row", `block 4: expected a row, got ${crosby?._type}`);
	assert(crosby?.variant === "navy", "block 4: expected a navy variant");
	const crosbyChildren = childrenOf(crosby, "Crosby");
	const crosbyH2 = findHeading(crosbyChildren, "h2", "Crosby");
	const crosbyBodyBlocks = crosbyChildren.filter((b) => b !== crosbyH2);
	assert(crosbyBodyBlocks.length === 2, `Crosby: expected 2 paragraphs, got ${crosbyBodyBlocks.length}`);
	const crosbyTitleBlock = crosbyBodyBlocks[0];
	assert(ptText(crosbyTitleBlock, "Crosby title") === "Director of Wellness and Morale", `Crosby: unexpected title "${ptText(crosbyTitleBlock, "Crosby title")}"`);
	const crosbyBody = strongPara(ptText(crosbyTitleBlock, "Crosby title")) + await ptBodyHtml(crosbyBodyBlocks.slice(1), "Crosby body");
	const crosbySrc = siteMedia(crosby.media?.src, "Crosby media");
	assert(existsSync(resolve(ROOT, "public", crosbySrc.replace(/^\//, ""))), `Crosby image missing on disk: ${crosbySrc}`);
	const crosbyAlt = "Crosby, a corgi wearing an orange patterned bandana, sitting on a wooden porch and smiling";

	// ---- block 5: CTA band (white, "Get In Touch") ----
	const ctaBand = blocks[5];
	assert(ctaBand?._type === "band", `block 5: expected a band, got ${ctaBand?._type}`);
	const ctaChildren = childrenOf(ctaBand, "CTA band");
	const ctaChild = ctaChildren.find((b) => b?._type === "cta" || b?._type === "cta_block");
	assert(ctaChild, "CTA band: expected a cta child block");
	const ctaItem = (ctaChild.items ?? [])[0];
	assert(ctaItem && String(ctaItem.label ?? "").trim(), "CTA band: expected a non-empty label");
	const ctaLabel = String(ctaItem.label).trim();
	const ctaHref = String(ctaItem.href ?? "").trim();

	const puckData = {
		root: {},
		content: [
			{
				id: "bio-hero",
				type: "HomeHero",
				props: {
					eyebrow: "",
					heading: ptText(heroH1, "hero heading"),
					lede: heroLede,
					ctaLabel: "",
					ctaHref: "",
					mediaSrc: heroSrc,
					mediaAlt: heroAlt,
					mediaSide: "left",
					surface: "navy",
					textScale: "default",
					spacing: "default",
					width: "default",
				},
			},
			{
				id: "bio-why",
				type: "SplitSection",
				props: {
					heading: ptText(whyH2, "Her Why heading"),
					body: whyBody,
					mediaSrc: whySrc,
					mediaAlt: whyAlt,
					mediaSide: "right",
					surface: "default",
					textScale: "default",
					spacing: "default",
					width: "default",
					linkLabel: "",
					linkHref: "",
				},
			},
			{
				id: "bio-journey",
				type: "SplitSection",
				props: {
					heading: ptText(journeyH2, "The Journey heading"),
					body: journeyBody,
					mediaSrc: journeySrc,
					mediaAlt: journeyAlt,
					mediaSide: "left",
					surface: "navy",
					textScale: "default",
					spacing: "default",
					width: "default",
					linkLabel: "",
					linkHref: "",
				},
			},
			{
				id: "bio-credentials",
				type: "PlateSection",
				props: {
					heading: ptText(credH2, "Credentials heading"),
					anchorId: "",
					body: credentialsBody,
					surface: "default",
					align: "left",
					textScale: "default",
					spacing: "default",
					width: "default",
					linkLabel: "",
					linkHref: "",
				},
			},
			{
				id: "bio-crosby",
				type: "SplitSection",
				props: {
					heading: ptText(crosbyH2, "Crosby heading"),
					body: crosbyBody,
					mediaSrc: crosbySrc,
					mediaAlt: crosbyAlt,
					mediaSide: "right",
					surface: "navy",
					textScale: "default",
					spacing: "default",
					width: "default",
					linkLabel: "",
					linkHref: "",
				},
			},
			{
				id: "bio-cta",
				type: "CtaSection",
				props: {
					heading: "",
					body: "",
					linkLabel: ctaLabel,
					linkHref: ctaHref,
					surface: "card",
					textScale: "default",
					spacing: "default",
					width: "default",
				},
			},
		],
	};

	return { title: entry.data?.title ?? "Bio", description, puckData };
}
