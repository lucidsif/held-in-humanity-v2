import type { APIRoute } from "astro";
import { handleContentCreate } from "emdash";
import { getDb } from "emdash/runtime";
import fs from "node:fs";
import path from "node:path";

// Contact-form endpoint (the form on /contact posts here — "em dash api").
// Server-rendered endpoint on the EmDash site. Accepts a JSON or urlencoded
// body, validates it, and stores the submission in the `contact_messages`
// EmDash collection — browsable in the admin UI under "Contact Messages".
//
// The collection is defined in seed/seed.json (fresh installs) and was
// created on the live DB via `npx emdash schema create/add-field`.
//
// Fallback: if the collection write fails (e.g. a stale deploy without the
// collection), the submission is appended to data/contact-messages.jsonl
// (gitignored — real submissions are never committed) so no message is lost.
// The request/response contract is unchanged either way.

export const prerender = false;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_FIELD = 5000;

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
	});
}

function str(v: unknown): string {
	return String(v ?? "").trim().slice(0, MAX_FIELD);
}

function appendToJsonl(record: Record<string, unknown>): void {
	const dir = path.resolve(process.cwd(), "data");
	const file = path.join(dir, "contact-messages.jsonl");
	fs.mkdirSync(dir, { recursive: true });
	fs.appendFileSync(file, JSON.stringify(record) + "\n", "utf8");
}

export const POST: APIRoute = async ({ request }) => {
	const ct = request.headers.get("content-type") || "";
	let raw: Record<string, unknown>;
	try {
		if (ct.includes("application/json")) {
			raw = (await request.json()) as Record<string, unknown>;
		} else {
			const fd = await request.formData();
			raw = Object.fromEntries(fd.entries());
		}
	} catch {
		return json(400, { success: false, error: "Invalid request body." });
	}

	const email = str(raw.email);
	const message = str(raw.message);

	if (!EMAIL_RE.test(email)) {
		return json(400, { success: false, error: "Please provide a valid email address." });
	}
	if (!message) {
		return json(400, { success: false, error: "Please include a message so we can respond." });
	}

	const id = crypto.randomUUID();
	const createdAt = new Date().toISOString();
	const record = {
		id,
		createdAt,
		firstName: str(raw.firstName),
		lastName: str(raw.lastName),
		email,
		organization: str(raw.organization),
		message,
		accessNeeds: str(raw.accessNeeds),
		ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
		userAgent: request.headers.get("user-agent") || null,
	};

	// Primary path: EmDash collection (visible in the admin UI).
	//
	// getDb() (emdash/runtime) is the same accessor the site's content loader
	// uses: request-scoped db when the middleware installed one, otherwise the
	// shared per-isolate instance. It works on plain site routes, unlike
	// locals.emdash (EmDash admin routes only) or the request-context db
	// (not populated for local SQLite).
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
		return json(200, { success: true, id });
	} catch (err) {
		// Collection write failed — keep the message anyway.
		console.error("[contact] collection write failed; falling back to JSONL:", err);
		try {
			appendToJsonl(record);
			return json(200, { success: true, id, stored: "fallback" });
		} catch (err2) {
			console.error("[contact] JSONL fallback also failed:", err2);
			return json(500, { success: false, error: "Something went wrong saving your message. Please email us instead." });
		}
	}
};

export const GET: APIRoute = () =>
	json(405, { success: false, error: "Use POST to submit the contact form." });
