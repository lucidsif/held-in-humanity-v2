// The contact form's server side: the Worker's bindings, the send and the rate limit.
// Bindings come from `cloudflare:workers` (Astro.locals.runtime.env is removed in the
// Astro 7 adapter), like EmDash's own email plugin. Pure rules are in ./contact.ts.
// Only error codes are logged here, never anything a visitor typed.
import { env } from "cloudflare:workers";
import { clientIp, decideRate, sendErrorCode, type EmailMessage, type RateDecision, type RateLimiter } from "./contact.ts";

const bindings = () => env as unknown as Record<string, unknown>;

let warnedNoLimiter = false;

/** The rate-limit decision for this request. With no binding (local dev, preview) it allows and logs once. */
export async function checkRate(request: Request): Promise<RateDecision> {
	const e = bindings();
	const decision = await decideRate(
		e.CONTACT_RL_IP as RateLimiter | undefined,
		e.CONTACT_RL_GLOBAL as RateLimiter | undefined,
		clientIp(request.headers),
	);
	if (decision === "unavailable" && !warnedNoLimiter) {
		warnedNoLimiter = true;
		console.warn("contact: no usable rate-limit binding (CONTACT_RL_IP, CONTACT_RL_GLOBAL), sending without a limit");
	}
	return decision;
}

/** The owner's inbox, from the CONTACT_RECIPIENT_EMAIL var (never from the request). */
export const recipient = (): string => {
	const e = bindings();
	return typeof e.CONTACT_RECIPIENT_EMAIL === "string" ? e.CONTACT_RECIPIENT_EMAIL.trim() : "";
};

/** The verified sender, from the EMAIL binding's allowed senders. Unset when there is no binding. */
export const sender = (): string => {
	const e = bindings();
	const from = typeof e.CONTACT_SENDER_EMAIL === "string" ? e.CONTACT_SENDER_EMAIL.trim() : "";
	return from;
};

let warnedNoSender = false;

/** Sends the notification through the EMAIL send_email binding. Never throws; a failure is logged as a code only. */
export async function sendContact(message: EmailMessage): Promise<{ ok: true } | { ok: false; code: string }> {
	const e = bindings();
	const binding = e.EMAIL as { send?: (message: EmailMessage) => Promise<unknown> } | undefined;
	if (!binding || typeof binding.send !== "function") {
		console.error("contact: send failed", "E_NO_BINDING");
		return { ok: false, code: "E_NO_BINDING" };
	}
	if (!recipient() || !sender()) {
		if (!warnedNoSender) {
			warnedNoSender = true;
			console.warn("contact: no CONTACT_RECIPIENT_EMAIL / CONTACT_SENDER_EMAIL var, skipping notification");
		}
		return { ok: false, code: "E_NOT_CONFIGURED" };
	}
	try {
		await binding.send(message);
		return { ok: true };
	} catch (error) {
		const code = sendErrorCode(error);
		console.error("contact: send failed", code);
		return { ok: false, code };
	}
}
