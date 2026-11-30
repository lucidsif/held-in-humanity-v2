import type { APIRoute } from "astro";
import { handleContentCreate } from "emdash";
import { getDb } from "emdash/runtime";
import fs from "node:fs";
import path from "node:path";
import {
	parseForm,
	validate,
	honeypotFilled,
	isSameOriginPost,
	buildEmail,
	LIMITS,
	type FieldError,
} from "../../lib/contact";
import { checkRate, recipient, sender, sendContact } from "../../lib/contact-server";

// Contact-form endpoint (the form on /contact posts here — "em dash api").
// Server-rendered endpoint on the EmDash site. Accepts a JSON or urlencoded
// body, validates it, stores the submission in the `contact_messages`
// EmDash collection (browsable in the admin under "Contact Messages"),
// and tries to send the owner an email notification as a best-effort side effect.
//
// The collection is defined in seed/seed.json (fresh installs) and was
// created on the live DB via `npx emdash schema create/add-field`.
//
// Fallback: if the collection write fails (e.g. a stale deploy without the
// collection), the submission is appended to data/contact-messages.jsonl
// (gitignored — real submissions are never committed) so no message is lost.
//
// The request/response contract is unchanged either way.

export const prerender = false;

const ERROR_MESSAGES: Record<string, string> = {
	error_name_long: "Please keep your name under 100 characters or split it across the fields.",
	error_email_missing: "Please provide a valid email address.",
	error_email_invalid: "Please provide a valid email address.",
	error_message_missing: "Please include a message so we can respond.",
	error_message_long: `Please keep your message under ${LIMITS.message} characters.`,
};

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
	});
}

function firstError(errors: FieldError[]): string {
	const first = errors[0];
	return ERROR_MESSAGES[first?.key ?? ""] ?? "Please check the form and try again.";
}

function appendToJsonl(record: Record<string, unknown>): void {
	const dir = path.resolve(process.cwd(), "data");
	const file = path.join(dir, "contact-messages.jsonl");
	fs.mkdirSync(dir, { recursive: true });
	fs.appendFileSync(file, JSON.stringify(record) + "\n", "utf8");
}

export const POST: APIRoute = async ({ request }) => {
	// Cross-site HTML form POSTs are refused before anything is parsed.
	if (!isSameOriginPost({ url: request.url, headers: request.headers })) {
		return json(403, { success: false, error: "Forbidden." });
	}

	// Read the body. The JSON path is for the fetch()-driven form; the
	// urlencoded path covers a no-JS POST.
	const ct = request.headers.get("content-type") || "";
	let raw: Record<string, unknown>;
	try {
		if (ct.includes("application/json")) {
			raw = (await request.json()) as Record<string, unknown>;
		} else {
			raw = Object.fromEntries((await request.formData()).entries());
		}
	} catch {
		return json(400, { success: false, error: "Invalid request body." });
	}

	const { values, honeypot } = parseForm({ get: (name) => raw[name] });

	// Bot: answer as if it worked and send nothing. Checked before validation
	// so a bot's garbage never surfaces as an error.
	if (honeypotFilled(honeypot)) {
		return json(200, { success: true, id: "ignored" });
	}

	const errors = validate(values);
	if (errors.length > 0) {
		return json(400, { success: false, error: firstError(errors) });
	}

	if ((await checkRate(request)) === "limited") {
		return json(429, { success: false, error: "Too many messages sent. Please try again in a minute." });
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
		ip: request.headers.get("cf-connecting-ip")?.trim() || null,
		userAgent: request.headers.get("user-agent") || null,
	};

	// Primary path: EmDash collection (visible in the admin UI).
	try {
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
		// Collection write failed — keep the message anyway.
		console.error("[contact] collection write failed; falling back to JSONL:", err);
		try {
			appendToJsonl(record);
		} catch (err2) {
			console.error("[contact] JSONL fallback also failed:", err2);
			return json(500, { success: false, error: "Something went wrong saving your message. Please email us instead." });
		}
	}

	// Best-effort notification to the owner. A failure here must never fail the
	// request — the message is already stored — so we log the code and move on.
	try {
		const emailTo = recipient();
		const emailFrom = sender();
		if (emailTo && emailFrom) {
			const labels = {
				name: "Name",
				email: "Email",
				organization: "Organization",
				message: "Message",
				accessNeeds: "Access needs",
			};
			const message = buildEmail(values, labels, "New contact message", emailTo, emailFrom);
			await sendContact(message);
		}
	} catch (err) {
		console.error("[contact] notification threw");
	}

	return json(200, { success: true, id });
};

export const GET: APIRoute = () =>
	json(405, { success: false, error: "Use POST to submit the contact form." });
