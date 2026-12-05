import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runDocsChecks } from "../scripts/docs-check.mjs";

describe("in-admin docs tree", () => {
	test("all invariants hold (routes, registration, accessibility, anchors, retired refs)", async () => {
		const { ok, failures } = await runDocsChecks();
		assert.equal(ok, true, failures.join("\n"));
	});

	test("doc-map links are context-aware (file links for the filesystem, live links for the admin)", async () => {
		const html = await readFile(new URL("../docs/index.html", import.meta.url), "utf8");
		// Every row carries a file link keyed to its doc.
		const fileLinks = [...html.matchAll(/data-key="([a-z0-9-]+)" data-file="([a-z0-9.-]+)"/g)];
		assert.ok(fileLinks.length >= 9, "expected one file link per doc row");
		for (const [, key, file] of fileLinks) {
			assert.equal(file, key + ".html", "file link's data-file must match its data-key");
		}
		// The script reveals only the relevant link per context: file: vs served.
		assert.match(html, /location\.protocol === "file:"/);
		assert.match(html, /window\.parent\.postMessage/);
		// File links must not carry a static relative href (the srcDoc iframe can't resolve one).
		for (const match of html.matchAll(/<a [^>]*class="doc-link[^"]*"[^>]*>/g)) {
			assert.match(match[0], /href="#/, "doc-link anchors must carry a #-anchor href, not a relative file path");
		}
	});

	test("the deployed admin reads the ?page= deep link and switches docs in place", async () => {
		const admin = await readFile(new URL("../src/plugins/docs-admin.tsx", import.meta.url), "utf8");
		assert.match(admin, /URLSearchParams/);
		assert.match(admin, /docs:navigate/);
		assert.match(admin, /iframeRef/);
	});
});
