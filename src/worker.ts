// The Cloudflare Worker entry: wraps EmDash's handler, redirects www and
// plain http to the https apex, and handles the staging robots rule.
//
// Only handler exports (the default and `PluginBridge`) may be exported from
// this module: workerd rejects any other named export with
// "Incorrect type for map entry ... not of type 'function or ExportedHandler'"
// at worker startup, which surfaces as a 1101 on every request. Keep helper
// constants and functions module-private.
import handler, { createScheduledHandler, PluginBridge } from "@emdash-cms/cloudflare/worker";

export { PluginBridge };

// workerd exposes the global edge cache as `caches.default` and the fetch
// context as `ctx.waitUntil(...)`; the DOM-typed app code (see
// src/cloudflare-worker-types.d.ts) doesn't declare either, so they live
// behind narrow local aliases. No runtime effect — type-only.
type EdgeCache = {
	match(request: Request): Promise<Response | undefined>;
	put(request: Request, response: Response): Promise<void>;
};
type MinimalExecutionContext = {
	waitUntil(promise: Promise<unknown>): void;
};
const edgeCache: EdgeCache = (caches as CacheStorage & { default: EdgeCache }).default;

const LIVE_HOST = "heldinhumanity.com";

// Hosts that should be crawlable. The workers.dev deploy is the site's live
// host until the apex deploy lands, so it is indexable too; localhost, the
// tailnet and other non-public hosts keep noindex.
const INDEXABLE_HOSTS = new Set([LIVE_HOST, "held-in-humanity.c4at.workers.dev"]);

// EmDash keeps a new site in staging (setting `site:staging`) and emits
// <meta name="robots" content="noindex, nofollow"> while it is set. The setting
// is in the database and applies to every host, so the tag is removed here on
// the indexable hosts. Every other host keeps it.
const dropNoindex = (response: Response) =>
	new HTMLRewriter()
		.on('meta[name="robots"]', {
			element(el) {
				if (!/noindex/i.test(el.getAttribute("content") ?? "")) return;
				el.remove();
			},
		})
		.transform(response);

const EDGE_HTML_CACHE_CONTROL = "public, max-age=0, s-maxage=60, stale-while-revalidate=3600";

/**
 * True when this request may be satisfied from / written into the Cloudflare
 * edge cache: anonymous GET on a non-admin HTML route with no preview/edit flags.
 * (shouldEdgeCacheHtml additionally checks the response side.)
 *
 * Only the public production hosts cache. Preview surfaces (localhost, the
 * tailnet, astro preview) run the same worker and would serve HTML stale out
 * of miniflare's persistent cache; dev-mode is covered by the same gate.
 */
function canReadEdgeCache(request: Request): boolean {
	if (request.method !== "GET") return false;
	const url = new URL(request.url);
	if (!INDEXABLE_HOSTS.has(url.hostname)) return false;
	if (url.pathname.startsWith("/_emdash")) return false;
	if (url.searchParams.has("_preview") || url.searchParams.has("_edit")) return false;
	const cookie = request.headers.get("cookie");
	if (cookie && cookie.trim() !== "") return false;
	return true;
}
const HSTS_HEADER = "max-age=31536000; includeSubDomains";
const PUBLIC_CSP = [
	"default-src 'self'",
	"script-src 'self' 'unsafe-inline'",
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' data: https:",
	"font-src 'self'",
	"connect-src 'self'",
	"object-src 'none'",
	"base-uri 'self'",
	"form-action 'self'",
	"frame-ancestors 'self'",
].join("; ");

/**
 * Decide whether an SSR HTML response may be cached at the edge for anonymous visitors.
 * Conservative allowlist: any cookie, Set-Cookie, non-200, non-GET, admin path, preview/edit
 * query flag, or explicit private/no-store directive bypasses edge caching.
 * Only the public production hosts cache (see canReadEdgeCache).
 */
function shouldEdgeCacheHtml(request: Request, response: Response): boolean {
	if (request.method !== "GET") return false;
	if (!INDEXABLE_HOSTS.has(new URL(request.url).hostname)) return false;
	if (response.status !== 200) return false;
	const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
	if (!contentType.startsWith("text/html")) return false;
	const url = new URL(request.url);
	if (url.pathname.startsWith("/_emdash")) return false;
	if (url.searchParams.has("_preview") || url.searchParams.has("_edit")) return false;
	const cookie = request.headers.get("cookie");
	if (cookie && cookie.trim() !== "") return false;
	if (response.headers.has("set-cookie")) return false;
	const cacheControl = response.headers.get("cache-control")?.toLowerCase() ?? "";
	if (cacheControl.includes("no-store") || cacheControl.includes("private")) return false;
	return true;
}

/** Attach public edge-cache headers when `shouldEdgeCacheHtml` allows it; otherwise pass through. */
function withEdgeHtmlCache(request: Request, response: Response): Response {
	if (!shouldEdgeCacheHtml(request, response)) return response;
	const headers = new Headers(response.headers);
	headers.set("Cache-Control", EDGE_HTML_CACHE_CONTROL);
	const vary = headers.get("vary");
	if (!vary) {
		headers.set("Vary", "Accept-Encoding");
	} else if (!vary.toLowerCase().split(",").some((part) => part.trim() === "accept-encoding")) {
		headers.append("Vary", "Accept-Encoding");
	}
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

/** Attach HSTS (on HTTPS) and a public-route CSP (on non-admin HTML without an existing CSP). */
function withSecurityHeaders(request: Request, response: Response): Response {
	const url = new URL(request.url);
	const isHttps = url.protocol === "https:";
	const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
	const needHsts = isHttps && !response.headers.has("strict-transport-security");
	const needCsp =
		!url.pathname.startsWith("/_emdash") &&
		contentType.startsWith("text/html") &&
		!response.headers.has("content-security-policy");
	if (!needHsts && !needCsp) return response;
	const headers = new Headers(response.headers);
	if (needHsts) headers.set("Strict-Transport-Security", HSTS_HEADER);
	if (needCsp) {
		headers.set(
			"Content-Security-Policy",
			isHttps ? `${PUBLIC_CSP}; upgrade-insecure-requests` : PUBLIC_CSP,
		);
	}
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

export default {
	...handler,
	async fetch(request, env, ctx) {
		const url = new URL(request.url);
		if (
			url.hostname === `www.${LIVE_HOST}` ||
			(url.hostname === LIVE_HOST && url.protocol === "http:")
		) {
			url.protocol = "https:";
			url.hostname = LIVE_HOST;
			return Response.redirect(url.toString(), 301);
		}

		// Warm edge cache hit: return the cached HTML without touching origin.
		// Only for anonymous GET requests (canReadEdgeCache); the cached body is
		// already stamped with the final security + cache headers.
		if (canReadEdgeCache(request)) {
			const cached = await edgeCache.match(request);
			if (cached) {
				const headers = new Headers(cached.headers);
				headers.set("x-edge-cache", "HIT");
				return new Response(cached.body, {
					status: cached.status,
					statusText: cached.statusText,
					headers,
				});
			}
		}

		let response = await handler.fetch(request, env, ctx);
		if (INDEXABLE_HOSTS.has(url.hostname) && response.headers.get("content-type")?.includes("text/html")) {
			response = dropNoindex(response);
		}
		response = withEdgeHtmlCache(request, response);
		response = withSecurityHeaders(request, response);

		if (canReadEdgeCache(request) && shouldEdgeCacheHtml(request, response)) {
			(ctx as MinimalExecutionContext).waitUntil(edgeCache.put(request, response.clone()));
			const headers = new Headers(response.headers);
			headers.set("x-edge-cache", "MISS");
			return new Response(response.body, {
				status: response.status,
				statusText: response.statusText,
				headers,
			});
		}
		return response;
	},
	scheduled: createScheduledHandler(),
} satisfies ExportedHandler;
