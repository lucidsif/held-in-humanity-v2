interface CtaItem {
	label: string;
	href: string;
	style?: string;
}

interface CtaProps {
	node: { align?: string; items?: CtaItem[] };
}

function btnClass(style?: string) {
	if (style === "wire") return "btn--wire";
	if (style === "cream") return "btn--cream";
	if (style === "outline") return "btn--outline";
	return "btn--flat";
}

/**
 * Inline CTA block (a leaf `cta` type nested inside a band/row's standard
 * Portable Text children). Rendered by astro-portabletext via
 * `components={{ type: { cta: Cta } }}`.
 */
export default function Cta({ node }: CtaProps) {
	const align = node.align || "left";
	const items = node.items || [];
	return (
		<div className={`cta cta--${align}`}>
			{items.map((b, i) => (
				<a key={i} className={`btn ${btnClass(b.style)}`} href={b.href}>
					{b.label}
				</a>
			))}
		</div>
	);
}
