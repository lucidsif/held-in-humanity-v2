import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import { d1, r2, sandbox } from "@emdash-cms/cloudflare";
import { cloudflareEmail } from "@emdash-cms/cloudflare/plugins";
import { visualEditor } from "./src/plugins/visual-editor.mjs";
import { docs } from "./src/plugins/docs.mjs";
import contactForm from "./plugins/contact-form/descriptor.mjs";
import { defineConfig } from "astro/config";
import emdash from "emdash/astro";
import puck from "emdash-plugin-puck";

export default defineConfig({
	output: "server",
	// Total compressed CSS is ~7 KiB — too small for a separate render-blocking
	// stylesheet. Inline it into the HTML head so CSS never blocks first paint
	// (the EmDash playbook: total < 20 KiB Brotli -> inlineStylesheets: "always").
	build: {
		inlineStylesheets: "always",
	},
	// "always" 404s EmDash's admin and API routes, which are served without a slash.
	trailingSlash: "ignore",
	// Passthrough: serve images as uploaded, no Cloudflare Images binding.
	adapter: cloudflare({
		imageService: "passthrough",
	}),
	// Lets `astro preview` / `wrangler dev` answer the tailnet hostname used
	// for preview shares.
	// Host+port are pinned (not Astro's defaults): 4321 belongs to another
	// project, and `localhost` binds to ::1 on macOS, which silently breaks
	// the 127.0.0.1 BASE in scripts/test.mjs. strictPort fails loudly instead
	// of drifting to an unrecorded port. 3000 is the sandbox-safe port
	// (4321/4322 are not open there); the sandbox flow is the same as the
	// owner's terminal flow.
	server: {
		host: "127.0.0.1",
		port: 3000,
		allowedHosts: [
			"tawsifs-macbook-air",
			"tawsifs-macbook-air.tailb76e24.ts.net",
		],
	},
	vite: {
		server: { strictPort: true },
		// Pin Puck's core dep so it is optimized once instead of triggering Vite's
		// "Outdated Optimize Dep" 504 banner in the admin.
		optimizeDeps: { include: ["@puckeditor/core"] },
	},
	image: {
		layout: "constrained",
		responsiveStyles: true,
	},
	integrations: [
		react(),
		emdash({
			// Site self-hosts its fonts via @font-face (src/styles/theme.css).
			// Disable EmDash's default Noto Sans provider: it fetches from
			// fonts.google.com at build time, fatal for offline builds.
			fonts: false,
			database: d1({ binding: "DB", session: "auto", coalesce: true }),
			storage: r2({ binding: "MEDIA" }),
			// The deployed Worker only checks; the owner runs `emdash migrate`
			// from the deploy machine before each deploy (see docs/lessons-learned.md).
			// A Free-plan request runs out of CPU partway through a fresh migration.
			migrations: { runtime: "check", dev: "auto" },
			// Admin email (magic links, invites, recovery) through Cloudflare
			// Email Sending. No destination restriction. Bare address, no display
			// name. TODO(owner): replace with the real sender address before deploy.
			plugins: [
				cloudflareEmail({
					from: "contact@heldinhumanity.com",
					replyTo: "contact@heldinhumanity.com",
				}),
				// Visual-editor plugin: registers the site's custom blocks as
				// flat-geometry admin blocks (Phase 1 of docs/visual-editor.html).
				// Admin affordances only — no hooks, routes, or componentsEntry.
				visualEditor(),
				// Puck visual editor: WCAG-locked sections in the admin (visual_pages
				// collection, served at /visual/<slug>/). Admin-only — public visitors
				// get 0 KB client React from the SSR renderer.
				puck({
					adminEntry: new URL("./src/puck/admin.tsx", import.meta.url).href,
				}),
				// Docs plugin: the site's HTML docs (visual editor, architecture,
				// WP-vs-EmDash) served in the admin under a Docs page.
				// adminEntry is passed here (vite context) — the plugin module is also
				// bundled for the production worker, where import.meta.url is not a
				// valid file URL and new URL(...) throws at module evaluation.
				docs({
					adminEntry: new URL("./src/plugins/docs-admin.tsx", import.meta.url).href,
				}),
			],
			// Contact form: the public submission endpoint, sandboxed (Cloudflare
			// Sandbox). See plugins/contact-form/README.md for the activation state.
			// In the sandbox it sees no Worker env, no bindings, no filesystem —
			// the persistence model is unchanged (same contact_messages collection),
			// the rate limit is a KV counter (not atomic), and the notification
			// recipient is a Block Kit setting instead of CONTACT_RECIPIENT_EMAIL.
			sandboxed: [contactForm],
			sandboxRunner: sandbox(),
		}),
	],
	devToolbar: { enabled: false },
});
