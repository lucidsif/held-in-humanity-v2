// One-shot migration: read the home page (homepage-2) from the LOCAL dev server and write
// its text into the `copy_home` typed collection (slug "main"), both in the local D1
// (via the REST API) and in seed/seed.json (as the fallback demo entry).
//
// Local only — never writes production. Run with the dev server on :3000:
//   node scripts/migrate-home-copy.mjs [--dry-run]
//
// The mapping is positional and intentionally fail-loud: if the home page's block order
// or shape changes, this script refuses rather than silently mis-mapping the copy.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const LOCAL = (() => { const i = process.argv.indexOf("--local"); return (i !== -1 ? process.argv[i + 1] : null) ?? "http://localhost:3000"; })();

const dryRun = process.argv.includes("--dry-run");

// ---------- PT helpers ----------
const pt = (text) => [
	{
		_type: "block",
		_key: "k1",
		style: "normal",
		markDefs: [],
		children: [{ _type: "span", _key: "k1s1", text, marks: [] }],
	},
];

const plain = (block) => (block?.children ?? []).map((s) => s?.text ?? "").join("").trim();

function assert(cond, msg) {
	if (!cond) throw new Error(`migrate-home-copy: ${msg}`);
}

function textOf(block, label) {
	assert(block && block._type === "block", `expected a block for ${label}`);
	const text = plain(block);
	assert(text, `no text found for ${label}`);
	return text;
}

function ctaOf(block, label) {
	assert(block && block._type === "cta", `expected a cta for ${label}`);
	const item = block.items?.[0];
	assert(item && item.label && item.href, `cta ${label} has no label/href`);
	return { label: item.label, href: item.href };
}

function bulletsOf(blocks, label) {
	const out = [];
	for (const b of blocks) {
		if (b?._type !== "block" || !b.listItem) continue;
		out.push(plain(b));
	}
	assert(out.length > 0, `no bullets found for ${label}`);
	return out.map((item) => ({ item }));
}

// ---------- fetch ----------
const res = await fetch(`${LOCAL}/_emdash/api/setup/dev-bypass?token=1&content=0`, { method: "POST" });
const json = await res.json();
const token = json?.data?.token;
assert(token, "could not mint local token — is the dev server running on :3000?");

const listRes = await fetch(`${LOCAL}/_emdash/api/content/pages?limit=100`, {
	headers: { Authorization: `Bearer ${token}` },
});
const list = await listRes.json();
const home = (list?.data?.items ?? []).find((i) => i.slug === "homepage-2");
assert(home, "homepage-2 entry not found in the local pages collection");
const blocks = home.data?.content;
assert(Array.isArray(blocks) && blocks.length === 7, `expected 7 top-level blocks, got ${blocks?.length}`);

const [hero, intro, about, services, paradigm, faq, practices] = blocks;
assert(hero._type === "row" && hero.hero === true, "top[0] is not the hero row");
const heroChildren = hero.children ?? [];
assert(heroChildren[0]?._type === "block" && heroChildren[1]?._type === "block", "hero children shape changed");
const heroCta = ctaOf(heroChildren.find((c) => c?._type === "cta"), "hero cta");

assert(intro._type === "band", "top[1] is not the intro band");
const introChildren = intro.children ?? [];
const introBullets = introChildren.filter((c) => c?._type === "block" && c.listItem);
const introCta = ctaOf(introChildren.find((c) => c?._type === "cta"), "intro cta");

assert(about._type === "row", "top[2] is not the about row");
const aboutChildren = about.children ?? [];
const aboutCta = ctaOf(aboutChildren.find((c) => c?._type === "cta"), "about cta");

assert(services._type === "band", "top[3] is not the services band");
const servicesCards = (services.children ?? []).find((c) => c?._type === "cards");
assert(servicesCards && Array.isArray(servicesCards.columns) && servicesCards.columns.length === 3, "services cards shape changed");

assert(paradigm._type === "row", "top[4] is not the paradigm row");

assert(faq._type === "band", "top[5] is not the faq band");
const faqChildren = faq.children ?? [];
const faqCta = ctaOf(faqChildren.find((c) => c?._type === "cta"), "faq cta");

assert(practices._type === "row", "top[6] is not the practices row");
const practicesChildren = practices.children ?? [];
const practicesCta = ctaOf(practicesChildren.find((c) => c?._type === "cta"), "practices cta");

// The practice row's children: h2, p, h3, bullets*, h3, bullets*, cta
const practiceBlocks = practicesChildren.filter((c) => c?._type === "block");
const listH3Index = practiceBlocks.findIndex((c) => c.style === "h3");
assert(listH3Index > 0, "practices row: missing list h3");
const notH3Index = practiceBlocks.findIndex((c, i) => i > listH3Index && c.style === "h3");
assert(notH3Index > listH3Index, "practices row: missing not-list h3");
const practiceList = practiceBlocks.slice(listH3Index + 1, notH3Index).filter((c) => c.listItem);
assert(practiceList.length > 0, "practices row: no list bullets");
const notBlocks = practiceBlocks.slice(notH3Index + 1).filter((c) => c.listItem);
assert(notBlocks.length > 0, "practices row: no not-list bullets");

const out = {};

// hero
out.hero_eyebrow = textOf(heroChildren[0], "hero eyebrow");
out.hero_title = textOf(heroChildren[1], "hero title");
out.hero_cta_label = heroCta.label;
out.hero_cta_href = heroCta.href;

// intro
out.intro_p1 = pt(textOf(introChildren[0], "intro p1"));
out.intro_p2 = pt(textOf(introChildren[1], "intro p2"));
out.intro_h2 = textOf(introChildren.find((c) => c?._type === "block" && c.style === "h2"), "intro h2");
out.intro_bullets = bulletsOf(introChildren, "intro bullets");
out.intro_cta_label = introCta.label;
out.intro_cta_href = introCta.href;

// about
out.about_h2 = textOf(aboutChildren.find((c) => c?._type === "block" && c.style === "h2"), "about h2");
const aboutParagraphs = aboutChildren.filter((c) => c?._type === "block" && c.style !== "h2");
assert(aboutParagraphs.length === 3, `expected 3 about paragraphs, got ${aboutParagraphs.length}`);
out.about_p1 = pt(textOf(aboutParagraphs[0], "about p1"));
out.about_p2 = pt(textOf(aboutParagraphs[1], "about p2"));
out.about_p3 = pt(textOf(aboutParagraphs[2], "about p3"));
out.about_cta_label = aboutCta.label;
out.about_cta_href = aboutCta.href;

// services
out.services_heading = (servicesCards.heading ?? "").trim();
assert(out.services_heading, "services heading missing");
for (let i = 0; i < 3; i++) {
	const col = servicesCards.columns[i];
	assert(col?.heading, `card ${i + 1} heading missing`);
	assert(col?.body, `card ${i + 1} body missing`);
	assert(col?.cta?.label && col?.cta?.href, `card ${i + 1} cta missing`);
	out[`card_${i + 1}_heading`] = col.heading.trim();
	out[`card_${i + 1}_body`] = pt(col.body.trim());
	out[`card_${i + 1}_cta_label`] = col.cta.label.trim();
	out[`card_${i + 1}_cta_href`] = col.cta.href.trim();
}

// paradigm
out.paradigm_h2 = textOf(paradigm.children.find((c) => c?._type === "block" && c.style === "h2"), "paradigm h2");
const paradigmParas = paradigm.children.filter((c) => c?._type === "block" && c.style === "normal");
assert(paradigmParas.length === 3, `expected 3 paradigm paragraphs, got ${paradigmParas.length}`);
out.paradigm_p1 = pt(textOf(paradigmParas[0], "paradigm p1"));
out.paradigm_p2 = pt(textOf(paradigmParas[1], "paradigm p2"));
out.paradigm_p3 = pt(textOf(paradigmParas[2], "paradigm p3"));

// faq
out.faq_h2 = textOf(faqChildren.find((c) => c?._type === "block" && c.style === "h2"), "faq h2");
out.faq_h3 = textOf(faqChildren.find((c) => c?._type === "block" && c.style === "h3"), "faq h3");
out.faq_p = pt(textOf(faqChildren.find((c) => c?._type === "block" && c.style === "normal"), "faq p"));
out.faq_cta_label = faqCta.label;
out.faq_cta_href = faqCta.href;

// practices
out.practices_h2 = textOf(practicesChildren.find((c) => c?._type === "block" && c.style === "h2"), "practices h2");
out.practices_p = pt(textOf(practiceBlocks[1], "practices p"));
out.practices_list_h3 = textOf(practiceBlocks[listH3Index], "practices list h3");
out.practices_bullets = practiceList.map((c) => ({ item: plain(c) }));
out.practices_not_h3 = textOf(practiceBlocks[notH3Index], "practices not h3");
out.practices_not_bullets = notBlocks.map((c) => ({ item: plain(c) }));
out.practices_cta_label = practicesCta.label;
out.practices_cta_href = practicesCta.href;

console.log(`Mapped ${Object.keys(out).length} fields for copy_home`);
for (const k of Object.keys(out)) {
	const v = out[k];
	const kind = Array.isArray(v) ? (v[0]?._type === "block" ? "PT" : "repeater") : typeof v;
	const len = kind === "PT" ? richTextTrim(v).length : Array.isArray(v) ? v.length : String(v).length;
	console.log(`  ${k}: ${kind} (${len})`);
}

function richTextTrim(v) {
	return (v ?? [])
		.map((b) => (b.children ?? []).map((s) => s?.text ?? "").join(""))
		.join(" ")
		.trim();
}

// ---------- write seed demo entry ----------
// Surgical insert: only the copy_home block changes; the rest of the file stays untouched.
// Removes any stale copy_home block first (idempotent re-runs).
const seedPath = resolve(ROOT, "seed/seed.json");

function findBlockEnd(s, start) {
	// s[start] is '['; find its matching ']' (string-aware)
	let depth = 0;
	let inStr = false;
	let esc = false;
	for (let i = start; i < s.length; i++) {
		const ch = s[i];
		if (inStr) {
			if (esc) esc = false;
			else if (ch === "\\") esc = true;
			else if (ch === '"') inStr = false;
			continue;
		}
		if (ch === '"') inStr = true;
		else if (ch === "[") depth++;
		else if (ch === "]") {
			depth--;
			if (depth === 0) return i;
		}
	}
	return -1;
}

if (!dryRun) {
	let seed = readFileSync(seedPath, "utf8");
	// Remove any existing copy_home block
	const blockStart = seed.indexOf('\t\t"copy_home": [');
	if (blockStart !== -1) {
		const arrayStart = seed.indexOf("[", blockStart);
		const arrayEnd = findBlockEnd(seed, arrayStart);
		assert(arrayEnd !== -1, "seed/seed.json: could not match copy_home array");
		// also swallow a trailing comma + newline
		let cut = arrayEnd + 1;
		if (seed[cut] === ",") cut++;
		if (seed[cut] === "\n") cut++;
		seed = seed.slice(0, blockStart) + seed.slice(cut);
	}
	const contentStart = seed.indexOf('\t"content": {\n');
	assert(contentStart !== -1, "seed/seed.json: could not find content section");
	const insertAt = contentStart + '\t"content": {\n'.length;
	const entryJson = JSON.stringify({ id: "copy_home_main", slug: "main", status: "published", data: out }, null, "\t")
		.split("\n")
		.map((l) => "\t" + l)
		.join("\n");
	const block = '\t\t"copy_home": [\n' + entryJson + "\n\t\t],\n";
	seed = seed.slice(0, insertAt) + block + seed.slice(insertAt);
	writeFileSync(seedPath, seed);
	console.log("seed/seed.json: wrote demo entry copy_home.main");
} else {
	console.log("seed/seed.json: dry-run, not written");
}

// ---------- write local D1 (via API) ----------
if (!dryRun) {
	const existingRes = await fetch(`${LOCAL}/_emdash/api/content/copy_home/main`, {
		headers: { Authorization: `Bearer ${token}` },
	});
	let id = null;
	if (existingRes.ok) {
		const existing = await existingRes.json();
		id = existing?.data?.item?.id ?? existing?.data?.id ?? null;
		console.log(`local copy_home: updating existing entry ${id ?? "(id missing?)"}`);
		if (id) {
			await fetch(`${LOCAL}/_emdash/api/content/copy_home/${id}`, {
				method: "PUT",
				headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
				body: JSON.stringify({ data: out }),
			});
		}
	} else {
		console.log("local copy_home: creating entry 'main'");
		const created = await fetch(`${LOCAL}/_emdash/api/content/copy_home`, {
			method: "POST",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			body: JSON.stringify({ slug: "main", data: out }),
		});
		const createdJson = await created.json();
		if (!created.ok) throw new Error(`create copy_home failed: HTTP ${created.status} ${JSON.stringify(createdJson)}`);
		id = createdJson?.data?.item?.id ?? createdJson?.data?.id ?? null;
	}
	// publish (idempotent)
	if (id) {
		const pub = await fetch(`${LOCAL}/_emdash/api/content/copy_home/${id}/publish`, {
			method: "POST",
			headers: { Authorization: `Bearer ${token}` },
		});
		if (!pub.ok) throw new Error(`publish failed: HTTP ${pub.status} ${await pub.text()}`);
		console.log("local copy_home: published");
	}
} else {
	console.log("local copy_home: dry-run, not written");
}
