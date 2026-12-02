// Spec: teen-and-adult-services → Puck document.
// Reads the live `pages` entry from the local D1 and maps its 11 top-level blocks
// to HomeHero (hero) / PlateSection (Support Sessions intro, Common areas, Why
// peer support, Who is this for, Identity vs. Diagnosis, Pricing) / CtaSection
// (Contact) / QuoteSection (Stacey Milbern) / SplitSection (Autistic Identity
// Consultations).
//
// The native entry remains the fallback authority (see lib-visual-page.mjs).
// Known intentional deviations (see report):
// - The native layout renders teal sections as a two-column grid (narrow heading on
//   the left, content on the right). The Puck kit is single-column bands, so the
//   heading and body render stacked — the layout reads the same, not pixel-identical.
// - The native hero is a full-bleed overlay photo. The Puck HomeHero is a contained
//   cream/navy split (the established inner-page hero treatment).
// - The hero image has no alt text in the native entry; honest alt text drafted
//   from the image is flagged for owner review. Block 7's alt is the client's own
//   ("This is too rad for me to try to describe.") and is kept as-is.
// - Native h2/h3 heading colors and teal text-color overrides on the navy row are
//   native styling that the audited Puck layer intentionally does not carry; the
//   Puck bands render the default audited treatment.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fetchLocalEntry } from "../lib-visual-page.mjs";
import {
	assert, ptText, childrenOf, findHeading, ptBodyHtml, siteMedia,
} from "../lib-puck-build.mjs";

export const slug = "teen-and-adult-services";
export const description = "Individual, client-led support sessions for teens and adults — before and after identifying as autistic.";

const ROOT = resolve(new URL("../..", import.meta.url).pathname);
const escapeText = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Split a newline-separated text into list items, filtered and escaped. */
function items(text) {
	return String(text).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

/** Build a bulleted list HTML fragment from plain item strings. */
function bulletList(listItems) {
	return `<ul>${listItems.map((item) => `<li>${escapeText(item)}</li>`).join("")}</ul>`;
}

export default async function build() {
	const entry = await fetchLocalEntry("pages", slug);
	assert(entry?.status === "published", `${slug} is not published (status=${entry?.status})`);
	const blocks = Array.isArray(entry?.data?.content) ? entry.data.content : [];
	assert(blocks.length === 11, `expected 11 top-level blocks, got ${blocks.length}`);

	// ---- block 0: hero (figure) ----
	const hero = blocks[0];
	assert(hero?._type === "figure", `block 0: expected a figure, got ${hero?._type}`);
	assert(hero?.hero === true, "block 0: expected hero:true");
	const heroChildren = childrenOf(hero, "hero");
	const heroH1 = findHeading(heroChildren, "h1", "hero h1");
	const heroSrc = siteMedia(hero.media?.src, "hero media");
	assert(existsSync(resolve(ROOT, "public", heroSrc.replace(/^\//, ""))), `hero image missing on disk: ${heroSrc}`);
	const heroAlt = "A hand reaching out to touch a moss-covered fallen log in a dark forest, with twisted branches and mossy foliage behind it";

	// ---- blocks 1+2: intro (cream band heading + body, merged into one section) ----
	const introHeadingBlock = findHeading(childrenOf(blocks[1], "intro"), "h2", "intro heading");
	const introChildren = [
		...childrenOf(blocks[2], "intro body"),
	];
	assert(introChildren.length === 2, `intro body: expected 2 paragraphs, got ${introChildren.length}`);
	const introHeading = ptText(introHeadingBlock, "intro heading");
	const introBody = await ptBodyHtml(introChildren, "intro body");

	// ---- block 3: Common areas (teal cols) ----
	const areas = blocks[3];
	assert(areas?._type === "cols", `block 3: expected a cols block, got ${areas?._type}`);
	const areasCols = Array.isArray(areas?.columns) ? areas.columns : [];
	assert(areasCols.length === 2, `areas: expected 2 columns, got ${areasCols.length}`);
	const areasHeadingBlock = findHeading(Array.isArray(areasCols[0]?.blocks) ? areasCols[0].blocks : [], "h3", "areas heading");
	const areasContent = Array.isArray(areasCols[1]) ? areasCols[1] : (areasCols[1]?.blocks ?? []);
	assert(areasContent.length === 1, `areas: expected 1 content block, got ${areasContent.length}`);
	const areasItems = items(ptText(areasContent[0], "areas content"));
	assert(areasItems.length === 11, `areas: expected 11 items, got ${areasItems.length}`);

	// ---- block 4: Why peer support (teal cols) ----
	const peerSupport = blocks[4];
	assert(peerSupport?._type === "cols", `block 4: expected a cols block, got ${peerSupport?._type}`);
	const peerCols = Array.isArray(peerSupport?.columns) ? peerSupport.columns : [];
	const peerHeadingBlock = findHeading(Array.isArray(peerCols[0]?.blocks) ? peerCols[0].blocks : [], "h3", "peer support heading");
	const peerContent = Array.isArray(peerCols[1]) ? peerCols[1] : (peerCols[1]?.blocks ?? []);
	assert(peerContent.length === 1, `peer support: expected 1 content block, got ${peerContent.length}`);
	const peerBody = await ptBodyHtml(peerContent, "peer support body");

	// ---- block 5: CTA band (teal) ----
	const ctaBand = blocks[5];
	assert(ctaBand?._type === "band", `block 5: expected a band, got ${ctaBand?._type}`);
	const ctaChildren = childrenOf(ctaBand, "CTA band");
	const ctaChild = ctaChildren.find((b) => b?._type === "cta" || b?._type === "cta_block");
	assert(ctaChild, "CTA band: expected a cta child block");
	const ctaItem = (ctaChild.items ?? [])[0];
	const ctaLabel = String(ctaItem?.label ?? "").trim();
	const ctaHref = String(ctaItem?.href ?? "").trim();
	assert(ctaLabel && ctaHref, "CTA band: expected a label and href");

	// ---- block 6: Stacey Milbern quote (cream) ----
	const quoteBand = blocks[6];
	assert(quoteBand?._type === "band", `block 6: expected a band, got ${quoteBand?._type}`);
	const quoteChildren = childrenOf(quoteBand, "quote band");
	const quoteTextBlock = quoteChildren[0];
	const attributionBlock = quoteChildren[1];
	assert(quoteTextBlock && attributionBlock, "quote band: expected 2 blocks");
	const quoteText = ptText(quoteTextBlock, "quote");
	const attribution = ptText(attributionBlock, "attribution");
	// Attribution: "-Stacey Milbern, disability justice organizer quoted in Piepazna-Samarasinha's Care work: Dreaming disability justice."
	const attributionMatch = attribution.match(/^-([^,]+),\s*(.*)$/);
	assert(attributionMatch, `attribution: unexpected shape "${attribution}"`);
	const author = attributionMatch[1].trim();
	const role = attributionMatch[2].trim();

	// ---- block 7: Autistic Identity Consultations (navy row, media left) ----
	const identity = blocks[7];
	assert(identity?._type === "row", `block 7: expected a row, got ${identity?._type}`);
	assert(identity?.variant === "navy", "block 7: expected a navy variant");
	const identityChildren = childrenOf(identity, "identity");
	const identityH2 = findHeading(identityChildren, "h2", "identity heading");
	const identityBodyBlocks = identityChildren.filter((b) => b !== identityH2);
	assert(identityBodyBlocks.length === 7, `identity: expected 7 body blocks, got ${identityBodyBlocks.length}`);
	const identitySrc = siteMedia(identity.media?.src, "identity media");
	assert(existsSync(resolve(ROOT, "public", identitySrc.replace(/^\//, ""))), `identity image missing on disk: ${identitySrc}`);
	const identityBody = await ptBodyHtml(identityBodyBlocks, "identity body");
	// The client's own honest alt — kept as-is.
	const identityAlt = String(identity.media?.alt ?? "").trim();
	assert(identityAlt, "identity: expected a client-provided alt text");

	// ---- block 8: Who is this for (teal cols) ----
	const audience = blocks[8];
	assert(audience?._type === "cols", `block 8: expected a cols block, got ${audience?._type}`);
	const audienceCols = Array.isArray(audience?.columns) ? audience.columns : [];
	const audienceHeadingBlock = findHeading(Array.isArray(audienceCols[0]?.blocks) ? audienceCols[0].blocks : [], "h3", "audience heading");
	const audienceContent = Array.isArray(audienceCols[1]) ? audienceCols[1] : (audienceCols[1]?.blocks ?? []);
	assert(audienceContent.length === 6, `audience: expected 6 content blocks, got ${audienceContent.length}`);
	const audienceBody = await ptBodyHtml(audienceContent, "audience body");

	// ---- block 9: Identity Consultation vs. Diagnosis (teal cols) ----
	const vsDiagnosis = blocks[9];
	assert(vsDiagnosis?._type === "cols", `block 9: expected a cols block, got ${vsDiagnosis?._type}`);
	const vsCols = Array.isArray(vsDiagnosis?.columns) ? vsDiagnosis.columns : [];
	const vsHeadingBlock = findHeading(Array.isArray(vsCols[0]?.blocks) ? vsCols[0].blocks : [], "h3", "vs. diagnosis heading");
	const vsContent = Array.isArray(vsCols[1]) ? vsCols[1] : (vsCols[1]?.blocks ?? []);
	assert(vsContent.length === 2, `vs. diagnosis: expected 2 content blocks, got ${vsContent.length}`);
	const vsBody = await ptBodyHtml(vsContent, "vs. diagnosis body");

	// ---- block 10: Pricing (cream band) ----
	const pricing = blocks[10];
	assert(pricing?._type === "band", `block 10: expected a band, got ${pricing?._type}`);
	const pricingChildren = childrenOf(pricing, "pricing");
	const pricingH2 = findHeading(pricingChildren, "h2", "pricing heading");
	const pricingBodyBlocks = pricingChildren.filter((b) => b !== pricingH2);
	assert(pricingBodyBlocks.length === 7, `pricing: expected 7 body blocks, got ${pricingBodyBlocks.length}`);
	const pricingBody = await ptBodyHtml(pricingBodyBlocks, "pricing body");

	const puckData = {
		root: {},
		content: [
			{
				id: "teen-hero",
				type: "HomeHero",
				props: {
					eyebrow: "",
					heading: ptText(heroH1, "hero heading"),
					lede: "",
					ctaLabel: "",
					ctaHref: "",
					mediaSrc: heroSrc,
					mediaAlt: heroAlt,
					mediaSide: "right",
					surface: "navy",
					textScale: "default",
					spacing: "default",
					width: "default",
				},
			},
			{
				id: "teen-intro",
				type: "PlateSection",
				props: {
					heading: introHeading,
					anchorId: "",
					body: introBody,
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
				id: "teen-areas",
				type: "PlateSection",
				props: {
					heading: ptText(areasHeadingBlock, "areas heading"),
					anchorId: "",
					body: bulletList(areasItems),
					surface: "teal",
					align: "left",
					textScale: "default",
					spacing: "default",
					width: "default",
					linkLabel: "",
					linkHref: "",
				},
			},
			{
				id: "teen-peer-support",
				type: "PlateSection",
				props: {
					heading: ptText(peerHeadingBlock, "peer support heading"),
					anchorId: "",
					body: peerBody,
					surface: "teal",
					align: "left",
					textScale: "default",
					spacing: "default",
					width: "default",
					linkLabel: "",
					linkHref: "",
				},
			},
			{
				id: "teen-cta",
				type: "CtaSection",
				props: {
					heading: "",
					body: "",
					linkLabel: ctaLabel,
					linkHref: ctaHref,
					surface: "teal",
					textScale: "default",
					spacing: "default",
					width: "default",
				},
			},
			{
				id: "teen-quote",
				type: "QuoteSection",
				props: {
					heading: "",
					quote: `<p><strong>${escapeText(quoteText)}</strong></p>`,
					author: author,
					role: role,
					surface: "default",
					textScale: "default",
					spacing: "default",
					width: "narrow",
				},
			},
			{
				id: "teen-identity",
				type: "SplitSection",
				props: {
					heading: ptText(identityH2, "identity heading"),
					body: identityBody,
					mediaSrc: identitySrc,
					mediaAlt: identityAlt,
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
				id: "teen-audience",
				type: "PlateSection",
				props: {
					heading: ptText(audienceHeadingBlock, "audience heading"),
					anchorId: "",
					body: audienceBody,
					surface: "teal",
					align: "left",
					textScale: "default",
					spacing: "default",
					width: "default",
					linkLabel: "",
					linkHref: "",
				},
			},
			{
				id: "teen-vs-diagnosis",
				type: "PlateSection",
				props: {
					heading: ptText(vsHeadingBlock, "vs. diagnosis heading"),
					anchorId: "",
					body: vsBody,
					surface: "teal",
					align: "left",
					textScale: "default",
					spacing: "default",
					width: "default",
					linkLabel: "",
					linkHref: "",
				},
			},
			{
				id: "teen-pricing",
				type: "PlateSection",
				props: {
					heading: ptText(pricingH2, "pricing heading"),
					anchorId: "",
					body: pricingBody,
					surface: "default",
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

	return { title: entry.data?.title ?? "Teen & Adult Support Sessions", description, puckData };
}
