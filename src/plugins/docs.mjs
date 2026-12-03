/**
 * Docs plugin — serves this site's HTML documentation inside the admin.
 *
 * The docs are the static HTML files in docs/ (visual-editor, site-architecture,
 * wp-vs-emdash). They are authored as standalone documents once and rendered
 * verbatim inside a sandboxed iframe on the admin's "Docs" page — so the
 * docs are only reachable by signed-in admins and never leak into the public
 * site or the navigation.
 *
 * Audience split (enforced in docs-admin.tsx):
 * - "editors" — plain-language guides a non-technical editor can use.
 * - "developers" — architecture/tradeoff docs for the builder/owner.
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
	"visual-editor": {
		title: "Visual editor — what you can change",
		audience: "editors",
		description:
			"Plain-language guide: what you can change today, what stays developer-side, how the editor is designed.",
	},
	"site-architecture": {
		title: "Site architecture",
		audience: "developers",
		description: "How the site works — blocks, data flow, commands, ports, gotchas.",
	},
	"wp-vs-emdash": {
		title: "WordPress vs EmDash",
		audience: "developers",
		description:
			"Honest tradeoffs for accessibility-first sites — security, a11y, performance, cost, the port decision.",
	},
};

// Heavy imports (the raw HTML files) are request-time only — the plugin module
// is loaded by the config loader, where ?raw and the SSR virtual modules do
// not resolve. See docs.mjs's sibling plugins for the same pattern.
const htmlRoute = definePluginRoute({
	methods: ["GET"],
	async handler(ctx) {
		const url = new URL(ctx.request.url);
		const page = url.searchParams.get("page") ?? "visual-editor";
		const doc = DOCS[page];
		if (!doc) {
			throw new PluginRouteError("NOT_FOUND", "Unknown doc.", 404);
		}
		// Static imports so Vite can bundle each raw HTML file.
		const html =
			page === "visual-editor"
				? (await import("../../docs/visual-editor.html?raw")).default
				: page === "site-architecture"
					? (await import("../../docs/site-architecture.html?raw")).default
					: (await import("../../docs/wp-vs-emdash.html?raw")).default;
		return { ...doc, html };
	},
});

function buildDefinition(options) {
	return {
		id: "docs",
		version: "1.0.0",
		displayName: "Docs",
		description:
			"In-admin documentation (visual editor, site architecture, WordPress vs EmDash) — plain-language guide for editors, architecture reference for developers.",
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
