// Shared mechanics for generating a Puck visual page from live content:
//   - upsert a visual_pages entry in seed/seed.json (fresh-install story)
//   - optionally upsert/publish it in the local D1 via the dev server API
// Page-specific generators (home, about-and-approach, ...) import this and
// supply the puck_data + title/description. Fails loudly on any API error.
import { readFileSync, writeFileSync } from "node:fs";

export const LOCAL_ORIGIN = process.env.VISUAL_PAGE_LOCAL || "http://127.0.0.1:3000";

export function readSeed() {
	const seedPath = new URL("../seed/seed.json", import.meta.url);
	return { seed: JSON.parse(readFileSync(seedPath, "utf8")), seedPath };
}

export function writeSeed(seed, seedPath) {
	// The seed file is hand-maintained with tab indentation — keep that style.
	writeFileSync(seedPath, JSON.stringify(seed, (k, v) => v, "\t") + "\n");
}

/** Replace any existing visual_pages entry with the same slug, keeping it first. */
export function upsertSeedVisualPage(seed, entry) {
	const content = seed.content?.visual_pages ?? [];
	const filtered = content.filter((e) => e.slug !== entry.slug);
	seed.content.visual_pages = [entry, ...filtered];
	return entry;
}

/** Mint a dev-bypass token against the running local dev server. */
export async function mintToken(local = LOCAL_ORIGIN) {
	const bypassRes = await fetch(`${local}/_emdash/api/setup/dev-bypass?token=1&content=0`, { method: "POST" });
	const bypass = await bypassRes.json();
	if (!bypass?.data?.token) {
		throw new Error(`could not mint local token — is the dev server running at ${local}? (${JSON.stringify(bypass).slice(0, 300)})`);
	}
	return bypass.data.token;
}

/** Create or update + publish the visual_pages entry in the local D1. */
export async function pushVisualPageLocal(entry, { local = LOCAL_ORIGIN, failOnExistingMissingPublish = true } = {}) {
	const token = await mintToken(local);
	const listRes = await fetch(`${local}/_emdash/api/content/visual_pages?limit=50`, {
		headers: { Authorization: `Bearer ${token}` },
	});
	const listJson = await listRes.json();
	const existing = (listJson?.data?.items ?? []).find((e) => e.slug === entry.slug);

	if (existing) {
		const put = await fetch(`${local}/_emdash/api/content/visual_pages/${existing.id}`, {
			method: "PUT",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			body: JSON.stringify({ data: { title: entry.data.title, description: entry.data.description, puck_data: entry.data.puck_data } }),
		});
		const putJson = await put.json();
		if (!put.ok) throw new Error(`local PUT failed — HTTP ${put.status} ${JSON.stringify(putJson).slice(0, 400)}`);
		console.log(`local D1: updated existing ${entry.slug} entry (id=${existing.id})`);
		// A PUT creates a draft revision; the published entry must be re-published
		// for the new content to become live (the list/live entry never changes
		// until publish). Always publish, not only for unpublished entries.
		const pub = await fetch(`${local}/_emdash/api/content/visual_pages/${existing.id}/publish`, {
			method: "POST", headers: { Authorization: `Bearer ${token}` },
		});
		if (!pub.ok) throw new Error(`local publish failed — HTTP ${pub.status}`);
		console.log("local D1: published");
		return { id: existing.id, created: false };
	}

	const res = await fetch(`${local}/_emdash/api/content/visual_pages`, {
		method: "POST",
		headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
		body: JSON.stringify({ slug: entry.slug, status: "draft", data: { title: entry.data.title, description: entry.data.description, puck_data: entry.data.puck_data } }),
	});
	const json = await res.json();
	if (!res.ok) throw new Error(`local create failed — HTTP ${res.status} ${JSON.stringify(json).slice(0, 400)}`);
	const createdId = json?.data?.id ?? json?.data?.item?.id ?? json?.data?.entry?.id;
	if (!createdId) throw new Error(`local create returned no id: ${JSON.stringify(json).slice(0, 400)}`);
	const pub = await fetch(`${local}/_emdash/api/content/visual_pages/${createdId}/publish`, {
		method: "POST", headers: { Authorization: `Bearer ${token}` },
	});
	if (!pub.ok) throw new Error(`local publish failed — HTTP ${pub.status}`);
	console.log(`local D1: created + published ${entry.slug} entry (id=${createdId})`);
	return { id: createdId, created: true };
}

/** Fetch the live local D1 entry for a pages entry (read-only). */
export async function fetchLocalEntry(collection, slug, { local = LOCAL_ORIGIN } = {}) {
	const token = await mintToken(local);
	const res = await fetch(`${local}/_emdash/api/content/${collection}?limit=50`, {
		headers: { Authorization: `Bearer ${token}` },
	});
	const json = await res.json();
	const item = (json?.data?.items ?? []).find((e) => e.slug === slug);
	if (!item) throw new Error(`local D1 has no ${collection} entry with slug "${slug}"`);
	return item;
}
