// scripts/lib/cdp.mjs — minimal CDP client over --remote-debugging-pipe for
// chrome-headless-shell, plus the site test helpers (navigate/evaluate/focus/
// mouse click / key press / console-error capture).
//
// Transport pattern: NUL-delimited JSON over stdio pipes 3 (write) and 4
// (read), same as .scratch/baseline/axe.mjs. Project rule: this is the only
// way to drive a browser in the sandbox (no full Chrome; throwaway profile,
// cleaned up on close).
//
// Usage:
//   const b = await launchBrowser();
//   await b.newPage();
//   await b.setViewport(1280, 900);
//   await b.navigate("http://127.0.0.1:4321/");
//   await b.evaluate("document.title");
//   await b.click("#nav-toggle");
//   await b.focus(".dropdown-toggle");
//   await b.press("Escape");
//   await b.close();
//   console.log(b.errors); // console error / pageerror strings

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const SHELL =
  "/Users/lucid_ego/.local/share/headless-browsers/chrome-headless-shell/mac_arm-157.0.8103.38/chrome-headless-shell-mac-arm64/chrome-headless-shell";

// CDP key table (windowsVirtualKeyCode / code) for the keys the site's nav
// handlers care about.
const KEYS = {
  ArrowDown: { key: "ArrowDown", code: "ArrowDown", vk: 40 },
  ArrowUp: { key: "ArrowUp", code: "ArrowUp", vk: 38 },
  ArrowLeft: { key: "ArrowLeft", code: "ArrowLeft", vk: 37 },
  ArrowRight: { key: "ArrowRight", code: "ArrowRight", vk: 39 },
  Escape: { key: "Escape", code: "Escape", vk: 27 },
  Tab: { key: "Tab", code: "Tab", vk: 9 },
  Enter: { key: "Enter", code: "Enter", vk: 13 },
  Home: { key: "Home", code: "Home", vk: 36 },
  End: { key: "End", code: "End", vk: 35 },
  " ": { key: " ", code: "Space", vk: 32 },
};

function esc(s) {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export async function launchBrowser() {
  if (!existsSync(SHELL)) {
    throw new Error(
      `chrome-headless-shell not found at ${SHELL} — see ~/.local/share/headless-browsers/README.md`
    );
  }
  const prof = mkdtempSync("/tmp/hh-test-");
  const child = spawn(
    SHELL,
    [
      "--single-process",
      "--no-sandbox",
      "--disable-gpu",
      `--user-data-dir=${prof}`,
      "--remote-debugging-pipe",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] },
  );

  let msgId = 0;
  const pending = new Map();
  const listeners = [];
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
        for (const l of [...listeners]) l(m);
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
        child.stdio[3].write(
          Buffer.concat([Buffer.from(JSON.stringify(msg)), Buffer.from([0])])
        );
      } catch (e) {
        reject(e);
      }
    });
  }

  const errors = [];

  const api = {
    errors,
    async close() {
      // kill() is asynchronous — Chrome may still be unlinking profile files.
      // Wait for the process to exit, then retry removal; leftover temp files
      // are a warning, never a failure.
      try { child.kill("SIGKILL"); } catch {}
      await new Promise((res) => {
        if (child.exitCode !== null || child.signalCode !== null) return res();
        const t = setTimeout(res, 5000);
        child.once("exit", () => { clearTimeout(t); res(); });
      });
      for (let i = 0; ; i++) {
        try {
          rmSync(prof, { recursive: true, force: true });
          break;
        } catch (e) {
          if (i >= 19) { console.error(`warn: could not remove ${prof}: ${e.message}`); break; }
          await sleep(250);
        }
      }
    },
    async newPage() {
      await sleep(400); // give the browser a moment
      const { targetId } = await send("Target.createTarget", { url: "about:blank" });
      const res = await send("Target.attachToTarget", { targetId, flatten: true });
      sessionId = res.sessionId;
      await send("Page.enable");
      await send("Runtime.enable");
      await send("Log.enable");
      listeners.push((m) => {
        if (m.method === "Runtime.exceptionThrown") {
          const d = m.params.exceptionDetails;
          errors.push(
            `pageerror: ${d.exception?.description || d.text || "unknown"}`.slice(0, 400)
          );
        } else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") {
          errors.push(
            `console.error: ${m.params.args.map((a) => a.value ?? a.description ?? "").join(" ")}`.slice(0, 400)
          );
        }
      });
    },
    async setViewport(width, height, mobile = false) {
      await send("Emulation.setDeviceMetricsOverride", {
        width, height, deviceScaleFactor: 1, mobile,
      });
    },
    async navigate(url) {
      const loaded = new Promise((resolve) => {
        const onMsg = (m) => {
          if (m.method !== "Page.loadEventFired") return;
          listeners.splice(listeners.indexOf(onMsg), 1);
          resolve();
        };
        listeners.push(onMsg);
      });
      const nav = send("Page.navigate", { url });
      await Promise.race([loaded, sleep(15000)]);
      await nav;
      await sleep(400); // module scripts + font settle
    },
    // Poll an expression until truthy; resolves true on success, false on timeout.
    async waitUntil(expression, { timeoutMs = 10000, intervalMs = 100 } = {}) {
      const start = Date.now();
      for (;;) {
        try {
          if (await api.evaluate(expression)) return true;
        } catch {}
        if (Date.now() - start > timeoutMs) return false;
        await sleep(intervalMs);
      }
    },
    async evaluate(expression, opts = {}) {
      const { awaitPromise = false, returnByValue = true } = opts;
      const res = await send("Runtime.evaluate", {
        expression, awaitPromise, returnByValue,
      });
      if (res.exceptionDetails) {
        throw new Error(
          `evaluate failed: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`
        );
      }
      return res.result.value;
    },
    // Click the centre of the element with real CDP mouse events (bubbles to
    // document, so outside-click handlers fire exactly as with a user click).
    async click(selector) {
      const box = await api.evaluate(
        `(function(){const el=document.querySelector("${esc(selector)}");
           if(!el) throw new Error("click: no such element: ${selector}");
           el.scrollIntoView({block:"center"});
           const r=el.getBoundingClientRect();
           return {x:r.x+r.width/2, y:r.y+r.height/2};})()`
      );
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y });
      await send("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "left", clickCount: 1 });
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x, y: box.y, button: "left", clickCount: 1 });
      await sleep(60);
    },
    async focus(selector) {
      await api.evaluate(
        `(function(){const el=document.querySelector("${esc(selector)}");
           if(!el) throw new Error("focus: no such element: ${selector}");
           el.focus();
           return document.activeElement===el;})()`
      );
    },
    // Key event on whatever currently has focus (bubbles like a real keypress).
    async press(name) {
      const k = KEYS[name];
      if (!k) throw new Error(`press: unsupported key ${name}`);
      await send("Input.dispatchKeyEvent", {
        type: "rawKeyDown", key: k.key, code: k.code,
        windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk,
      });
      await send("Input.dispatchKeyEvent", {
        type: "keyUp", key: k.key, code: k.code,
        windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk,
      });
      await sleep(60);
    },
    // Current focus, as a stable description for assertions.
    async focusInfo() {
      return api.evaluate(
        `(() => {
          const el = document.activeElement;
          return {
            id: el?.id || null,
            cls: el?.className?.baseVal !== undefined ? el?.className?.baseVal : (el?.className || ""),
            text: (el?.textContent || "").trim().replace(/\\s+/g, " ").slice(0, 60),
            tag: el?.tagName || "",
          };
        })()`
      );
    },
  };

  return api;
}
