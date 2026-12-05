import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { runDocsChecks } from "../scripts/docs-check.mjs";

describe("in-admin docs tree", () => {
	test("all invariants hold (routes, registration, accessibility, anchors, retired refs)", async () => {
		const { ok, failures } = await runDocsChecks();
		assert.equal(ok, true, failures.join("\n"));
	});
});
