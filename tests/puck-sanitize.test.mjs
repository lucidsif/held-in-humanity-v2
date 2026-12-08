import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { sanitizePuckHtml } from "../src/lib/puck-sanitize.ts";

// Hardening cases for the admin-canvas XSS sink (src/puck/config.tsx RichValue) and the
// Astro renderer, which share this sanitizer. Each case mirrors an attack or regression
// class the sanitizer must survive; expected strings are exact.
describe("src/lib/puck-sanitize.ts hardening", () => {
	test("strips script, style, and iframe blocks including their inner text", () => {
		const html = sanitizePuckHtml('<p>before<script>evil()</script>middle<style>p{}</style>after<iframe src="https://x">frame</iframe>end</p>');
		assert.equal(html, "<p>beforemiddleafterend</p>");
	});

	test("strips terminated and unterminated HTML comments", () => {
		assert.equal(sanitizePuckHtml("<p>a<!-- hidden -->b</p>"), "<p>ab</p>");
		// Unterminated comment: browsers drop to EOF, so everything after `<!--` must not survive.
		assert.equal(sanitizePuckHtml("<p>keep</p><!-- gone <img src=x onerror=alert(1)>"), "<p>keep</p>");
	});

	test("strips doctype and processing declarations, terminated and not", () => {
		assert.equal(sanitizePuckHtml("<!DOCTYPE html><p>ok</p>"), "<p>ok</p>");
		assert.equal(sanitizePuckHtml('<?xml version="1.0"?><p>ok</p>'), "<p>ok</p>");
		assert.equal(sanitizePuckHtml("<!DOCTYPE html PUBLIC \"-//W3C//\"><p>ok</p>"), "<p>ok</p>");
	});

	// The sanitizer never balances tags (pre-existing behavior); an unclosed <p> stays unclosed
	// and the browser closes it during parsing. What matters: no hostile tail survives.
	test("neutralizes an unclosed <script / <style / <iframe opening tag (drops the tail)", () => {
		assert.equal(sanitizePuckHtml('<p>safe<script src="https://evil/x.js">'), "<p>safe");
		assert.equal(sanitizePuckHtml("<p>safe<style"), "<p>safe");
		assert.equal(sanitizePuckHtml('<p>safe<iframe src="x'), "<p>safe");
	});

	test("removes a self-closing <script/> element", () => {
		assert.equal(sanitizePuckHtml("<p>safe<script/>tail</p>"), "<p>safetail</p>");
	});

	test("strips trailing unclosed tag fragments", () => {
		assert.equal(sanitizePuckHtml("<p>hi <img src=x onerror=alert(1)"), "<p>hi ");
		// A terminated hostile tag is filtered by the allowlist like any other tag:
		assert.equal(sanitizePuckHtml("<p>hi <img src=x onerror=alert(1)>tail</p>"), "<p>hi tail</p>");
	});

	test("neutralizes javascript:/data: hrefs but keeps https, same-origin, and fragment links", () => {
		assert.equal(sanitizePuckHtml('<p><a href="javascript:alert(1)">bad</a></p>'), "<p><span>bad</span></p>");
		assert.equal(sanitizePuckHtml('<p><a href="data:text/html,x">bad</a></p>'), "<p><span>bad</span></p>");
		assert.equal(
			sanitizePuckHtml('<p><a href="https://heldinhumanity.com/contact">ext</a> <a href="/contact">rel</a> <a href="#top">frag</a></p>'),
			'<p><a href="https://heldinhumanity.com/contact">ext</a> <a href="/contact">rel</a> <a href="#top">frag</a></p>',
		);
	});

	test("strips a redundant literal bullet glyph opening a list item", () => {
		assert.equal(sanitizePuckHtml("<ul><li>\u2022<strong>Account</strong></li></ul>"), "<ul><li><strong>Account</strong></li></ul>");
	});

	test("wraps plain text in <p> paragraphs and escapes it", () => {
		assert.equal(sanitizePuckHtml("first & more\n\nsecond <para>"), "<p>first &amp; more</p><p>second &lt;para&gt;</p>");
	});
});