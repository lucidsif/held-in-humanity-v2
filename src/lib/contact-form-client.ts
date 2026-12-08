// The contact form's client-side status text rules — the pure half of the
// submit handler in src/components/ContactForm.astro. No DOM, no fetch: every
// string that can ever land in the role="status" region is produced here, so
// tests/contact-form-client.test.mjs can pin that the region never announces
// "undefined", an empty string, or a non-string. Plain node runs it
// (pnpm run test:offline); the Astro script imports it and is bundled with it.
//
// Why this exists: the 2026-12 report was VoiceOver announcing "undefined"
// before the success message. The server can't emit that string (every error
// path carries a literal message or falls back), so the fix is twofold: the
// component no longer disables the focused submit button (focus loss racing
// the live-region update is the classic garbled-announcement trigger), and
// every text write goes through these guards.

/** The plugin route's success flag: `{ success: true, data: { id } }`. */
export const SENDING_TEXT = "Sending…";

export const SUCCESS_TEXT = "Thanks — your message has been sent. We'll be in touch soon.";

export const SERVER_ERROR_TEXT = "Something went wrong. Please email us directly.";

export const NETWORK_ERROR_TEXT = "Something went wrong sending your message. Please email us directly.";

/**
 * The text for a non-success plugin response. Accepts anything — the route can
 * answer `{ error: { code, message } }`, a bare string, malformed JSON parsed
 * to `{}`, `null`, or a proxy error object. Returns a non-empty literal: the
 * live region must never receive `undefined`.
 */
export function readErrorText(payload: unknown): string {
	const error = (payload as { error?: unknown } | null | undefined)?.error;
	let message: unknown;
	if (typeof error === "string") {
		message = error;
	} else if (error !== null && typeof error === "object") {
		message = (error as { message?: unknown }).message;
	}
	return typeof message === "string" && message.trim() !== "" ? message : SERVER_ERROR_TEXT;
}

/** The text for a response whose body was not the expected JSON envelope. */
export function isSuccess(payload: unknown, httpOk: boolean): boolean {
	return httpOk && (payload as { success?: unknown } | null | undefined)?.success === true;
}