import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runDocsChecks } from "../scripts/docs-check.mjs";

describe("in-admin docs tree", () => {
	test("all invariants hold (routes, registration, accessibility, anchors, retired refs)", async () => {
		const { ok, failures } = await runDocsChecks();
		assert.equal(ok, true, failures.join("\n"));
	});

	test("doc-map links are real relative hrefs with a postMessage fallback for the admin iframe", async () => {
		const html = await readFile(new URL("../docs/index.html", import.meta.url), "utf8");
		// Every row is a real relative href keyed to its doc — works natively from the
		// filesystem and any static server with no JavaScript.
		const docLinks = [...html.matchAll(/<a class="doc-link" data-key="([a-z0-9-]+)" href="([a-z0-9.-]+\.html)"/g)];
		assert.ok(docLinks.length >= 9, "expected one doc-link per doc row");
		for (const [, key, file] of docLinks) {
			assert.equal(file, key + ".html", "doc-link href must match its data-key");
		}
		// Inside the sandboxed admin iframe a relative href cannot resolve; the click
		// handler posts docs:navigate to the parent, which switches the doc in place.
		assert.match(html, /window\.parent\.postMessage/);
		assert.match(html, /docs:navigate/);
	});

	test("the deployed admin reads the ?page= deep link and switches docs in place", async () => {
		const admin = await readFile(new URL("../src/plugins/docs-admin.tsx", import.meta.url), "utf8");
		assert.match(admin, /URLSearchParams/);
		assert.match(admin, /docs:navigate/);
		assert.match(admin, /iframeRef/);
	});
});
