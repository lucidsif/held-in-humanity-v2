// Strict sanitizer for Puck `richtext` HTML rendered server-side in Astro (0 KB visitor JS)
// and inside the admin Puck preview canvas (src/puck/config.tsx).
// Keeps only safe inline/block formatting (p, br, strong, em, s, code, ul, ol, li, blockquote, a[href])
// and validates every link href through allowedHref(). Plain-text strings are wrapped in <p>.
//
// CLIENT-SAFE: this module must not import "emdash" or ./rich.ts — src/puck/config.tsx is bundled
// for /_emdash/admin and server-only modules must never enter that bundle. The href allowlist and
// escaping helpers below are client-safe ports of src/lib/rich.ts (isSafeHref/allowedHref/
// escapeAttr/escapeText), which stays the server-side source of truth.
//
// This sanitizer also neutralizes markup that would let stored XSS fire inside the admin
// canvas: comments (terminated or not — browsers drop to EOF), doctype/processing declarations,
// script/style/iframe blocks (closed OR unclosed), dangerous href schemes, and trailing
// unclosed tag fragments.

// Keep in sync with CONTACT_EMAIL in src/lib/rich.ts (that module is server-only, not importable here).
const CONTACT_EMAIL = "contact@heldinhumanity.com";

/** Escape text destined for element content (not inside quotes). Ports src/lib/rich.ts escapeText. */
function escapeText(value: string): string {
	return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Escape text destined for a double-quoted attribute value. Ports src/lib/rich.ts escapeAttr. */
function escapeAttr(value: string): string {
	return escapeText(value).replace(/"/g, "&quot;");
}

/**
 * Client-safe href allowlist matching src/lib/rich.ts allowedHref(): same-origin paths,
 * https: URLs, the contact mailto:, and same-page #fragments are allowed; protocol-relative
 * //, javascript:, data:, and every other scheme are not. Hardened port: hrefs with
 * control characters, and absolute URLs browsers cannot parse, are rejected outright.
 */
function allowedHref(href: string): boolean {
	const trimmed = href.trim();
	if (!trimmed) return false;
	// eslint-disable-next-line no-control-regex -- control chars in an href are always hostile
	if (/[\u0000-\u001f\u007f]/.test(trimmed)) return false;

	// Reject protocol-relative and scheme-qualified values outright.
	if (trimmed.startsWith("//")) return false;
	if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !trimmed.startsWith("/")) {
		if (!trimmed.startsWith("https:")) return false;
		if (!trimmed.startsWith("mailto:")) {
			if (!URL.canParse(trimmed)) return false;
			let u: URL;
			try {
				u = new URL(trimmed);
			} catch {
				return false;
			}
			if (u.protocol !== "https:") return false;
			return true;
		}
		return trimmed === `mailto:${CONTACT_EMAIL}`;
	}

	// Same-page fragment.
	if (trimmed.startsWith("#")) return /^#[A-Za-z0-9_\-.:~]+$/.test(trimmed);

	// Same-origin path: single leading slash only.
	return trimmed.startsWith("/") && !trimmed.startsWith("//");
}

const ALLOWED_TAGS = new Set(["p", "br", "strong", "b", "em", "i", "s", "del", "code", "ul", "ol", "li", "blockquote", "a"]);
// Broader than ALLOWED_TAGS on purpose: a string that opens with any of these is treated as
// markup and pushed through the tag filter below, rather than escaped as plain text. Includes
// declarations (<!, <?) and opening tags even when the closing ">" never arrives.
const HTML_START_RE = /(?:<!|<\?|<\/?(?:p|br|strong|b|em|i|s|del|code|ul|ol|li|blockquote|a|div|span|h[1-6]|script|style|iframe|object|embed|svg|math|img|video|audio|source|picture|form|input|button|select|textarea|table|section|article|header|footer|nav|main|aside|figure|figcaption|hr|meta|link|title|base)\b)/i;

/** Linear-time strip of terminated AND unterminated HTML comments (browsers drop the rest of
 * the document at an unterminated comment, so sanitizers that only strip `<!--...-->` leave
 * an XSS hole). Ported from the reference sanitizer. */
function stripComments(html: string): string {
	let out = "";
	let pos = 0;
	while (pos < html.length) {
		const start = html.indexOf("<!--", pos);
		if (start === -1) {
			out += html.slice(pos);
			break;
		}
		out += html.slice(pos, start);
		const end = html.indexOf("-->", start + 4);
		if (end === -1) break; // unterminated — drop from here to EOF
		pos = end + 3;
	}
	return out;
}

/** Linear-time strip of markup declarations: `<!DOCTYPE ...>`, `<![CDATA[...]]>`, `<?...?>`,
 * and their unterminated forms. Ported from the reference sanitizer. */
function stripDeclarations(html: string): string {
	let out = "";
	let pos = 0;
	while (pos < html.length) {
		const ltBang = html.indexOf("<!", pos);
		const ltQuest = html.indexOf("<?", pos);
		let start = -1;
		if (ltBang === -1) start = ltQuest;
		else if (ltQuest === -1) start = ltBang;
		else start = Math.min(ltBang, ltQuest);
		if (start === -1) {
			out += html.slice(pos);
			break;
		}
		out += html.slice(pos, start);
		const end = html.indexOf(">", start + 2);
		if (end === -1) break; // unterminated — drop from here to EOF
		pos = end + 1;
	}
	return out;
}

/** Linear-time strip of script/style/iframe/object/embed blocks (closed or not), dropping
 * their inner text. Handles nested same-name opens by matching the LAST close, and drops
 * everything after an unclosed open (a `<script` with no `>` neutralizes the tail).
 * Ported from the reference sanitizer. */
function stripDangerousBlocks(html: string): string {
	const TAGS = ["script", "style", "iframe", "object", "embed"];
	let result = html;
	let changed = true;
	while (changed) {
		changed = false;
		const lower = result.toLowerCase();
		let earliest = -1;
		let earliestTag = "";
		for (const tag of TAGS) {
			let from = 0;
			for (;;) {
				const open = lower.indexOf(`<${tag}`, from);
				if (open === -1) break;
				const after = open + tag.length + 1;
				const ch = result[after];
				if (ch === undefined || /[\s/>]/.test(ch)) {
					if (earliest === -1 || open < earliest) {
						earliest = open;
						earliestTag = tag;
					}
					break;
				}
				from = open + 1;
			}
		}
		if (earliest === -1) break;

		const openEnd = result.indexOf(">", earliest + earliestTag.length + 1);
		if (openEnd === -1) {
			// Unclosed `<script` — neutralize the tail so it cannot start a block.
			result = result.slice(0, earliest);
			changed = true;
			break;
		}
		if (result[openEnd - 1] === "/") {
			// Self-closing `<script/>` — remove the element, continue after it.
			result = result.slice(0, earliest) + result.slice(openEnd + 1);
			changed = true;
			continue;
		}

		const tagRe = new RegExp(`<${earliestTag}\\b`, "gi");
		let scan = earliest + earliestTag.length + 1;
		let depth = 1;
		let closeIdx = -1;
		for (;;) {
			tagRe.lastIndex = scan;
			const nextOpen = tagRe.exec(result);
			const nextClose = result.indexOf(`</${earliestTag}`, scan);
			if (nextClose === -1) break;
			if (nextOpen && nextOpen.index < nextClose) {
				depth += 1;
				scan = nextOpen.index + earliestTag.length + 1;
				continue;
			}
			closeIdx = nextClose;
			break;
		}
		if (closeIdx === -1) {
			// Never closed — drop the rest so nothing after it survives.
			result = result.slice(0, earliest);
			changed = true;
			break;
		}
		const closeEnd = result.indexOf(">", closeIdx);
		if (closeEnd === -1) {
			result = result.slice(0, earliest);
			changed = true;
			break;
		}
		result = result.slice(0, earliest) + result.slice(closeEnd + 1);
		changed = true;
	}
	return result;
}

export function sanitizePuckHtml(raw: unknown): string {
	if (typeof raw !== "string") return "";
	const input = raw.trim();
	if (!input) return "";

	// Neutralize comments, declarations, and dangerous element blocks before any tag filtering.
	let cleaned = stripComments(input);
	cleaned = stripDeclarations(cleaned);
	cleaned = stripDangerousBlocks(cleaned);

	// Backward compatibility: plain text without known HTML tags -> wrap blank-line-separated paragraphs in <p>.
	if (!HTML_START_RE.test(cleaned)) {
		return cleaned
			.split(/\n\s*\n/)
			.map((p) => p.trim())
			.filter(Boolean)
			.map((p) => `<p>${escapeText(p).replace(/\n/g, "<br />")}</p>`)
			.join("");
	}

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

	// Drop trailing unclosed tag fragments (e.g. `<p>hi <img src=x`) so a malformed open
	// tag cannot linger as literal text or be re-activated by a later editor edit.
	cleaned = cleaned.replace(/<\/?[a-z][^>]*$/i, "");

	return cleaned;
}