// Spec: family-education-and-advising → Puck document.
// Structure (12 top-level blocks):
//   1) figure (hero, forest image) + h1 "Find authentic access"
//   2) navy band: h1 "Family Education and Resource Mapping" + 2 paragraphs
//   3) cream band: h2 "How it Works" + 3 cream cols (steps 1–3, each with a
//      number, step name and body)
//   4) cream band: CTA "Get Started" → /contact
//   5) white band: quote "I want my child..." + attribution
//   6) navy band: h2 "This is for you if you are:"
//   7) navy band: 5 h3+para pairs
//   8) cream band: quote "Communication is more than talking..." + attribution
//   9) navy band: h2 "Pricing" + intro + 3 h3+para tiers (Mutual Aid / Sustainable / Accessible)
// Maps to: HomeHero (forest image + h1) → PlateSection navy (heading + 2 paras) →
// PlateSection cream (How it Works — steps in rich text) → CtaSection cream →
// QuoteSection (I want my child…) → PlateSection navy (This is for you… + 5 sub-pairs) →
// QuoteSection (Communication…) → PlateSection navy (Pricing + 3 sub-pairs).
// Sub-heading pairs render as <strong> paragraphs inside the body (the kit renders
// heading levels from the section's own heading, not from rich text).
// The native pages entry remains the fallback authority.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fetchLocalEntry } from "../lib-visual-page.mjs";
import { renderBlocks, escapeText } from "../../src/lib/rich.ts";
import {
	assert, ptText, childrenOf, findHeading, ptBodyHtml, siteMedia, validatePuckDoc,
} from "../lib-puck-build.mjs";

export const slug = "family-education-and-advising";
export const description = "Family education and resource mapping — compassionate guidance for neurodivergent families.";

const ROOT = resolve(new URL("../..", import.meta.url).pathname);

function stepsBody(steps) {
	// Each step is [number, step name, bodyBlock]; render the "1 / Exploration Call"
	// triad as a strong subheading followed by the body paragraph.
	const html = [];
	for (const [num, name, body] of steps) {
		html.push(`<p><strong>${escapeText(num)} — ${escapeText(name)}</strong></p>`);
		html.push(renderBlocks(body));
	}
	return html.join("");
}

function pairBody(pairs) {
	// Each pair is [subheading text, bodyBlocks]; same treatment as steps.
	const html = [];
	for (const [title, body] of pairs) {
		html.push(`<p><strong>${escapeText(title)}</strong></p>`);
		html.push(renderBlocks(body));
	}
	return html.join("");
}

function imageAlt(block) {
	return String(block?.media?.alt ?? "").trim();
}

export default async function build() {
	const entry = await fetchLocalEntry("pages", slug);
	assert(entry?.status === "published", `${slug} is not published (status=${entry?.status})`);
	const blocks = Array.isArray(entry?.data?.content) ? entry.data.content : [];
	assert(blocks.length === 12, `expected 12 top-level blocks, got ${blocks.length}`);

	// ---- block 0: hero figure ----
	const figure = blocks[0];
	assert(figure?._type === "figure", `block 0: expected a figure, got ${figure?._type}`);
	assert(figure?.hero === true, "block 0: expected hero:true");
	const heroSrc = siteMedia(figure?.media?.src, "hero media");
	assert(existsSync(resolve(ROOT, "public", heroSrc.replace(/^\//, ""))), `hero image missing on disk: ${heroSrc}`);
	assert(imageAlt(figure), "hero: expected an alt text");
	const heroH1 = findHeading(childrenOf(figure, "hero"), "h1", "hero");

	// ---- block 1: navy band (h1 + 2 paras) ----
	const band1 = blocks[1];
	assert(band1?._type === "band", `block 1: expected a band, got ${band1?._type}`);
	const band1Children = childrenOf(band1, "intro band");
	const band1H1 = findHeading(band1Children, "h1", "intro band");
	const band1Body = band1Children.filter((b) => b !== band1H1);
	assert(band1Body.length === 2, `intro band: expected 2 body blocks, got ${band1Body.length}`);

	// ---- block 2: cream band (h2 "How it Works") ----
	const band2 = blocks[2];
	assert(band2?._type === "band", `block 2: expected a band, got ${band2?._type}`);
	const band2H2 = findHeading(childrenOf(band2, "how it works"), "h2", "how it works");

	// ---- blocks 3..5: the three cream cols (steps) ----
	const steps = [];
	for (let i = 3; i <= 5; i++) {
		const cols = blocks[i];
		assert(cols?._type === "cols", `block ${i}: expected a cols block, got ${cols?._type}`);
		const columns = Array.isArray(cols?.columns) ? cols.columns : [];
		assert(columns.length === 2, `block ${i}: expected 2 columns, got ${columns.length}`);
		const headingCol = Array.isArray(columns[0]) ? columns[0] : (columns[0]?.blocks ?? []);
		const contentCol = Array.isArray(columns[1]) ? columns[1] : (columns[1]?.blocks ?? []);
		assert(headingCol.length === 2, `block ${i}: expected 2 heading-column blocks, got ${headingCol.length}`);
		const num = ptText(headingCol[0], "step number");
		const name = ptText(headingCol[1], "step name");
		assert(contentCol.length >= 1, `block ${i}: expected at least 1 body block`);
		steps.push([num, name, contentCol]);
	}

	// ---- block 6: cream CTA band ----
	const ctaBand = blocks[6];
	assert(ctaBand?._type === "band", `block 6: expected a band, got ${ctaBand?._type}`);
	const ctaChild = childrenOf(ctaBand, "cta band").find((b) => b?._type === "cta" || b?._type === "cta_block");
	assert(ctaChild, "block 6: expected a cta child block");
	const ctaItem = (ctaChild.items ?? [])[0];
	assert(ctaItem?.href, "block 6: expected a CTA item");

	// ---- block 7: white quote band ----
	const quote1Band = blocks[7];
	assert(quote1Band?._type === "band", `block 7: expected a band, got ${quote1Band?._type}`);
	const quote1Children = childrenOf(quote1Band, "quote 1");
	assert(quote1Children.length === 2, `quote 1: expected 2 blocks, got ${quote1Children.length}`);
	const quote1Text = ptText(quote1Children[0], "quote 1 text").trim();
	const quote1Author = ptText(quote1Children[1], "quote 1 author").trim();

	// ---- block 8: navy "This is for you" band (h2 only) ----
	const audienceBand = blocks[8];
	assert(audienceBand?._type === "band", `block 8: expected a band, got ${audienceBand?._type}`);
	const audienceHeading = findHeading(childrenOf(audienceBand, "audience"), "h2", "audience");

	// ---- block 9: navy band (5 h3 + para pairs) ----
	const audiencePairsBand = blocks[9];
	assert(audiencePairsBand?._type === "band", `block 9: expected a band, got ${audiencePairsBand?._type}`);
	const audienceChildren = childrenOf(audiencePairsBand, "audience pairs");
	const audiencePairs = [];
	let currentPair = null;
	for (const b of audienceChildren) {
		if (b?._type !== "block") continue;
		if (b.style === "h3") {
			if (currentPair) audiencePairs.push(currentPair);
			currentPair = [ptText(b, "audience heading"), []];
		} else if (currentPair) {
			currentPair[1].push(b);
		}
	}
	if (currentPair) audiencePairs.push(currentPair);
	assert(audiencePairs.length === 5, `expected 5 audience pairs, got ${audiencePairs.length}`);
	for (const [title, body] of audiencePairs) {
		assert(body.length === 1, `audience pair "${title}": expected 1 body block, got ${body.length}`);
	}

	// ---- block 10: cream quote band ----
	const quote2Band = blocks[10];
	assert(quote2Band?._type === "band", `block 10: expected a band, got ${quote2Band?._type}`);
	const quote2Children = childrenOf(quote2Band, "quote 2");
	assert(quote2Children.length === 2, `quote 2: expected 2 blocks, got ${quote2Children.length}`);
	const quote2Text = ptText(quote2Children[0], "quote 2 text").trim();
	const quote2Author = ptText(quote2Children[1], "quote 2 author").trim();

	// ---- block 11: navy pricing band ----
	const pricingBand = blocks[11];
	assert(pricingBand?._type === "band", `block 11: expected a band, got ${pricingBand?._type}`);
	const pricingChildren = childrenOf(pricingBand, "pricing");
	const pricingH2 = findHeading(pricingChildren, "h2", "pricing");
	const pricingIntro = [];
	const pricingPairs = [];
	let pricingCurrent = null;
	for (const b of pricingChildren) {
		if (b?._type !== "block") continue;
		if (b === pricingH2) continue;
		if (b.style === "h3") {
			if (pricingCurrent) pricingPairs.push(pricingCurrent);
			pricingCurrent = [ptText(b, "pricing heading"), []];
			continue;
		}
		if (pricingCurrent) pricingCurrent[1].push(b);
		else pricingIntro.push(b);
	}
	if (pricingCurrent) pricingPairs.push(pricingCurrent);
	assert(pricingIntro.length === 1, `pricing: expected 1 intro block, got ${pricingIntro.length}`);
	assert(pricingPairs.length === 3, `expected 3 pricing tiers, got ${pricingPairs.length}`);
	for (const [title, body] of pricingPairs) {
		assert(body.length === 1, `pricing tier "${title}": expected 1 body block, got ${body.length}`);
	}

	const content = [
		{
			id: "family-hero",
			type: "HomeHero",
			props: {
				eyebrow: "",
				heading: ptText(heroH1, "hero heading"),
				lede: "",
				ctaLabel: "",
				ctaHref: "",
				mediaSrc: heroSrc,
				mediaAlt: imageAlt(figure),
				mediaSide: "right",
				surface: "navy",
				textScale: "default",
				spacing: "default",
				width: "default",
			},
		},
		{
			id: "family-intro",
			type: "PlateSection",
			props: {
				heading: ptText(band1H1, "intro heading"),
				anchorId: "",
				body: await ptBodyHtml(band1Body, "intro body"),
				surface: "navy",
				align: "left",
				textScale: "default",
				spacing: "default",
				width: "default",
				linkLabel: "",
				linkHref: "",
			},
		},
		{
			id: "family-how-it-works",
			type: "PlateSection",
			props: {
				heading: ptText(band2H2, "how it works"),
				anchorId: "",
				body: stepsBody(steps),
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
			id: "family-cta",
			type: "CtaSection",
			props: {
				heading: "",
				body: "",
				linkLabel: String(ctaItem.label ?? "").trim(),
				linkHref: String(ctaItem.href).trim(),
				surface: "default",
				textScale: "default",
				spacing: "default",
				width: "default",
			},
		},
		{
			id: "family-quote-1",
			type: "QuoteSection",
			props: {
				heading: "",
				quote: quote1Text,
				author: quote1Author,
				role: "",
				surface: "card",
				textScale: "default",
				spacing: "default",
				width: "default",
			},
		},
		{
			id: "family-audience",
			type: "PlateSection",
			props: {
				heading: ptText(audienceHeading, "audience"),
				anchorId: "",
				body: pairBody(audiencePairs),
				surface: "navy",
				align: "left",
				textScale: "default",
				spacing: "default",
				width: "default",
				linkLabel: "",
				linkHref: "",
			},
		},
		{
			id: "family-quote-2",
			type: "QuoteSection",
			props: {
				heading: "",
				quote: quote2Text,
				author: quote2Author,
				role: "",
				surface: "default",
				textScale: "default",
				spacing: "default",
				width: "default",
			},
		},
		{
			id: "family-pricing",
			type: "PlateSection",
			props: {
				heading: ptText(pricingH2, "pricing"),
				anchorId: "",
				body: [renderBlocks(pricingIntro), pairBody(pricingPairs)].join(""),
				surface: "navy",
				align: "left",
				textScale: "default",
				spacing: "default",
				width: "default",
				linkLabel: "",
				linkHref: "",
			},
		},
	];

	validatePuckDoc({ slug, content });
	return { title: entry.data?.title ?? "Family Education and Resource Mapping", description, puckData: { root: {}, content } };
}
