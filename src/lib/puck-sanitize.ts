// Strict sanitizer for Puck `richtext` HTML rendered server-side in Astro (0 KB visitor JS).
// Keeps only safe inline/block formatting (p, br, strong, em, s, code, ul, ol, li, blockquote, a[href])
// and validates every link href through allowedHref(). Plain-text strings are wrapped in <p>.
import { allowedHref, escapeAttr, escapeText } from "./rich.ts";

const ALLOWED_TAGS = new Set(["p", "br", "strong", "b", "em", "i", "s", "del", "code", "ul", "ol", "li", "blockquote", "a"]);
const HTML_START_RE = /<(?:p|br|strong|b|em|i|s|del|code|ul|ol|li|blockquote|a|div|span|h[1-6]|script|style|iframe)\b[^>]*>/i;

export function sanitizePuckHtml(raw: unknown): string {
	if (typeof raw !== "string") return "";
	const input = raw.trim();
	if (!input) return "";

	// Backward compatibility: plain text without known HTML tags -> wrap blank-line-separated paragraphs in <p>.
	if (!HTML_START_RE.test(input)) {
		return input
			.split(/\n\s*\n/)
			.map((p) => p.trim())
			.filter(Boolean)
			.map((p) => `<p>${escapeText(p).replace(/\n/g, "<br />")}</p>`)
			.join("");
	}

	// Strip script/style/iframe blocks entirely (including inner text).
	let cleaned = input.replace(/<(script|style|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1>/gi, "");

	// Filter tags: keep allowlisted tags, strip all attributes except validated href on <a>.
	const anchorStack: boolean[] = [];
	cleaned = cleaned.replace(/<\/?([a-z][a-z0-9]*)\b([^>]*)>/gi, (match, rawTag: string, rawAttrs: string) => {
		const tag = rawTag.toLowerCase();
		if (!ALLOWED_TAGS.has(tag)) return "";
		const isClose = match.startsWith("</");
		if (isClose) {
			if (tag === "b") return "</strong>";
			if (tag === "i") return "</em>";
			if (tag === "del") return "</s>";
			if (tag === "br") return "";
			if (tag === "a") {
				const kept = anchorStack.pop();
				return kept ? "</a>" : "</span>";
			}
			return `</${tag}>`;
		}
		if (tag === "br") return "<br />";
		if (tag === "b") return "<strong>";
		if (tag === "i") return "<em>";
		if (tag === "del") return "<s>";
		if (tag === "ul") return '<ul>';
		if (tag === "a") {
			const hrefMatch = rawAttrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
			const href = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? "").trim();
			if (!href || !allowedHref(href)) {
				anchorStack.push(false);
				return "<span>";
			}
			anchorStack.push(true);
			return `<a href="${escapeAttr(href)}">`;
		}
		return `<${tag}>`;
	});

	// Drop a redundant literal bullet glyph that opens a list item. The source content
	// (e.g. "<li>•<strong>Account</strong>") already carries a native ::marker from the
	// surrounding <ul>/<li>, so the glyph and the marker render together as a doubled
	// bullet. The native marker is the one we keep: it preserves list/listitem semantics
	// (no list-style:none, so Safari/VoiceOver still announce the list) and needs no CSS.
	// Only unambiguous bullet glyphs are stripped — never "-"/"*"/dashes, which can be
	// legitimate leading text (e.g. "-30% off").
	cleaned = cleaned.replace(/<li>[\s\u00a0]*(?:&nbsp;[\s\u00a0]*)?[\u2022\u00b7\u2023\u25e6\u2043\u25cf\u25aa\u25cb\u25a0\u25a1\u25b8][\s\u00a0]*/gi, "<li>");

	return cleaned;
}
