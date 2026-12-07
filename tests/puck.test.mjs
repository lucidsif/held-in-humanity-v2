import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { sanitizePuckHtml } from "../src/lib/puck-sanitize.ts";
import { runPuckChecks } from "../scripts/puck/check.mjs";

describe("src/lib/puck-sanitize.ts", () => {
	test("keeps safe rich formatting and emits <ul>", () => {
		const html = sanitizePuckHtml(
			'<p>Hello <strong>world</strong>, <em>friend</em>, <s>old</s>, <code>code</code>.</p><ul><li>One</li></ul>',
		);
		assert.equal(html, '<p>Hello <strong>world</strong>, <em>friend</em>, <s>old</s>, <code>code</code>.</p><ul><li>One</li></ul>');
	});

	test("strips scripts, event handlers, inline styles, and unsafe javascript: links", () => {
		const html = sanitizePuckHtml(
			'<p style="color:red" onclick="alert(1)">Hi <a href="javascript:alert(1)">bad</a> <a href="https://heldinhumanity.com">good</a><script>evil()</script></p>',
		);
		assert.equal(html, '<p>Hi <span>bad</span> <a href="https://heldinhumanity.com">good</a></p>');
	});

	test("strips a redundant literal bullet glyph that would double against the native <li> marker", () => {
		// Source content opens each item with "•"; the native ::marker would render a second bullet.
		const html = sanitizePuckHtml("<ul><li>\u2022<strong>Account</strong> data</li><li>\u2022 Rights</li></ul>");
		assert.equal(html, "<ul><li><strong>Account</strong> data</li><li>Rights</li></ul>");
	});

	test("keeps leading dashes and asterisks that are real text, not bullets", () => {
		assert.equal(sanitizePuckHtml("<ul><li>-30% off</li><li>*free</li></ul>"), "<ul><li>-30% off</li><li>*free</li></ul>");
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

describe("text-color tokens (heading/body)", () => {
	const hero = () => ({ id: "hero-1", type: "HomeHero", props: { id: "hero-1", heading: "Hi", lede: "<p>x</p>", ctaLabel: "Go", ctaHref: "/contact" } });

	test("validatePuckDoc rejects a color/surface pairing that is not audited", async () => {
		const { validatePuckDoc } = await import("../scripts/lib-puck-build.mjs");
		const slug = "test-color-pair";
		const card = { title: "t", body: "<p>b</p>", imageSrc: "", imageAlt: "", linkLabel: "", linkHref: "" };
		const bad = { id: "card-1", type: "CardsSection", props: { id: "card-1", heading: "Cards", cards: [card], headingColor: "mint", bodyColor: "green" } };
		assert.throws(() => validatePuckDoc({ slug, content: [hero(), bad] }), /headingColor/);
		const good = { id: "card-1", type: "CardsSection", props: { id: "card-1", heading: "Cards", cards: [card], headingColor: "teal", bodyColor: "green" } };
		assert.doesNotThrow(() => validatePuckDoc({ slug, content: [hero(), good] }));
	});

	test("validatePuckDoc rejects mint heading color on a cream surface", async () => {
		const { validatePuckDoc } = await import("../scripts/lib-puck-build.mjs");
		const slug = "test-mint-light";
		const bad = { id: "quote-1", type: "QuoteSection", props: { id: "quote-1", heading: "Q", quote: "<p>body</p>", surface: "default", headingColor: "mint", bodyColor: "teal" } };
		assert.throws(() => validatePuckDoc({ slug, content: [hero(), bad] }), /headingColor/);
	});

	test("validatePuckDoc rejects green body color on the teal band (4.18:1 body)", async () => {
		const { validatePuckDoc } = await import("../scripts/lib-puck-build.mjs");
		const slug = "test-teal-band";
		const bad = { id: "plate-1", type: "PlateSection", props: { id: "plate-1", heading: "P", body: "<p>body</p>", anchorId: "", surface: "teal", headingColor: "teal", bodyColor: "green" } };
		assert.throws(() => validatePuckDoc({ slug, content: [hero(), bad] }), /bodyColor/);
	});

	test("public renderer wires the same allowlist into all ten components", async () => {
		const { readFileSync } = await import("node:fs");
		const renderer = readFileSync(new URL("../src/components/PuckRenderer.astro", import.meta.url), "utf8");
		assert.match(renderer, /const headingColorClass = /);
		assert.match(renderer, /const bodyColorClass = /);
		assert.ok(renderer.split("headingColorClass(").length - 1 >= 10, "headingColorClass must be applied per component branch");
		assert.ok(renderer.split("bodyColorClass(").length - 1 >= 9, "bodyColorClass must be applied per component branch");
		assert.match(renderer, /item\.type === "ColsSection"/);
		assert.match(renderer, /item\.type === "FaqSection"/);
	});

	test("puck.css color presets cascade after the surface rules and before the type-scale modifiers", async () => {
		const { readFileSync } = await import("node:fs");
		const css = readFileSync(new URL("../src/styles/puck.css", import.meta.url), "utf8");
		const firstPreset = css.indexOf(".puck-heading--teal h1");
		const cardsSurfaceRule = css.indexOf(".puck-band--navy .puck-rich a:hover");
		const colsSurfaceRule = css.indexOf(".puck-cols-item h2");
		const firstScale = css.indexOf(".puck-scale--compact");
		assert.ok(firstPreset > 0 && cardsSurfaceRule > 0 && colsSurfaceRule > 0, "expected preset and surface rules");
		assert.ok(firstPreset > cardsSurfaceRule, "color presets must come after the surface rules");
		assert.ok(firstPreset > colsSurfaceRule, "color presets must come after the text-grid section rules");
		assert.ok(firstScale > firstPreset, "type-scale modifiers must come last");
	});
});
