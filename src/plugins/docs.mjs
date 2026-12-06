/**
 * Docs plugin — serves this site's HTML documentation inside the admin.
 *
 * The docs are the static HTML files in docs/ (index, handoff, emdash-cms, visual-editor,
 * security, accessibility, site-architecture, wp-vs-emdash, deploy, fresh-clone, course). They are authored as standalone documents once and rendered
 * verbatim inside a sandboxed iframe on the admin's "Docs" page — so the
 * docs are only reachable by signed-in admins and never leak into the public
 * site or the navigation.
 *
 * Audience split (enforced in docs-admin.tsx):
 * - "both" — guides with distinct parts for each audience (index, CMS, visual editor,
 *   security, accessibility, wp-vs-emdash, deploy, fresh-clone).
 * - "editors" — plain-language guides a non-technical editor can use.
 * - "developers" — architecture/tradeoff docs for the builder/owner; the course.
 *
 * Registration: adminEntry (descriptor, passed from astro.config.mjs like the
 * puck plugin) + admin.entry (runtime) + pages[]; the admin module exports
 * `pages: { "/": <DocsPage> }` — the key must match the declared page path.
 * A private route serves the HTML on demand via apiFetch (which adds the
 * X-EmDash-Request CSRF header), keeping the raw docs out of the admin bundle.
 *
 * The admin entry is NOT computed in this module: it is passed by
 * astro.config.mjs (vite context, where import.meta.url is a file URL). This
 * module is also bundled and evaluated for the production worker, where
 * import.meta.url is not a valid file/URL and new URL(...) throws during
 * module evaluation — which is exactly what broke the first production build.
 *
 * Keep this file and src/plugins/docs-admin.tsx in sync: both list the docs.
 */
import { fileURLToPath } from "node:url";
import { definePlugin, definePluginRoute, PluginRouteError } from "emdash";

const DOCS = {
	"index": {
		title: "Documentation index",
		audience: "both",
		description:
			"Master map of every guide — who owns what, where to go, and the official external resources.",
	},
	"handoff": {
		title: "Handoff & keep-going guide",
		audience: "editors",
		description:
			"Plain-language handoff: what was done, why, what is live, how to keep the site strong.",
	},
	"emdash-cms": {
		title: "The CMS behind your site",
		audience: "both",
		description:
			"What EmDash is — the plain-language version for you, plus the technical contract for builders.",
	},
	"visual-editor": {
		title: "Visual editor — what you can change",
		audience: "both",
		description:
			"Plain-language editor guide plus the technical Puck contract — what is editable today.",
	},
	"security": {
		title: "Security",
		audience: "both",
		description:
			"What keeps the site safe — what you should do, and what the build enforces.",
	},
	"accessibility": {
		title: "Accessibility",
		audience: "both",
		description:
			"The WCAG AA promise, how it is checked, and what the editor can do.",
	},
	"site-architecture": {
		title: "Site architecture",
		audience: "developers",
		description: "How the site works — blocks, data flow, commands, ports, gotchas.",
	},
	"wp-vs-emdash": {
		title: "WordPress vs EmDash",
		audience: "both",
		description:
			"Honest tradeoffs for accessibility-first sites — security, a11y, performance, cost, the port decision.",
	},
	"deploy": {
		title: "Deploy your site yourself",
		audience: "both",
		description:
			"How to put the site online on your own Cloudflare account — or your own server.",
	},
	"fresh-clone": {
		title: "Fresh clone — take it over yourself",
		audience: "both",
		description:
			"Exact steps to clone, build and deploy the site from scratch — the keys you need, where to get each one, and how.",
	},
	"course": {
		title: "Codebase course — five vertical slices",
		audience: "developers",
		description:
			"Interactive course through the codebase — edge worker, SSR content, the Puck layer, the sandboxed form, checks and releases.",
	},
};

// Heavy imports (the raw HTML files) are request-time only — the plugin module
// is loaded by the config loader, where ?raw and the SSR virtual modules do
// not resolve. See docs.mjs's sibling plugins for the same pattern.
const htmlRoute = definePluginRoute({
	methods: ["GET"],
	async handler(ctx) {
		const url = new URL(ctx.request.url);
		const page = url.searchParams.get("page") ?? "index";
		const doc = DOCS[page];
		if (!doc) {
			throw new PluginRouteError("NOT_FOUND", "Unknown doc.", 404);
		}
		// Static imports so Vite can bundle each raw HTML file.
		const html =
			page === "index"
				? (await import("../../docs/index.html?raw")).default
				: page === "handoff"
					? (await import("../../docs/handoff.html?raw")).default
					: page === "emdash-cms"
						? (await import("../../docs/emdash-cms.html?raw")).default
						: page === "visual-editor"
							? (await import("../../docs/visual-editor.html?raw")).default
							: page === "security"
								? (await import("../../docs/security.html?raw")).default
								: page === "accessibility"
									? (await import("../../docs/accessibility.html?raw")).default
									: page === "site-architecture"
										? (await import("../../docs/site-architecture.html?raw")).default
										: page === "wp-vs-emdash"
											? (await import("../../docs/wp-vs-emdash.html?raw")).default
											: page === "fresh-clone"
							? (await import("../../docs/fresh-clone.html?raw")).default
							: page === "course"
								? (await import("../../docs/course.html?raw")).default
								: (await import("../../docs/deploy.html?raw")).default;
		return { ...doc, html };
	},
});

function buildDefinition(options) {
	return {
		id: "docs",
		version: "1.0.0",
		displayName: "Docs",
		description:
			"In-admin documentation — the documentation index, plain-language editor guides, plain+technical reference, and the site architecture.",
		capabilities: [],
		admin: {
			entry: options.adminEntry,
			pages: [{ path: "/", label: "Docs", icon: "book-open", group: "Docs" }],
		},
		routes: {
			html: htmlRoute,
		},
	};
}

/**
 * Called by EmDash's generated plugins module at runtime, with the descriptor's
 * `options` JSON-round-tripped. Never compute import.meta.url-derived URLs here.
 */
export function createPlugin(options) {
	return definePlugin(buildDefinition(options));
}

export function docs(options = {}) {
	if (!options.adminEntry) {
		throw new Error(
			"docs: `adminEntry` is required. Pass the absolute URL of ./docs-admin.tsx from astro.config.mjs (vite context).",
		);
	}
	return {
		id: "docs",
		version: "1.0.0",
		entrypoint: fileURLToPath(import.meta.url),
		format: "native",
		adminEntry: options.adminEntry,
		options: { adminEntry: options.adminEntry },
		capabilities: [],
	};
}

export default docs;
