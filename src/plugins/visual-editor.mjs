/**
 * Visual Editor plugin — registers the site's custom blocks as flat, geometry-only
 * Portable Text blocks in the admin slash menu (Phase 1 of docs/visual-editor.html).
 *
 * Admin affordances only: no hooks, routes, storage, or `componentsEntry`.
 * The site's renderer (src/components/PageContent.astro + the component files)
 * stays the single rendering authority; this plugin only makes the blocks
 * insertable and editable via the Block Kit form in the admin.
 *
 * Registration strategy (flat fields only):
 * - `cta`, `figure`, `cards` — flat fields that map to the renderer's shape
 *   (a small normalization runs in PageContent.astro for media/alt strings).
 * - `band`, `row`, `cols` — container blocks with geometry fields only. Nested
 *   Portable Text children are NOT editable through the plugin (no documented
 *   nested-PT field type) and must be edited in code — see docs/visual-editor.html.
 *
 * Deliberately NOT registered:
 * - `contact_form` — a fixed marker the renderer places in exactly one spot;
 *   an editor-facing slash-menu insert of it would be misleading.
 * - `textColor` / `headingColor` — per-block field-level fields on the stock
 *   block type, not a block; would need admin internals to register. Stay
 *   code-side.
 * - `cols.widths` — no number-list element type exists; geometry stays
 *   code-side.
 * - `figure` hero-overlay children — the dark overlay is a renderer-only
 *   treatment; the overlay heading children stay code-side.
 */
import { fileURLToPath } from "node:url";
import { definePlugin } from "emdash";

const BLOCK_SHAPE_NOTE =
	"Geometry fields only. Nested text children are not editable from the admin — edit those in src/components or in the code.";

const BAND_VARIANTS = [
	{ label: "White", value: "white" },
	{ label: "Navy", value: "navy" },
	{ label: "Cream", value: "cream" },
	{ label: "Teal", value: "teal" },
];
const BUTTON_STYLES = [
	{ label: "Flat", value: "flat" },
	{ label: "Cream", value: "cream" },
	{ label: "Outline", value: "outline" },
	{ label: "Wire", value: "wire" },
];

export function createPlugin() {
	return definePlugin({
		id: "visual-editor",
		version: "1.0.0",
		displayName: "Visual Editor",
		description:
			"Registers the site's custom blocks (cta, figure, cards, band, row, cols) as flat-geometry blocks in the admin slash menu. Nested children stay code-side.",
		capabilities: [],
		admin: {
			portableTextBlocks: [
				{
					type: "cta",
					label: "Call to action",
					category: "Sections",
					description: "One or more buttons linking to pages",
					fields: [
						{
							type: "repeater",
							action_id: "items",
							label: "Buttons",
							item_label: "Button",
							fields: [
								{ type: "text_input", action_id: "label", label: "Label" },
								{ type: "text_input", action_id: "href", label: "Link URL" },
								{ type: "select", action_id: "style", label: "Style", options: BUTTON_STYLES },
							],
						},
						{
							type: "select",
							action_id: "align",
							label: "Alignment",
							options: [
								{ label: "Left", value: "left" },
								{ label: "Center", value: "center" },
								{ label: "Full width", value: "block" },
							],
						},
					],
				},
				{
					type: "figure",
					label: "Image",
					category: "Media",
					description: "Image band with caption",
					fields: [
						{ type: "media_picker", action_id: "media", label: "Image", mime_type_filter: "image/" },
						{ type: "text_input", action_id: "alt", label: "Alt text" },
						{ type: "text_input", action_id: "caption", label: "Caption" },
						{
							type: "select",
							action_id: "align",
							label: "Alignment",
							options: [
								{ label: "Center", value: "center" },
								{ label: "Left", value: "left" },
								{ label: "Right", value: "right" },
							],
						},
						{
							type: "toggle",
							action_id: "hero",
							label: "Full-bleed hero",
							description: "Full-width photo band (the overlay heading treatment is not editable here)",
						},
					],
				},
				{
					type: "cards",
					label: "Card grid",
					category: "Sections",
					description: "Heading over a grid of service cards",
					fields: [
						{ type: "text_input", action_id: "heading", label: "Heading" },
						{
							type: "repeater",
							action_id: "columns",
							label: "Cards",
							item_label: "Card",
							fields: [
								{ type: "text_input", action_id: "heading", label: "Heading" },
								{ type: "text_input", action_id: "body", label: "Body", multiline: true },
								{ type: "media_picker", action_id: "image", label: "Image", mime_type_filter: "image/" },
								{ type: "text_input", action_id: "image_alt", label: "Alt text" },
								{ type: "text_input", action_id: "cta_label", label: "Button label" },
								{ type: "text_input", action_id: "cta_href", label: "Button link" },
								{ type: "select", action_id: "cta_style", label: "Button style", options: BUTTON_STYLES },
							],
						},
					],
				},
				{
					type: "band",
					label: "Colour band",
					category: "Sections",
					description: BLOCK_SHAPE_NOTE,
					fields: [
						{ type: "select", action_id: "variant", label: "Colour", options: BAND_VARIANTS },
						{
							type: "select",
							action_id: "align",
							label: "Text alignment",
							options: [
								{ label: "Left", value: "left" },
								{ label: "Centered", value: "center" },
							],
						},
						{
							type: "select",
							action_id: "width",
							label: "Width",
							options: [
								{ label: "Full width", value: "default" },
								{ label: "Narrow", value: "narrow" },
							],
						},
						{ type: "number_input", action_id: "padTop", label: "Top padding (px)", min: 0 },
						{ type: "number_input", action_id: "padBottom", label: "Bottom padding (px)", min: 0 },
					],
				},
				{
					type: "row",
					label: "Image + text row",
					category: "Sections",
					description: BLOCK_SHAPE_NOTE,
					fields: [
						{ type: "select", action_id: "variant", label: "Colour", options: BAND_VARIANTS },
						{ type: "media_picker", action_id: "media", label: "Image", mime_type_filter: "image/" },
						{ type: "text_input", action_id: "alt", label: "Alt text" },
						{
							type: "select",
							action_id: "mediaSide",
							label: "Image side",
							options: [
								{ label: "Left", value: "left" },
								{ label: "Right", value: "right" },
							],
						},
						{ type: "number_input", action_id: "mediaWidth", label: "Image width (px)", min: 0 },
						{ type: "number_input", action_id: "mediaHeight", label: "Image height (px)", min: 0 },
						{ type: "number_input", action_id: "gap", label: "Gap (px)", min: 0 },
						{
							type: "toggle",
							action_id: "hero",
							label: "Hero variant",
						},
						{ type: "number_input", action_id: "padTop", label: "Top padding (px)", min: 0 },
						{ type: "number_input", action_id: "padBottom", label: "Bottom padding (px)", min: 0 },
					],
				},
				{
					type: "cols",
					label: "Columns",
					category: "Sections",
					description: BLOCK_SHAPE_NOTE,
					fields: [
						{ type: "select", action_id: "variant", label: "Colour", options: BAND_VARIANTS },
						{ type: "number_input", action_id: "gap", label: "Gap (px)", min: 0 },
						{ type: "number_input", action_id: "padTop", label: "Top padding (px)", min: 0 },
						{ type: "number_input", action_id: "padBottom", label: "Bottom padding (px)", min: 0 },
					],
				},
			],
		},
	});
}

export function visualEditor() {
	return {
		id: "visual-editor",
		version: "1.0.0",
		entrypoint: fileURLToPath(import.meta.url),
		format: "native",
		options: {},
		capabilities: [],
	};
}

export default visualEditor;
