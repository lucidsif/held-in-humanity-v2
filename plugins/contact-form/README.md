# Sandboxed contact-form plugin (Cloudflare Sandbox)

The Cloudflare-sandbox counterpart of the retired native route in
`src/plugins/contact.mjs`. It implements the same submission behavior — same URL
(`POST /_emdash/api/plugins/contact-form/submit`), same rules, same presentation
strings, same submission envelope — but runs inside the Cloudflare Sandbox
runtime (`sandboxRunner`) with no direct filesystem, `process.env`, raw `fetch`,
or host access. A bug in this code can no longer write outside the plugin's
declared capabilities or burn the Worker's request budget; it dies as a failed
request instead.

> **This plugin IS wired in (2026-12-04).** `astro.config.mjs` registers it as
> `sandboxed: [contactForm]` with `sandboxRunner: sandbox()`, and `wrangler.jsonc`
> carries the `worker_loaders` LOADER binding in both the top-level config
> (local dev) and the `env.production` block (deploy). The native plugin in
> `src/plugins/contact.mjs` is retired — see "Rollback" below.

## Identity source

`descriptor.mjs` is the single identity source for this plugin — it is what
`astro.config.mjs` imports and what the sandbox registration uses. There is no
`emdash-plugin.jsonc`: that manifest is for the atproto registry CLI
(`@emdash-cms/plugin-cli`), which requires a publisher DID or handle the
local-only plugin does not have — and the old hand-written manifest failed the
CLI's own validation. If the plugin is ever packaged for the registry, re-add
the manifest with a real publisher identity.

## Activation state — READ THIS BEFORE DEPLOYING

Worker Loader requires the **Cloudflare Workers Paid plan**. On the free plan
the Worker fails to load sandboxed plugins: EmDash logs a warning at startup
and the contact-form route is silently absent — the public form would 404 with
no useful error. This is the honest downside of this wiring: the deploy either
fails loudly or the route is missing.

Owner go-aheads needed (not done here):

1. Confirm the Workers Paid plan is in place, or be ready for a failed/silent
   deploy.
2. In the admin (`/_emdash/admin`), enable the plugin if it is missing from the
   Plugin registry and set **Notification recipient** in its settings — the
   native `CONTACT_RECIPIENT_EMAIL` var cannot be read by a sandboxed plugin, so
   the recipient now lives in plugin settings. The notification is best-effort
   and silently skipped when the setting is empty.
3. Deploy, verify live:

   ```bash
   curl -i -X POST https://<site>/_emdash/api/plugins/contact-form/submit \
     -H "Origin: <site-origin>" -H "Sec-Fetch-Site: same-origin" \
     --data-urlencode "email=tester@example.com" \
     --data-urlencode "message=hello"
   # -> {"success":true,"data":{"id":"…"}} and a new row in Contact Messages, published
   ```

4. Verify the admin Contact Messages view still lists the created record as
   **published** (the sandboxed create makes records as drafts, then publishes
   them — see `plugin.mjs`).

## Rollback (native route)

1. Remove `sandboxed: [contactForm]` + `sandboxRunner: sandbox()` from
   `astro.config.mjs`, re-import `contactForm` from `src/plugins/contact.mjs`,
   and re-add `contactForm()` to `plugins:`.
2. Remove the top-level + `env.production` `worker_loaders` blocks from
   `wrangler.jsonc`.
3. Redeploy, verify the form works (the old CF Rate Limiter bindings come back).

## Deliberate differences from the native route

| Native (`src/plugins/contact.mjs`) | Sandboxed (this plugin) |
| --- | --- |
| CF Rate Limiter bindings `CONTACT_RL_IP` / `CONTACT_RL_GLOBAL` (atomic, enforcement) | KV counter with the same policy (3/min per IP, 20/min global, 60 s window) — **not atomic**, can race under concurrent load. Best-effort; documented here honestly. |
| Owner email via `CONTACT_RECIPIENT_EMAIL` Worker var | Notification recipient via `recipient_email` plugin setting (Block Kit admin) |
| Slugs `msg-<uuid>` (set explicitly by the native plugin) | No slug — the sandbox `content.create` API accepts no slug option, so submissions land with a null slug (admin list shows email + date, not a slug). Cosmetic. |
| Runs in the same process | Isolated isolate — CPU/subrequest/wall-time limits; no direct `process.env`/`fetch`/`fs` |
| Full process authority | Limited to declared capabilities: `content:write`, `content:publish`, `email:send` |

The KV-counter trade-off is the one real functional downgrade. If atomic rate
limiting must stay, roll back to the native plugin — it keeps the CF Rate
Limiter bindings. The KV limiter fails **open** when KV is unavailable (it
never blocks a legitimate message), matching the native plugin's "allows and
logs once" behaviour when neither binding exists.

## What is verified offline (no sandbox, no deploy)

- `tests/sandbox-contact-form.test.mjs` — pins the plugin's field rules
  (parse, honeypot, validate, same-origin, email text, first-error) against the
  trusted native rules in `src/lib/contact.ts`, so the two cannot silently drift.
- `pnpm build` — resolves the entrypoint, embeds the code, and validates the
  manifest against EmDash's shape checks (now runs wired).
- `pnpm test:offline` — the current suite.

## What needs the owner, not an agent

- The Workers Paid plan (or the knowledge that the route will fail on free),
  the admin settings (Notification recipient), the deploy, and the live sweep
  (production canonical URLs, status codes, admin view) — not something we
  click against the live site.
