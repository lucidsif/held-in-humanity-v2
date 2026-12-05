/**
 * RETIRED NATIVE FALLBACK — NOT REGISTERED.
 *
 * The contact form is registered as a sandboxed plugin (astro.config.mjs:
 * `sandboxed: [contactForm]`, `sandboxRunner: sandbox()`), see
 * plugins/contact-form/README.md for activation state. Do not register this
 * file and the sandboxed plugin at the same time — both claim the same route
 * (POST /_emdash/api/plugins/contact-form/submit). To roll back: remove the
 * sandboxed entry + sandboxRunner from astro.config.mjs, re-add
 * `contactForm()` to `plugins:`, and remove the top-level + production
 * `worker_loaders` blocks from wrangler.jsonc.
 *
 * Contact Form plugin — the site's public contact-form submission endpoint,
 * migrated into EmDash as a native plugin route (docs/SITE-ARCHITECTURE.md).
 *
 * Before this plugin the form posted to a site-owned Astro route
 * (src/pages/api/contact.ts). The plugin is the same behavior behind the
 * standard public plugin-API contract: POST /_emdash/api/plugins/contact-form/submit,
 * public (no session, no CSRF header), form-data-or-urlencoded body, JSON
 * response envelope `{ success: true, data: { id } }` on success and
 * `{ success: false, error: { code, message } }` on failure, `Cache-Control: private, no-store`.
 *
 * The pure rules (parse/validate/honeypot/same-origin/email) live in
 * src/lib/contact.ts — unchanged and still covered by tests/contact.test.mjs.
 * The server side (bindings, rate limit, send) lives in src/lib/contact-server.ts.
 * This file is only the route plumbing — the EmDash boundary — plus the
 * shared admin validation/persistence shape. No new rules are invented here.
 *
 * Verification note (Phase 0 of docs/visual-editor.html): the route is verified
 * at build time (the bundle compiles and the route is registered in the admin
 * plugin list) and by curl against the running site — the authenticated
 * admin/UI registration is not part of the public contract.
 */
import { fileURLToPath } from "node:url";
// Heavy server imports (cloudflare:workers, the SSR virtual modules) are
// request-time only — the plugin module is loaded by the config loader,
// where those do not resolve. See the handler below.
import { definePlugin, definePluginRoute, PluginRouteError } from "emdash";
import {
	parseForm,
	validate,
	honeypotFilled,
	isSameOriginPost,
	buildEmail,
	LIMITS,
} from "../lib/contact";

// Same presentation strings the old route used — the form's JS reads
// `error.message`, so the texts stay identical.
const ERROR_MESSAGES = {
	error_name_long: "Please keep your name under 100 characters or split it across the fields.",
	error_email_missing: "Please provide a valid email address.",
	error_email_invalid: "Please provide a valid email address.",
	error_message_missing: "Please include a message so we can respond.",
	error_message_long: `Please keep your message under ${LIMITS.message} characters.`,
};

const LABELS = {
	name: "Name",
	email: "Email",
	organization: "Organization",
	message: "Message",
	accessNeeds: "Access needs",
};

function firstError(errors) {
	const first = errors[0];
	return ERROR_MESSAGES[first?.key] ?? "Please check the form and try again.";
}

const submitRoute = definePluginRoute({
	public: true,
	methods: ["POST"],
	response: "json",
	request: { body: "form-data" },
	async handler(ctx) {
		const entries = ctx.input?.entries;
		if (!Array.isArray(entries)) {
			throw new PluginRouteError("INVALID_REQUEST", "Invalid request body.", 400);
		}

		// Cross-site HTML form POSTs are refused before anything is parsed.
		if (!isSameOriginPost(ctx.request)) {
			throw new PluginRouteError("FORBIDDEN", "Forbidden.", 403);
		}

		const byName = new Map(entries.map((entry) => [entry.name, entry]));
		const { values, honeypot } = parseForm({ get: (name) => byName.get(name)?.value });

		// Bot: answer as if it worked and send nothing. Checked before validation
		// so a bot's garbage never surfaces as an error.
		if (honeypotFilled(honeypot)) {
			return { id: "ignored" };
		}

		const errors = validate(values);
		if (errors.length > 0) {
			throw new PluginRouteError("VALIDATION_ERROR", firstError(errors), 400);
		}

		// Request-time imports — the config loader cannot resolve these.
		const { checkRate, recipient, sender, sendContact } = await import("../lib/contact-server");

		if ((await checkRate(ctx.request)) === "limited") {
			throw new PluginRouteError("RATE_LIMITED", "Too many messages sent. Please try again in a minute.", 429);
		}

		const id = crypto.randomUUID();
		const createdAt = new Date().toISOString();
		const record = {
			id,
			createdAt,
			firstName: values.firstName,
			lastName: values.lastName,
			email: values.email,
			organization: values.organization,
			message: values.message,
			accessNeeds: values.accessNeeds,
			ip: ctx.request.headers.get("cf-connecting-ip")?.trim() || null,
			userAgent: ctx.request.headers.get("user-agent") || null,
		};

		// Primary path: EmDash collection (visible in the admin UI).
		try {
			const { getDb } = await import("emdash/runtime");
			const { handleContentCreate } = await import("emdash");
			const db = await getDb();
			const result = await handleContentCreate(db, "contact_messages", {
				data: {
					email: record.email,
					message: record.message,
					first_name: record.firstName || null,
					last_name: record.lastName || null,
					organization: record.organization || null,
					access_needs: record.accessNeeds || null,
					ip: record.ip,
					user_agent: record.userAgent,
				},
				slug: `msg-${id}`,
				status: "published",
				createdAt,
			});
			if (result?.success === false) {
				throw new Error(result.error?.message ?? "collection create failed");
			}
		} catch (err) {
			// Collection write failed. Workers have no writable filesystem, so
			// there is no JSONL fallback — fail honestly and say so.
			console.error("[contact] collection write failed", err?.code ?? "E_STORE_FAILED");
			throw new PluginRouteError("STORAGE_FAILED", "Something went wrong saving your message. Please email us instead.", 500);
		}

		// Best-effort notification to the owner. A failure here must never fail
		// the request — the message is already stored — so we log the code and move on.
		try {
			const emailTo = recipient();
			const emailFrom = sender();
			if (emailTo && emailFrom) {
				const message = buildEmail(values, LABELS, "New contact message", emailTo, emailFrom);
				await sendContact(message);
			}
		} catch {
			console.error("[contact] notification threw");
		}

		return { id };
	},
});

export function createPlugin() {
	return definePlugin({
		id: "contact-form",
		version: "1.0.0",
		displayName: "Contact Form",
		description: "Public contact-form submission endpoint (POST /_emdash/api/plugins/contact-form/submit): validates, persists to the contact_messages collection, and sends a best-effort notification email.",
		capabilities: [],
		routes: {
			submit: submitRoute,
		},
	});
}

export function contactForm() {
	return {
		id: "contact-form",
		version: "1.0.0",
		entrypoint: fileURLToPath(import.meta.url),
		format: "native",
		options: {},
		capabilities: [],
	};
}

export default contactForm;
