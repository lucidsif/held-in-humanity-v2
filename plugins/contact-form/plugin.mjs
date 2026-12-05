/**
 * Contact Form — sandboxed plugin (Cloudflare Sandbox).
 *
 * This is the Cloudflare-sandbox counterpart of the trusted native route in
 * src/plugins/contact.mjs (POST /_emdash/api/plugins/contact-form/submit).
 * Same rules, same presentation strings, same submission envelope:
 *   - form-data parsing (host-side, declared here as the contract)
 *   - same-origin check (declares the origin/sec-fetch-site headers to see)
 *   - honeypot (bot: silent success, nothing sent, nothing stored)
 *   - field validation (mirrors src/lib/contact.ts — do not edit one without
 *     the other; tests/sandbox-contact-form.test.mjs pins them together)
 *   - best-effort per-IP and global rate limiting (kv-based, see README —
 *     weaker than the native Workers Rate Limiting bindings and NOT atomic)
 *   - persistence to the contact_messages collection (same table the native
 *     route writes) and the owner notification email
 *
 * NOT in this sandbox, by design: the CF Rate Limiter bindings (CONTACT_RL_IP /
 * CONTACT_RL_GLOBAL) — Worker bindings, not plugin capabilities. The native
 * plugin keeps them; a plugin can't see them. Rate limiting here is a best-effort
 * kv counter with the same policy (3 sends/minute per IP, 20/minute global)
 * documented as such in README.md.
 *
 * The pure rules below are exported as named exports so tests/sandbox-contact-form.test.mjs
 * can pin them against the native src/lib/contact.ts rules. The sandbox runner
 * only ever reads the default export's routes.
 */

// ---- Shared constants (mirror src/lib/contact.ts and src/plugins/contact.mjs) ----

const LIMITS = {
	firstName: 100,
	lastName: 100,
	organization: 200,
	email: 254,
	message: 5000,
	accessNeeds: 5000,
};

const HONEYPOT_FIELD = "hp_check";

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

const CONTROL = /[\u0000-\u001f\u007f]/;
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

// Rate-limit policy — same numbers as the native CF Rate Limiter bindings in
// wrangler.jsonc (CONTACT_RL_IP: 3/minute per IP; CONTACT_RL_GLOBAL: 20/minute).
// Implemented here as a KV counter, which is not atomic and can race under
// concurrent load; see README.md for the honest trade-off.
const RATE_LIMIT = {
	perIp: 3,
	global: 20,
	windowMs: 60_000,
};

// ---- Parsing (mirrors src/lib/contact.ts parseForm over host-parsed entries) ----

/** Last text entry for a field name wins (matches the native plugin's Map). */
export function entriesText(entries, name) {
	for (let i = entries.length - 1; i >= 0; i--) {
		const entry = entries[i];
		if (entry && entry.kind === "text" && entry.name === name && typeof entry.value === "string") return entry.value;
	}
	return "";
}

const clip = (value, max) => String(value ?? "").trim().slice(0, max);

export function parseForm(entries) {
	if (!Array.isArray(entries)) return { values: { firstName: "", lastName: "", email: "", organization: "", message: "", accessNeeds: "" }, honeypot: "" };
	const get = (name) => entriesText(entries, name);
	return {
		values: {
			firstName: clip(get("firstName"), LIMITS.firstName),
			lastName: clip(get("lastName"), LIMITS.lastName),
			email: clip(get("email"), LIMITS.email),
			organization: clip(get("organization"), LIMITS.organization),
			message: clip(get("message"), LIMITS.message),
			accessNeeds: clip(get("accessNeeds"), LIMITS.accessNeeds),
		},
		honeypot: get(HONEYPOT_FIELD),
	};
}

/** A filled honeypot means a bot: the caller answers as if it worked and sends nothing. */
export const honeypotFilled = (honeypot) => String(honeypot ?? "").trim() !== "";

// ---- Validation (mirrors src/lib/contact.ts validate) ----

export function validate(values) {
	const errors = [];
	if (values.firstName.length > LIMITS.firstName || CONTROL.test(values.firstName) || values.lastName.length > LIMITS.lastName || CONTROL.test(values.lastName)) {
		errors.push({ field: "firstName", key: "error_name_long" });
	}
	if (values.email === "") {
		errors.push({ field: "email", key: "error_email_missing" });
	} else if (values.email.length > LIMITS.email || CONTROL.test(values.email) || !EMAIL.test(values.email)) {
		errors.push({ field: "email", key: "error_email_invalid" });
	}
	if (values.message === "") {
		errors.push({ field: "message", key: "error_message_missing" });
	} else if (values.message.length > LIMITS.message) {
		errors.push({ field: "message", key: "error_message_long" });
	}
	return errors;
}

// ---- Same-origin check (mirrors src/lib/contact.ts isSameOriginPost) ----
//
// The host passes only the headers the route declares — "origin" and
// "sec-fetch-site" — so this reads exactly those.

export function isSameOriginPost(request) {
	if (!request || typeof request !== "object") return false;
	const headers = request.headers ?? {};
	const fetchSite = String(headers["sec-fetch-site"] ?? "").trim().toLowerCase();
	if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return false;
	const origin = String(headers["origin"] ?? "").trim();
	if (origin) {
		try {
			if (new URL(origin).origin !== new URL(request.url).origin) return false;
		} catch {
			return false;
		}
	}
	return true;
}

// ---- Email (mirrors src/lib/contact.ts buildEmail) ----

const oneLine = (s) => String(s ?? "").replace(/[\r\n]+/g, " ").trim();

export function buildEmailText(values) {
	const lines = [];
	const name = [values.firstName, values.lastName].filter(Boolean).join(" ");
	if (name) lines.push(`${LABELS.name}: ${name}`);
	if (values.organization) lines.push(`${LABELS.organization}: ${values.organization}`);
	lines.push(`${LABELS.email}: ${values.email}`, "", `${LABELS.message}:`, values.message);
	if (values.accessNeeds) lines.push("", `${LABELS.accessNeeds}:`, values.accessNeeds);
	return lines.join("\n");
}

export function firstError(errors) {
	const first = Array.isArray(errors) ? errors[0] : undefined;
	return ERROR_MESSAGES[first?.key] ?? "Please check the form and try again.";
}

// ---- KV-based best-effort rate limit (see README for the trade-off) ----

const RATE_KEY = "rl:current";

async function rateLimited(ctx, ip) {
	const now = Date.now();
	const window = Math.floor(now / RATE_LIMIT.windowMs);
	try {
		const raw = await ctx.kv.get(RATE_KEY);
		const state = raw && typeof raw === "object" && raw.window === window ? raw : { window, perIp: {}, global: 0 };
		if ((state.perIp[ip] ?? 0) >= RATE_LIMIT.perIp) return true;
		if (state.global >= RATE_LIMIT.global) return true;
		state.perIp[ip] = (state.perIp[ip] ?? 0) + 1;
		state.global += 1;
		await ctx.kv.set(RATE_KEY, state);
		return false;
	} catch {
		// kv unavailable or oversized: the native plugin allows too when neither
		// limiter binding exists — fail open, not closed.
		return false;
	}
}

// ---- The route ----

export default {
	routes: {
		submit: {
			// Declared for documentation and parity with what the plugin CLI
			// would emit — the host parses the body and exposes only these
			// headers to this route (the manifest is the authoritative contract).
			request: {
				body: "form-data",
				headers: ["origin", "sec-fetch-site"],
			},
			async handler(routeCtx, ctx) {
				const entries = routeCtx?.input?.entries;
				if (!Array.isArray(entries)) throw new Error("Invalid request body.");

				// Cross-site HTML form POSTs are refused before anything is parsed.
				// This is a public route — the host does NOT apply auth here, so the
				// plugin carries the same-origin check itself.
				if (!isSameOriginPost(routeCtx.request)) throw new Error("Forbidden.");

				const { values, honeypot } = parseForm(entries);

				// Bot: answer as if it worked and send nothing. Checked before
				// validation so a bot's garbage never surfaces as an error.
				if (honeypotFilled(honeypot)) return { id: "ignored" };

				const errors = validate(values);
				if (errors.length > 0) throw new Error(firstError(errors));

				const ip = typeof routeCtx.requestMeta?.ip === "string" ? routeCtx.requestMeta.ip.trim().slice(0, 64) : "unknown";
				if (await rateLimited(ctx, ip || "unknown")) {
					throw new Error("Too many messages sent. Please try again in a minute.");
				}

				const userAgent = typeof routeCtx.requestMeta?.userAgent === "string" ? routeCtx.requestMeta.userAgent.trim().slice(0, 512) : null;

				// Persist — same collection the native route writes. The plugin API
				// creates drafts, so publish the record to match the native route
				// (status: "published"). A publish failure never fails the request:
				// the record is stored either way.
				const created = await ctx.content.create("contact_messages", {
					email: values.email,
					message: values.message,
					first_name: values.firstName || null,
					last_name: values.lastName || null,
					organization: values.organization || null,
					access_needs: values.accessNeeds || null,
					ip: ip === "unknown" ? null : ip,
					user_agent: userAgent,
				});
				if (created && typeof created.id === "string") {
					try {
						const versioned = ctx.content.getVersioned ? await ctx.content.getVersioned("contact_messages", created.id) : null;
						if (versioned?._rev && ctx.content.publish) {
							await ctx.content.publish("contact_messages", created.id, { _rev: versioned._rev });
						}
					} catch {
						// Best-effort: the record is persisted even if it stays a draft.
					}
				}

				// Best-effort notification to the owner. A failure here must never
				// fail the request — the message is already stored — so we swallow
				// it and move on. The recipient comes from the plugin's settings,
				// not from env vars (sandbox plugins cannot read Worker env).
				try {
					const recipient = await ctx.settings?.get?.("recipient_email");
					if (recipient && ctx.email) {
						await ctx.email.send({
							to: recipient,
							replyTo: values.email,
							subject: "New contact message",
							text: buildEmailText(values),
						});
					}
				} catch {
					// Best-effort: log and move on.
				}

				return { id: created?.id ?? "stored" };
			},
		},
	},
};
