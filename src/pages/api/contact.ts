import type { APIRoute } from "astro";
import fs from "node:fs";
import path from "node:path";

// Contact-form endpoint (the form on /contact posts here — "em dash api").
// Server-rendered endpoint on the EmDash site. Accepts a JSON or urlencoded
// body, validates it, and appends the submission to data/contact-messages.jsonl
// (gitignored — real submissions are never committed).
//
// Persistence is intentionally a flat JSONL file so this works with zero extra
// schema/migrations. To make submissions browsable in the admin later, swap the
// appendFileSync for a write into a `contact_messages` EmDash collection or a
// plugin `ctx.storage` table — the request/contract below stays the same.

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

	const record = {
		id: crypto.randomUUID(),
		createdAt: new Date().toISOString(),
		firstName: str(raw.firstName),
		lastName: str(raw.lastName),
		email,
		organization: str(raw.organization),
		message,
		accessNeeds: str(raw.accessNeeds),
		ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
		userAgent: request.headers.get("user-agent") || null,
	};

	const dir = path.resolve(process.cwd(), "data");
	const file = path.join(dir, "contact-messages.jsonl");
	fs.mkdirSync(dir, { recursive: true });
	fs.appendFileSync(file, JSON.stringify(record) + "\n", "utf8");

	return json(200, { success: true, id: record.id });
};

export const GET: APIRoute = () =>
	json(405, { success: false, error: "Use POST to submit the contact form." });
