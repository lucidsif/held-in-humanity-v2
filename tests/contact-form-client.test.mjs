// Offline tests for the contact form's client status-text rules
// (src/lib/contact-form-client.ts — the pure half of the submit handler in
// src/components/ContactForm.astro). Run with: pnpm run test:offline
// (node --test tests/*.test.mjs). No server, no DOM — plain node.
//
// The 2026-12 report: VoiceOver announced "undefined" before the success
// message. The server's every error path carries a literal message or falls
// back, so the guarantee we can pin here is the client's: whatever the route
// answers (or fails to answer), the role="status" region only ever receives a
// non-empty string — never undefined, never "".
import { test } from "node:test";
import assert from "node:assert/strict";
import {
	SENDING_TEXT,
	SUCCESS_TEXT,
	SERVER_ERROR_TEXT,
	NETWORK_ERROR_TEXT,
	readErrorText,
	isSuccess,
} from "../src/lib/contact-form-client.ts";

test("status constants are non-empty literal strings", () => {
	for (const text of [SENDING_TEXT, SUCCESS_TEXT, SERVER_ERROR_TEXT, NETWORK_ERROR_TEXT]) {
		assert.equal(typeof text, "string");
		assert.ok(text.trim().length > 0);
		assert.ok(!text.includes("undefined"));
	}
});

test("isSuccess accepts only the exact envelope on an ok response", () => {
	assert.equal(isSuccess({ success: true, data: { id: "01H…" } }, true), true);
	assert.equal(isSuccess({ success: true }, true), true); // honeypot answer: no data
	assert.equal(isSuccess({ success: false, error: { message: "x" } }, true), false);
	assert.equal(isSuccess({ success: true }, false), false); // 500 with a stale body
	assert.equal(isSuccess({}, true), false);
	assert.equal(isSuccess(null, true), false);
	assert.equal(isSuccess(undefined, true), false);
	assert.equal(isSuccess("success", true), false);
});

test("readErrorText returns the server message when present", () => {
	assert.equal(
		readErrorText({ success: false, error: { code: "error_email_invalid", message: "Please provide a valid email address." } }),
		"Please provide a valid email address.",
	);
	assert.equal(readErrorText({ success: false, error: { message: "Too many messages. Please try again later." } }), "Too many messages. Please try again later.");
	assert.equal(readErrorText({ error: "Bare string error" }), "Bare string error");
});

test("readErrorText never yields undefined or an empty string", () => {
	// The exact shapes that could leak "undefined" into the live region.
	const payloads = [
		{}, // res.json() fell back to {} on a malformed body
		{ error: undefined },
		{ error: null },
		{ error: {} },
		{ error: { message: undefined } },
		{ error: { message: null } },
		{ error: { message: "" } },
		{ error: { message: "   " } },
		{ error: 42 },
		{ error: { code: "INTERNAL_ERROR" } }, // no message key
		{ success: false },
		null,
		undefined,
		"not an object",
		42,
	];
	for (const payload of payloads) {
		const text = readErrorText(payload);
		assert.equal(typeof text, "string", `payload ${JSON.stringify(payload)} produced a non-string`);
		assert.ok(text.trim().length > 0, `payload ${JSON.stringify(payload)} produced empty text`);
		assert.ok(!text.includes("undefined"), `payload ${JSON.stringify(payload)} produced text containing "undefined"`);
		assert.equal(text, SERVER_ERROR_TEXT);
	}
});