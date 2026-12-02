// Shared CTA helper for typed-copy pages: builds the Cta.astro node (align + one item)
// with the label field's edit attributes so the inline toolbar can live-edit the button text.
// The href stays form-edited as a separate typed field (it is shown in an attribute).
import type { Copy } from "./copy";

export interface CtaNode {
	align: string;
	items: Array<{
		label: string;
		href: string;
		style: string;
		edit: Readonly<Record<string, string>>;
	}>;
}

export function ctaNode(copy: Copy, suffix: string, style: string): CtaNode {
	return {
		align: "center",
		items: [
			{
				label: copy.t(`${suffix}_cta_label`),
				href: copy.t(`${suffix}_cta_href`),
				style,
				edit: copy.edit(`${suffix}_cta_label`),
			},
		],
	};
}
