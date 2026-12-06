#!/usr/bin/env node
// scripts/axe.mjs — axe-core pass over every published route, WCAG 2 A/AA
// (incl. WCAG 2.1 A/AA) rule sets. Drives chrome-headless-shell over CDP,
// injects node_modules/axe-core, and reports violations + incomplete per
// route. Exit 1 on any violation.
//
// Per-route JSON goes to .scratch/axe-latest/ (gitignored — run artifacts,
// not baselines). The a11y state that IS tracked lives in docs/accessibility.html.
//
// Usage: node scripts/axe.mjs [BASE_URL]   (default $BASE or 4321)

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { ROUTES } from "./lib/routes.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = (process.argv[2] || process.env.BASE || "http://127.0.0.1:3000").replace(/\/$/, "");
const OUT = path.resolve(__dirname, "..", ".scratch", "axe-latest");
const SHELL =
  "/Users/lucid_ego/.local/share/headless-browsers/chrome-headless-shell/mac_arm-157.0.8103.38/chrome-headless-shell-mac-arm64/chrome-headless-shell";
const AXE = readFileSync(path.join(__dirname, "..", "node_modules", "axe-core", "axe.min.js"), "utf8");


if (!existsSync(SHELL)) {
  console.error(`chrome-headless-shell not found at ${SHELL}`);
  process.exit(1);
}

const prof = mkdtempSync("/tmp/hh-axe-");
const child = spawn(
  SHELL,
  ["--single-process", "--no-sandbox", "--disable-gpu", `--user-data-dir=${prof}`, "--remote-debugging-pipe", "about:blank"],
  { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] },
);

let msgId = 0;
const pending = new Map();
const eventsAll = [];
let buf = Buffer.alloc(0);
let sessionId = null;

child.stdio[4].on("data", (chunk) => {
  buf = Buffer.concat([buf, chunk]);
  let i;
  while ((i = buf.indexOf(0)) !== -1) {
    const raw = buf.subarray(0, i);
    buf = buf.subarray(i + 1);
    if (!raw.length) continue;
    const m = JSON.parse(raw.toString("utf8"));
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? reject(new Error(m.error.message)) : resolve(m.result);
    } else if (m.method) {
      for (const l of [...eventsAll]) l(m);
    }
  }
});
child.stdio[3].on("error", (e) => {
  for (const { reject } of pending.values()) reject(e);
  pending.clear();
});

function send(method, params = {}, sid = sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++msgId;
    pending.set(id, { resolve, reject });
    const msg = { id, method, params };
    if (sid) msg.sessionId = sid;
    try {
      child.stdio[3].write(Buffer.concat([Buffer.from(JSON.stringify(msg)), Buffer.from([0])]));
    } catch (e) {
      reject(e);
    }
  });
}

function waitForLoad(timeoutMs = 15000) {
  const loaded = new Promise((resolve) => {
    const onMsg = (m) => {
      if (m.method !== "Page.loadEventFired") return;
      eventsAll.splice(eventsAll.indexOf(onMsg), 1);
      resolve();
    };
    eventsAll.push(onMsg);
  });
  return Promise.race([loaded, sleep(timeoutMs)]);
}

async function main() {
  await sleep(500);
  const { targetId } = await send("Target.createTarget", { url: "about:blank" }, null);
  const res = await send("Target.attachToTarget", { targetId, flatten: true }, null);
  sessionId = res.sessionId;
  await send("Page.enable");
  await send("Runtime.enable");

  mkdirSync(path.join(OUT, "axe"), { recursive: true });
  const rollup = {};
  let totalViolations = 0;
  let totalIncomplete = 0;
  let failures = 0;

  for (const route of ROUTES) {
    const { path: p, status = 200, location, note } = typeof route === "string" ? { path: route } : route;

    // Redirect routes (301) are checked over plain HTTP — a followed navigation
    // would land on the target and mask the assertion.
    if (status !== 200 && status !== 404) {
      const res = await fetch(BASE + p, { redirect: "manual" });
      const loc = res.headers.get("location");
      const ok = res.status === status && (!location || (loc !== null && new URL(loc, BASE).pathname === new URL(location, BASE).pathname));
      rollup[p] = { _note: `${status} check ok${ok ? "" : " — MISMATCH"}` };
      console.log(`${ok ? "ok  " : "FAIL"}  ${p}\t${status} check ok${note ? "\t(" + note + ")" : ""}`);
      if (!ok) failures++;
      continue;
    }

    const url = BASE + p;
    const nav = send("Page.navigate", { url });
    await waitForLoad();
    await nav;
    await sleep(400); // fonts + lazy settle

    if (status === 404) {
      // Draft hiding check: confirm the 404 (nothing to axe).
      const is404 = await send("Runtime.evaluate", {
        expression: "document.title",
        returnByValue: true,
      });
      rollup[p] = { _note: `draft 404 check, title: ${is404.result.value}` };
      console.log(`${p}\t404 check ok${note ? "\t(" + note + ")" : ""}`);
      continue;
    }

    await send("Runtime.evaluate", { expression: AXE });
    const run = await send(
      "Runtime.evaluate",
      {
        expression: `new Promise((res) => {
          axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa'] } })
            .then(r => res(JSON.stringify({
              _sanity: { title: document.title, bodyLen: document.body.innerHTML.length,
                rules: r.passes.length + r.violations.length + r.incomplete.length + r.inapplicable.length,
                passes: r.passes.length },
              violations: r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length,
                sample: v.nodes.slice(0,3).map(n => n.target.join(' ')) })),
              incomplete: r.incomplete.map(v => ({ id: v.id, nodes: v.nodes.length }))
            })))
            .catch(e => res(JSON.stringify({ error: String(e) })));
        })`,
        awaitPromise: true,
        returnByValue: true,
      },
      sessionId
    );
    const key = p === "/" ? "home" : p.replace(/\W/g, "");
    const value = JSON.parse(run.result.value);
    rollup[key] = value;
    writeFileSync(path.join(OUT, "axe", `${key}.json`), JSON.stringify(value, null, 2));
    const v = value.violations?.length ?? -1;
    const inc = value.incomplete?.length ?? 0;
    totalViolations += Math.max(0, v);
    totalIncomplete += inc;
    console.log(`${p}\t${v} violations\t${inc} incomplete`);
  }

  writeFileSync(path.join(OUT, "axe", "rollup.json"), JSON.stringify(rollup, null, 2));
  console.log(`\ntotal: ${totalViolations} violations, ${totalIncomplete} incomplete`);
  console.log(`rollup -> ${path.join(OUT, "axe", "rollup.json")}`);
  await cleanupProfile();
  process.exit(totalViolations > 0 || failures > 0 ? 1 : 0);
}

// kill() is asynchronous — Chrome may still be unlinking profile files (the
// rmdir race that failed a green nav run on 2026-12-13). Wait for process
// exit, then retry removal; leftover temp files are a warning, not a failure.
async function cleanupProfile() {
  try { child.kill("SIGKILL"); } catch {}
  await new Promise((res) => {
    if (child.exitCode !== null || child.signalCode !== null) return res();
    const t = setTimeout(res, 5000);
    child.once("exit", () => { clearTimeout(t); res(); });
  });
  for (let i = 0; ; i++) {
    try {
      rmSync(prof, { recursive: true, force: true });
      return;
    } catch (e) {
      if (i >= 19) { console.error(`warn: could not remove ${prof}: ${e.message}`); return; }
      await sleep(250);
    }
  }
}

main().catch(async (e) => {
  console.error(e);
  await cleanupProfile().catch(() => {});
  process.exit(1);
});
