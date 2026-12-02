// One-shot (idempotent) generator: builds the home page Puck document from the
// copy_home typed collection in seed/seed.json, then:
//   1. writes it into seed/seed.json as the `visual_pages` entry with slug "home"
//      (so fresh installs render the home page from Puck), and
//   2. with --post-local, creates/publishes that entry in the local D1 via the
//      dev server (idempotent: reuses the existing "home" slug entry if present).
//
// The generator is fail-loud: any missing/changed copy structure throws rather
// than silently emit a broken document. It never writes to production.
//
// Usage:
//   node scripts/generate-home-puck-page.mjs              # update seed.json only
//   node scripts/generate-home-puck-page.mjs --post-local # also create/publish in local D1
//   node scripts/generate-home-puck-page.mjs --dry-run    # print the document only
import { readFileSync, writeFileSync } from "node:fs";
import { normalizePuckContent } from "./lib-puck-build.mjs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SEED = resolve(ROOT, "seed", "seed.json");
const LOCAL = "http://127.0.0.1:3000";
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const postLocal = args.includes("--post-local");

function assert(cond, msg) {
	if (!cond) throw new Error(`generate-home-puck-page: ${msg}`);
}

/** Flatten a portable-text array to plain text (single string). */
function ptText(v, label) {
	assert(Array.isArray(v) && v.length > 0, `${label}: expected a non-empty PT array`);
	return v.map((block) => (block.children ?? []).map((c) => c.text ?? "").join("")).filter((s) => s.trim()).join("\n");
}

/** Flatten a repeater ([{item: "..."}]) to array of strings. */
function listText(v, label) {
	assert(Array.isArray(v), `${label}: expected a repeater array`);
	return v.map((row) => {
		assert(row && typeof row === "object", `${label}: expected an object row`);
		return String(row.item ?? "").trim();
	}).filter(Boolean);
}

/** Strip the `public` prefix of a $media file path → site-relative URL. */
function mediaUrl(v, label) {
	assert(v && typeof v === "object" && v.$media && typeof v.$media.file === "string", `${label}: expected a $media value`);
	const file = v.$media.file;
	assert(file.startsWith("public/"), `${label}: expected a public/ file path, got ${file}`);
	return "/" + file.slice("public/".length);
}

function mediaAlt(v, label) {
	assert(v && typeof v === "object" && v.$media, `${label}: expected a $media value`);
	return String(v.$media.alt ?? "").trim();
}

function wrapPara(text) {
	const clean = String(text ?? "").trim();
	return clean ? `<p>${clean}</p>` : "";
}

function li(text) {
	return `<li>${text}</li>`;
}

const seed = JSON.parse(readFileSync(SEED, "utf8"));
const home = seed?.content?.copy_home?.[0];
assert(home, "seed copy_home entry not found");
const d = home.data ?? {};

// ---- home hero ----
const heroEyebrow = ptText(d.hero_eyebrow, "hero_eyebrow");
const heroTitle = ptText(d.hero_title, "hero_title");
const heroCtaLabel = String(d.hero_cta_label ?? "").trim();
const heroCtaHref = String(d.hero_cta_href ?? "").trim();
const heroImg = mediaUrl(d.hero_image, "hero_image");
const heroAlt = mediaAlt(d.hero_image, "hero_image");

// ---- intro ----
const introP1 = ptText(d.intro_p1, "intro_p1");
const introP2 = ptText(d.intro_p2, "intro_p2");
const introH2 = ptText(d.intro_h2, "intro_h2");
const introBullets = listText(d.intro_bullets, "intro_bullets");
const introCtaLabel = String(d.intro_cta_label ?? "").trim();
const introCtaHref = String(d.intro_cta_href ?? "").trim();

// ---- about ----
const aboutH2 = ptText(d.about_h2, "about_h2");
const aboutP1 = ptText(d.about_p1, "about_p1");
const aboutP2 = ptText(d.about_p2, "about_p2");
const aboutP3 = ptText(d.about_p3, "about_p3");
const aboutCtaLabel = String(d.about_cta_label ?? "").trim();
const aboutCtaHref = String(d.about_cta_href ?? "").trim();
const aboutImg = mediaUrl(d.about_image, "about_image");
const aboutAlt = mediaAlt(d.about_image, "about_image");

// ---- services ----
const servicesHeading = ptText(d.services_heading, "services_heading");
const cardTitles = [1, 2, 3].map((i) => ptText(d[`card_${i}_heading`], `card_${i}_heading`));
const cardBodies = [1, 2, 3].map((i) => ptText(d[`card_${i}_body`], `card_${i}_body`));
const cardImages = [1, 2, 3].map((i) => mediaUrl(d[`card_${i}_image`], `card_${i}_image`));
const cardAlts = [1, 2, 3].map((i) => mediaAlt(d[`card_${i}_image`], `card_${i}_image`));
const cardCtaLabels = [1, 2, 3].map((i) => String(d[`card_${i}_cta_label`] ?? "").trim());
const cardCtaHrefs = [1, 2, 3].map((i) => String(d[`card_${i}_cta_href`] ?? "").trim());

// ---- paradigm ----
const paradigmH2 = ptText(d.paradigm_h2, "paradigm_h2");
const paradigmP1 = ptText(d.paradigm_p1, "paradigm_p1");
const paradigmP2 = ptText(d.paradigm_p2, "paradigm_p2");
const paradigmP3 = ptText(d.paradigm_p3, "paradigm_p3");
const paradigmImg = mediaUrl(d.paradigm_image, "paradigm_image");
const paradigmAlt = mediaAlt(d.paradigm_image, "paradigm_image");

// ---- faqs ----
const faqH2 = ptText(d.faq_h2, "faq_h2");
const faqQuestion = ptText(d.faq_h3, "faq_h3");
const faqBody = ptText(d.faq_p, "faq_p");
const faqCtaLabel = String(d.faq_cta_label ?? "").trim();
const faqCtaHref = String(d.faq_cta_href ?? "").trim();

// ---- practices ----
const practicesH2 = ptText(d.practices_h2, "practices_h2");
const practicesLead = ptText(d.practices_p, "practices_p");
const practicesListH3 = ptText(d.practices_list_h3, "practices_list_h3");
const practicesBullets = listText(d.practices_bullets, "practices_bullets");
const practicesNotH3 = ptText(d.practices_not_h3, "practices_not_h3");
const practicesNotBullets = listText(d.practices_not_bullets, "practices_not_bullets");
const practicesCtaLabel = String(d.practices_cta_label ?? "").trim();
const practicesCtaHref = String(d.practices_cta_href ?? "").trim();
const practicesImg = mediaUrl(d.practices_image, "practices_image");
const practicesAlt = mediaAlt(d.practices_image, "practices_image");

const body = (...parts) => parts.filter(Boolean).join("");

const puckData = {
	root: {},
	content: normalizePuckContent("home", [
		{
			id: "home-hero",
			type: "HomeHero",
			props: {
				eyebrow: heroEyebrow,
				heading: heroTitle,
				lede: "",
				ctaLabel: heroCtaLabel,
				ctaHref: heroCtaHref,
				mediaSrc: heroImg,
				mediaAlt: heroAlt,
				textScale: "default",
				spacing: "default",
				width: "default",
			},
		},
		{
			id: "home-provide",
			type: "PlateSection",
			props: {
				heading: introH2,
				anchorId: "",
				body: body(
					wrapPara(introP1),
					wrapPara(introP2),
					`<ul>${introBullets.map(li).join("")}</ul>`,
				),
				surface: "default",
				align: "center",
				textScale: "default",
				spacing: "default",
				width: "narrow",
				linkLabel: introCtaLabel,
				linkHref: introCtaHref,
			},
		},
		{
			id: "home-about",
			type: "SplitSection",
			props: {
				heading: aboutH2,
				body: body(wrapPara(aboutP1), wrapPara(aboutP2), wrapPara(aboutP3)),
				mediaSrc: aboutImg,
				mediaAlt: aboutAlt,
				mediaSide: "left",
				surface: "navy",
				textScale: "default",
				spacing: "default",
				width: "default",
				linkLabel: aboutCtaLabel,
				linkHref: aboutCtaHref,
			},
		},
		{
			id: "home-services",
			type: "CardsSection",
			props: {
				heading: servicesHeading,
				columns: "3",
				cardSurface: "default",
				textScale: "default",
				spacing: "default",
				width: "default",
				cards: [0, 1, 2].map((i) => ({
					title: cardTitles[i],
					body: cardBodies[i],
					imageSrc: cardImages[i],
					imageAlt: cardAlts[i],
					linkLabel: cardCtaLabels[i],
					linkHref: cardCtaHrefs[i],
				})),
			},
		},
		{
			id: "home-paradigm",
			type: "SplitSection",
			props: {
				heading: paradigmH2,
				body: body(wrapPara(paradigmP1), wrapPara(paradigmP2), wrapPara(paradigmP3)),
				mediaSrc: paradigmImg,
				mediaAlt: paradigmAlt,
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
			id: "home-faqs",
			type: "PlateSection",
			props: {
				heading: faqH2,
				anchorId: "",
				body: body(wrapPara(`<strong>${faqQuestion}</strong>`), wrapPara(faqBody)),
				surface: "default",
				align: "center",
				textScale: "default",
				spacing: "default",
				width: "narrow",
				linkLabel: faqCtaLabel,
				linkHref: faqCtaHref,
			},
		},
		{
			id: "home-practices",
			type: "SplitSection",
			props: {
				heading: practicesH2,
				body: body(
					wrapPara(practicesLead),
					wrapPara(`<strong>${practicesListH3}</strong>`),
					`<ul>${practicesBullets.map(li).join("")}</ul>`,
					wrapPara(`<strong>${practicesNotH3}</strong>`),
					`<ul>${practicesNotBullets.map(li).join("")}</ul>`,
				),
				mediaSrc: practicesImg,
				mediaAlt: practicesAlt,
				mediaSide: "left",
				surface: "navy",
				textScale: "default",
				spacing: "default",
				width: "default",
				linkLabel: practicesCtaLabel,
				linkHref: practicesCtaHref,
			},
		},
	]),
};

// Sanity checks (wcag): exactly one H1 (HomeHero), no freeform props, and every
// referenced component type is registered in src/puck/config.tsx.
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

// Rewrite seed.json's visual_pages content (replace any existing "home" entry).
const content = seed.content?.visual_pages ?? [];
const filtered = content.filter((e) => e.slug !== "home");
const homeEntry = {
	id: "visual_home_main",
	slug: "home",
	status: "published",
	data: {
		title: "Held in Humanity",
		description: "Neuro-affirming support and co-advocacy by and for autistic and disabled people.",
		puck_data: puckData,
	},
};
seed.content.visual_pages = [homeEntry, ...filtered];

if (dryRun) {
	console.log("dry-run: not writing");
	console.log(JSON.stringify(homeEntry, (k, v) => v, 2));
	process.exit(0);
}

writeFileSync(SEED, JSON.stringify(seed, (k, v) => v, "\t") + "\n");
console.log("seed.json: wrote visual_pages home entry (slug=home, status=published)");

if (postLocal) {
	const bypassRes = await fetch(`${LOCAL}/_emdash/api/setup/dev-bypass?token=1&content=0`, { method: "POST" });
	const bypass = await bypassRes.json();
	const token = bypass?.data?.token;
	assert(token, "could not mint local token — is the dev server running on :3000?");

	// Reuse an existing entry if the slug is already present.
	const listRes = await fetch(`${LOCAL}/_emdash/api/content/visual_pages?limit=50`, {
		headers: { Authorization: `Bearer ${token}` },
	});
	const listJson = await listRes.json();
	const existing = (listJson?.data?.items ?? []).find((e) => e.slug === "home");

	if (existing) {
		const put = await fetch(`${LOCAL}/_emdash/api/content/visual_pages/${existing.id}`, {
			method: "PUT",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			body: JSON.stringify({ data: { title: homeEntry.data.title, description: homeEntry.data.description, puck_data: puckData } }),
		});
		const putJson = await put.json();
		assert(put.ok, `local PUT failed — HTTP ${put.status} ${JSON.stringify(putJson)}`);
		console.log(`local D1: updated existing home entry (id=${existing.id})`);
		// A PUT creates a draft revision; always publish so the new content goes live.
		const pub = await fetch(`${LOCAL}/_emdash/api/content/visual_pages/${existing.id}/publish`, {
			method: "POST", headers: { Authorization: `Bearer ${token}` },
		});
		assert(pub.ok, `local publish failed — HTTP ${pub.status}`);
		console.log("local D1: published");
	} else {
		const res = await fetch(`${LOCAL}/_emdash/api/content/visual_pages`, {
			method: "POST",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			body: JSON.stringify({ slug: "home", status: "draft", data: { title: homeEntry.data.title, description: homeEntry.data.description, puck_data: puckData } }),
		});
		const json = await res.json();
		assert(res.ok, `local create failed — HTTP ${res.status} ${JSON.stringify(json)}`);
		const createdId = json?.data?.id ?? json?.data?.item?.id ?? json?.data?.entry?.id;
		assert(createdId, `local create returned no id: ${JSON.stringify(json)}`);
		const pub = await fetch(`${LOCAL}/_emdash/api/content/visual_pages/${createdId}/publish`, {
			method: "POST", headers: { Authorization: `Bearer ${token}` },
		});
		assert(pub.ok, `local publish failed — HTTP ${pub.status}`);
		console.log(`local D1: created + published home entry (id=${createdId})`);
	}
}
