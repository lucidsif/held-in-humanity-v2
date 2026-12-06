/**
 * Behavior tests for the disclosure navigation — run against the served
 * site over CDP. Every check compares observed state to the expected state
 * and fails loudly on mismatch:
 *
 *   pnpm build
 *   astro preview --port 8010
 *   BASE=http://127.0.0.1:8010 node scripts/nav-behavior.mjs
 *
 * Expected values follow the hestia-child reference implementation
 * (reference/wp/hestia-child/assets/js/disclosure-nav-*.js — 2026-09-26
 * final state) plus the owner-approved port decisions (mobile Escape closes
 * the whole panel; row state persists across panel closes).
 *
 * Top-level menu (seed): Home (link), Services (submenu: Overview,
 * Individual Support, Expressive Art, Family Services), About (submenu:
 * About & Approach, Who We Are, FAQs, Values, Accessibility, Mutual Aid
 * Fund), Contact (link).
 */
import { spawn } from "node:child_process";
import { access, mkdtemp, rm } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

const SHELL =
  "/Users/lucid_ego/.local/share/headless-browsers/chrome-headless-shell/mac_arm-157.0.8103.38/chrome-headless-shell-mac-arm64/chrome-headless-shell";
const BASE = process.env.BASE || "http://127.0.0.1:3000";

let failures = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${name} — ${
      ok ? "ok" : `actual ${JSON.stringify(actual)} ≠ expected ${JSON.stringify(expected)}`
    }`
  );
}
function log(name, detail) {
  console.log(`ok    ${name} — ${detail}`);
}

// ---- CDP over --remote-debugging-pipe (NUL-delimited JSON) -------------
// POSIX pipe mode: Chrome reads fd 3, writes fd 4 (spawn stdio indexes 3/4).
function pipeCDP(proc) {
  const c = { n: 0, pending: new Map(), waiters: [] };
  let buf = Buffer.alloc(0);
  proc.stdio[4].on("data", (d) => {
    buf = Buffer.concat([buf, d]);
    let i;
    while ((i = buf.indexOf(0)) !== -1) {
      const raw = buf.subarray(0, i);
      buf = buf.subarray(i + 1);
      if (!raw.length) continue;
      const m = JSON.parse(raw.toString("utf8"));
      if (m.id && c.pending.has(m.id)) {
        const { res, rej } = c.pending.get(m.id);
        c.pending.delete(m.id);
        m.error ? rej(new Error(m.error.message)) : res(m.result);
      } else if (m.method) {
        for (const w of [...c.waiters]) w(m);
      }
    }
  });
  c.send = (method, params = {}, sessionId) =>
    new Promise((res, rej) => {
      const id = ++c.n;
      c.pending.set(id, { res, rej });
      proc.stdio[3].write(
        Buffer.concat([Buffer.from(JSON.stringify(sessionId ? { id, sessionId, method, params } : { id, method, params })), Buffer.from([0])])
      );
    });
  c.waitFor = (pred, ms = 15000) =>
    new Promise((res, rej) => {
      const t = setTimeout(() => { c.waiters.splice(c.waiters.indexOf(h), 1); rej(new Error("waitFor timeout")); }, ms);
      const h = (m) => { if (pred(m)) { clearTimeout(t); c.waiters.splice(c.waiters.indexOf(h), 1); res(m); } };
      c.waiters.push(h);
    });
  return c;
}

const VK = {
  Enter: 13, " ": 32, Escape: 27, Tab: 9,
  ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40,
  Home: 36, End: 35,
};
const CODE = {
  Enter: "Enter", " ": "Space", Escape: "Escape", Tab: "Tab",
  ArrowLeft: "ArrowLeft", ArrowUp: "ArrowUp", ArrowRight: "ArrowRight",
  ArrowDown: "ArrowDown", Home: "Home", End: "End",
};

async function main() {
  if (!(await access(SHELL).then(() => true).catch(() => false))) {
    console.error(`chrome-headless-shell not found at ${SHELL}`);
    process.exit(1);
  }
  const tmp = await mkdtemp("/tmp/nav-behavior-");
  const proc = spawn(
    SHELL,
    ["--single-process", "--no-sandbox", "--disable-gpu", `--user-data-dir=${tmp}`, "--remote-debugging-pipe", "about:blank"],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] }
  );
  proc.on("error", (e) => { console.error("FATAL: chrome spawn failed:", e.message); process.exit(2); });
  const c = pipeCDP(proc);

  await sleep(500);
  const { targetId } = await c.send("Target.createTarget", { url: "about:blank" });
  const { sessionId: S } = await c.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (m, p = {}) => c.send(m, p, S);

  const errors = [];
  c.waiters.push((m) => {
    if (m.method === "Runtime.exceptionThrown")
      errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || "exception");
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error")
      errors.push(m.params.args.map((a) => a.value || a.description).join(" "));
  });

  await send("Page.enable");
  await send("Runtime.enable");

  const evalJS = async (expr) => {
    const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error("eval: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  const focusSel = (sel) =>
    evalJS(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw new Error("missing "+${JSON.stringify(sel)});e.focus();return e.tagName})()`);
  const state = async () =>
    JSON.parse(await evalJS(`JSON.stringify({
      focus:(()=>{const e=document.activeElement;return e?{tag:e.tagName,id:e.id,cls:String(e.className),txt:(e.textContent||"").replace(/\\s+/g," ").trim().slice(0,40)}:null})(),
      exp:Object.fromEntries([...document.querySelectorAll("#main-navigation .dropdown-toggle")].map(b=>[b.textContent.replace(/\\s+/g," ").trim().slice(0,12),b.getAttribute("aria-expanded")])),
      open:[...document.querySelectorAll("#main-navigation .nav-item.has-dropdown")].filter(li=>li.querySelector(".dropdown-toggle")?.getAttribute("aria-expanded")==="true").map(li=>li.querySelector(".dropdown-toggle").textContent.trim().slice(0,12)),
      panelOpen:document.getElementById("nav-toggle")?.getAttribute("aria-expanded"),
      status:(document.getElementById("heldhh-disclosure-status")?.textContent)||null
    })`));
  // Raw (trusted) key events — default actions like Enter-navigation fire.
  const press = async (key) => {
    const base = { key, code: CODE[key] ?? key, windowsVirtualKeyCode: VK[key] ?? 0, nativeVirtualKeyCode: VK[key] ?? 0 };
    await send("Input.dispatchKeyEvent", { ...base, type: "rawKeyDown" });
    await send("Input.dispatchKeyEvent", { ...base, type: "keyUp" });
    await sleep(120);
  };
  const click = async (sel) => {
    // The reference's plain nav links leave ArrowDown un-prevented, so the
    // browser scrolls natively — and in headless single-process that scroll
    // step lands up to ~90 ms AFTER the key event is acked (observed: sy=0
    // at +30 ms, sy=40 by +90 ms after the key check). A click dispatched
    // right after a keyboard check can therefore drift the non-sticky header
    // under the pointer (the click then lands on the hero image and the
    // toggle never sees it). Wait out the pending scroll, snap back to top,
    // and hit-verify the pointer over the target before dispatching; retry
    // if anything still moved.
    let x = 0, y = 0, ok = false;
    for (let i = 0; i < 8 && !ok; i++) {
      await evalJS("window.scrollTo({top:0,behavior:'instant'}); true");
      await sleep(150); // > observed max pending-scroll landing delay
      const sy = await evalJS("window.scrollY");
      ({ x, y } = JSON.parse(await evalJS(
        `(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw new Error("missing "+${JSON.stringify(sel)});const r=e.getBoundingClientRect();return JSON.stringify({x:r.x+r.width/2,y:r.y+r.height/2})})()`
      )));
      const hit = await evalJS(
        `(()=>{const e=document.elementFromPoint(${x},${y});return e?!!e.closest(${JSON.stringify(sel)}):false})()`
      );
      ok = sy === 0 && hit;
    }
    if (!ok) throw new Error("click: pointer never settled over " + sel);
    // mouseMoved first: without a prior move, a cold CDP click can hit-test
    // against a stale position and land on the neighbour (observed 1-in-5
    // flake on the “click opens” checks).
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    for (const type of ["mousePressed", "mouseReleased"])
      await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    await sleep(150);
  };
  // Deterministic load waits. A cold Astro dev server compiles each route on
  // its first request, which can exceed any fixed timeout — so we never trust
  // a sleep or a single Page.loadEventFired event (which can also arrive from
  // a PREVIOUS in-flight navigation and resolve the wrong waiter). Instead we
  // poll the page itself until it reports its own location and
  // readyState=complete. Context-destroyed errors during navigation are
  // expected and retried.
  const LOAD_TIMEOUT_MS = 90_000;
  const waitLoad = async (pathname) => {
    const deadline = Date.now() + LOAD_TIMEOUT_MS;
    let last = "(no state yet)";
    while (Date.now() < deadline) {
      try {
        const r = JSON.parse(await evalJS(`JSON.stringify({p:location.pathname,rs:document.readyState})`));
        last = `${r.rs} @ ${r.p}`;
        if (r.p === pathname && r.rs === "complete") return;
      } catch {
        last = "(execution context destroyed — navigation in flight)";
      }
      await sleep(150);
    }
    throw new Error(`waitLoad: page never reached readyState=complete at ${pathname} within ${LOAD_TIMEOUT_MS}ms (last: ${last})`);
  };
  const navTo = async (path, w, h, mobile) => {
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile });
    const url = BASE + path;
    // A server that is still booting answers connection-refused; Chrome then
    // shows an error page whose location still matches `path`, so the pathname
    // check alone would happily accept it. Page.navigate reports network-level
    // failures in errorText — retry those until the load timeout instead.
    const deadline = Date.now() + LOAD_TIMEOUT_MS;
    for (;;) {
      const r = await send("Page.navigate", { url });
      if (!r?.errorText) break;
      if (Date.now() > deadline) throw new Error(`navTo: navigation to ${url} failed: ${r.errorText}`);
      console.log(`ok    server not ready (${r.errorText}) — retrying in 1s`);
      await sleep(1000);
    }
    await waitLoad(new URL(url).pathname);
    await sleep(400);
  };

  /* ============================== desktop =============================== */
  console.log(`\n— desktop (1280×900) —`);
  await navTo("/", 1280, 900, false);
  check("no console/page errors on load", errors.length, 0);

  const SV = "#main-navigation li:nth-child(2) > .dropdown-toggle"; // Services
  const AB = "#main-navigation li:nth-child(3) > .dropdown-toggle"; // About

  await focusSel(SV);
  await press("ArrowDown");
  let s = await state();
  check("ArrowDown on closed toggle: opens + focus first item", [s.exp["Services"], s.focus.txt], ["true", "Overview"]);

  await press("ArrowDown");
  s = await state();
  check("ArrowDown in submenu: next item", s.focus.txt, "Individual Support");
  await press("ArrowUp");
  s = await state();
  check("ArrowUp in submenu: previous item", s.focus.txt, "Overview");

  await press("Escape");
  s = await state();
  check("Escape: submenu closed + focus toggle", [s.exp["Services"], s.focus.cls.includes("dropdown-toggle")], ["false", true]);

  await press("ArrowUp");
  s = await state();
  check("ArrowUp on closed toggle: no-op (reference)", [s.exp["Services"], s.focus.cls.includes("dropdown-toggle")], ["false", true]);

  await press("ArrowDown");
  s = await state();
  check("ArrowDown on closed toggle: opens + first item", [s.exp["Services"], s.focus.txt], ["true", "Overview"]);
  await press("Escape");

  // Plain top-level link arrow model (reference bindPlainLink).
  const PLAIN = "#main-navigation > li.nav-item > a"; // first plain link = Home
  await focusSel(PLAIN);
  const plainLabel = (await state()).focus.txt;
  log("focused plain top-level link", plainLabel);
  await press("ArrowRight");
  s = await state();
  check("ArrowRight from plain link: Services toggle (no open)", [s.focus.txt, s.exp["Services"]], ["Services", "false"]);
  await press("ArrowRight");
  s = await state();
  check("ArrowRight again: About toggle", s.focus.txt, "About");
  await press("ArrowLeft");
  s = await state();
  check("ArrowLeft: back to Services toggle", s.focus.txt, "Services");

  await press("End");
  s = await state();
  check("End from middle: last control (Contact)", s.focus.txt, "Contact");
  await press("Home");
  s = await state();
  check("Home: first control", s.focus.txt, plainLabel);

  await press("ArrowLeft");
  s = await state();
  check("ArrowLeft from first: wraps to Contact", s.focus.txt, "Contact");

  await focusSel(PLAIN);
  await press("ArrowDown");
  s = await state();
  check("ArrowDown on plain link: no-op (reference)", s.focus.tag, "A");

  // Toggle arrows close open menus (arrows are bound to the toggle, not to
  // submenu items — reference model). Open via click, refocus the toggle,
  // then arrow left.
  await click(SV);
  s = await state();
  check("setup: click opens Services", s.exp["Services"], "true");
  await focusSel(SV);
  await press("ArrowLeft");
  s = await state();
  // Controls: [Home, Services, About, Contact] — prev from Services is Home.
  check("ArrowLeft from open toggle: moves + closes", [s.exp["Services"], s.focus.txt], ["false", "Home"]);

  // Tab from submenu closes everything.
  await evalJS(`document.querySelector(${JSON.stringify(SV)}).click()`);
  await sleep(120);
  await focusSel("#main-navigation li:nth-child(2) .dropdown-menu a");
  await press("Tab");
  s = await state();
  check("Tab from submenu: all closed", s.open, []);

  // Hover-open (WP hestia-child port): resting over a has-dropdown row
  // shows the panel via a CSS :hover rule. Three contracts:
  //   1. plain hover opens the panel visually;
  //   2. hovering a keyboard-focused row is suppressed (focus-within guard);
  //   3. an explicit open (aria-expanded="true") wins over the guard.
  const vis = async (sel) =>
    JSON.parse(
      await evalJS(
        `(()=>{const li=document.querySelector(${JSON.stringify(sel)});const dd=li.querySelector(".dropdown-menu");const r=dd.getBoundingClientRect();return JSON.stringify({visible:r.height>0&&getComputedStyle(dd).display!=="none"})})()`
      )
    );
  const mouseTo = async (sel) => {
    const r = JSON.parse(
      await evalJS(
        `(()=>{const e=document.querySelector(${JSON.stringify(sel)});const r=e.getBoundingClientRect();return JSON.stringify({x:r.x+r.width/2,y:r.y+r.height/2})})()`
      )
    );
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x, y: r.y });
    await sleep(200);
  };
  const SWALL = "#main-navigation li:nth-child(2)"; // Services row
  await mouseTo(SWALL);
  check("hover on Services row: panel visible", (await vis(SWALL)).visible, true);
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 640, y: 700 });
  await sleep(200);
  check("mouse out: panel hidden", (await vis(SWALL)).visible, false);
  await focusSel(SV); // keyboard focus on the toggle
  await mouseTo(SWALL);
  check("hover on keyboard-focused row: suppressed", (await vis(SWALL)).visible, false);
  await evalJS(`document.querySelector(${JSON.stringify(SV)}).click()`); // explicit open
  await mouseTo(SWALL);
  check("hover on explicitly-open row: panel visible", (await vis(SWALL)).visible, true);
  await evalJS(`document.body.click()`); // clear explicit open
  await sleep(200);

  // Click outside closes.
  await click(SV);
  s = await state();
  check("click toggle: opens", s.exp["Services"], "true");
  await evalJS(`document.body.click()`);
  await sleep(150);
  s = await state();
  check("click outside: closed", s.exp["Services"], "false");

  // Keyboard Enter on a submenu link → navigation + focus restore (#1/#3).
  await evalJS(`document.querySelector(${JSON.stringify(SV)}).click()`);
  await sleep(120);
  const t3sel = "#main-navigation li:nth-child(2) .dropdown-menu li:nth-child(3) > a";
  const target3 = await evalJS(`document.querySelector(${JSON.stringify(t3sel)}).getAttribute("href")`);
  await focusSel(t3sel);
  await press("Enter");
  // Long wait covers cold compile; if navigation genuinely fails the
  // pathname check below reports FAIL (script continues, exit 1) instead
  // of aborting the whole step.
  try { await waitLoad(new URL(target3, BASE).pathname); } catch { /* report via the check */ }
  await sleep(400); // focus-restore + sessionStorage consumption settle
  const d1 = JSON.parse(await evalJS(`JSON.stringify({path:location.pathname,focus:document.activeElement?.id||document.activeElement?.tagName,flag:sessionStorage.getItem("heldhh-nav-focus")})`));
  check("Enter on submenu link: navigated", d1.path, target3);
  check("destination: focus restored to #main", d1.focus, "main");
  check("destination: one-shot flag consumed", d1.flag, null);

  // Space on a submenu link → navigation (reference activates on Space).
  await navTo("/", 1280, 900, false);
  await evalJS(`document.querySelector(${JSON.stringify(SV)}).click()`);
  await sleep(120);
  const t2sel = "#main-navigation li:nth-child(2) .dropdown-menu li:nth-child(2) > a";
  const target2 = await evalJS(`document.querySelector(${JSON.stringify(t2sel)}).getAttribute("href")`);
  await focusSel(t2sel);
  await press(" ");
  try { await waitLoad(new URL(target2, BASE).pathname); } catch { /* report via the check */ }
  await sleep(400);
  const d2 = JSON.parse(await evalJS(`JSON.stringify({path:location.pathname,focus:document.activeElement?.id||document.activeElement?.tagName})`));
  check("Space on submenu link: navigated", d2.path, target2);
  check("Space destination: focus #main", d2.focus, "main");

  /* =============================== mobile =============================== */
  console.log(`\n— mobile (390×844) —`);
  await navTo("/", 390, 844, true);
  check("no console/page errors (mobile load)", errors.length, 0);
  check("burger visible", await evalJS(`(()=>{const r=document.getElementById("nav-toggle").getBoundingClientRect();return r.width>0&&r.height>0})()`), true);
  // Regression guard (2026-11-13 "mobile nav is gone"): the mobile full-bleed
  // bleed rule once over-bleed the hero image over the static header —
  // elementFromPoint at the burger centre returned the IMG and real clicks
  // never reached the toggle. Geometry must keep the band media below the
  // header AND the burger itself must be the topmost element at its centre.
  const geom = JSON.parse(
    await evalJS(
      `(()=>{const h=document.querySelector(".site-header");const b=document.querySelector(".puck-band");const m=document.querySelector(".puck-home-hero-media");const t=document.getElementById("nav-toggle");const r=t.getBoundingClientRect();const e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return JSON.stringify({headerBottom:Math.round(h.getBoundingClientRect().bottom),bandTop:Math.round(b.getBoundingClientRect().top),mediaTop:Math.round(m.getBoundingClientRect().top),hit:e?!!e.closest("#nav-toggle"):false})})()`
    )
  );
  check("media does not cover the header (media starts at/below header bottom)", geom.mediaTop >= geom.headerBottom, true);
  check("burger is the topmost element at its centre", geom.hit, true);
  let m = await state();
  check("menu closed initially", m.panelOpen, "false");

  await click("#nav-toggle");
  m = await state();
  check("burger click: panel open + announced", [m.panelOpen, m.status], ["true", "Menu expanded"]);

  await click(SV); // Services row
  m = await state();
  check("row click: submenu opens in place + announced", [m.exp["Services"], m.status], ["true", "Services submenu expanded"]);

  await click(AB); // About row
  m = await state();
  check("single-open invariant: About opens, Services closes", [m.exp["About"], m.exp["Services"]], ["true", "false"]);
  check("row announce (About)", m.status, "About submenu expanded");

  await click(AB);
  m = await state();
  check("row re-click: closes + announces", [m.exp["About"], m.status], ["false", "About submenu collapsed"]);

  // Keyboard path on a row (panel open).
  // NOTE: with focus INSIDE an open submenu, Enter is the item's own native
  // activation (navigation) — so the Enter-close contract is tested with
  // focus on the row, never on an item.
  if ((await state()).panelOpen !== "true") await click("#nav-toggle"); // ensure panel open
  await focusSel(SV);
  await press("Enter");
  m = await state();
  check("keyboard Enter on closed row: opens + focus first item", [m.exp["Services"], m.focus.txt], ["true", "Overview"]);

  // Escape: closes the whole panel + focus burger (owner-approved port
  // contract); row state persists across panel closes.
  await press("Escape");
  m = await state();
  check("Escape: panel closed + announced + focus burger", [m.panelOpen, m.status, m.focus.id], ["false", "Menu collapsed", "nav-toggle"]);
  check("Escape: row state persists", m.exp["Services"], "true");

  await click("#nav-toggle");
  m = await state();
  check("reopened panel: submenu state restored", m.exp["Services"], "true");

  // Enter on an OPEN row: closes it, focus back to the row.
  await focusSel(SV);
  await press("Enter");
  m = await state();
  check("keyboard Enter on open row: closes + focus row", [m.exp["Services"], m.focus.cls.includes("dropdown-toggle")], ["false", true]);

  await press("ArrowDown");
  m = await state();
  check("ArrowDown on closed row: opens + first item", [m.exp["Services"], m.focus.txt], ["true", "Overview"]);

  // focusin outside the header closes the panel without moving focus.
  await evalJS(`document.getElementById("main").focus()`);
  await sleep(150);
  m = await state();
  check("focus outside header: panel closes", m.panelOpen, "false");
  check("close did not steal focus", m.focus.id, "main");
  check("close announced", m.status, "Menu collapsed");

  check("no console/page errors after interaction", errors.length, 0);

  console.log(failures ? `\n${failures} FAILURES` : "\nALL CHECKS PASSED");

  // Deterministic cleanup: kill() is asynchronous — Chrome is still unlinking
  // files in its profile while we try to rmdir it (ENOTEMPTY raced a green run
  // on 2026-12-13). Wait for the process to exit, then retry the removal;
  // leftover temp files are a warning, never a test failure.
  proc.kill();
  await Promise.race([new Promise((res) => proc.once("exit", res)), sleep(5000)]);
  for (let i = 0; ; i++) {
    try {
      await rm(tmp, { recursive: true, force: true });
      break;
    } catch (e) {
      if (i >= 19) {
        console.error(`warn: could not remove ${tmp}: ${e.message}`);
        break;
      }
      await sleep(250);
    }
  }
  process.exit(failures ? 1 : 0);
}

main().catch((e) => { console.error("FATAL:", e); process.exit(2); });
