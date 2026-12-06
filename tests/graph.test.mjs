import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Guard: the committed knowledge graph must match a fresh deterministic build
// of the working tree. The pre-commit hook (.githooks/pre-commit, auto-enabled
// by `pnpm install` via core.hooksPath) rebuilds it automatically at commit
// time; this test catches drift from any other path. Skips itself on a dirty
// tree (see build-graph.mjs --check).
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("knowledge graph is fresh (pnpm graph:build)", () => {
	const out = execFileSync("node", ["scripts/repo-map/build-graph.mjs", "--check"], {
		cwd: root,
		encoding: "utf8",
	});
	assert.match(out, /graph-check: (PASS|skipped)/);
});