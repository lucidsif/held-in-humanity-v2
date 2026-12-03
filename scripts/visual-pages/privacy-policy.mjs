// Spec: privacy-policy → Puck document.
// The page content is one big navy band: h3 "Privacy Policy" + "Last updated" +
// intro paragraphs, then 12 h3-headed sections with h4 subsections and bulleted
// lists. Maps to a HeroBand (h1 "Privacy Policy" + intro lede) and one
// PlateSection per h3 section, with h4 subsections wrapped in <strong> inside the
// body (the kit renders heading levels from the section's own heading, not from
// rich-text — nesting h4s would be dropped by the sanitizer).
// The white footer band ("Held in Humanity / ©2024…") is dropped — it duplicates
// the site footer.
// The native pages entry remains the fallback authority.
import { fetchLocalEntry } from "../lib-visual-page.mjs";
import {
	assert, ptText, childrenOf, findHeading, ptBodyHtml, validatePuckDoc,
} from "../lib-puck-build.mjs";
import { renderBlocks, escapeText } from "../../src/lib/rich.ts";

export const slug = "privacy-policy";
export const description = "Held in Humanity's privacy policy — how we use, retain, and share personal data.";

const SUBS_BY_SECTION = [
	"Interpretation and Definitions",
	"Collecting and Using Your Personal Data",
	"Use of Your Personal Data",
	"Retention of Your Personal Data",
	"Transfer of Your Personal Data",
	"Delete Your Personal Data",
	"Disclosure of Your Personal Data",
	"Security of Your Personal Data",
	"Children's Privacy",
	"Links to Other Websites",
	"Changes to this Privacy Policy",
	"Contact Us",
];

export default async function build() {
	const entry = await fetchLocalEntry("pages", slug);
	assert(entry?.status === "published", `${slug} is not published (status=${entry?.status})`);
	const blocks = Array.isArray(entry?.data?.content) ? entry.data.content : [];
	assert(blocks.length === 2, `expected 2 top-level blocks, got ${blocks.length}`);

	const band = blocks[0];
	assert(band?._type === "band", `block 1: expected a band, got ${band?._type}`);
	const children = childrenOf(band, "band");

	// ---- hero: first h3 ("Privacy Policy") + following intro blocks ----
	const firstH3 = children.find((b) => b?._type === "block" && (b?.style === "h3"));
	assert(firstH3, "expected the first block to be an h3");
	const heroIndex = children.indexOf(firstH3);
	const heroIntro = children.slice(heroIndex + 1, heroIndex + 1 + 3); // Last updated + 2 intro paras
	assert(heroIntro.length === 3, `expected 3 intro blocks, got ${heroIntro.length}`);
	assert(heroIntro[0]?.style === "normal" && heroIntro[0]?.children?.[0]?.text?.includes("Last updated"), "expected 'Last updated' note");

	const lastIndex = children.indexOf(firstH3) + 1 + 3;
	const sections = [];
	let current = null;
	for (let i = lastIndex; i < children.length; i++) {
		const b = children[i];
		if (b?._type !== "block") continue;
		if (b.style === "h3") {
			if (current) sections.push(current);
			current = { heading: b, subblocks: [] };
		} else if (current) {
			current.subblocks.push(b);
		}
	}
	if (current) sections.push(current);
	assert(sections.length === SUBS_BY_SECTION.length, `expected ${SUBS_BY_SECTION.length} h3 sections, got ${sections.length}`);
	for (const [i, section] of sections.entries()) {
		const expected = SUBS_BY_SECTION[i];
		const actual = ptText(section.heading, "section heading");
		assert(actual === expected, `section ${i}: expected heading "${expected}", got "${actual}"`);
	}

	// Build each section's body: h4 subsections rendered as <strong> paragraphs,
	// everything else through renderBlocks; consecutive bullet blocks are grouped
	// so separating the list into per-item <ul>s can't happen.
	function sectionBody(section) {
		const html = [];
		let run = [];
		const flush = () => {
			if (run.length) {
				html.push(renderBlocks(run));
				run = [];
			}
		};
		for (const b of section.subblocks) {
			if (b.style === "h4") {
				flush();
				html.push(`<p><strong>${escapeText(ptText(b, "h4"))}</strong></p>`);
				continue;
			}
			if (b.listItem === "bullet") {
				run.push(b);
				continue;
			}
			flush();
			html.push(renderBlocks([b]));
		}
		flush();
		return html.join("");
	}

	const content = [
		{
			id: "privacy-hero",
			type: "HeroBand",
			props: {
				heading: "Privacy Policy",
				lede: renderBlocks(heroIntro),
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

	for (const section of sections) {
		const label = ptText(section.heading, "section heading");
		const body = sectionBody(section);
		assert(body.trim(), `section "${label}": empty body`);
		content.push({
			id: `privacy-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}`,
			type: "PlateSection",
			props: {
				heading: label,
				anchorId: "",
				body,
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
	return { title: entry.data?.title ?? "Privacy Policy", description, puckData: { root: {}, content } };
}
