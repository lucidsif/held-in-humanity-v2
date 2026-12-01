// Offline tests for normalizeContent (src/utils/content-normalize.ts).
// Run with: pnpm run test:offline
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeContent } from "../src/utils/content-normalize.ts";

const EMDASH_EDIT = Symbol.for("__emdash");

test("normalizeContent preserves symbol-keyed edit metadata across the clone", () => {
	// EmDash attaches EMDASH_EDIT (symbol key) to the Portable Text array so
	// <PortableText> can mount the in-place editor. structuredClone drops it,
	// so normalizeContent must carry it across explicitly.
	const value = [{ _type: "block", style: "normal", children: [{ _type: "span", text: "hi" }] }];
	const meta = { collection: "pages", id: "abc", field: "content" };
	Object.defineProperty(value, EMDASH_EDIT, {
		value: meta,
		configurable: true,
		enumerable: false,
	});

	const out = normalizeContent(value);
	const desc = Object.getOwnPropertyDescriptor(out, EMDASH_EDIT);
	assert.ok(desc, "edit metadata must survive normalizeContent");
	assert.deepEqual(desc.value, meta);
});

test("normalizeContent still promotes the first heading to a single h1", () => {
	const out = normalizeContent([
		{ _type: "block", style: "h2", children: [{ _type: "span", text: "Title" }] },
		{ _type: "block", style: "h1", children: [{ _type: "span", text: "Sub" }] },
	]);
	const styles = out.map((b) => b.style);
	assert.deepEqual(styles, ["h1", "h2"]);
});

test("normalizeContent returns plain (metadata-less) arrays unchanged in shape", () => {
	const out = normalizeContent([{ _type: "block", style: "normal", children: [{ _type: "span", text: "x" }] }]);
	assert.equal(Object.getOwnPropertyDescriptor(out, EMDASH_EDIT), undefined);
	assert.equal(out[0].style, "normal");
});
