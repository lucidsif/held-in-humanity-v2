// One-shot (idempotent) generator: builds the about-and-approach page Puck
// document from the live `pages` entry in the local D1, then:
//   1. writes it into seed/seed.json as the `visual_pages` entry with slug
//      "about-and-approach" (so fresh installs render it from Puck), and
//   2. with --post-local, creates/publishes that entry in the local D1 via the
//      dev server (idempotent: reuses the existing slug entry if present).
//
// The native `pages` entry remains the fallback authority (see the home page).
//
// Usage:
//   node scripts/generate-about-puck-page.mjs              # update seed.json only
//   node scripts/generate-about-puck-page.mjs --post-local # also push to local D1
//   node scripts/generate-about-puck-page.mjs --dry-run    # print the document only
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
	readSeed, writeSeed, upsertSeedVisualPage, pushVisualPageLocal, fetchLocalEntry,
} from "./lib-visual-page.mjs";
import { normalizePuckContent } from "./lib-puck-build.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const postLocal = args.includes("--post-local");

function assert(cond, msg) {
	if (!cond) throw new Error(`generate-about-puck-page: ${msg}`);
}

/** Flatten a portable-text block to plain text. */
function ptText(block, label) {
	assert(block && typeof block === "object", `${label}: expected a PT block`);
	const out = (block.children ?? [])
		.map((c) => (typeof c?.text === "string" ? c.text : ""))
		.join("")
		.trim();
	assert(out, `${label}: expected non-empty text`);
	return out;
}

/** Is a PT block a bullet-item? */
function isBullet(block) {
	return block?.listItem === "bullet";
}

/** A normal, non-list, non-heading paragraph. */
function isParagraph(block) {
	return block && !isBullet(block) && (block.style ?? "normal") === "normal" && !["h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "subheading"].includes(block.style ?? "normal");
}

/** Extract [{text, style}] segments in source order, skipping nothing. */
function children(block, label) {
	assert(Array.isArray(block?.children), `${label}: expected children array`);
	return block.children;
}

/** Build an HTML string from an ordered list of blocks (paragraphs + one bullet list). */
function bodyFromBlocks(blocks, label) {
	const parts = [];
	let bullets = [];
	const flushBullets = () => {
		if (bullets.length) {
			parts.push(`<ul>${bullets.map((t) => `<li>${t}</li>`).join("")}</ul>`);
			bullets = [];
		}
	};
	for (const b of blocks) {
		if (isBullet(b)) {
			bullets.push(ptText(b, `${label} bullet`));
		} else if (isParagraph(b)) {
			flushBullets();
			parts.push(`<p>${ptText(b, `${label} paragraph`)}</p>`);
		} else if (b?.style && /^h[1-6]$/.test(b.style)) {
			// headings handled separately by the caller
			continue;
		} else {
			// Anything else: treat as a paragraph-ish body text node.
			const t = ptText(b, `${label} block`);
			if (t) {
				flushBullets();
				parts.push(`<p>${t}</p>`);
			}
		}
	}
	flushBullets();
	return parts.join("");
}

// ---- read the live local pages entry ----
const entry = await fetchLocalEntry("pages", "about-and-approach");
assert(entry?.status === "published", `about-and-approach is not published (status=${entry?.status})`);
const blocks = Array.isArray(entry?.data?.content) ? entry.data.content : [];
assert(blocks.length === 3, `expected 3 top-level blocks, got ${blocks.length}`);

// ---- block 1: hero ----
const hero = blocks[0];
assert(hero?._type === "row", `block 1: expected a row, got ${hero?._type}`);
assert(hero?.hero === true, "block 1: expected hero:true");
const heroChildren = children(hero, "hero");
const heroHeadingBlock = heroChildren.find((b) => /^h1$/.test(b?.style ?? ""));
assert(heroHeadingBlock, "hero: expected a single h1");
const heroImg = hero.media;
assert(heroImg?.src && heroImg?.alt, "hero: expected media src + alt");
const heroSrc = heroImg.src.trim();
assert(heroSrc.startsWith("/"), `hero image must be site-relative, got ${heroSrc}`);
assert(existsSync(resolve(ROOT, "public", heroSrc.replace(/^\//, ""))), `hero image missing on disk: ${heroSrc}`);
const heroBody = bodyFromBlocks(heroChildren.filter((b) => b !== heroHeadingBlock), "hero");

// ---- block 2: approach ----
const approach = blocks[1];
assert(approach?._type === "row", `block 2: expected a row, got ${approach?._type}`);
const approachChildren = children(approach, "approach");
const approachHeadingBlock = approachChildren.find((b) => /^h2$/.test(b?.style ?? ""));
assert(approachHeadingBlock, "approach: expected an h2");
const approachImg = approach.media;
assert(approachImg?.src && approachImg?.alt, "approach: expected media src + alt");
const approachSrc = approachImg.src.trim();
assert(approachSrc.startsWith("/"), `approach image must be site-relative, got ${approachSrc}`);
assert(existsSync(resolve(ROOT, "public", approachSrc.replace(/^\//, ""))), `approach image missing on disk: ${approachSrc}`);
const approachBodyRaw = bodyFromBlocks(approachChildren.filter((b) => b !== approachHeadingBlock), "approach");
// The WP reference links "disability justice" — the native PT lost the anchor, so
// the Puck doc restores it. Assert the match so a future content edit fails loudly.
const approachBody = approachBodyRaw.replace(
	"practices of disability justice",
	'practices of <a href="https://www.sinsinvalid.org/blog/10-principles-of-disability-justice">disability justice</a>'
);
assert(approachBody.includes('href="https://www.sinsinvalid.org/'), "approach: expected to restore the disability-justice link");

// ---- block 3: note on language ----
const note = blocks[2];
assert(note?._type === "band", `block 3: expected a band, got ${note?._type}`);
const noteChildren = children(note, "note");
const noteHeadingBlock = noteChildren.find((b) => /^h2$/.test(b?.style ?? ""));
assert(noteHeadingBlock, "note: expected an h2");
const noteBlocks = noteChildren.filter((b) => b !== noteHeadingBlock);
assert(noteBlocks.length >= 2, "note: expected at least 2 non-heading blocks");
// The WP reference links the last paragraph to the Significance of Semantics article.
// The native PT lost the anchor — restore it as the section link.
const noteLinkLabel = "The Significance of Semantics: Person-First Language: Why It Matters";
const noteLinkHref = "https://www.autistichoya.com/2011/08/significance-of-semantics-person-first.html";
const noteLinkText = ptText(noteBlocks[noteBlocks.length - 1], "note link");
assert(noteLinkText === noteLinkLabel, `note link text mismatch: got "${noteLinkText}"`);
const noteBody = bodyFromBlocks(noteBlocks.slice(0, -1), "note");

const heroEyebrow = ""; // no eyebrow on this page (WP has none) — locked out on purpose

const puckData = {
	root: {},
	content: normalizePuckContent("about-and-approach", [
		{
			id: "about-hero",
			type: "HomeHero",
			props: {
				eyebrow: heroEyebrow,
				heading: ptText(heroHeadingBlock, "hero heading"),
				lede: heroBody,
				ctaLabel: "",
				ctaHref: "",
				mediaSrc: heroSrc,
				mediaAlt: heroImg.alt.trim(),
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
				mediaAlt: approachImg.alt.trim(),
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
				linkLabel: noteLinkLabel,
				linkHref: noteLinkHref,
			},
		},
	]),
};

// Sanity checks (wcag): exactly one H1 (HomeHero), no freeform props, registered
// types, and no unsafe markup anywhere.
const configSrc = readFileSync(resolve(ROOT, "src", "puck", "config.tsx"), "utf8");
const registered = new Set([...configSrc.matchAll(/^\t\t([A-Z][A-Za-z0-9]+):\s*\{/gm)].map((m) => m[1]));
const heroCount = puckData.content.filter((c) => c.type === "HomeHero" || c.type === "HeroBand").length;
assert(heroCount === 1, `expected exactly one hero block, got ${heroCount}`);
for (const item of puckData.content) {
	assert(registered.has(item.type), `unregistered Puck component "${item.type}"`);
	const serialized = JSON.stringify(item.props);
	assert(!/<script\b|javascript:/i.test(serialized), `${item.type} contains unsafe markup`);
}
assert(!/textColor|bgColor|backgroundColor|hexColor|customCss|inlineStyle|fontSize|fontFamily/.test(JSON.stringify(puckData.content.map((c) => c.props))), "puck document contains a freeform styling prop");

const title = entry.data?.title ?? "About & Approach";
const description = "Neuro-affirming support and co-advocacy by and for autistic and disabled people.";

const homeEntry = {
	id: "visual_about_and_approach_main",
	slug: "about-and-approach",
	status: "published",
	data: {
		title,
		description,
		puck_data: puckData,
	},
};

if (dryRun) {
	console.log("dry-run: not writing");
	console.log(JSON.stringify(homeEntry, (k, v) => v, 2));
	process.exit(0);
}

const { seed: currentSeed, seedPath } = readSeed();
upsertSeedVisualPage(currentSeed, homeEntry);
writeSeed(currentSeed, seedPath);
console.log("seed.json: wrote visual_pages about-and-approach entry (slug=about-and-approach, status=published)");

if (postLocal) {
	await pushVisualPageLocal(homeEntry);
}
