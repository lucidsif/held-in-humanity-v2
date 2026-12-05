/* ==========================================================================
   Disclosure navigation — Held in Humanity
   Vanilla port of the hestia-child APG disclosure-nav keyboard model
   (reference/wp/hestia-child/assets/js/disclosure-nav-desktop.js,
   disclosure-nav-mobile.js, mobile-nav-swipe-collapse.js — the 2026-09-26
   final state). Desktop (>=992px): top-level dropdown rows are native
   <button class="dropdown-toggle"> (aria-expanded / aria-controls); plain
   top-level rows are <a>. Mobile (<992px): the hamburger toggles the whole
   #main-navigation; rows expand in place.

   DESKTOP (reference bindToggle / bindPlainLink / bindSubmenuLink):
     Toggle rows:      Enter/Space  toggle (open → focus first submenu item;
                                 close → focus returns to the row);
                       ArrowDown    open (if closed) + focus first item;
                       ArrowLeft/Right/Home/End move between top-level rows
                                 (wrapping);
                       Escape (open) close + focus the row.
                       ArrowUp is intentionally UNBOUND (reference does not
                       handle it on the toggle).
     Plain links:      ArrowLeft/Right/Home/End move between top-level rows
                       (wrapping); Enter/Space activate natively. ArrowDown
                       is unbound (reference).
     Submenu links:    ArrowDown/ArrowUp cycle items with wrap; Escape closes
                       the submenu and returns focus to the toggle (the
                       reference's documented model; its code binds Escape on
                       the toggle only); Tab closes the menu (net-equivalent
                       to the reference's focusout-close); Space activates
                       the link (the reference navigates manually).

   MOBILE (reference disclosure-nav-mobile.js + mobile-nav-swipe-collapse.js):
     - One disclosure button per row: tap/Enter/Space toggles the submenu in
       place; opening one row closes any other open row (single-open
       invariant).
     - Keyboard: Enter/Space toggle (open → focus first item, close → focus
       the row); ArrowDown opens (if closed) + focuses the first item.
     - Live region #heldhh-disclosure-status (polite): touch/click row
       toggles announce "<Row> submenu expanded|collapsed"; every panel
       open/close announces "Menu expanded|collapsed". The iOS VoiceOver
       gap this closes is documented in the reference (2026-07-21 owner
       testing).
     - Escape closes the WHOLE panel and focuses the hamburger (port design,
       owner-approved "keep the behavior exact" — the reference has no
       panel-level Escape; its close paths are swipe/tap/focus-outside).
     - Focus moving OUTSIDE the header while the panel is open closes it
       without moving focus (reference focusin-collapse, the TalkBack leave
       path; 2026-10-17: close paths never yank the cursor).
   NOT ported (WP-layout-specific iOS workarounds, logged in
   docs/accessibility.html): swipe/tap-to-collapse gestures, tap-focus
   anchoring (WebKit landmark parking), scroll pinning.

   Keyboard-nav focus contract (#1/#3): a keyboard activation of a nav LINK
   (not a fragment href) sets a one-shot sessionStorage flag; the
   destination page focuses <main id="main">.

   Markup hooks (do not change — Header.astro documents the contract):
     #nav-toggle, #main-navigation, #site-nav,
     .nav-item, .nav-item.has-dropdown, .dropdown-toggle, .dropdown-menu,
     .is-open
   ========================================================================== */

const DESKTOP_QUERY = "(min-width: 992px)";
const NAV_FOCUS_KEY = "heldhh-nav-focus";
const STATUS_ID = "heldhh-disclosure-status";

let bound = false;

// No-op on the server (SSR) — this is browser-only.
if (typeof document !== "undefined" && typeof window !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
}

function init(): void {
  bind();
  restoreFocus();
}

function bind(): void {
  if (bound) return;
  bound = true;

  const nav = document.getElementById("site-nav");
  if (nav) bindDesktop(nav);

  const burger = document.getElementById("nav-toggle");
  const menu = document.getElementById("main-navigation");
  if (burger && menu) bindMobile(burger, menu);
}

/* ------------------------- focus contract (a11y #1/#3) ------------------- */

// Remember a keyboard-initiated navigation so the destination page can
// restore focus to <main id="main">.
function markKeyboardNav(): void {
  try {
    window.sessionStorage.setItem(NAV_FOCUS_KEY, "1");
  } catch {
    /* sessionStorage unavailable — ignore */
  }
}

function restoreFocus(): void {
  let flag: string | null = null;
  try {
    flag = window.sessionStorage.getItem(NAV_FOCUS_KEY);
    if (flag === "1") window.sessionStorage.removeItem(NAV_FOCUS_KEY);
  } catch {
    return;
  }
  if (flag !== "1") return;
  const main = document.getElementById("main");
  if (main) main.focus({ preventScroll: true });
}

/* ------------------------------- helpers --------------------------------- */

function isDesktop(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia(DESKTOP_QUERY).matches
  );
}

function setExpanded(btn: Element, open: boolean): void {
  btn.setAttribute("aria-expanded", open ? "true" : "false");
}

function closeAll(root: ParentNode, except?: Element): void {
  for (const li of root.querySelectorAll(".nav-item.has-dropdown")) {
    const b = li.querySelector(".dropdown-toggle");
    if (b && b !== except) setExpanded(b, false);
  }
}

function toggle(li: Element, open: boolean): void {
  const b = li.querySelector(".dropdown-toggle");
  if (b) setExpanded(b, open);
}

function firstItem(li: Element): HTMLElement | null {
  return li.querySelector<HTMLElement>(".dropdown-menu a");
}

function focusEl(el: HTMLElement | null): void {
  el?.focus();
}

function rowLabel(btn: Element): string {
  return (btn.textContent || "").replace(/\s+/g, " ").trim();
}

/* --------------- live region (reference: #heldhh-disclosure-status) ------ */

let statusEl: HTMLElement | null = null;

function liveStatus(): HTMLElement | null {
  if (statusEl && statusEl.isConnected) return statusEl;
  let el = document.getElementById(STATUS_ID);
  if (!el) {
    el = document.createElement("div");
    el.id = STATUS_ID;
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.className = "heldhh-disclosure-status";
    document.body.appendChild(el);
  }
  statusEl = el;
  return el;
}

function announce(text: string): void {
  const el = liveStatus();
  if (el) el.textContent = text;
}

/* ------------------------------ desktop ---------------------------------- */

function bindDesktop(root: HTMLElement): void {
  // Toggle on click. Guarded to desktop only: on mobile the bindMobile
  // handler owns the toggle (double-handling would double-toggle).
  root.addEventListener("click", (e: MouseEvent) => {
    if (!isDesktop()) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    const btn = target?.closest(".dropdown-toggle") ?? null;
    if (!btn) return;
    const li = btn.closest(".nav-item.has-dropdown");
    if (!li) return;
    const willOpen = btn.getAttribute("aria-expanded") !== "true";
    closeAll(root, btn);
    toggle(li, willOpen);
    if (willOpen) focusEl(firstItem(li));
    e.preventDefault();
  });

  // Keyboard model (reference: bindToggle / bindPlainLink / bindSubmenuLink).
  root.addEventListener("keydown", (e: KeyboardEvent) => {
    if (!isDesktop()) return;
    if (!(e.target instanceof HTMLElement)) return;
    const target = e.target;
    const key = e.key;
    const isLink = target instanceof HTMLAnchorElement;
    const href = isLink ? target.getAttribute("href") ?? "" : "";
    const li = target.closest(".nav-item.has-dropdown");
    const isToggle = !!li && target.classList.contains("dropdown-toggle");
    const open = isToggle && target.getAttribute("aria-expanded") === "true";

    // --- Enter / Space -----------------------------------------------------
    if (key === "Enter" || key === " " || key === "Spacebar") {
      if (isToggle && li) {
        // Reference: preventDefault + mark; the toggle behaviour is the
        // open-and-focus contract (open → first item, close → the row).
        e.preventDefault();
        markKeyboardNav();
        const willOpen = !open;
        closeAll(root, target);
        toggle(li, willOpen);
        focusEl(willOpen ? firstItem(li) : target);
        return;
      }
      if (isLink) {
        const fragment = href.startsWith("#");
        if (fragment) return; // in-page anchor: no focus-restoration flag
        if (li) {
          // Submenu option: the reference activates on Space manually.
          if (key === " " || key === "Spacebar") {
            e.preventDefault();
            markKeyboardNav();
            target.click();
          } else {
            markKeyboardNav(); // Enter: native activation proceeds
          }
        } else if (key === " " || key === "Spacebar") {
          // Plain top-level link: the reference prevents the default
          // (page scroll) and marks, but does not navigate on Space.
          e.preventDefault();
          markKeyboardNav();
        }
        return;
      }
      return;
    }

    // --- Top-level toggle row ----------------------------------------------
    if (isToggle && li) {
      switch (key) {
        case "ArrowDown":
          e.preventDefault();
          if (!open) {
            closeAll(root, target);
            toggle(li, true);
          }
          focusEl(firstItem(li));
          break;
        case "ArrowLeft":
          e.preventDefault();
          moveTopLevel(root, target, "prev");
          break;
        case "ArrowRight":
          e.preventDefault();
          moveTopLevel(root, target, "next");
          break;
        case "Home":
          e.preventDefault();
          moveTopLevel(root, target, "first");
          break;
        case "End":
          e.preventDefault();
          moveTopLevel(root, target, "last");
          break;
        case "Escape":
          if (open) {
            e.preventDefault();
            toggle(li, false);
            focusEl(target);
          }
          break;
        // ArrowUp: unbound — the reference's bindToggle has no ArrowUp case.
      }
      return;
    }

    // --- Plain top-level link ------------------------------------------------
    if (isLink && !li) {
      switch (key) {
        case "ArrowLeft":
          e.preventDefault();
          moveTopLevel(root, target, "prev");
          break;
        case "ArrowRight":
          e.preventDefault();
          moveTopLevel(root, target, "next");
          break;
        case "Home":
          e.preventDefault();
          moveTopLevel(root, target, "first");
          break;
        case "End":
          e.preventDefault();
          moveTopLevel(root, target, "last");
          break;
        // ArrowDown: unbound — the reference's bindPlainLink has no case.
      }
      return;
    }

    // --- Inside a dropdown submenu -------------------------------------------
    if (li && target.matches(".dropdown-menu a, .dropdown-menu .dropdown-toggle")) {
      const list = Array.from(
        li.querySelectorAll<HTMLElement>(".dropdown-menu a")
      );
      const idx = list.indexOf(target);
      switch (key) {
        case "ArrowDown":
          e.preventDefault();
          focusEl(list[(idx + 1) % list.length]);
          break;
        case "ArrowUp":
          e.preventDefault();
          focusEl(list[(idx - 1 + list.length) % list.length]);
          break;
        case "Escape":
          e.preventDefault();
          toggle(li, false);
          focusEl(li.querySelector(".dropdown-toggle"));
          break;
        case "Tab":
          closeAll(root);
          break;
      }
    }
  });

  // Close on outside click (port choice; the reference closes on focusout —
  // net effect for pointer and keyboard users is the same). Desktop only:
  // the burger (#nav-toggle) sits OUTSIDE #site-nav, so on mobile a burger
  // tap would close every open row. Mobile's close paths are Escape,
  // focusin-outside, and the burger toggle itself (reference model).
  document.addEventListener("click", (e: MouseEvent) => {
    if (!isDesktop()) return;
    if (!root.contains(e.target as Node | null)) closeAll(root);
  });
}

function topLevelControls(root: ParentNode): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>(".nav-item > a, .nav-item > .dropdown-toggle")
  ).filter((el) => el.offsetParent !== null);
}

function moveTopLevel(
  root: ParentNode,
  from: HTMLElement,
  move: "prev" | "next" | "first" | "last"
): void {
  const controls = topLevelControls(root);
  if (!controls.length) return;
  let i = controls.indexOf(from);
  if (i === -1) i = 0;
  switch (move) {
    case "first":
      i = 0;
      break;
    case "last":
      i = controls.length - 1;
      break;
    case "prev":
      i = i <= 0 ? controls.length - 1 : i - 1;
      break;
    case "next":
      i = i >= controls.length - 1 ? 0 : i + 1;
      break;
  }
  closeAll(root);
  focusEl(controls[i]);
}

/* ------------------------------ mobile ----------------------------------- */

function bindMobile(burger: HTMLElement, menu: HTMLElement): void {
  function setOpen(open: boolean): void {
    burger.setAttribute("aria-expanded", open ? "true" : "false");
    menu.classList.toggle("is-open", open);
  }

  function panelOpen(): boolean {
    return burger.getAttribute("aria-expanded") === "true";
  }

  // Reference: every panel open/close is announced (hamburger is the only
  // open path; all close paths announce the collapse).
  burger.addEventListener("click", () => {
    const open = !panelOpen();
    setOpen(open);
    announce(open ? "Menu expanded" : "Menu collapsed");
  });

  // Touch/click: the row button toggles its submenu in place, with the
  // reference's single-open invariant and touch-path live-region announce.
  menu.addEventListener("click", (e: MouseEvent) => {
    if (isDesktop()) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    const btn = target?.closest(".dropdown-toggle") ?? null;
    if (!btn) return;
    const li = btn.closest(".nav-item.has-dropdown");
    if (!li) return;
    const willOpen = btn.getAttribute("aria-expanded") !== "true";
    closeAll(menu, btn);
    toggle(li, willOpen);
    announce(`${rowLabel(btn)} submenu ${willOpen ? "expanded" : "collapsed"}`);
    // No refocus on the touch path (reference: the cursor is already on the
    // row; a programmatic focus would cut the announcement).
  });

  // Row-level keyboard (reference disclosure-nav-mobile.js onRowToggleKeydown).
  menu.addEventListener("keydown", (e: KeyboardEvent) => {
    if (isDesktop()) return;
    if (!(e.target instanceof HTMLElement)) return;
    const target = e.target;
    const li = target.closest(".nav-item.has-dropdown");
    if (!li || !target.classList.contains("dropdown-toggle")) return;
    const open = target.getAttribute("aria-expanded") === "true";

    if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
      e.preventDefault();
      closeAll(menu, target);
      toggle(li, !open);
      // Keyboard paths move focus (open → first item, close → the row) —
      // that is the announcement; no live-region text on this path.
      focusEl(open ? target : firstItem(li));
      return;
    }

    if (e.key === "ArrowDown") {
      if (!open) {
        closeAll(menu, target);
        toggle(li, true);
      }
      const first = firstItem(li);
      if (first) {
        e.preventDefault();
        first.focus();
      }
      return;
    }
    // Escape is handled by the menu-level handler below (port contract:
    // Escape closes the whole panel and focuses the hamburger).
  });

  // Escape closes the whole menu (port contract, owner-approved) and
  // announces the collapse like every other close path.
  menu.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Escape" && panelOpen()) {
      e.preventDefault();
      setOpen(false);
      announce("Menu collapsed");
      burger.focus();
    }
  });

  // Reference focusin-collapse (TalkBack leave path): DOM focus landing
  // OUTSIDE the header while the panel is open closes it. Never moves focus
  // (2026-10-17 owner testing: close paths must not yank the cursor).
  document.addEventListener("focusin", (e: FocusEvent) => {
    if (isDesktop() || !panelOpen()) return;
    const t = e.target as HTMLElement;
    if (!t || t === document.body || t === document.documentElement) return;
    if (t.closest("header")) return; // the menu's own focus traffic
    setOpen(false);
    announce("Menu collapsed");
  });
}
