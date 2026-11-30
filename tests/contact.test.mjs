// Offline tests for the contact form's pure rules (src/lib/contact.ts).
// Run with: pnpm run test:offline  (node --test tests/*.test.mjs)
// No server, no EmDash, no Cloudflare — plain node.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
	parseForm,
	validate,
	honeypotFilled,
	isSameOriginPost,
	decideRate,
	clientIp,
	buildEmail,
	LIMITS,
	HONEYPOT_FIELD,
} from "../src/lib/contact.ts";

// ---------- parsing ----------

test("parseForm trims values and clips at the limits", () => {
	const long = "x".repeat(LIMITS.message + 50);
	const { values } = parseForm({
		get: (name) => ({ firstName: "  Ada  ", lastName: "", email: "a@b.co", message: long, organization: "", accessNeeds: "" })[name],
	});
	assert.equal(values.firstName, "Ada");
	assert.equal(values.message.length, LIMITS.message);
});

test("parseForm reads the raw honeypot", () => {
	const { honeypot } = parseForm({ get: (name) => (name === HONEYPOT_FIELD ? "bot-stuff" : "") });
	assert.equal(honeypot, "bot-stuff");
});

test("honeypotFilled flags non-empty honeypot values only", () => {
	assert.equal(honeypotFilled(""), false);
	assert.equal(honeypotFilled("   "), false);
	assert.equal(honeypotFilled("x"), true);
});

// ---------- validation ----------

test("validate returns no errors for a good message", () => {
	assert.deepEqual(
		validate({ firstName: "Ada", lastName: "", email: "ada@example.org", organization: "", message: "Hello", accessNeeds: "" }),
		[],
	);
});

test("validate reports missing and invalid email, and missing message", () => {
	const missing = validate({ firstName: "", lastName: "", email: "", organization: "", message: "hi", accessNeeds: "" });
	assert.deepEqual(missing.map((e) => e.key), ["error_email_missing"]);

	const invalid = validate({ firstName: "", lastName: "", email: "not-an-email", organization: "", message: "hi", accessNeeds: "" });
	assert.deepEqual(invalid.map((e) => e.key), ["error_email_invalid"]);

	const noMessage = validate({ firstName: "", lastName: "", email: "a@b.co", organization: "", message: "", accessNeeds: "" });
	assert.deepEqual(noMessage.map((e) => e.key), ["error_message_missing"]);
});

test("validate flags over-long names and messages", () => {
	const errors = validate({
		firstName: "x".repeat(LIMITS.firstName + 1),
		lastName: "",
		email: "a@b.co",
		organization: "",
		message: "x".repeat(LIMITS.message + 1),
		accessNeeds: "",
	});
	assert.ok(errors.some((e) => e.key === "error_name_long"));
	assert.ok(errors.some((e) => e.key === "error_message_long"));
});

test("validate rejects control characters in the name and email", () => {
	const errors = validate({ firstName: "bad\u0007name", lastName: "", email: "ok@b.co", organization: "", message: "hi", accessNeeds: "" });
	assert.ok(errors.some((e) => e.key === "error_name_long"));
});

// ---------- same-origin ----------

test("isSameOriginPost accepts plain requests with no fetch headers", () => {
	assert.equal(isSameOriginPost({ url: "https://example.com/api/contact", headers: { get: () => null } }), true);
});

test("isSameOriginPost rejects cross-site fetch-site values", () => {
	const headers = { get: (name) => (name === "sec-fetch-site" ? "cross-site" : null) };
	assert.equal(isSameOriginPost({ url: "https://example.com/api/contact", headers }), false);
});

test("isSameOriginPost rejects a mismatched origin header", () => {
	const headers = { get: (name) => (name === "origin" ? "https://evil.example" : null) };
	assert.equal(isSameOriginPost({ url: "https://example.com/api/contact", headers }), false);
});

test("isSameOriginPost allows an origin that matches the request url", () => {
	const headers = { get: (name) => (name === "origin" ? "https://example.com" : null) };
	assert.equal(isSameOriginPost({ url: "https://example.com/api/contact", headers }), true);
});

// ---------- rate limits ----------

const limiter = (success) => ({ limit: async () => ({ success }) });

test("decideRate allows when every limiter allows", async () => {
	assert.equal(await decideRate(limiter(true), limiter(true), "1.2.3.4"), "allow");
});

test("decideRate limits when the per-visitor limit is exhausted", async () => {
	assert.equal(await decideRate(limiter(false), limiter(true), "1.2.3.4"), "limited");
});

test("decideRate limits when the global limit is exhausted", async () => {
	assert.equal(await decideRate(limiter(true), limiter(false), "1.2.3.4"), "limited");
});

test("decideRate reports unavailable when no bindings exist", async () => {
	assert.equal(await decideRate(undefined, undefined, "1.2.3.4"), "unavailable");
});

test("decideRate reports unavailable when a limiter throws", async () => {
	const throwing = { limit: async () => { throw new Error("boom"); } };
	assert.equal(await decideRate(throwing, limiter(true), "1.2.3.4"), "unavailable");
});

test("clientIp prefers CF-Connecting-IP and falls back to XFF", () => {
	assert.equal(clientIp({ get: (n) => (n === "cf-connecting-ip" ? "  9.9.9.9 " : null) }), "9.9.9.9");
	assert.equal(clientIp({ get: (n) => (n === "x-forwarded-for" ? "1.1.1.1, 2.2.2.2" : null) }), "1.1.1.1");
	assert.equal(clientIp({ get: () => null }), "");
});

// ---------- the email ----------

test("buildEmail keeps names on one line and reply-to on the visitor", () => {
	const message = buildEmail(
		{ firstName: "Ada", lastName: "Lovelace", email: "ada@example.org", organization: "ACME", message: "Hi\nthere", accessNeeds: "" },
		{ name: "Name", email: "Email", organization: "Organization", message: "Message", accessNeeds: "Access needs" },
		"New\ncontact\nmessage",
		"owner@example.com",
		"sender@example.com",
	);
	assert.equal(message.to, "owner@example.com");
	assert.equal(message.from.email, "sender@example.com");
	assert.equal(message.replyTo, "ada@example.org");
	assert.equal(message.subject, "New contact message");
	assert.match(message.text, /Ada Lovelace/);
	assert.match(message.text, /ACME/);
	assert.match(message.text, /Hi\nthere/);
	assert.equal(message.text.includes("Access needs:"), false);
});
