# PQC crypto inventory (CBOM) — held-in-humanity-emdash

Audited 2026-12-06 with the `post-quantum-crypto` skill (four scoped scans: runtime code, dependency tree,
transport/edge, data at rest). Method: risk-ranked inventory → Mosca assessment per data class → targets from
finalized NIST standards → milestones. Standards referenced: FIPS 203 (ML-KEM), FIPS 204 (ML-DSA),
FIPS 205 (SLH-DSA), SP 800-208, NIST IR 8547 (draft), NSA CNSA 2.0.

**Headline: this repo is near-zero app crypto by construction, and its transport is already hybrid-PQC by
platform.** The only classical crypto left lives inside the EmDash framework's transitive dependencies and in
Cloudflare's platform-managed stores — both are "track upstream / verify platform" items, not build items. Do not
add app-level crypto; the agility story is delegation.

## 0. Readiness score: 95/100 repo-controllable · 89/100 end-to-end (re-scored 2026-12-06)

Two axes, because one number hides who owns the debt. There is no external standard 0-100 PQC score; weights are
chosen per-repo, so a score is only comparable across projects that score on the same axis with the same weights.

| Dimension | Wt | Repo axis | End-to-end | Why |
|---|---|---|---|---|
| External TLS key exchange | 30 | 30 | 30 | `X25519MLKEM768` (FIPS 203 hybrid) verified live on the production hostname 2026-12-06 |
| App-level crypto hygiene | 20 | 20 | 20 | Zero hand-rolled crypto by construction; only `crypto.randomUUID()` (identifier); delegation is the agility story |
| Symmetric / Grover safety | 15 | 15 | 15 | AES-GCM-256 sessions; at-rest is platform AES (acceptable per NIST; AES-256 class is Cloudflare's choice) |
| Auth & signature readiness | 15 | 15 | 9 | Repo side is clean (no hand-rolled crypto, clean overrides). The 6-point end-to-end deduction is EmDash's internal jose JWTs / Oslo hashing / ECDSA WebAuthn passkeys — upstream-bound, and short-lived session artifacts behind a PQ-hybrid TLS channel, not harvest-now-decrypt-later archives |
| Crypto-agility & policy | 10 | 10 | 10 | No hardcoded algorithms; re-check-on-EmDash-release policy; supply-chain overrides clean |
| Key-management hygiene | 10 | 5 | 5 | `EMDASH_ENCRYPTION_KEY` unset in production (R6) — the single open item, and the only repo-controllable gap |
| **Total** | **100** | **95** | **89** | |

**Read the repo axis for "what would I fix if I owned the whole stack": only R6.** The end-to-end axis adds
upstream debt you can track but not chase (EmDash major releases, the WebAuthn PQ ecosystem). Both move to 100 when
the owner sets `EMDASH_ENCRYPTION_KEY` (R6) and EmDash upstream adopts PQ auth, respectively. Re-verify TLS from the
owner host terminal if a fresh reading is needed (sandbox DNS to the hostname is blocked): `openssl s_client
-connect held-in-humanity.c4at.workers.dev:443 -tls1_3 -groups X25519MLKEM768`.

## 1. Inventory (risk-ranked)

### R1 — Public site transport (TLS) · Platform-managed · **already hybrid**
- Asset: `https://held-in-humanity.c4at.workers.dev` (apex `heldinhumanity.com` deferred).
- Primitive: TLS 1.2/1.3, ciphers and key exchange entirely Cloudflare edge-managed; zero certificate, cipher,
  or key material in repo code (`src/worker.ts:1-198` adds HSTS + CSP only; `public/_headers` is cache-only).
- Exposure: harvest-now-decrypt-later against recorded traffic. Data lifetime: contact-form PII, ~years.
- Mosca: x(~5) + y(<1) > z? — moot for key exchange: Cloudflare already serves **X25519MLKEM768** (hybrid,
  FIPS 203-derived) by default on its edge; security holds even if the classical leg breaks.
- Target: `X25519MLKEM768` hybrid · Mode: hybrid · Dependency: Cloudflare platform · Milestone: **DONE (verified
  2026-12-06, owner host terminal):** `openssl s_client -connect held-in-humanity.c4at.workers.dev:443 -tls1_3
  -groups X25519MLKEM768` → `Negotiated TLS1.3 group: X25519MLKEM768`, `Verify return code: 0 (ok)`. The edge
  really serves the FIPS 203 hybrid KEM; no config change needed.

### R2 — Admin auth & sessions (EmDash transitive crypto) · Classical · Track upstream
- Asset: admin UI (`/_emdash/admin`), API routes.
- Primitives (all transitive via `emdash@1.7.0` / `@emdash-cms/*`, no direct imports in `src/` or `plugins/`; versions below re-confirmed unchanged on 1.7.0 the same day):
  - `jose@6.2.15` — JWT/session tokens (classical algos; short-lived sessions in KV `SESSION`).
  - `iron-webcrypto@1.2.1` (via `h3`) — AES-GCM sealed session cookies (Grover-resistant; keep, 256-bit keys).
  - `@oslojs/crypto@1.0.1` + `@oslojs/webauthn@1.0.0` — password hashing + passkeys/WebAuthn.
  - `@atcute/crypto@2.4.4` → `@noble/secp256k1@3.2.0` — ECDSA secp256k1 (AT identity packages).
- Exposure: signature forgery / token forgery only *after* a CRQC exists; sessions are short-lived and
  hostname-bound. Passkey assertions (ECDSA/Ed25519) are Shor-broken in principle, but WebAuthn has no PQ
  standard yet and the ceremony lifetimes are minutes.
- Mosca: x(short) + y(vendor-bound) > z? — no action possible in this repo; y is EmDash's roadmap.
- Target: none selectable here · Dependency: EmDash upstream (jose, oslojs, WebAuthn ecosystem) ·
  Milestone: **re-check at each EmDash major release; watch for ML-DSA/composite signature support**.

### R3 — Email channel (contact notification + magic links) · Platform-managed
- Asset: Cloudflare Email Sending (`EMAIL` binding, `wrangler.jsonc:127-130`); magic links are short-lived.
- Exposure: HNDL on recorded mail transport is not app-controllable; magic-link lifetime is minutes.
- Action: none. Note only.

### R4 — Data at rest: remote D1 (`DB`) + R2 (`MEDIA`) · Cloudflare-managed AES
- Asset: `contact_messages` PII (names, emails, messages) in production D1; media in R2.
- Primitive: Cloudflare platform-level encryption at rest (classical AES; opaque, not PQC).
- Grover: AES-128 still acceptable per NIST; AES-256 preferred for long-lived data — platform choice, not ours.
- Mosca: x(~5-10, PII) — but no app-level envelope encryption exists to migrate; the store is the platform's.
- Action: none in-repo. If PQC envelope encryption is ever wanted, it must be an EmDash feature request.

### R5 — Data at rest: local dev/rollback artifacts · Plaintext · Hygiene (not PQC)
- Asset: `.wrangler/state/v3/d1/*.sqlite` (dev mirror incl. contact messages), root `data.db`,
  `uploads/` (~194 files, mode 0600). All gitignored; plaintext on disk.
- Exposure: local-disk access, not quantum. Mosca: not applicable.
- Action: ~~owner hygiene~~ **done 2026-12-06** — the 10× `data.db.bak-*` WP-port copies are deleted
  (they held historical WP-port PII with no deletion policy). `data.db` stays as the single WP-port
  rollback artifact; the dev D1 mirror is working state, not a backup. No crypto change.

### R6 — `EMDASH_ENCRYPTION_KEY` unset in production · Hygiene prerequisite
- Asset: framework-level secret encryption (plugin secrets) — declared binding
  (`worker-configuration.d.ts:14,30,39`) but never set (`docs/CLOUDFLARE-MIGRATION.md:115`, owner action pending).
- This is classical (AES-GCM-class) at-rest encryption, not a PQC fix — but it is the prerequisite any future
  PQC envelope work would build on. Grover impact at 256-bit keys: none material.
- Action: **owner sets it** — generate with `pnpm exec emdash secrets generate` and paste that value into
  `pnpm exec wrangler secret put EMDASH_ENCRYPTION_KEY`. The value must match EmDash's expected format
  (`emdash_enc_v1_` prefix + 43 base64url chars = 32 bytes) or it is rejected (`INVALID_ENCRYPTION_KEY`);
  `openssl rand -hex` does NOT produce a valid key. Without the key, saving a secret-type plugin setting
  throws `PLUGIN_SETTING_ENCRYPTION_KEY_MISSING`; nothing on the site needs it today (no plugin stores a
  secret setting), so it is low-priority.

### R7 — Supply chain & deploy transport · Fine
- Git remote: GitHub over HTTPS (GitHub's edge already serves PQ-hybrid TLS). No GitHub Actions; deploy is
  owner-run `pnpm run deploy` → `wrangler deploy` over TLS to Cloudflare.
- Supply-chain guards present: `minimumReleaseAge: 1440`, `blockExoticSubdeps: true`, patched
  `sanitize-html@2.18.1` (`pnpm-workspace.yaml`). `pnpm audit` (2026-12-06) found 8 transitive vulns
  (1 critical / 6 high / 1 moderate) in `dompurify`, `ws`, `cross-spawn`, `happy-dom` — all on the prod
  dependency path via emdash/puck/miniflare; fixed with `overrides` in `pnpm-workspace.yaml`
  (dompurify 3.5.1, ws 8.23.1, cross-spawn 7.1.2, happy-dom 21.0.4), audit now clean. Caveat: `@emdash-cms/*`
  packages are exempt from the release cooldown — upstream compromise would bypass it (known, accepted; same class as any trusted-framework risk).
- Action: none.

### Negative findings (verified, worth keeping)
- Repo code performs **no** hashing/HMAC/AES/KEM/signature operations: the only primitive is
  `crypto.randomUUID()` for contact-message IDs (`src/plugins/contact.mjs:108`) — an identifier, not a control.
- No PQC libraries anywhere in the lockfile (no ML-KEM/ML-DSA/HQC deps) — correct, since nothing in-repo needs one.
- Contact-form rate limiting is a KV counter, not crypto — fine, noted.

## 2. Targets (from finalized standards, only where an action exists)

| Use | Target | Mode | Who delivers it |
|---|---|---|---|
| External TLS key exchange | X25519MLKEM768 (FIPS 203) | hybrid | Cloudflare edge — verify on |
| Symmetric at rest (platform stores) | AES-256 | pure | Cloudflare D1/R2 — platform default class |
| Session cookies | AES-GCM-256 via iron-webcrypto | pure | keep (Grover-safe) |
| App-level signatures/KEM | **none — do not add** | — | delegation is the agility story |
| Future: JWT/passkey PQ algs | ML-DSA / WebAuthn PQ profiles when standardized | hybrid-first | EmDash + browser ecosystem — track |

## 3. Milestones

1. **Now (owner, one-time):** ~~verify X25519MLKEM768 negotiation on the workers.dev hostname~~ **done 2026-12-06**;
   ~~prune stale `data.db.bak-*` files~~ **done 2026-12-06**; set `EMDASH_ENCRYPTION_KEY` (open — the only remaining
   one-time owner step).
2. **Ongoing:** zero-app-crypto policy — new features delegate crypto to EmDash/Cloudflare, never hand-roll;
   re-check EmDash release notes for PQC algorithm support (jose/oslojs/WebAuthn).
3. **2030 horizon (NIST IR 8547 deprecation):** reassess signatures only if this site grows long-lived signing
   roots (it has none today); WebPKI PQ certificates are not broadly deployed — nothing to adopt yet.

## 4. Completion criteria (skill checklist)

- [x] Inventory covers protocols, libraries, certificates, HSMs/KMS (none used), third parties (Cloudflare, GitHub).
- [x] Long-lived confidential data prioritized — contact PII: transport already hybrid; at-rest is platform-managed.
- [x] Algorithms from finalized standards (FIPS 203/204/205 cited; no speculative choices).
- [x] Hybrid strategy defined (platform-delivered); crypto-agility = delegation + zero hardcoded algorithms.
- [x] X25519MLKEM768 verification on the live hostname — **verified 2026-12-06** (owner host terminal:
      negotiated TLS1.3 group X25519MLKEM768, verify return code 0).