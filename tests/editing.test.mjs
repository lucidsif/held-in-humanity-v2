// Offline tests for the edit-mode/cache guards (src/utils/editing.ts).
// Run with: pnpm run test:offline
import { test } from "node:test";
import assert from "node:assert/strict";
import { isEntryEditing, setCacheHint } from "../src/utils/editing.ts";

test("isEntryEditing is false for a visitor (empty noop proxy)", () => {
	// EmDash hands every entry a Symbol-keyed noop proxy for visitors —
	// it is truthy but empty, so it must NOT count as editing.
	assert.equal(isEntryEditing({ edit: {} }), false);
	assert.equal(isEntryEditing({ edit: { title: {} } }), true);
	assert.equal(isEntryEditing({}), false);
	assert.equal(isEntryEditing(null), false);
	assert.equal(isEntryEditing(undefined), false);
});

function fakeAstro(overrides = {}) {
	let setHint = null;
	return {
		cache: { enabled: true, set: (hint) => { setHint = hint; } },
		request: { method: "GET" },
		...overrides,
		getSetHint: () => setHint,
	};
}

test("setCacheHint sets the hint for a plain GET", () => {
	const astro = fakeAstro();
	setCacheHint(astro, "hint-1", false);
	assert.equal(astro.getSetHint(), "hint-1");
});

test("setCacheHint skips in edit mode", () => {
	const astro = fakeAstro();
	setCacheHint(astro, "hint-1", true);
	assert.equal(astro.getSetHint(), null);
});

test("setCacheHint skips on POST", () => {
	const astro = fakeAstro({ request: { method: "POST" } });
	setCacheHint(astro, "hint-1", false);
	assert.equal(astro.getSetHint(), null);
});

test("setCacheHint skips when the cache is disabled", () => {
	const astro = fakeAstro();
	astro.cache.enabled = false;
	setCacheHint(astro, "hint-1", false);
	assert.equal(astro.getSetHint(), null);
});
