interface CardColumn {
	heading?: string;
	body?: string;
	image?: { src: string; alt?: string };
	cta?: { label: string; href: string; style?: string };
}

interface CardsProps {
	node: { heading?: string; columns?: CardColumn[] };
}

function btnClass(style?: string) {
	if (style === "wire") return "btn--wire";
	if (style === "cream") return "btn--cream";
	if (style === "outline") return "btn--outline";
	return "btn--flat";
}

/**
 * `cards` block — a centred title over a grid of service cards.
 * Rendered two ways: top-level in PageContent, and nested inside a
 * band/row's Portable Text children (the live homepage-2 data nests it
 * in a cream band), so it is registered in `innerComponents` too.
 *
 * Card column order matches the WP reference: heading, body, CTA
 * button, then the photo full-bleed at the card bottom.
 */
export default function Cards({ node }: CardsProps) {
	const { heading, columns = [] } = node;
	return (
		<div className="cards">
			{heading && <h2 className="cards__title">{heading}</h2>}
			<div className="cards__grid">
				{columns.map((c, i) => (
					<article className="card" key={i}>
						{c.heading && <h3 className="card__title">{c.heading}</h3>}
						{c.body && <p className="card__body">{c.body}</p>}
						{c.cta?.href && (
							<a
								className={`btn ${btnClass(c.cta.style)}`}
								href={c.cta.href}
							>
								{c.cta.label}
							</a>
						)}
						{c.image?.src && (
							<div className="card__media">
								<img
									src={c.image.src}
									alt={c.image.alt || ""}
									loading="lazy"
								/>
							</div>
						)}
					</article>
				))}
			</div>
		</div>
	);
}
