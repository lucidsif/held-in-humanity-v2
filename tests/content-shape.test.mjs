// Offline tests for the flat/nested content split (src/utils/content-shape.ts).
// Run with: pnpm run test:offline  (node --test tests/*.test.mjs)
// No server, no EmDash — plain node + node:sqlite.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { isFlatContent } from "../src/utils/content-shape.ts";

// ---------- pure logic ----------

test("flat standard-PT arrays are flat", () => {
	assert.equal(isFlatContent([{ _type: "block", style: "normal", children: ["hi"] }]), true);
	assert.equal(isFlatContent([]), true);
	assert.equal(isFlatContent(null), true);
	assert.equal(isFlatContent(undefined), true);
});

test("nested container blocks are not flat", () => {
	assert.equal(isFlatContent([{ _type: "band", variant: "teal", children: [] }]), false);
	assert.equal(isFlatContent([{ _type: "row", variant: "navy", media: { src: "/x.png" }, children: [] }]), false);
	assert.equal(isFlatContent([{ _type: "cols", variant: "navy", columns: [[]] }]), false);
	assert.equal(isFlatContent([{ _type: "figure", media: { src: "/x.png" }, align: "center" }]), false);
	assert.equal(isFlatContent([{ _type: "cta", items: [{ label: "x", href: "/y" }], align: "center" }]), false);
	assert.equal(isFlatContent([{ _type: "contact_form" }]), false);
});

test("a mixed array (standard block + custom block) is not flat", () => {
	assert.equal(
		isFlatContent([
			{ _type: "block", style: "normal", children: ["hi"] },
			{ _type: "band", variant: "teal", children: [] },
		]),
		false,
	);
});

// ---------- live data.db split ----------

// The visual-editor hybrid plan: the flat pages are the live-editable ones.
// If a page's content shape changes (new custom block, migration), this test
// fails loudly so the render path is re-examined.
const db = new DatabaseSync(new URL("../data.db", import.meta.url));
const rows = db.prepare("SELECT slug, content FROM ec_pages").all();
db.close();

test("data.db: expected flat pages are flat", () => {
	const flat = rows.filter((r) => isFlatContent(JSON.parse(r.content))).map((r) => r.slug);
	for (const slug of ["2392-2", "reiki", "training-and-consulting", "one-on-one-support"]) {
		assert.ok(flat.includes(slug), `expected ${slug} to be flat`);
	}
});

test("data.db: expected nested pages are not flat", () => {
	const nested = rows.filter((r) => !isFlatContent(JSON.parse(r.content))).map((r) => r.slug);
	for (const slug of ["homepage-2", "therapeutic-art", "privacy-policy"]) {
		assert.ok(nested.includes(slug), `expected ${slug} to be nested`);
	}
});
