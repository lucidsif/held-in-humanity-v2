/**
 * Docs — in-admin documentation for this site.
 *
 * Renders the static docs/ HTML files inside a sandboxed iframe. The docs
 * are grouped by audience ("everyone" = guides with distinct parts for each
 * audience, "for editors" = plain-language, "for developers" = build/architecture
 * reference; the codebase course lives here too) so a non-technical user lands
 * in the right half of the list. Doc metadata here is kept in sync with the route map in
 * docs.mjs (same keys).
 *
 * The iframe uses srcDoc (not a public URL) so the docs never become part of
 * the public site: the HTML is fetched from the private route (apiFetch adds
 * the CSRF header) and rendered in a sandboxed document — scripts run, but
 * the iframe has no access to admin cookies or the document.
 */
import * as React from "react";
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";

interface DocMeta {
	key: string;
	title: string;
	audience: "both" | "editors" | "developers";
	description: string;
}

const DOCS: DocMeta[] = [
	{
		key: "index",
		title: "Documentation index",
		audience: "both",
		description:
			"Master map: who owns what, the whole doc map, and the official external resources.",
	},
	{
		key: "handoff",
		title: "Handoff & keep-going guide",
		audience: "editors",
		description:
			"Plain-language handoff: what was done, why, what is live, how to keep the site strong.",
	},
	{
		key: "how-it-was-built",
		title: "How this site was built",
		audience: "both",
		description:
			"The people behind the site, the local AI models used, the guardrails that kept work private, and how to take over.",
	},
	{
		key: "emdash-cms",
		title: "The CMS behind your site",
		audience: "both",
		description:
			"What EmDash is — the plain-language version for you, plus the technical contract for builders.",
	},
	{
		key: "visual-editor",
		title: "Visual editor — what you can change",
		audience: "both",
		description:
			"Plain-language editor guide plus the technical Puck contract — what is editable today.",
	},
	{
		key: "security",
		title: "Security",
		audience: "both",
		description:
			"What keeps the site safe — what you should do, and what the build enforces.",
	},
	{
		key: "accessibility",
		title: "Accessibility",
		audience: "both",
		description:
			"The WCAG AA promise, how it is checked, and what the editor can do.",
	},
	{
		key: "site-architecture",
		title: "Site architecture",
		audience: "developers",
		description: "How the site works — blocks, data flow, commands, ports, gotchas.",
	},
	{
		key: "wp-vs-emdash",
		title: "WordPress vs EmDash",
		audience: "both",
		description:
			"The two builds, side by side — measured: folder size, LOC, plugins, performance, attack surface.",
	},
	{
		key: "deploy",
		title: "Deploy your site yourself",
		audience: "both",
		description:
			"How to put the site online on your own Cloudflare account — or your own server.",
	},
	{
		key: "fresh-clone",
		title: "Fresh clone — take it over yourself",
		audience: "both",
		description:
			"Exact steps to clone, build and deploy the site from scratch — the keys you need, where to get each one, and how.",
	},
	{
		key: "course",
		title: "Codebase course — five vertical slices",
		audience: "developers",
		description:
			"Interactive course through the codebase — edge worker, SSR content, the Puck layer, the sandboxed form, checks and releases.",
	},
	{
		key: "performance",
		title: "Performance — measured budgets, the cache, the gates",
		audience: "both",
		description:
			"What the site spends, the numbers it must stay inside (perf:gate + CI budget), how the edge cache keeps it fast, and what has to stay true when adding a page or a dependency.",
	},
];

const AUDIENCE_LABELS: Record<DocMeta["audience"], string> = {
	both: "Everyone",
	editors: "For editors — plain language",
	developers: "For developers",
};

const AUDIENCE_ORDER: DocMeta["audience"][] = ["both", "editors", "developers"];

const AUDIENCE_BADGE: Record<DocMeta["audience"], { label: string; bg: string; fg: string }> = {
	both: { label: "Everyone", bg: "#b45309", fg: "#ffffff" },
	editors: { label: "Editors · no jargon", bg: "#0f5f6e", fg: "#ffffff" },
	developers: { label: "Developers", bg: "#1e293b", fg: "#e2e8f0" },
};

// Neutral admin chrome — the site's admin design system owns the page shell;
// this page keeps its own badges and iframe so it stays readable in both
// light and dark admin themes.
const shell: React.CSSProperties = {
	display: "flex",
	height: "100%",
	minHeight: "70vh",
	background: "var(--color-bg, #ffffff)",
	color: "var(--color-fg, #0b1524)",
	borderRadius: "12px",
	overflow: "hidden",
	border: "1px solid rgba(0,0,0,0.08)",
};

const sidebar: React.CSSProperties = {
	width: "280px",
	flexShrink: 0,
	borderRight: "1px solid rgba(0,0,0,0.08)",
	background: "rgba(0,0,0,0.02)",
	overflowY: "auto",
	padding: "16px 12px",
	display: "flex",
	flexDirection: "column",
	gap: "18px",
};

const groupLabel: React.CSSProperties = {
	fontSize: "11px",
	fontWeight: 700,
	letterSpacing: "0.08em",
	textTransform: "uppercase",
	color: "rgba(0,0,0,0.45)",
	margin: "0 0 6px",
};

const itemButton = (active: boolean): React.CSSProperties => ({
	display: "block",
	width: "100%",
	textAlign: "left",
	background: active ? "rgba(0,0,0,0.06)" : "transparent",
	border: "1px solid " + (active ? "rgba(0,0,0,0.16)" : "transparent"),
	borderRadius: "8px",
	padding: "10px 10px 9px",
	cursor: "pointer",
	marginBottom: "4px",
	color: "inherit",
});

function DocsPage() {
	const [key, setKey] = React.useState(DOCS[0].key);
	const iframeRef = React.useRef<HTMLIFrameElement | null>(null);
	// Deep link: ?page=<key> selects the doc on load (used by the doc-map
	// links in index.html, which point at this deployment).
	React.useEffect(() => {
		const param = new URLSearchParams(window.location.search).get("page");
		if (param && DOCS.some((d) => d.key === param)) setKey(param);
	}, []);
	// The doc map inside the sandboxed iframe asks the parent to switch the
	// doc in place (the iframe can't navigate its own URL).
	React.useEffect(() => {
		const handler = (event: MessageEvent) => {
			// event.source is the iframe's contentWindow — compare against that,
			// not the element (the two are never equal, which silently killed
			// every doc-map navigation inside the admin iframe).
			if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
			const d = event.data;
			if (d && d.type === "docs:navigate" && typeof d.key === "string" && DOCS.some((x) => x.key === d.key)) {
				setKey(d.key);
			}
		};
		window.addEventListener("message", handler);
		return () => window.removeEventListener("message", handler);
	}, []);
	// Keep the URL's ?page= in sync so a sidebar selection is shareable.
	React.useEffect(() => {
		const url = new URL(window.location.href);
		url.searchParams.set("page", key);
		window.history.replaceState(null, "", url);
	}, [key]);
	const [doc, setDoc] = React.useState<{ title: string; html: string } | null>(null);
	const [error, setError] = React.useState<string | null>(null);
	const [loading, setLoading] = React.useState(true);
	const [attempt, setAttempt] = React.useState(0);

	React.useEffect(() => {
		let alive = true;
		setLoading(true);
		setError(null);
		setDoc(null);
		(async () => {
			try {
				const res = await apiFetch(`/_emdash/api/plugins/docs/html?page=${encodeURIComponent(key)}`);
				const data = await parseApiResponse<{ title: string; html: string }>(res, "Could not load the doc.");
				if (!alive) return;
				setDoc({ title: data.title, html: data.html });
			} catch (err) {
				if (!alive) return;
				setError(err instanceof Error ? err.message : String(err));
			} finally {
				if (alive) setLoading(false);
			}
		})();
		return () => { alive = false; };
	}, [key, attempt]);

	const activeMeta = DOCS.find((d) => d.key === key);

	return (
		<div style={shell}>
			<nav aria-label="Docs" style={sidebar}>
				<div style={{ display: "flex", flexDirection: "column", gap: "4px", padding: "0 2px 12px", borderBottom: "1px solid rgba(0,0,0,0.08)" }}>
					<h1 style={{ fontSize: "15px", fontWeight: 700, margin: 0, letterSpacing: "-0.01em" }}>Docs</h1>
					<p style={{ fontSize: "12px", lineHeight: 1.5, color: "rgba(0,0,0,0.55)", margin: 0 }}>
						This site&rsquo;s living guides. Pick the right audience before you start.
					</p>
				</div>
				{AUDIENCE_ORDER.map((audience) => (
					<div key={audience}>
						<p style={groupLabel}>{AUDIENCE_LABELS[audience]}</p>
						{DOCS.filter((d) => d.audience === audience).map((d) => (
							<button
								key={d.key}
								type="button"
								onClick={() => setKey(d.key)}
								aria-current={d.key === key ? "page" : undefined}
								aria-label={`${d.title} — ${AUDIENCE_LABELS[d.audience]}`}
								style={itemButton(d.key === key)}
							>
								<span style={{ display: "block", fontSize: "13px", fontWeight: 600, lineHeight: 1.3 }}>
									{d.title}
								</span>
								<span style={{ display: "block", fontSize: "11px", lineHeight: 1.45, color: "rgba(0,0,0,0.5)", marginTop: "4px" }}>
									{d.description}
								</span>
								<span
									style={{
										display: "inline-block",
										marginTop: "7px",
										fontSize: "10px",
										fontWeight: 700,
										letterSpacing: "0.05em",
										textTransform: "uppercase",
										padding: "3px 7px",
										borderRadius: "999px",
										background: AUDIENCE_BADGE[d.audience].bg,
										color: AUDIENCE_BADGE[d.audience].fg,
									}}
								>
									{AUDIENCE_BADGE[d.audience].label}
								</span>
							</button>
						))}
					</div>
				))}
			</nav>

			<div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
				<div
					style={{
						display: "flex",
						alignItems: "center",
						gap: "10px",
						padding: "12px 18px",
						borderBottom: "1px solid rgba(0,0,0,0.08)",
						fontSize: "13px",
						minWidth: 0,
					}}
				>
					<span style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
						{activeMeta?.title}
					</span>
					<span
						style={{
							marginLeft: "auto",
							fontSize: "10px",
							fontWeight: 700,
							letterSpacing: "0.05em",
							textTransform: "uppercase",
							padding: "4px 9px",
							borderRadius: "999px",
							background: activeMeta ? AUDIENCE_BADGE[activeMeta.audience].bg : "transparent",
							color: activeMeta ? AUDIENCE_BADGE[activeMeta.audience].fg : "inherit",
							flexShrink: 0,
						}}
					>
						{activeMeta ? AUDIENCE_BADGE[activeMeta.audience].label : ""}
					</span>
				</div>

				<div style={{ flex: 1, minHeight: 0, position: "relative" }}>
					{loading && (
						<div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "rgba(0,0,0,0.45)", fontSize: "13px" }}>
							Loading…
						</div>
					)}
					{error && (
						<div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", gap: "12px", alignItems: "center", justifyContent: "center", padding: "24px", textAlign: "center" }}>
							<p style={{ fontSize: "13px", color: "#b42318", margin: 0, maxWidth: "46ch" }}>{error}</p>
							<button
								type="button"
								onClick={() => setAttempt((n) => n + 1)}
								style={{ padding: "8px 16px", borderRadius: "8px", border: "1px solid rgba(0,0,0,0.2)", background: "transparent", cursor: "pointer", fontSize: "13px" }}
							>
								Try again
							</button>
						</div>
					)}
					{doc && !error && (
						<iframe
							ref={iframeRef}
							title={doc.title}
							srcDoc={doc.html}
							sandbox="allow-scripts"
							style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: "none", background: "#fff" }}
						/>
					)}
				</div>
			</div>
		</div>
	);
}

export const pages: Record<string, React.ComponentType> = {
	"/": DocsPage,
};
