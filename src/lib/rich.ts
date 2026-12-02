// Turns an editor's Portable Text into inline/block HTML: strong, em and safe links only.
// Adapted from the sibling perenniala11y-site pattern (src/lib/rich.ts), single-locale.
import { isSafeHref } from "emdash";

export interface RichContext {
	collection?: string;
	field?: string;
}

interface Span {
	_type?: string;
	text?: unknown;
	marks?: unknown;
}

interface MarkDef {
	_key?: string;
	_type?: string;
	href?: unknown;
}

interface Block {
	_type?: string;
	listItem?: unknown;
	children?: unknown;
	markDefs?: unknown;
}

export const CONTACT_EMAIL = "contact@heldinhumanity.com";

/** Escapes only & < >, so apostrophes and quotes stay as typed (matches the site's static markup). */
export const escapeText = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const escapeAttr = (text: string) => escapeText(text).replace(/"/g, "&quot;");

/** True when the text is empty, whitespace, or only zero-width characters. */
export const isBlankText = (text: string) => text.replace(/[​‌‍⁠﻿]/g, "").trim() === "";

/** Render-time href allowlist: an internal path, https:, mailto: to CONTACT_EMAIL, or #id. Run after trimming. */
export const allowedHref = (href: string) =>
	isSafeHref(href) &&
	((href.startsWith("/") && !href.startsWith("//")) ||
		href.startsWith("https:") ||
		href === `mailto:${CONTACT_EMAIL}` ||
		/^#[A-Za-z][\w:.-]*$/.test(href));

const blocksOf = (value: unknown): Block[] =>
	Array.isArray(value) ? value.filter((b): b is Block => !!b && typeof b === "object" && (b as Block)._type === "block") : [];

const spansOf = (block: Block): Span[] =>
	Array.isArray(block.children) ? block.children.filter((c): c is Span => !!c && typeof c === "object") : [];

const marksOf = (span: Span): string[] =>
	Array.isArray(span.marks) ? span.marks.filter((m): m is string => typeof m === "string") : [];

const textOf = (span: Span) => (typeof span.text === "string" ? span.text : "");

/** Plain text of a Portable Text value, blocks joined by one space. Empty means "fall back to the seed". */
export function richText(value: unknown): string {
	return blocksOf(value)
		.map((b) => spansOf(b).map(textOf).join(""))
		.filter((t) => !isBlankText(t))
		.join(" ")
		.trim();
}

const ctxName = (ctx: RichContext) => `${ctx.collection ?? "unknown collection"}.${ctx.field ?? "unknown field"}`;

type Wrap = (text: string, marks: string[]) => string;

function renderBlockInline(block: Block, wrap: Wrap, allowLinks: boolean, ctx: RichContext): string {
	const defs = new Map<string, MarkDef>();
	if (Array.isArray(block.markDefs)) {
		for (const d of block.markDefs as MarkDef[]) {
			if (d && typeof d._key === "string") defs.set(d._key, d);
		}
	}
	const linkKeyOf = (span: Span) =>
		allowLinks ? (marksOf(span).find((m) => defs.get(m)?._type === "link") ?? null) : null;

	const parts: string[] = [];
	const spans = spansOf(block);
	for (let i = 0; i < spans.length; i++) {
		const linkKey = linkKeyOf(spans[i]);
		if (linkKey === null) {
			parts.push(wrap(textOf(spans[i]), marksOf(spans[i])));
			continue;
		}
		let inner = "";
		let j = i;
		while (j < spans.length && linkKeyOf(spans[j]) === linkKey) {
			inner += wrap(textOf(spans[j]), marksOf(spans[j]));
			j++;
		}
		i = j - 1;
		const rawHref = defs.get(linkKey)?.href;
		const href = typeof rawHref === "string" ? rawHref.trim() : null;
		if (isBlankText(inner.replace(/<[^>]*>/g, ""))) {
			console.warn(`copy: dropped a link with no text in ${ctxName(ctx)}`);
			parts.push(inner);
		} else if (href === null || !allowedHref(href)) {
			console.warn(`copy: dropped an unsafe or empty link in ${ctxName(ctx)}, kept its text`);
			parts.push(inner);
		} else {
			parts.push(`<a href="${escapeAttr(href)}">${inner}</a>`);
		}
	}
	return parts.join("");
}

function render(value: unknown, wrap: Wrap, allowLinks: boolean, ctx: RichContext): string {
	const out: string[] = [];
	for (const block of blocksOf(value)) {
		const html = renderBlockInline(block, wrap, allowLinks, ctx);
		if (stripEmpty(html)) out.push(html);
	}
	return out.join(" ").trim();
}

// A block of only empty tags (for example a bold space) adds nothing.
const stripEmpty = (html: string) => !isBlankText(html.replace(/<[^>]*>/g, ""));

const hasStrike = (marks: string[]) =>
	marks.includes("strike-through") || marks.includes("strike") || marks.includes("strikethrough");

const richWrap: Wrap = (text, marks) => {
	let html = escapeText(text);
	if (html === "") return "";
	if (marks.includes("code")) html = `<code>${html}</code>`;
	if (marks.includes("em")) html = `<em>${html}</em>`;
	if (marks.includes("strong")) html = `<strong>${html}</strong>`;
	if (html.trim() !== "" && hasStrike(marks)) html = `<s>${html}</s>`;
	return html;
};

/** Inline HTML with strong, em and safe links. Anything else keeps its text and loses its markup. */
export const renderRich = (value: unknown, ctx: RichContext = {}) => render(value, richWrap, true, ctx);

/** Block HTML with paragraphs and bullet lists (ul[role="list"]), strong, em and safe links. */
export function renderBlocks(value: unknown, ctx: RichContext = {}): string {
	const out: string[] = [];
	let listItems: string[] = [];
	const flushList = () => {
		if (listItems.length > 0) {
			out.push(`<ul role="list">${listItems.map((item) => `<li>${item}</li>`).join("")}</ul>`);
			listItems = [];
		}
	};
	for (const block of blocksOf(value)) {
		const html = renderBlockInline(block, richWrap, true, ctx);
		if (isBlankText(html.replace(/<[^>]*>/g, ""))) continue;
		if (block.listItem === "bullet") {
			listItems.push(html);
		} else {
			flushList();
			out.push(`<p>${html}</p>`);
		}
	}
	flushList();
	return out.join("");
}
