// The contact form's pure parts: parsing, validation, the honeypot, the
// same-origin check, the rate-limit decision and the email. No imports and
// no Astro or Cloudflare types — src/lib/contact.spec.mjs runs it in plain node.
// The server side (bindings, sending, logging) is src/lib/contact-server.ts.
// Nothing here stores or logs a visitor's text.

/** The honeypot's name: none of the words browsers autofill on. */
export const HONEYPOT_FIELD = "hp_check";

/** Server limits, in characters of the trimmed value. The form has no maxlength; the errors can quote these. */
export const LIMITS = {
	firstName: 100,
	lastName: 100,
	organization: 200,
	email: 254,
	message: 5000,
	accessNeeds: 5000,
} as const;

export interface Values {
	firstName: string;
	lastName: string;
	email: string;
	organization: string;
	message: string;
	accessNeeds: string;
}

export type ErrorKey =
	| "error_name_long"
	| "error_email_missing"
	| "error_email_invalid"
	| "error_message_missing"
	| "error_message_long";

export interface FieldError {
	field: "firstName" | "lastName" | "email" | "message";
	key: ErrorKey;
}

// ---------- parsing ----------

const str = (v: unknown): string => (typeof v === "string" ? v : "");

const clip = (v: string, max: number): string => v.trim().slice(0, max);

/** Trimmed text values, and the raw honeypot value. */
export function parseForm(form: { get(name: string): unknown } | null): { values: Values; honeypot: string } {
	const get = (name: string): string => str(form?.get(name));
	return {
		values: {
			firstName: clip(get("firstName"), LIMITS.firstName),
			lastName: clip(get("lastName"), LIMITS.lastName),
			email: clip(get("email"), LIMITS.email),
			organization: clip(get("organization"), LIMITS.organization),
			message: clip(get("message"), LIMITS.message),
			accessNeeds: clip(get("accessNeeds"), LIMITS.accessNeeds),
		},
		honeypot: str(form?.get(HONEYPOT_FIELD)),
	};
}

/** A filled honeypot means a bot: the caller answers as if it worked and sends nothing. */
export const honeypotFilled = (honeypot: string): boolean => honeypot.trim() !== "";

// ---------- validation ----------

// C0 controls and DEL must never reach a header-like field.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

/** Errors in field order (name, email, message), at most one per field. Names are optional. */
export function validate(values: Values): FieldError[] {
	const errors: FieldError[] = [];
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

// ---------- the same-origin check ----------

/**
 * Guard against cross-site HTML form POSTs (CSRF / cross-origin spam against the global rate limit).
 * Rejects cross-site Sec-Fetch-Site values and mismatched Origin headers; allows requests that
 * omit both headers (plain non-browser/test clients).
 */
export function isSameOriginPost(request: { url: string; headers: { get(name: string): string | null } }): boolean {
	const fetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
	if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return false;
	const origin = request.headers.get("origin")?.trim();
	if (origin) {
		try {
			if (new URL(origin).origin !== new URL(request.url).origin) return false;
		} catch {
			return false;
		}
	}
	return true;
}

// ---------- the email ----------

export interface EmailMessage {
	to: string;
	from: { email: string };
	replyTo: string;
	subject: string;
	text: string;
}

const oneLine = (s: string): string => s.replace(/[\r\n]+/g, " ").trim();

/** The message the owner receives. Nothing here is a visitor's raw request body. */
export function buildEmail(values: Values, labels: { name: string; email: string; organization: string; message: string; accessNeeds: string }, subject: string, to: string, from: string): EmailMessage {
	const lines: string[] = [];
	const name = [values.firstName, values.lastName].filter(Boolean).join(" ");
	if (name) lines.push(`${labels.name}: ${name}`);
	if (values.organization) lines.push(`${labels.organization}: ${values.organization}`);
	lines.push(`${labels.email}: ${values.email}`, "", `${labels.message}:`, values.message);
	if (values.accessNeeds) lines.push("", `${labels.accessNeeds}:`, values.accessNeeds);
	return {
		to,
		from: { email: from },
		replyTo: values.email,
		subject: oneLine(subject),
		text: lines.join("\n"),
	};
}

/** A loggable code for a failed send: an E_* code the error carries, else E_UNKNOWN. Never the message text. */
export function sendErrorCode(error: unknown): string {
	const code = (error as { code?: unknown } | null)?.code;
	return typeof code === "string" && /^E_[A-Z0-9_]{1,60}$/.test(code) ? code : "E_UNKNOWN";
}

// ---------- the rate limit ----------

export interface RateLimiter {
	limit(options: { key: string }): Promise<{ success: boolean }>;
}

export type RateDecision = "allow" | "limited" | "unavailable";

/** CF-Connecting-IP is the only identifier of an anonymous visitor; XFF is a last-resort fallback. */
export const clientIp = (headers: { get(name: string): string | null }): string =>
	(headers.get("cf-connecting-ip") ?? headers.get("x-forwarded-for")?.split(",")[0] ?? "").trim().slice(0, 64);

/**
 * Per-visitor limit first, then the global one that protects the daily send quota.
 * "unavailable" means neither binding exists or one threw: the caller allows and logs once.
 */
export async function decideRate(perIp: RateLimiter | undefined | null, global: RateLimiter | undefined | null, ip: string): Promise<RateDecision> {
	const usable = (l: RateLimiter | undefined | null): l is RateLimiter => !!l && typeof l.limit === "function";
	if (!usable(perIp) && !usable(global)) return "unavailable";
	try {
		if (usable(perIp) && !(await perIp.limit({ key: `ip:${ip || "unknown"}` })).success) return "limited";
		if (usable(global) && !(await global.limit({ key: "global" })).success) return "limited";
	} catch {
		return "unavailable";
	}
	return "allow";
}
