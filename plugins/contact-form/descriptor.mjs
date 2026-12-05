/**
 * Descriptor for the sandboxed contact-form plugin (Cloudflare Sandbox).
 *
 * HOST-WIRED (2026-12-04): registered in astro.config.mjs as
 * `sandboxed: [contactForm]` with `sandboxRunner: sandbox()`, and the
 * top-level + production `worker_loaders` blocks in wrangler.jsonc carry
 * the LOADER binding. Activation depends on the Workers Paid plan (Worker
 * Loader) — on the free plan the route is silently absent. See README.md
 * for the honest trade-off and rollback steps.
 *
 * `format: "standard"` is required: EmDash rejects native-format descriptors
 * in `sandboxed: []` (astro/index.mjs).
 */
export default {
	id: "contact-form",
	version: "1.0.0",
	displayName: "Contact Form",
	description:
		"Public contact-form submission endpoint (POST /_emdash/api/plugins/contact-form/submit): validates, persists to the contact_messages collection (published), and sends a best-effort notification email. Sandboxed — runs in the Cloudflare Sandbox runtime with no direct filesystem, env, or network access.",
	format: "standard",
	entrypoint: "./plugins/contact-form/plugin.mjs",
	// content:write = the contact_messages collection (the existing admin view).
	// content:publish = so the created record is published, matching the native
	// route's status: "published". email:send = the best-effort owner notification.
	capabilities: ["content:write", "content:publish", "email:send"],
	// No hooks, no storage collections, no admin pages, no external hosts.
	hooks: [],
	storage: {},
	allowedHosts: [],
	routes: [
		{
			name: "submit",
			public: true,
			methods: ["POST"],
			request: {
				body: "form-data",
				maxBytes: 65536,
				// Public route, so the plugin itself carries the same-origin check.
				// Everything else the runner declares is withheld from the sandbox.
				headers: ["origin", "sec-fetch-site"],
			},
		},
	],
	settingsSchema: {
		// The owner's inbox, configured in the admin (Block Kit settings form).
		// Sandbox plugins cannot read Worker env vars, so the native CONTACT_RECIPIENT_EMAIL
		// is replaced by this setting. Leave empty to send no notification.
		recipient_email: {
			type: "string",
			label: "Notification recipient",
			description: "The inbox new contact-form messages are emailed to. Leave empty to skip the notification.",
		},
	},
};
