# Docs — master index

One index for the whole docs tree. Every entry lists its audience; `edits` = plain language for the site
owner, `both` = plain part + technical part, `dev` = build/architecture reference.

In-admin (served by the docs plugin, admin → **Docs**):

| Guide | Audience | What it covers |
|---|---|---|
| `docs/index.html` | both | Master map: who owns what, external resources, where to ask |
| `docs/handoff.html` | editors | What was done, why, what is live, keep-healthy checklist |
| `docs/how-it-was-built.html` | both | How the site was built: the people, the local AI (no cloud), the guardrails, and how to take over |
| `docs/emdash-cms.html` | both | EmDash in plain words + the technical contract |
| `docs/visual-editor.html` | both | What is editable today (9 sections) + the Puck contract |
| `docs/security.html` | both | What keeps the site safe + what the build enforces |
| `docs/accessibility.html` | both | WCAG AA promise + the checklist behind it |
| `docs/site-architecture.html` | developers | Visual overview: blocks, data flow, commands |
| `docs/wp-vs-emdash.html` | both | The two builds, side by side — measured: size, LOC, plugins, performance, attack surface |
| `docs/deploy.html` | both | How to own your deploy: your own Cloudflare account — or your own server |
| `docs/performance.html` | both | What the site spends, the numbers it must stay inside (perf:gate + CI budget), the edge cache, and what to keep true when adding pages or dependencies |
| `docs/fresh-clone.html` | both | Take it over yourself: the exact fresh-clone steps — the keys you need, where to get each one, and how |
| `docs/course.html` | developers | Interactive, self-contained course through the codebase — edge worker, SSR content, Puck layer, sandboxed form, checks & releases (zero CDNs, offline, quiz-gated) |

`docs/index.html` renders the doc map with **real relative links** (`handoff.html` &c.): they open natively from the filesystem and from any static server with no JavaScript. Inside the deployed admin the docs load in a sandboxed iframe (`srcDoc`), where a relative href cannot resolve — there the link script posts `docs:navigate` to the parent, which switches the doc in place. If the script never runs, links still work everywhere except that one iframe.

Repo reference (developers/agents — plain-markdown, not served in the admin):

| Guide | What it covers |
|---|---|
| `docs/RUNBOOK.md` | How this site actually runs: who does what (owner vs AI), the full lifecycle (install → dev → pre-deploy checks → owner deploy → verify), the media reality, orientation table |
| `docs/FRESH-CLONE.md` | From `git clone` to a running site — what the demo seed is, what the real content is, and the recreation order (content -> media -> build). In-admin twin: `docs/fresh-clone.html` |
| `docs/SITE-ARCHITECTURE.md` | Full technical reference: block model, the Puck-vs-block-model contract, data flow, ports, gotchas, Puck layer |
| `docs/THEME-PORT.md` | Design decisions, measured values, intentional differences (do not "fix") |
| `docs/DESIGN-SYSTEM.md` | Palette contract: presets, token registry, contrast gate |
| `docs/SEO.md` | What every page emits: og/canonical/JSON-LD, edge-cache/security contract, gaps |
| `docs/CLOUDFLARE-MIGRATION.md` | Deploy history and live-verification state |
| `docs/RELEASE-PLAYBOOK.md` | The release pipeline: verify → deploy → verify live → record |
| `docs/lessons-learned.md` | What broke, what was learned (§1-6) |
| `docs/PQC-CBOM.md` | Post-quantum crypto inventory: risk-ranked CBOM, Mosca assessment, targets, milestones (audited 2026-12-06) |

## Rules

- **One topic, one doc.** If a fact appears in two places, the other copy is wrong — delete it at the source.
- **Audience first.** Plain-language content lives in the HTML guides; the .md files are the technical reference.
- **Don't edit production by hand.** Editing surfaces are the admin (content) and the repo (code). Content changes go through the admin; code changes through git.
- **Mark what is owner-side** honestly (apex domain, passkey on apex, optional search-index rebuild, secret key).

## Guard

`pnpm docs:check` (also `tests/docs.test.mjs` in `pnpm test:offline`) fails if: a `docs/*.html` is missing from
the plugin route map or admin sidebar (or vice versa), a doc is missing an accessibility baseline (lang,
description, single h1, main, sticky nav, focus-visible, reduced-motion), a nav anchor has no target, or a
retired doc name is still referenced anywhere in the repo. If it fails, fix the docs tree — do not delete the check.

## Adding a doc

1. Write `docs/<topic>.html` following the pattern (see `.agents/skills/in-admin-docs/SKILL.md`).
2. Register it in `src/plugins/docs.mjs` (route) and `src/plugins/docs-admin.tsx` (DOCS list, audience badge).
3. Add the guide to the doc map table in `docs/index.html` (one row: `<a class="doc-link" data-key="<key>" href="<topic>.html">Open</a>`).
4. Run `pnpm docs:check` — it must pass.

Reuse this tree in future EmDash projects: the skill at `.agents/skills/in-admin-docs/SKILL.md` covers the
portable parts (route map, audience picker, iframe serving, the guard), and only the theme vars are client-specific.
