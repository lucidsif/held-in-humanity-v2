#!/usr/bin/env node
// Portable live read-only SEO + Performance audit for this EmDash site.
// (Adapted from the perenniala11y-site audit script; same behaviour, no
// hardcoded default domain — pass --url explicitly.)
// Usage:
//   node scripts/release/audit-seo-perf.mjs --url http://127.0.0.1:3000 [--routes /,/about] [--strict]
// In sandboxed agents (Node 24):
//   NODE_USE_ENV_PROXY=1 node scripts/release/audit-seo-perf.mjs --url <site-url>
const args = process.argv.slice(2);
const flag = (name, fallback = null) => {
	const idx = args.indexOf(name);
	return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
};
const BASE = flag("--url");
if (!BASE) {
	console.error("Usage: node scripts/release/audit-seo-perf.mjs --url <site-url> [--routes /,/about] [--strict]");
	process.exit(2);
}
const BASE_URL = BASE.replace(/\/$/, "");
const STRICT = args.includes("--strict");
const explicitRoutes = flag("--routes");

function matchOne(html, re) {
	const m = html.match(re);
	return m ? m[1] : null;
}

function matchAll(html, re) {
	return [...html.matchAll(re)].map((m) => m[1]);
}

function summarizeJsonLd(raw) {
	try {
		const obj = JSON.parse(raw);
		if (Array.isArray(obj["@graph"])) {
			const types = obj["@graph"].map((n) => n?.["@type"] || "unknown").join(", ");
			return `@graph[${types}]`;
		}
		return obj["@type"] || "unknown";
	} catch {
		return "invalid";
	}
}

async function fetchTimed(url) {
	const t0 = performance.now();
	const res = await fetch(url, { redirect: "follow" });
	const buf = await res.arrayBuffer();
	const ms = Math.round(performance.now() - t0);
	return { res, buf, ms, text: () => new TextDecoder().decode(buf) };
}

async function discoverRoutes() {
	if (explicitRoutes) {
		return explicitRoutes
			.split(",")
			.map((r) => r.trim())
			.filter(Boolean)
			.map((r) => (r.startsWith("/") ? r : `/${r}`));
	}
	const found = new Set(["/"]);
	try {
		const sm = await fetchTimed(`${BASE_URL}/sitemap.xml`);
		if (sm.res.status === 200) {
			const smText = sm.text();
			// Follow sitemap indexes (<sitemap><loc>child.xml</loc></sitemap>)
			// before using this as a flat list of pages.
			const childLocs = matchAll(smText, /<sitemap>[\s\S]*?<loc>([^<]+)<\/loc>/gi);
			let locs = childLocs.length ? childLocs : matchAll(smText, /<loc>([^<]+)<\/loc>/gi);
			if (childLocs.length) {
				const parts = [];
				for (const child of childLocs) {
					try {
						const childSm = await fetchTimed(new URL(child.trim(), BASE_URL).toString());
						if (childSm.res.status === 200) parts.push(childSm.text());
					} catch {}
				}
				if (parts.length) {
					locs = parts.flatMap((t) => matchAll(t, /<loc>([^<]+)<\/loc>/gi));
				}
			}
			for (const loc of locs) {
				try {
					const u = new URL(loc.trim());
					found.add(u.pathname || "/");
				} catch {}
			}
		}
	} catch {}
	return [...found];
}

console.log(`\n=== Live SEO + Performance Audit: ${BASE_URL} ===\n`);

const ROUTES = await discoverRoutes();
const discoveredAssets = new Set();
const issues = [];

for (const route of ROUTES) {
	const { res, buf, ms, text } = await fetchTimed(`${BASE_URL}${route}`);
	// Skip routes that redirect elsewhere (e.g. the /homepage-2 -> / front page
	// redirect) — they are not independent pages and would double-count.
	const finalPath = new URL(res.url || `${BASE_URL}${route}`).pathname;
	if (finalPath !== route) {
		console.log(`--- ${route} (redirected to ${finalPath} — skipped) ---\n`);
		continue;
	}
	const html = text();
	const title = matchOne(html, /<title>([^<]*)<\/title>/i);
	const desc = matchOne(html, /<meta\s+name="description"\s+content="([^"]*)"/i);
	const canonical = matchOne(html, /<link\s+rel="canonical"\s+href="([^"]*)"/i);
	const robots = matchOne(html, /<meta\s+name="robots"\s+content="([^"]*)"/i);
	const ogTitle = matchOne(html, /<meta\s+property="og:title"\s+content="([^"]*)"/i);
	const ogDesc = matchOne(html, /<meta\s+property="og:description"\s+content="([^"]*)"/i);
	const ogImg = matchOne(html, /<meta\s+property="og:image"\s+content="([^"]*)"/i);
	const ogUrl = matchOne(html, /<meta\s+property="og:url"\s+content="([^"]*)"/i);
	const twCard = matchOne(html, /<meta\s+name="twitter:card"\s+content="([^"]*)"/i);
	const jsonLds = matchAll(html, /<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi);
	const h1s = matchAll(html, /<h1[^>]*>([\s\S]*?)<\/h1>/gi);
	const cssLinks = matchAll(html, /<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/gi);
	const preloads = matchAll(html, /<link[^>]+rel="preload"[^>]+href="([^"]+)"/gi);
	const scripts = matchAll(html, /<script[^>]+src="([^"]+)"/gi);
	const imgs = [...html.matchAll(/<img\s+([^>]+)>/gi)].map((m) => m[1]);
	const hasHsts = Boolean(res.headers.get("strict-transport-security"));
	const hasCsp = Boolean(res.headers.get("content-security-policy"));

	for (const href of [...cssLinks, ...preloads, ...scripts]) {
		if (href.startsWith("/")) discoveredAssets.add(href);
	}
	for (const attrs of imgs) {
		const src = matchOne(attrs, /src="([^"]+)"/i);
		if (src && src.startsWith("/")) discoveredAssets.add(src);
	}

	console.log(`--- ${route} (${res.status}, ${ms}ms, ${(buf.byteLength / 1024).toFixed(1)} KB uncompressed) ---`);
	console.log(`  Headers: cache-control="${res.headers.get("cache-control")}" | cf-cache="${res.headers.get("cf-cache-status")}" | encoding="${res.headers.get("content-encoding")}" | hsts=${hasHsts} | csp=${hasCsp}`);
	console.log(`  Title (${title?.length ?? 0} chars): ${title}`);
	console.log(`  Desc  (${desc?.length ?? 0} chars): ${desc}`);
	console.log(`  Canonical: ${canonical ?? "MISSING"} | Robots: ${robots ?? "(none/indexable)"}`);
	console.log(`  OG: title=${Boolean(ogTitle)} desc=${Boolean(ogDesc)} image=${ogImg ?? "MISSING"} url=${ogUrl ?? "MISSING"} twitter=${twCard ?? "MISSING"}`);
	console.log(`  JSON-LD blocks: ${jsonLds.length} -> ${jsonLds.map(summarizeJsonLd).join(", ")}`);
	console.log(`  H1 count: ${h1s.length} | CSS: ${cssLinks.length} | Preloads: ${preloads.length} | External/Module Scripts: ${scripts.length} | Images: ${imgs.length}`);

	if (res.status !== 200) issues.push(`${route}: HTTP ${res.status}`);
	if (h1s.length !== 1) issues.push(`${route}: expected 1 <h1>, found ${h1s.length}`);
	if (!canonical) issues.push(`${route}: missing <link rel="canonical">`);
	if (!desc || desc.length < 70) issues.push(`${route}: short or missing meta description (${desc?.length ?? 0} chars)`);
	if (BASE_URL.startsWith("https://") && !hasHsts) issues.push(`${route}: missing HSTS header`);
	if (!hasCsp) issues.push(`${route}: missing Content-Security-Policy header`);

	for (const attrs of imgs) {
		const src = matchOne(attrs, /src="([^"]+)"/i);
		const hasAlt = /\balt(=|\s|>|\/)/i.test(attrs);
		const hasW = /\bwidth=/i.test(attrs);
		const hasH = /\bheight=/i.test(attrs);
		if (!hasAlt || !hasW || !hasH) {
			issues.push(`${route}: img ${src} missing alt=${hasAlt} width=${hasW} height=${hasH}`);
			console.log(`  [IMG WARN] ${src}: alt=${hasAlt} width=${hasW} height=${hasH}`);
		}
	}
}

// Warm cache hit on /
const warm = await fetchTimed(`${BASE_URL}/`);
console.log(`\n--- Warm second fetch of / ---`);
console.log(`  ${warm.res.status}, ${warm.ms}ms, cf-cache-status="${warm.res.headers.get("cf-cache-status")}", x-edge-cache="${warm.res.headers.get("x-edge-cache")}", age="${warm.res.headers.get("age")}"`);

// robots.txt, sitemap.xml, og-card.png
for (const metaPath of ["/robots.txt", "/sitemap.xml", "/og-card.png"]) {
	const r = await fetchTimed(`${BASE_URL}${metaPath}`);
	console.log(`\n--- ${metaPath} (${r.res.status}, ${r.ms}ms, ${(r.buf.byteLength / 1024).toFixed(1)} KB, cache="${r.res.headers.get("cache-control")}") ---`);
	if (metaPath === "/sitemap.xml" && r.res.status === 200) {
		console.log(`  URLs in sitemap: ${matchAll(r.text(), /<loc>([^<]+)<\/loc>/gi).join(", ")}`);
	}
}

// Measure all discovered first-party assets
console.log(`\n--- Discovered First-Party Assets (${discoveredAssets.size}) ---`);
let totalBytes = 0;
for (const asset of [...discoveredAssets].sort()) {
	const r = await fetchTimed(`${BASE_URL}${asset}`);
	totalBytes += r.buf.byteLength;
	const kb = r.buf.byteLength / 1024;
	const cc = r.res.headers.get("cache-control") || "";
	console.log(`  ${r.res.status}  ${String(kb.toFixed(1)).padStart(6)} KB  cache="${cc}"  ${asset}`);
	if (asset.endsWith(".png") && kb > 100) {
		issues.push(`asset ${asset}: large PNG (${kb.toFixed(1)} KB) — consider WebP`);
	}
	if (/^\/(images|media|fonts)\//.test(asset) && cc.includes("max-age=0")) {
		issues.push(`asset ${asset}: uncached static image (${cc}) — add public/_headers`);
	}
}
console.log(`  TOTAL uncompressed first-party assets: ${(totalBytes / 1024).toFixed(1)} KB`);

console.log(`\n--- Audit Summary ---`);
if (issues.length === 0) {
	console.log("PASS: 0 SEO/Performance issues found.");
} else {
	console.log(`WARN: ${issues.length} issue(s) found:`);
	for (const issue of issues) console.log(`  - ${issue}`);
	if (STRICT) process.exit(1);
}
