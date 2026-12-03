import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { sanitizePuckHtml } from "../src/lib/puck-sanitize.ts";
import { runPuckChecks } from "../scripts/puck/check.mjs";

describe("src/lib/puck-sanitize.ts", () => {
	test("keeps safe rich formatting and adds role=list on ul", () => {
		const html = sanitizePuckHtml(
			'<p>Hello <strong>world</strong>, <em>friend</em>, <s>old</s>, <code>code</code>.</p><ul><li>One</li></ul>',
		);
		assert.equal(html, '<p>Hello <strong>world</strong>, <em>friend</em>, <s>old</s>, <code>code</code>.</p><ul role="list"><li>One</li></ul>');
	});

	test("strips scripts, event handlers, inline styles, and unsafe javascript: links", () => {
		const html = sanitizePuckHtml(
			'<p style="color:red" onclick="alert(1)">Hi <a href="javascript:alert(1)">bad</a> <a href="https://heldinhumanity.com">good</a><script>evil()</script></p>',
		);
		assert.equal(html, '<p>Hi <span>bad</span> <a href="https://heldinhumanity.com">good</a></p>');
	});

	test("wraps plain text paragraphs separated by blank lines", () => {
		const html = sanitizePuckHtml("first para & more\n\nsecond <para>");
		assert.equal(html, "<p>first para &amp; more</p><p>second &lt;para&gt;</p>");
	});
});

describe("scripts/puck/check.mjs", () => {
	test("passes all WCAG, 0 KB SSR, and seed invariants on this repository", () => {
		const { errors, registeredComponents } = runPuckChecks();
		assert.deepEqual(errors, []);
		assert.ok(registeredComponents.includes("HeroBand"));
		assert.ok(registeredComponents.includes("PlateSection"));
		assert.ok(registeredComponents.includes("CardsSection"));
	});
});

describe("src/styles/puck.css", () => {
	test("type-scale rules cascade after the component rules", async () => {
		const { readFileSync } = await import("node:fs");
		const css = readFileSync(new URL("../src/styles/puck.css", import.meta.url), "utf8");
		const selectors = [".puck-home-hero h1", ".puck-hero h1", ".puck-hero .puck-lede", ".puck-home-hero .puck-lede", ".puck-band h2", ".puck-quote blockquote"];
		const lastComponentRule = Math.max(...selectors.map((sel) => css.lastIndexOf(sel)));
		const firstScaleRule = css.indexOf(".puck-scale--compact");
		assert.ok(lastComponentRule > 0, "component rules missing from puck.css — update this test selectors");
		assert.ok(firstScaleRule > lastComponentRule, ".puck-scale--* rules must come after the component rules, or the scale silently loses the cascade (the bug reported for compact/large text scale)");
	});
});

describe("empty-heading quote sections", () => {
	test("config and SSR renderer both guard the quote h2 on a non-empty heading", async () => {
		const { readFileSync } = await import("node:fs");
		const config = readFileSync(new URL("../src/puck/config.tsx", import.meta.url), "utf8");
		const renderer = readFileSync(new URL("../src/components/PuckRenderer.astro", import.meta.url), "utf8");
		assert.match(config, /const hasHeading = typeof heading === "string" && heading\.trim\(\) !== "";/);
		assert.match(config, /aria-labelledby=\{hasHeading \? `\$\{id\}-h` : undefined\}/);
		assert.match(config, /\{hasHeading && <h2 id=\{`\$\{id\}-h`\}>\{heading\}<\/h2>\}/);
		assert.match(renderer, /const hasHeading = heading !== "";/);
		assert.match(renderer, /aria-labelledby=\{hasHeading \? id : undefined\}/);
		assert.match(renderer, /\{hasHeading && <h2 id=\{id\}>\{heading\}<\/h2>\}/);
	});
});
