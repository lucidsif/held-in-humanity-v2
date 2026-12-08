// Held in Humanity — WCAG-locked Puck visual editor configuration (emdash-plugin-puck).
// Features:
// - Inline click-to-edit on canvas (`contentEditable: true`) for headings, copy, and buttons.
// - Rich text (`type: "richtext"`) with bold, italic, strikethrough, inline code, links, lists, and quotes,
//   while locking out arbitrary heading levels, underline, and text-align to protect WCAG 2.2 AA.
// - Audited design-token selects only: surfaces (page default / teal / navy / white card), audited text
//   colors (AA-verified per surface — see TextColorToken), 3 type scales, 3 spacing steps,
//   3 reading widths, 3-column cards, left/right media splits, 2/3-column text grids. No color, font, or size freeform.
import type { Config } from "@puckeditor/core";
import { mediaField } from "emdash-plugin-puck/fields";
import React from "react";
import { sanitizePuckHtml } from "../lib/puck-sanitize";
import { imageDims } from "../utils/media-dimensions";

export type SurfaceToken = "default" | "teal" | "navy" | "card";
export type ScaleToken = "compact" | "default" | "large";
export type SpaceToken = "tight" | "default" | "airy";
export type WidthToken = "narrow" | "default" | "wide";
// Audited heading/body text colors — AA-verified per surface (puck.css):
// light surfaces (default/teal/card): teal #247277 (4.55-5.60:1), green #437a38 (4.77-5.15:1; headings only on the teal band, 4.18:1 vs the 3:1 large bar)
// navy surface: mint #defce4 (15.84:1), mint-soft #defc9c (15.32:1)
// The renderer drops a color not valid for the current surface; the checker fails the entry.
export type TextColorToken = "inherit" | "teal" | "green" | "mint" | "mint-soft";
export type Editable = React.ReactNode;

export interface HeroBandProps {
	heading: Editable;
	lede: Editable;
	ctaLabel: Editable;
	ctaHref: string;
	secondaryLabel: Editable;
	secondaryHref: string;
	align: "left" | "center";
	surface: SurfaceToken;
	headingColor: TextColorToken;
	bodyColor: TextColorToken;
	textScale: ScaleToken;
	spacing: SpaceToken;
	width: WidthToken;
}

export interface SplitSectionProps {
	heading: Editable;
	body: Editable;
	mediaSrc: string;
	mediaAlt: string;
	mediaSide: "left" | "right";
	surface: SurfaceToken;
	headingColor: TextColorToken;
	bodyColor: TextColorToken;
	textScale: ScaleToken;
	spacing: SpaceToken;
	width: WidthToken;
	linkLabel: Editable;
	linkHref: string;
}

// HomeHero is a home-page-specific variant of HeroBand: one H1, small-caps eyebrow,
// rich-text lede, one primary CTA, and a required image. Left alignment
// is locked; the surface is an audited token (cream default, navy) with the same
// scale/spacing/width tokens as the rest of the kit. The media side is an audited
// left/right radio (default right) — not a freeform prop.
export interface HomeHeroProps {
	eyebrow: Editable;
	heading: Editable;
	lede: Editable;
	ctaLabel: Editable;
	ctaHref: string;
	mediaSrc: string;
	mediaAlt: string;
	mediaSide: "left" | "right";
	surface: SurfaceToken;
	headingColor: TextColorToken;
	bodyColor: TextColorToken;
	textScale: ScaleToken;
	spacing: SpaceToken;
	width: WidthToken;
}

export interface PlateSectionProps {
	heading: Editable;
	anchorId: string;
	body: Editable;
	surface: SurfaceToken;
	headingColor: TextColorToken;
	bodyColor: TextColorToken;
	align: "left" | "center";
	textScale: ScaleToken;
	spacing: SpaceToken;
	width: WidthToken;
	linkLabel: Editable;
	linkHref: string;
}

export interface CardsSectionProps {
	heading: Editable;
	columns: "2" | "3" | "4";
	cardSurface: "default" | "navy";
	headingColor: TextColorToken;
	bodyColor: TextColorToken;
	textScale: ScaleToken;
	spacing: SpaceToken;
	width: WidthToken;
	cards: { title: string; body: string; imageSrc: string; imageAlt: string; linkLabel: Editable; linkHref: string }[];
}

export interface FaqSectionProps {
	heading: Editable;
	headingColor: TextColorToken;
	bodyColor: TextColorToken;
	textScale: ScaleToken;
	spacing: SpaceToken;
	width: WidthToken;
	items: { question: string; answer: string }[];
}

export interface QuoteSectionProps {
	heading: Editable;
	quote: Editable;
	author: Editable;
	role: Editable;
	surface: SurfaceToken;
	headingColor: TextColorToken;
	bodyColor: TextColorToken;
	textScale: ScaleToken;
	spacing: SpaceToken;
	width: WidthToken;
}

export interface CtaSectionProps {
	heading: Editable;
	body: Editable;
	linkLabel: Editable;
	linkHref: string;
	surface: SurfaceToken;
	headingColor: TextColorToken;
	bodyColor: TextColorToken;
	textScale: ScaleToken;
	spacing: SpaceToken;
	width: WidthToken;
}

export interface ContactFormSectionProps {
	// The form is a locked semantic component (the site's only form); it is not
	// rich text and cannot be edited. Only the section heading + the shared
	// layout tokens are editable.
	heading: Editable;
	surface: SurfaceToken;
	headingColor: TextColorToken;
	textScale: ScaleToken;
	spacing: SpaceToken;
	width: WidthToken;
}

// ColsSection — the two-column "value grid" (the values page shape): an optional
// H2 followed by N side-by-side columns of heading+body pairs, all inside ONE
// band — a single background, not one band per pair. Pairs flow down each
// column and never break across columns. The column count is an audited 2/3-column
// token; each pair carries its own heading + rich body.
export interface ColsItemProps {
	heading: string;
	body: string;
}

export interface ColsSectionProps {
	heading: Editable;
	columns: "2" | "3";
	items: ColsItemProps[];
	surface: SurfaceToken;
	headingColor: TextColorToken;
	bodyColor: TextColorToken;
	textScale: ScaleToken;
	spacing: SpaceToken;
	width: WidthToken;
}

export type PuckProps = {
	HomeHero: HomeHeroProps;
	HeroBand: HeroBandProps;
	SplitSection: SplitSectionProps;
	PlateSection: PlateSectionProps;
	ColsSection: ColsSectionProps;
	CardsSection: CardsSectionProps;
	FaqSection: FaqSectionProps;
	QuoteSection: QuoteSectionProps;
	CtaSection: CtaSectionProps;
	ContactFormSection: ContactFormSectionProps;
};

const RICH_FIELD = (label: string) => ({
	type: "richtext" as const,
	label,
	contentEditable: true as const,
	options: {
		heading: false as const,
		codeBlock: false as const,
		horizontalRule: false as const,
		underline: false as const,
		textAlign: false as const,
	},
});

const SURFACE_OPTIONS: { value: SurfaceToken; label: string; bg: string; border: string }[] = [
	{ value: "default", label: "Page (cream)", bg: "#f9f6ef", border: "#e3dcc9" },
	{ value: "teal", label: "Teal band", bg: "#d3edea", border: "#d3edea" },
	{ value: "navy", label: "Navy band", bg: "#00193e", border: "#00193e" },
	{ value: "card", label: "White band", bg: "#ffffff", border: "#e3dcc9" },
];

const SURFACE_FIELD = (label = "Surface (audited navy/cream/teal/white)") => ({
	type: "custom" as const,
	label,
	render: ({ value, onChange }: { value: SurfaceToken; onChange: (v: SurfaceToken) => void }) => {
		const current = value || "default";
		return (
			<div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "6px" }}>
				{SURFACE_OPTIONS.map((opt) => {
					const active = current === opt.value;
					return (
						<button
							key={opt.value}
							type="button"
							aria-pressed={active}
							onClick={() => onChange(opt.value)}
							style={{
								display: "flex",
								flexDirection: "column",
								alignItems: "center",
								gap: "6px",
								padding: "8px 6px",
								borderRadius: "6px",
								border: active ? "2px solid #2a7e82" : "1px solid rgba(150,150,150,0.4)",
								background: active ? "rgba(122,193,197,0.15)" : "transparent",
								color: "inherit",
								fontSize: "11px",
								fontWeight: active ? 600 : 400,
								cursor: "pointer",
							}}
						>
							<span
								aria-hidden="true"
								style={{
									width: "100%",
									height: "16px",
									borderRadius: "3px",
									background: opt.bg,
									border: `2px solid ${opt.border}`,
									flexShrink: 0,
								}}
							/>
							<span>{opt.label}</span>
						</button>
					);
				})}
			</div>
		);
	},
});

// HomeHero renders only cream or navy (a teal band is not a hero treatment) —
// keep the audited options honest rather than offering a style that silently falls back.
const HERO_SURFACE_FIELD = (label = "Surface (audited navy/cream)") => ({
	type: "custom" as const,
	label,
	render: ({ value, onChange }: { value: SurfaceToken; onChange: (v: SurfaceToken) => void }) => {
		const current = value || "default";
		const options = SURFACE_OPTIONS.filter((opt) => opt.value === "default" || opt.value === "navy");
		return (
			<div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "6px" }}>
				{options.map((opt) => {
					const active = current === opt.value;
					return (
						<button
							key={opt.value}
							type="button"
							aria-pressed={active}
							onClick={() => onChange(opt.value)}
							style={{
								display: "flex",
								flexDirection: "column",
								alignItems: "center",
								gap: "6px",
								padding: "8px 6px",
								borderRadius: "6px",
								border: active ? "2px solid #2a7e82" : "1px solid rgba(150,150,150,0.4)",
								background: active ? "rgba(122,193,197,0.15)" : "transparent",
								color: "inherit",
								fontSize: "11px",
								fontWeight: active ? 600 : 400,
								cursor: "pointer",
							}}
						>
							<span
								aria-hidden="true"
								style={{ width: "100%", height: "16px", borderRadius: "3px", background: opt.bg, border: `2px solid ${opt.border}`, flexShrink: 0 }}
							/>
							<span>{opt.label}</span>
						</button>
					);
				})}
			</div>
		);
	},
});

const CARD_SURFACE_FIELD = {
	type: "radio" as const,
	label: "Card surface",
	options: [
		{ label: "White", value: "default" },
		{ label: "Navy", value: "navy" },
	],
};

const SCALE_FIELD = {
	type: "radio" as const,
	label: "Text size scale",
	options: [
		{ label: "Compact", value: "compact" },
		{ label: "Default", value: "default" },
		{ label: "Large", value: "large" },
	],
};

const SPACE_FIELD = {
	type: "radio" as const,
	label: "Vertical spacing",
	options: [
		{ label: "Tight", value: "tight" },
		{ label: "Default", value: "default" },
		{ label: "Airy", value: "airy" },
	],
};

const WIDTH_FIELD = {
	type: "radio" as const,
	label: "Reading width",
	options: [
		{ label: "Narrow", value: "narrow" },
		{ label: "Default", value: "default" },
		{ label: "Wide", value: "wide" },
	],
};

// Audited text-color fields — presets only, AA-verified per surface (see TextColorToken).
// Light surfaces (default/teal/card): teal (4.55-5.60:1) and green (4.77-5.15:1; body text
// only on non-teal surfaces — green on the teal band is 4.18:1, headings only there).
// Navy surface: mint (15.84:1) and mint-soft (15.32:1). The renderer drops a color that
// is not valid for the current surface — a checked combo is required (see scripts/puck/check.mjs).
const TEXT_COLOR_OPTIONS = [
	{ label: "Default (surface style)", value: "inherit" },
	{ label: "Teal (light surfaces)", value: "teal" },
	{ label: "Green (light surfaces)", value: "green" },
	{ label: "Mint (navy surface)", value: "mint" },
	{ label: "Mint soft (navy surface)", value: "mint-soft" },
];
const HEADING_COLOR_FIELD = {
	type: "radio" as const,
	label: "Heading color (audited AA tokens)",
	options: TEXT_COLOR_OPTIONS,
};
const BODY_COLOR_FIELD = {
	type: "radio" as const,
	label: "Body text color (audited AA tokens)",
	options: TEXT_COLOR_OPTIONS,
};

const ALIGN_FIELD = {
	type: "radio" as const,
	label: "Alignment",
	options: [
		{ label: "Left", value: "left" },
		{ label: "Center", value: "center" },
	],
};

const MEDIA_SIDE_FIELD = {
	type: "radio" as const,
	label: "Image side",
	options: [
		{ label: "Left", value: "left" },
		{ label: "Right", value: "right" },
	],
};

const COLUMNS_FIELD = {
	type: "radio" as const,
	label: "Columns",
	options: [
		{ label: "2", value: "2" },
		{ label: "3", value: "3" },
		{ label: "4", value: "4" },
	],
};

// Mirrors the render-time allowlist in src/lib/rich.ts exactly (internal path,
// https:, mailto: to the site's contact address, or a #anchor) so the canvas preview
// shows exactly what the public renderer will output.
const SITE_CONTACT_EMAIL = "contact@heldinhumanity.com";

function safeHref(raw?: string): string | null {
	const href = (raw ?? "").trim();
	if (!href) return null;
	if (/[\s"'<>]/.test(href)) return null;
	if (href.startsWith("/") && !href.startsWith("//")) return href;
	if (href.startsWith("https://")) return href;
	if (href === `mailto:${SITE_CONTACT_EMAIL}`) return href;
	if (/^#[A-Za-z][\w:.-]*$/.test(href)) return href;
	return null;
}

function bandClass(surface?: SurfaceToken): string {
	if (surface === "navy") return "puck-band--navy";
	if (surface === "card") return "puck-band--card";
	if (surface === "teal") return "puck-band--teal";
	return "puck-band--default";
}

function cx(...parts: (string | false | undefined | null)[]): string {
	return parts.filter(Boolean).join(" ");
}

// Resolve an audited text color to its CSS class, dropping anything that is not
// valid for the surface (the renderer is safe by construction; the checker fails
// the whole entry otherwise). Light surfaces: teal, green (the teal band also allows
// green for headings only — 4.18:1 vs the 3:1 large bar). Navy surface: mint, mint-soft.
function headingColorClass(color?: TextColorToken, surface?: SurfaceToken): string {
	if (!color || color === "inherit") return "";
	if (surface !== "navy" && (color === "teal" || color === "green")) return `puck-heading--${color}`;
	if (surface === "navy" && (color === "mint" || color === "mint-soft")) return `puck-heading--${color}`;
	return "";
}
function bodyColorClass(color?: TextColorToken, surface?: SurfaceToken): string {
	if (!color || color === "inherit") return "";
	// Green body copy on the teal band (4.18:1) is below AA 4.5:1 for body text.
	if (surface === "teal" && color === "green") return "";
	if (surface !== "navy" && (color === "teal" || color === "green")) return `puck-body--${color}`;
	if (surface === "navy" && (color === "mint" || color === "mint-soft")) return `puck-body--${color}`;
	return "";
}

function sectionMods(opts: { textScale?: ScaleToken; spacing?: SpaceToken; width?: WidthToken; align?: "left" | "center" }) {
	return cx(
		opts.textScale === "compact" && "puck-scale--compact",
		opts.textScale === "large" && "puck-scale--large",
		opts.spacing === "tight" && "puck-space--tight",
		opts.spacing === "airy" && "puck-space--airy",
		opts.width === "narrow" && "puck-width--narrow",
		opts.width === "wide" && "puck-width--wide",
		opts.align === "center" && "puck-align--center",
	);
}

/** Renders a Puck richtext or plain-text value cleanly inside the editor canvas. */
function RichValue({ value, className }: { value: Editable; className?: string }) {
	if (typeof value === "string") {
		if (/<[a-z][\s\S]*>/i.test(value)) {
			// The canvas renders this raw, so sanitize here too: a richtext value is whatever the
			// editor stored (pasted HTML, a migrated doc), not just what this session typed.
			// Same client-safe sanitizer the Astro renderer runs before publish.
			return <div className={cx("puck-rich", className)} dangerouslySetInnerHTML={{ __html: sanitizePuckHtml(value) }} />;
		}
		const paras = value.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
		return (
			<div className={cx("puck-rich", className)}>
				{paras.map((p, i) => (
					<p key={i}>{p}</p>
				))}
			</div>
		);
	}
	return <div className={cx("puck-rich", className)}>{value}</div>;
}

export const config: Config<PuckProps> = {
	categories: {
		sections: {
			title: "Held in Humanity sections",
			components: ["HomeHero", "HeroBand", "SplitSection", "PlateSection", "ColsSection", "CardsSection", "FaqSection", "QuoteSection", "CtaSection", "ContactFormSection"],
		},
	},
	components: {
		HomeHero: {
			label: "Hero with image (H1 + CTA + image)",
			fields: {
				eyebrow: { type: "text", label: "Eyebrow (small caps line above the heading)", contentEditable: true },
				heading: { type: "text", label: "Page heading (H1 — one per page)", contentEditable: true },
				lede: RICH_FIELD("Subhead (rich text)"),
				ctaLabel: { type: "text", label: "Primary button label", contentEditable: true },
				ctaHref: { type: "text", label: "Primary button URL (e.g. /contact or mailto:)" },
				mediaSrc: mediaField("Image (library or /images/ URL)"),
				mediaAlt: { type: "textarea", label: "Image alt text (leave empty for decorative images)" },
				mediaSide: MEDIA_SIDE_FIELD,
				surface: HERO_SURFACE_FIELD(),
				headingColor: HEADING_COLOR_FIELD,
				bodyColor: BODY_COLOR_FIELD,
				textScale: SCALE_FIELD,
				spacing: SPACE_FIELD,
				width: WIDTH_FIELD,
			},
			defaultProps: {
				eyebrow: "",
				heading: "Neuro-affirming support for thriving.",
				lede: "<p>Support, co-advocacy, and practical help — built around how your brain works.</p>",
				ctaLabel: "Get started",
				ctaHref: "/contact",
				mediaSrc: "",
				mediaAlt: "",
				mediaSide: "right",
				surface: "default",
				headingColor: "inherit",
				bodyColor: "inherit",
				textScale: "default",
				spacing: "default",
				width: "default",
			},
			render: ({ heading, lede, ctaLabel, ctaHref, mediaSrc, mediaAlt, mediaSide, eyebrow, surface, headingColor, bodyColor, textScale, spacing, width }) => {
				const primary = safeHref(ctaHref);
				return (
					<div className={cx("puck-home-hero", surface === "navy" && "puck-home-hero--navy", mediaSide === "left" && "puck-home-hero--media-left", headingColorClass(headingColor, surface), bodyColorClass(bodyColor, surface), sectionMods({ textScale, spacing, width }))}>
						<div className="puck-container">
							<div className="puck-home-hero-grid">
								<div className="puck-home-hero-copy">
									{eyebrow && <p className="puck-eyebrow">{eyebrow}</p>}
									<h1>{heading}</h1>
									<RichValue value={lede} className="puck-lede" />
									{primary && (
										<div className="puck-actions">
											<a className="puck-btn" href={primary}>
												{ctaLabel}
											</a>
										</div>
									)}
								</div>
								{mediaSrc && (
									<figure className="puck-home-hero-media">
										<img src={mediaSrc} alt={mediaAlt || ""} fetchpriority="high" decoding="async" {...imageDims(mediaSrc)} />
									</figure>
								)}
							</div>
						</div>
					</div>
				);
			},
		},

		HeroBand: {
			label: "Hero band (H1 + CTA)",
			fields: {
				heading: { type: "text", label: "Page heading (H1 — one per page)", contentEditable: true },
				lede: RICH_FIELD("Subhead (rich text)"),
				ctaLabel: { type: "text", label: "Primary button label", contentEditable: true },
				ctaHref: { type: "text", label: "Primary button URL (e.g. /contact or mailto:)" },
				secondaryLabel: { type: "text", label: "Secondary link label (optional)", contentEditable: true },
				secondaryHref: { type: "text", label: "Secondary link URL (optional)" },
				align: ALIGN_FIELD,
				surface: HERO_SURFACE_FIELD(),
				headingColor: HEADING_COLOR_FIELD,
				bodyColor: BODY_COLOR_FIELD,
				textScale: SCALE_FIELD,
				spacing: SPACE_FIELD,
				width: WIDTH_FIELD,
			},
			defaultProps: {
				heading: "Neuro-affirming support for thriving.",
				lede: "<p>Support, co-advocacy, and practical help — built around how your brain works.</p>",
				ctaLabel: "Get started",
				ctaHref: "/contact",
				secondaryLabel: "",
				secondaryHref: "",
				align: "left",
				surface: "default",
				headingColor: "inherit",
				bodyColor: "inherit",
				textScale: "default",
				spacing: "default",
				width: "default",
			},
			render: ({ heading, lede, ctaLabel, ctaHref, secondaryLabel, secondaryHref, align, surface, headingColor, bodyColor, textScale, spacing, width }) => {
				const primary = safeHref(ctaHref);
				const secondary = safeHref(secondaryHref);
				return (
					<div className={cx("puck-hero", surface === "navy" && "puck-hero--navy", headingColorClass(headingColor, surface), bodyColorClass(bodyColor, surface), sectionMods({ align, textScale, spacing, width }))}>
						<div className="puck-container">
							<h1>{heading}</h1>
							<RichValue value={lede} className="puck-lede" />
							{(primary || secondary) && (
								<div className="puck-actions">
									{primary && (
										<a className="puck-btn" href={primary}>
											{ctaLabel}
										</a>
									)}
									{secondary && (
										<a className="puck-link" href={secondary}>
											{secondaryLabel}
										</a>
									)}
								</div>
							)}
						</div>
					</div>
				);
			},
		},

		SplitSection: {
			label: "Split (text + image)",
			fields: {
				heading: { type: "text", label: "Section heading (H2)", contentEditable: true },
				body: RICH_FIELD("Body (rich text)"),
				mediaSrc: mediaField("Image (library or /images/ URL)"),
				mediaAlt: { type: "textarea", label: "Image alt text (leave empty for decorative images)" },
				mediaSide: MEDIA_SIDE_FIELD,
				surface: SURFACE_FIELD(),
				headingColor: HEADING_COLOR_FIELD,
				bodyColor: BODY_COLOR_FIELD,
				textScale: SCALE_FIELD,
				spacing: SPACE_FIELD,
				width: WIDTH_FIELD,
				linkLabel: { type: "text", label: "Button label (optional)", contentEditable: true },
				linkHref: { type: "text", label: "Button URL (optional)" },
			},
			defaultProps: {
				heading: "A new way of working.",
				body: "<p>Main content of the section goes here. Describe the approach, keep it concrete.</p>",
				mediaSrc: "",
				mediaAlt: "",
				mediaSide: "right",
				surface: "default",
				headingColor: "inherit",
				bodyColor: "inherit",
				textScale: "default",
				spacing: "default",
				width: "default",
				linkLabel: "",
				linkHref: "",
			},
			render: ({ id, heading, body, mediaSrc, mediaAlt, mediaSide, surface, headingColor, bodyColor, textScale, spacing, width, linkLabel, linkHref }) => {
				const cta = safeHref(linkHref);
				return (
				<section className={cx("puck-band", bandClass(surface), headingColorClass(headingColor, surface), bodyColorClass(bodyColor, surface), sectionMods({ textScale, spacing, width }))} aria-labelledby={`${id}-h`}>
					<div className="puck-container">
						<div className={cx("puck-split", mediaSide === "right" && "puck-split--right", mediaSide === "left" && "puck-split--left")}>
							<div className="puck-split-copy">
								<h2 id={`${id}-h`}>{heading}</h2>
								<RichValue value={body} />
								{cta && linkLabel && (
									<div className="puck-actions">
										<a className="puck-btn" href={cta}>
											{linkLabel}
										</a>
									</div>
								)}
							</div>
							{mediaSrc && (
								<figure className="puck-split-media">
									<img src={mediaSrc} alt={mediaAlt || ""} loading="lazy" decoding="async" {...imageDims(mediaSrc)} />
								</figure>
							)}
						</div>
					</div>
				</section>
			);
		},
	},

		PlateSection: {
			label: "Narrative band (H2 + rich text)",
			fields: {
				heading: { type: "text", label: "Section heading (H2)", contentEditable: true },
				anchorId: { type: "text", label: "Optional anchor ID (e.g. about)" },
				body: RICH_FIELD("Body (rich text: bold, italic, links, lists, code)"),
				surface: SURFACE_FIELD(),
				headingColor: HEADING_COLOR_FIELD,
				bodyColor: BODY_COLOR_FIELD,
				align: ALIGN_FIELD,
				textScale: SCALE_FIELD,
				spacing: SPACE_FIELD,
				width: WIDTH_FIELD,
				linkLabel: { type: "text", label: "Button label (optional)", contentEditable: true },
				linkHref: { type: "text", label: "Button URL (optional)" },
			},
			defaultProps: {
				heading: "What we do",
				anchorId: "",
				body: "<p>Every section uses semantic landmarks, verified contrast tokens, and <strong>0 KB client JavaScript</strong> for visitors.</p>",
				surface: "default",
				headingColor: "inherit",
				bodyColor: "inherit",
				align: "left",
				textScale: "default",
				spacing: "default",
				width: "default",
				linkLabel: "",
				linkHref: "",
			},
			render: ({ id, heading, anchorId, body, surface, headingColor, bodyColor, align, textScale, spacing, width, linkLabel, linkHref }) => {
				const href = safeHref(linkHref);
				const cls = bandClass(surface);
				return (
					<section
						className={cx("puck-band", cls, headingColorClass(headingColor, surface), bodyColorClass(bodyColor, surface), sectionMods({ align, textScale, spacing, width }))}
						id={anchorId || undefined}
						aria-labelledby={`${id}-h`}
					>
						<div className="puck-container">
							<h2 id={`${id}-h`}>{heading}</h2>
							<RichValue value={body} />
							{href && (
								<div className="puck-actions">
									<a className="puck-btn" href={href}>
										{linkLabel}
									</a>
								</div>
							)}
						</div>
					</section>
				);
			},
		},

		CardsSection: {
			label: "Cards grid (H2 + H3s)",
			fields: {
				heading: { type: "text", label: "Section heading (H2)", contentEditable: true },
				columns: COLUMNS_FIELD,
				cardSurface: CARD_SURFACE_FIELD,
				headingColor: HEADING_COLOR_FIELD,
				bodyColor: BODY_COLOR_FIELD,
				textScale: SCALE_FIELD,
				spacing: SPACE_FIELD,
				width: WIDTH_FIELD,
				cards: {
					type: "array",
					label: "Cards",
					getItemSummary: (item) => item.title?.slice(0, 48) || "Card",
					arrayFields: {
						title: { type: "text", label: "Card heading (H3)" },
						body: { type: "textarea", label: "Card text" },
						imageSrc: mediaField("Card image (optional)"),
						imageAlt: { type: "text", label: "Card image alt text (leave empty for decorative images)" },
						linkLabel: { type: "text", label: "Button label (optional)", contentEditable: true },
						linkHref: { type: "text", label: "Button URL (optional)" },
					},
				},
			},
			defaultProps: {
				heading: "What we offer",
				columns: "3",
				cardSurface: "default",
				headingColor: "inherit",
				bodyColor: "inherit",
				textScale: "default",
				spacing: "default",
				width: "default",
				cards: [
					{ title: "Support", body: "Practical help that adapts to how your brain works.", imageSrc: "", imageAlt: "", linkLabel: "", linkHref: "" },
					{ title: "Co-advocacy", body: "Speaking with confidence inside rooms where you are often the only one who looks or thinks like you.", imageSrc: "", imageAlt: "", linkLabel: "", linkHref: "" },
					{ title: "Practical skills", body: "Systems, routines, and tools that lower the daily cognitive load.", imageSrc: "", imageAlt: "", linkLabel: "", linkHref: "" },
				],
			},
			render: ({ id, heading, columns, cardSurface, headingColor, bodyColor, textScale, spacing, width, cards }) => (
				<section className={cx("puck-band", "puck-band--default", headingColorClass(headingColor, "default"), bodyColorClass(bodyColor, "default"), sectionMods({ textScale, spacing, width }))} aria-labelledby={`${id}-h`}>
					<div className="puck-container">
						<h2 id={`${id}-h`}>{heading}</h2>
						<div className={cx("puck-cards", columns && `puck-cols--${columns}`)}>
							{(cards ?? []).map((card, i) => {
								const cardHref = safeHref(card.linkHref);
								return (
									<div className={cx("puck-card", cardSurface === "navy" && "puck-card--navy")} key={i}>
										<h3>{card.title}</h3>
										<RichValue value={card.body} className="puck-rich" />
										{card.imageSrc && <img className="puck-card-media" src={card.imageSrc} alt={card.imageAlt || ""} loading="lazy" decoding="async" {...imageDims(card.imageSrc)} />}
										{cardHref && card.linkLabel && (
											<a className="puck-btn puck-btn--card" href={cardHref}>
												{card.linkLabel}
											</a>
										)}
									</div>
								);
							})}
						</div>
					</div>
				</section>
			),
		},

		FaqSection: {
			label: "FAQ (H2 + accordion)",
			fields: {
				heading: { type: "text", label: "Section heading (H2)", contentEditable: true },
				headingColor: HEADING_COLOR_FIELD,
				bodyColor: BODY_COLOR_FIELD,
				textScale: SCALE_FIELD,
				spacing: SPACE_FIELD,
				width: WIDTH_FIELD,
				items: {
					type: "array",
					label: "Questions",
					getItemSummary: (item) => item.question?.slice(0, 48) || "Question",
					arrayFields: {
						question: { type: "text", label: "Question" },
						answer: { type: "textarea", label: "Answer" },
					},
				},
			},
			defaultProps: {
				heading: "Frequently asked questions",
				headingColor: "inherit",
				bodyColor: "inherit",
				textScale: "default",
				spacing: "default",
				width: "default",
				items: [
					{
						question: "What is co-advocacy?",
						answer: "A practical partnership where someone helps you speak up, prepare, and advocate in settings that were not designed for you.",
					},
				],
			},
			render: ({ id, heading, headingColor, bodyColor, textScale, spacing, width, items }) => (
				<section className={cx("puck-band", "puck-band--default", headingColorClass(headingColor, "default"), bodyColorClass(bodyColor, "default"), sectionMods({ textScale, spacing, width }))} aria-labelledby={`${id}-h`}>
					<div className="puck-container">
						<h2 id={`${id}-h`}>{heading}</h2>
						<div className="puck-faq">
							{(items ?? []).map((item, i) => (
								<details key={i}>
									<summary>{item.question}</summary>
									<div className="puck-faq-answer">
										<p>{item.answer}</p>
									</div>
								</details>
							))}
						</div>
					</div>
				</section>
			),
		},

		QuoteSection: {
			label: "Quote (H2 + attribution)",
			fields: {
				heading: { type: "text", label: "Section heading (H2)", contentEditable: true },
				quote: RICH_FIELD("Quote text (rich text)"),
				author: { type: "text", label: "Author name (optional)", contentEditable: true },
				role: { type: "text", label: "Role / organization (optional)", contentEditable: true },
				surface: SURFACE_FIELD(),
				headingColor: HEADING_COLOR_FIELD,
				bodyColor: BODY_COLOR_FIELD,
				textScale: SCALE_FIELD,
				spacing: SPACE_FIELD,
				width: WIDTH_FIELD,
			},
			defaultProps: {
				heading: "What people say",
				quote: "<p>Finally someone who gets it — the room is designed for neurotypical people, and it shows.</p>",
				author: "",
				role: "",
				surface: "default",
				headingColor: "inherit",
				bodyColor: "inherit",
				textScale: "default",
				spacing: "default",
				width: "narrow",
			},
			render: ({ id, heading, quote, author, role, surface, headingColor, bodyColor, textScale, spacing, width }) => {
				const hasHeading = typeof heading === "string" && heading.trim() !== "";
				return (
				<section className={cx("puck-band", bandClass(surface), headingColorClass(headingColor, surface), bodyColorClass(bodyColor, surface), sectionMods({ textScale, spacing, width }))} aria-labelledby={hasHeading ? `${id}-h` : undefined}>
					<div className="puck-container">
						{hasHeading && <h2 id={`${id}-h`}>{heading}</h2>}
						<figure className="puck-quote">
							<blockquote>
								<RichValue value={quote} />
							</blockquote>
							{(author || role) && (
								<figcaption>
									<strong>{author}</strong>
									{role ? `, ${role}` : null}
								</figcaption>
							)}
						</figure>
					</div>
				</section>
				);
			},
		},

		CtaSection: {
			label: "Call to action (optional H2)",
			fields: {
				heading: { type: "text", label: "Section heading (H2, optional)", contentEditable: true },
				body: RICH_FIELD("Supporting text (rich text, optional)"),
				linkLabel: { type: "text", label: "Action link label", contentEditable: true },
				linkHref: { type: "text", label: "Action link URL (e.g. /contact)" },
				surface: SURFACE_FIELD(),
				headingColor: HEADING_COLOR_FIELD,
				bodyColor: BODY_COLOR_FIELD,
				textScale: SCALE_FIELD,
				spacing: SPACE_FIELD,
				width: WIDTH_FIELD,
			},
			defaultProps: {
				heading: "Ready to talk?",
				body: "<p>If any of this sounds like your corner of the internet, I'd love to hear about it.</p>",
				linkLabel: "Get in touch",
				linkHref: "/contact",
				surface: "navy",
				headingColor: "inherit",
				bodyColor: "inherit",
				textScale: "default",
				spacing: "default",
				width: "default",
			},
			render: ({ id, heading, body, linkLabel, linkHref, surface, headingColor, bodyColor, textScale, spacing, width }) => {
				const href = safeHref(linkHref);
				const hasHeading = typeof heading === "string" && heading.trim() !== "";
				const hasBody = typeof body === "string" && body.trim() !== "";
				return (
					<section className={cx("puck-band", bandClass(surface), headingColorClass(headingColor, surface), bodyColorClass(bodyColor, surface), "puck-cta", sectionMods({ textScale, spacing, width }))} aria-labelledby={hasHeading ? `${id}-h` : undefined}>
						<div className="puck-container">
							{hasHeading && <h2 id={`${id}-h`}>{heading}</h2>}
							{hasBody && <RichValue value={body} />}
							{href && (
								<div className="puck-actions">
									<a className="puck-btn" href={href}>
										{linkLabel}
									</a>
								</div>
							)}
						</div>
					</section>
				);
			},
		},

		ContactFormSection: {
			label: "Contact form (locked)",
			fields: {
				heading: { type: "text", label: "Section heading (H2, optional)", contentEditable: true },
				surface: SURFACE_FIELD(),
				headingColor: HEADING_COLOR_FIELD,
				textScale: SCALE_FIELD,
				spacing: SPACE_FIELD,
				width: WIDTH_FIELD,
			},
			defaultProps: {
				heading: "Send a Note",
				surface: "default",
				headingColor: "inherit",
				textScale: "default",
				spacing: "default",
				width: "default",
			},
			// The canvas shows a shell, not the real form — the live form is locked
			// markup (src/components/ContactForm.astro) rendered on the published page,
			// so duplicating it in React would invite drift between the two.
			render: ({ id, heading, surface, headingColor, textScale, spacing, width }) => {
				const hasHeading = typeof heading === "string" && heading.trim() !== "";
				return (
					<section className={cx("puck-band", bandClass(surface), headingColorClass(headingColor, surface), sectionMods({ textScale, spacing, width }))} aria-labelledby={hasHeading ? `${id}-h` : undefined}>
						<div className="puck-container">
							{hasHeading && <h2 id={`${id}-h`}>{heading}</h2>}
							<div className="puck-form-shell" role="img" aria-label="Contact form — locked; rendered on the published page">
								<span className="puck-form-shell__label">Contact form (locked)</span>
								<span className="puck-form-shell__note">Fields are fixed (locked) — the live form renders on the published page.</span>
							</div>
						</div>
					</section>
				);
			},
		},

		ColsSection: {
			label: "Text grid (2/3 columns of heading+body pairs)",
			fields: {
				heading: { type: "text", label: "Section heading (H2, optional)", contentEditable: true },
				columns: {
					type: "radio",
					label: "Columns",
					options: [
						{ label: "2", value: "2" },
						{ label: "3", value: "3" },
					],
				},
				items: {
					type: "array",
					label: "Heading+body pairs",
					getItemSummary: (item) => item.heading?.slice(0, 48) || "Pair",
					arrayFields: {
						heading: { type: "text", label: "Pair heading (H2)", contentEditable: true },
						body: RICH_FIELD("Pair body (rich text)"),
					},
				},
				surface: SURFACE_FIELD(),
				headingColor: HEADING_COLOR_FIELD,
				bodyColor: BODY_COLOR_FIELD,
				textScale: SCALE_FIELD,
				spacing: SPACE_FIELD,
				width: WIDTH_FIELD,
			},
			defaultProps: {
				heading: "",
				columns: "2",
				items: [
					{ heading: "Pair heading", body: "<p>First pair body goes here.</p>" },
					{ heading: "Pair heading", body: "<p>Second pair body goes here.</p>" },
				],
				surface: "default",
				headingColor: "inherit",
				bodyColor: "inherit",
				textScale: "default",
				spacing: "default",
				width: "default",
			},
			render: ({ id, heading, columns, items, surface, headingColor, bodyColor, textScale, spacing, width }) => {
				const hasHeading = typeof heading === "string" && heading.trim() !== "";
				const pairs = (Array.isArray(items) ? items : []).filter(
					(it) => it && typeof it === "object" && String(it.heading ?? "").trim() !== "",
				);
				const per = Math.ceil(pairs.length / Number(columns === "3" ? 3 : 2));
				const colChunks: typeof pairs[] = [];
				for (let i = 0; i < pairs.length; i += per) colChunks.push(pairs.slice(i, i + per));
				return (
					<section className={cx("puck-band", bandClass(surface), headingColorClass(headingColor, surface), bodyColorClass(bodyColor, surface), sectionMods({ textScale, spacing, width }))} aria-labelledby={hasHeading ? `${id}-h` : undefined}>
						<div className="puck-container">
							{hasHeading && <h2 id={`${id}-h`}>{heading}</h2>}
							<div className={cx("puck-cols", columns === "3" ? "puck-cols--3" : "puck-cols--2")}>
								{colChunks.map((chunk, ci) => (
									<div className="puck-cols-col" key={ci}>
										{chunk.map((pair, i) => (
											<div className="puck-cols-item" key={i}>
												<h2>{pair.heading}</h2>
												<RichValue value={pair.body} />
											</div>
										))}
									</div>
								))}
							</div>
						</div>
					</section>
				);
			},
		},
	},
};
