// Offline tests for the sandboxed contact-form plugin (plugins/contact-form/plugin.mjs).
// Run with: pnpm run test:offline  (node --test tests/*.test.mjs)
// No server, no EmDash, no Cloudflare — plain node with a fake ctx.
//
// Two jobs:
//   1. Pin the plugin's pure rules against the trusted native rules in
//      src/lib/contact.ts — the plugin must not drift from the trusted path.
//   2. Drive the route handler end to end against a fake ctx — the same flow
//      the host drives, minus the sandbox.
import { test } from "node:test";
import assert from "node:assert/strict";
import plugin, { parseForm, validate, honeypotFilled, isSameOriginPost, buildEmailText, firstError } from "../plugins/contact-form/plugin.mjs";
import {
	parseForm as nativeParseForm,
	validate as nativeValidate,
	honeypotFilled as nativeHoneypotFilled,
	isSameOriginPost as nativeIsSameOriginPost,
	buildEmail,
	LIMITS,
	HONEYPOT_FIELD,
} from "../src/lib/contact.ts";

const nativeEntries = (values) => Object.entries(values).map(([name, value]) => ({ name, kind: "text", value }));

const fakeCtx = () => {
	const calls = { create: [], publish: [], email: [], kvSet: [] };
	const state = { rateWindow: null };
	return {
		calls,
		state,
		ctx: {
			content: {
				create: async (collection, data) => {
					calls.create.push({ collection, data });
					return { id: "test-id-123", slug: "msg-test-id-123", status: "draft" };
				},
				getVersioned: async (collection, id) => ({ _rev: "rev-1", data: {} }),
				publish: async (collection, id, options) => {
					calls.publish.push({ collection, id, options });
					return { id };
				},
			},
			kv: {
				get: async () => state.rateWindow,
				set: async (_key, value) => {
					state.rateWindow = value;
					calls.kvSet.push(value);
				},
			},
			settings: {
				get: async (key) => (key === "recipient_email" ? "owner@example.com" : null),
			},
			email: {
				send: async (message) => {
					calls.email.push(message);
				},
			},
			site: { name: "Test", url: "https://example.com", locale: "en" },
		},
	};
};

const routeCtx = (entries, overrides = {}) => ({
	input: { entries },
	request: { url: "https://example.com/_emdash/api/plugins/contact-form/submit", method: "POST", headers: { origin: "https://example.com", "sec-fetch-site": "same-origin" } },
	requestMeta: { ip: "203.0.113.10", userAgent: "test-agent", referer: null, geo: null },
	...overrides,
});

// ---- 1. Parity with the native pure rules ----

test("parseForm mirrors the native trim/clip rules", () => {
	const values = { firstName: "  Ada  ", lastName: "", email: "a@b.co", organization: "", message: "x".repeat(LIMITS.message + 50), accessNeeds: "" };
	const entries = Object.entries(values).map(([name, value]) => ({ name, kind: "text", value }));
	const native = nativeParseForm({ get: (name) => values[name] ?? "" });
	const pluginValues = parseForm(entries);
	assert.deepEqual(pluginValues.values, native.values);
});

test("parseForm mirrors the native honeypot read (raw, untrimmed)", () => {
	const entries = [
		{ name: "firstName", kind: "text", value: "Ada" },
		{ name: HONEYPOT_FIELD, kind: "text", value: "bot-stuff" },
	];
	const native = nativeParseForm({ get: (name) => (name === HONEYPOT_FIELD ? "bot-stuff" : name === "firstName" ? "Ada" : "") });
	assert.equal(parseForm(entries).honeypot, native.honeypot);
});

test("validate mirrors the native error list", () => {
	const cases = [
		{ firstName: "Ada", lastName: "", email: "a@b.co", organization: "", message: "hello", accessNeeds: "" },
		{ firstName: "", lastName: "", email: "", organization: "", message: "", accessNeeds: "" },
		{ firstName: "Ada", lastName: "", email: "not-an-email", organization: "", message: "hello", accessNeeds: "" },
		{ firstName: "Ada", lastName: "", email: "a@b.co", organization: "", message: "x".repeat(LIMITS.message + 1), accessNeeds: "" },
		{ firstName: "x".repeat(LIMITS.firstName + 1), lastName: "", email: "a@b.co", organization: "", message: "hello", accessNeeds: "" },
	];
	for (const values of cases) {
		assert.deepEqual(validate(values), nativeValidate(values));
	}
});

test("honeypotFilled mirrors the native rule", () => {
	assert.equal(honeypotFilled("bot-stuff"), true);
	assert.equal(honeypotFilled("   "), false);
	assert.equal(honeypotFilled(""), false);
	assert.equal(honeypotFilled("bot-stuff"), nativeHoneypotFilled("bot-stuff"));
});

test("isSameOriginPost mirrors the native rule", () => {
	const cases = [
		{ url: "https://example.com/submit", headers: { origin: "https://example.com", "sec-fetch-site": "same-origin" } },
		{ url: "https://example.com/submit", headers: { origin: "https://evil.example", "sec-fetch-site": "none" } },
		{ url: "https://example.com/submit", headers: { origin: "https://example.com", "sec-fetch-site": "cross-site" } },
		{ url: "https://example.com/submit", headers: { "sec-fetch-site": "same-origin" } },
		{ url: "https://example.com/submit", headers: {} },
		{ url: "https://example.com/submit", headers: { origin: "not a url" } },
	];
	for (const { url, headers } of cases) {
		const native = nativeIsSameOriginPost({ url, headers: { get: (name) => headers[name.toLowerCase()] ?? null } });
		assert.equal(isSameOriginPost({ url, headers }), native);
	}
});

test("buildEmailText mirrors the native email body", () => {
	const values = {
		firstName: "Ada",
		lastName: "Lovelace",
		email: "ada@example.com",
		organization: "Example",
		message: "Hello there",
		accessNeeds: "Wheelchair access",
	};
	const native = buildEmail(values, {
		name: "Name",
		email: "Email",
		organization: "Organization",
		message: "Message",
		accessNeeds: "Access needs",
	}, "New contact message", "owner@example.com", "sender@example.com");
	assert.equal(buildEmailText(values), native.text);
});

test("firstError mirrors the native error strings", () => {
	assert.equal(firstError([{ field: "firstName", key: "error_name_long" }]), "Please keep your name under 100 characters or split it across the fields.");
	assert.equal(firstError([{ field: "email", key: "error_email_missing" }]), "Please provide a valid email address.");
	assert.equal(firstError([{ field: "email", key: "error_email_invalid" }]), "Please provide a valid email address.");
	assert.equal(firstError([{ field: "message", key: "error_message_missing" }]), "Please include a message so we can respond.");
	assert.equal(firstError([{ field: "message", key: "error_message_long" }]), `Please keep your message under ${LIMITS.message} characters.`);
	assert.equal(firstError([]), "Please check the form and try again.");
});

// ---- 2. The handler, end to end (against a fake ctx) ----

test("handler persists a published record and sends the notification", async () => {
	const { calls, ctx } = fakeCtx();
	const entries = [
		{ name: "firstName", kind: "text", value: "Ada" },
		{ name: "lastName", kind: "text", value: "Lovelace" },
		{ name: "organization", kind: "text", value: "Example" },
		{ name: "email", kind: "text", value: "ada@example.com" },
		{ name: "message", kind: "text", value: "Please respond." },
		{ name: "accessNeeds", kind: "text", value: "Wheelchair access" },
		{ name: HONEYPOT_FIELD, kind: "text", value: "" },
	];
	const result = await plugin.routes.submit.handler(routeCtx(entries), ctx);
	assert.deepEqual(result, { id: "test-id-123" });
	assert.equal(calls.create.length, 1);
	assert.equal(calls.create[0].collection, "contact_messages");
	assert.equal(calls.create[0].data.email, "ada@example.com");
	assert.equal(calls.create[0].data.message, "Please respond.");
	assert.equal(calls.create[0].data.first_name, "Ada");
	assert.equal(calls.create[0].data.ip, "203.0.113.10");
	assert.equal(calls.create[0].data.user_agent, "test-agent");
	assert.equal(calls.publish.length, 1);
	assert.equal(calls.publish[0].collection, "contact_messages");
	assert.equal(calls.publish[0].id, "test-id-123");
	assert.equal(calls.email.length, 1);
	assert.equal(calls.email[0].to, "owner@example.com");
	assert.equal(calls.email[0].replyTo, "ada@example.com");
	assert.match(calls.email[0].text, /Ada Lovelace/);
});

test("handler swallows the notification failure without failing the request", async () => {
	const { calls, ctx } = fakeCtx();
	ctx.email = { send: async () => { throw new Error("send failed"); } };
	const entries = [
		{ name: "email", kind: "text", value: "ada@example.com" },
		{ name: "message", kind: "text", value: "Please respond." },
		{ name: HONEYPOT_FIELD, kind: "text", value: "" },
	];
	const result = await plugin.routes.submit.handler(routeCtx(entries), ctx);
	assert.deepEqual(result, { id: "test-id-123" });
	assert.equal(calls.create.length, 1);
});

test("handler answers a bot with silent success and stores nothing", async () => {
	const { calls, ctx } = fakeCtx();
	const entries = [
		{ name: "email", kind: "text", value: "garbage" },
		{ name: "message", kind: "text", value: "garbage" },
		{ name: HONEYPOT_FIELD, kind: "text", value: "bot-stuff" },
	];
	const result = await plugin.routes.submit.handler(routeCtx(entries), ctx);
	assert.deepEqual(result, { id: "ignored" });
	assert.equal(calls.create.length, 0);
	assert.equal(calls.email.length, 0);
});

test("handler rejects a cross-site POST before parsing", async () => {
	const { calls, ctx } = fakeCtx();
	const entries = [{ name: "email", kind: "text", value: "a@b.co" }, { name: "message", kind: "text", value: "hi" }];
	await assert.rejects(
		() => plugin.routes.submit.handler(routeCtx(entries, { request: { url: "https://example.com/x", method: "POST", headers: { origin: "https://evil.example", "sec-fetch-site": "none" } } }), ctx),
		/Forbidden/,
	);
	assert.equal(calls.create.length, 0);
});

test("handler rejects invalid input with the first field error", async () => {
	const { ctx } = fakeCtx();
	const entries = [
		{ name: "email", kind: "text", value: "not-an-email" },
		{ name: "message", kind: "text", value: "hello" },
		{ name: HONEYPOT_FIELD, kind: "text", value: "" },
	];
	await assert.rejects(
		() => plugin.routes.submit.handler(routeCtx(entries), ctx),
		/Please provide a valid email address/,
	);
});

test("handler rate-limits the fourth send from the same IP in a window", async () => {
	const { calls, ctx, state } = fakeCtx();
	const entries = [
		{ name: "email", kind: "text", value: "ada@example.com" },
		{ name: "message", kind: "text", value: "hello" },
		{ name: HONEYPOT_FIELD, kind: "text", value: "" },
	];
	// The plugin keeps one kv record across calls, matching the real bridge.
	const handler = plugin.routes.submit.handler;
	for (let i = 0; i < 3; i++) {
		const result = await handler(routeCtx(entries), ctx);
		assert.equal(result.id, "test-id-123");
	}
	await assert.rejects(() => handler(routeCtx(entries), ctx), /Too many messages/);
	assert.equal(calls.create.length, 3);
	assert.ok(state.rateWindow && state.rateWindow.perIp["203.0.113.10"] === 3);
});

test("handler fails honestly when the collection write fails", async () => {
	const { calls, ctx } = fakeCtx();
	ctx.content.create = async () => { throw new Error("collection write failed"); };
	const entries = [
		{ name: "email", kind: "text", value: "ada@example.com" },
		{ name: "message", kind: "text", value: "hello" },
		{ name: HONEYPOT_FIELD, kind: "text", value: "" },
	];
	await assert.rejects(() => plugin.routes.submit.handler(routeCtx(entries), ctx), /collection write failed/);
	assert.equal(calls.publish.length, 0);
});

test("handler returns 'ignored' for a config-less body", async () => {
	const { ctx } = fakeCtx();
	await assert.rejects(() => plugin.routes.submit.handler({ input: null }, ctx), /Invalid request body/);
});

// ---- 3. Descriptor shape ----

test("descriptor is standard-format, content-only, and declares the route contract", async () => {
	const { default: descriptor } = await import("../plugins/contact-form/descriptor.mjs");
	assert.equal(descriptor.id, "contact-form");
	assert.equal(descriptor.format, "standard");
	assert.equal(descriptor.entrypoint, "./plugins/contact-form/plugin.mjs");
	assert.deepEqual(descriptor.capabilities, ["content:write", "content:publish", "email:send"]);
	assert.equal(descriptor.hooks.length, 0);
	assert.deepEqual(descriptor.allowedHosts, []);
	assert.equal(descriptor.storage.id, undefined);
	assert.equal(descriptor.routes.length, 1);
	const [route] = descriptor.routes;
	assert.equal(route.name, "submit");
	assert.equal(route.public, true);
	assert.deepEqual(route.methods, ["POST"]);
	assert.equal(route.request.body, "form-data");
	assert.equal(route.request.maxBytes, 65536);
	assert.deepEqual(route.request.headers, ["origin", "sec-fetch-site"]);
});
