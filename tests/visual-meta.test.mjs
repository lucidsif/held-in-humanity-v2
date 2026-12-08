// Unit tests for the converged visual-page metadata helper (src/lib/visual-meta.ts).
// Pure — no emdash import — so it runs under node --test directly.
import { test } from "node:test";
import assert from "node:assert/strict";
import { visualPageMeta } from "../src/lib/visual-meta.ts";

const FALLBACK = { slug: "home", fallbackTitle: "Contact", fallbackDescription: "Site tagline" };

function entry(overrides = {}, edit) {
	return {
		id: "entry-1",
		data: { id: "uid-1", title: undefined, description: undefined, ...overrides },
		edit,
	};
}

test("falls back to caller title/description when the entry is null", () => {
	const meta = visualPageMeta({ entry: null, hasContent: false }, FALLBACK);
	assert.equal(meta.title, "Contact");
	assert.equal(meta.description, "Site tagline");
	assert.equal(meta.slug, "home");
	assert.equal(meta.editing, false);
});

test("entry title/description win when present", () => {
	const meta = visualPageMeta({ entry: entry({ title: "About", description: "About us" }), hasContent: true }, FALLBACK);
	assert.equal(meta.title, "About");
	assert.equal(meta.description, "About us");
});

test("empty-string title/description fall back (falsy check, not presence check)", () => {
	const meta = visualPageMeta({ entry: entry({ title: "", description: "" }), hasContent: true }, FALLBACK);
	assert.equal(meta.title, "Contact");
	assert.equal(meta.description, "Site tagline");
});

test("missing title/description on entry fall back", () => {
	const meta = visualPageMeta({ entry: entry(), hasContent: true }, FALLBACK);
	assert.equal(meta.title, "Contact");
	assert.equal(meta.description, "Site tagline");
});

test("editing requires hasContent — an edit-mode entry without Puck content is never editing", () => {
	const meta = visualPageMeta({ entry: entry({ title: "Bio" }, { field: "title" }), hasContent: false }, FALLBACK);
	assert.equal(meta.editing, false);
});

test("editing is true when hasContent and the edit proxy is non-empty", () => {
	const meta = visualPageMeta({ entry: entry({ title: "Bio" }, { title: "new", description: "x" }), hasContent: true }, FALLBACK);
	assert.equal(meta.editing, true);
});

test("editing is false when the edit proxy exists but is empty (the never-use-!!entry.edit trap)", () => {
	const meta = visualPageMeta({ entry: entry({ title: "Bio" }, {}), hasContent: true }, FALLBACK);
	assert.equal(meta.editing, false);
});

test("slug echoes the caller fallback (the canonical URL), never the entry slug", () => {
	const meta = visualPageMeta({ entry: entry({ title: "X" }), hasContent: true }, { ...FALLBACK, slug: "canonical-slug" });
	assert.equal(meta.slug, "canonical-slug");
});
