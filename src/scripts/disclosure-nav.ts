/* ==========================================================================
   Disclosure navigation — Held in Humanity
   Vanilla port of the hestia-child APG disclosure-nav keyboard model.
   Desktop (>=992px): top-level rows are native <button class="dropdown-toggle">
   (aria-expanded / aria-controls). Mobile (<992px): the hamburger
   toggles the whole #main-navigation, rows expand in place.
   ========================================================================== */
(function () {
  "use strict";

  // No-op on the server (SSR) — this is browser-only.
  if (typeof document === "undefined" || typeof window === "undefined") return;

  var DESKTOP = "(min-width: 992px)";
  var bound = false;

  function isDesktop() {
    return window.matchMedia && window.matchMedia(DESKTOP).matches;
  }

  // a11y #1/#3 — remember a keyboard-initiated navigation so the destination
  // page can restore focus to <main id="main"> (the disclosure-nav keyboard
  // contract: "keyboard user tabs back, focus lands at the top of the page").
  function markKeyboardNav() {
    try {
      window.sessionStorage.setItem("heldhh-nav-focus", "1");
    } catch (e) {
      /* sessionStorage unavailable — ignore */
    }
  }

  function restoreFocus() {
    let flag = null;
    try {
      flag = window.sessionStorage.getItem("heldhh-nav-focus");
      if (flag === "1") window.sessionStorage.removeItem("heldhh-nav-focus");
    } catch (e) {
      return;
    }
    if (flag !== "1") return;
    var main = document.getElementById("main");
    if (main) main.focus({ preventScroll: true });
  }

  function eachNav(root, cb) {
    Array.prototype.forEach.call(root.querySelectorAll(".nav-item.has-dropdown"), cb);
  }

  function setExpanded(btn, open) {
    btn.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function closeAll(root, except) {
    eachNav(root, function (li) {
      var b = li.querySelector(".dropdown-toggle");
      if (b && b !== except) setExpanded(b, false);
    });
  }

  function toggle(li, open) {
    var b = li.querySelector(".dropdown-toggle");
    setExpanded(b, open);
  }

  function firstItem(li) {
    return li.querySelector(".dropdown-menu a");
  }

  function focusEl(el) {
    if (el && el.focus) el.focus();
  }

  function bind() {
    if (bound) return;
    bound = true;

    var nav = document.getElementById("site-nav");
    if (nav) bindDesktop(nav);

    var burger = document.getElementById("nav-toggle");
    var menu = document.getElementById("main-navigation");
    if (burger && menu) bindMobile(burger, menu);
  }

  /* ---------------------------- DESKTOP --------------------------------- */
  function bindDesktop(root) {
    // Toggle on click (native button behaviour covers Enter/Space).
    // Guarded to desktop only: on mobile the bindMobile handler owns the
    // toggle, and letting both fire would double-toggle (open, then the
    // desktop handler reads aria-expanded=true and immediately closes it).
    root.addEventListener("click", function (e) {
      if (!isDesktop()) return;
      var btn = e.target.closest(".dropdown-toggle");
      if (!btn) return;
      var li = btn.closest(".nav-item.has-dropdown");
      var willOpen = btn.getAttribute("aria-expanded") !== "true";
      closeAll(root, btn);
      toggle(li, willOpen);
      if (willOpen) focusEl(firstItem(li));
      e.preventDefault();
    });

    // Keyboard model.
    root.addEventListener("keydown", function (e) {
      if (!isDesktop()) return;
      var key = e.key;
      var target = e.target;
      var li = target.closest(".nav-item.has-dropdown");

      // Keyboard activation of a real nav link (leaf or submenu option) →
      // remember it so the destination page restores focus to <main> (#1/#3).
      if ((key === "Enter" || key === " ") && target.matches && target.matches("a[href]")) {
        markKeyboardNav();
      }

      // On a top-level toggle button:
      if (target.classList.contains("dropdown-toggle")) {
        var open = target.getAttribute("aria-expanded") === "true";
        switch (key) {
          case "ArrowDown":
            e.preventDefault();
            if (!open) {
              closeAll(root, target);
              toggle(li, true);
              focusEl(firstItem(li));
            } else {
              focusEl(firstItem(li));
            }
            break;
          case "ArrowUp":
            e.preventDefault();
            if (open) {
              var items = li.querySelectorAll(".dropdown-menu a");
              focusEl(items[items.length - 1]);
            }
            break;
          case "Home":
            e.preventDefault();
            moveTopLevel(root, target, 0);
            break;
          case "End":
            e.preventDefault();
            moveTopLevel(root, target, -1);
            break;
          case "ArrowLeft":
            e.preventDefault();
            moveTopLevel(root, target, -1);
            break;
          case "ArrowRight":
            e.preventDefault();
            moveTopLevel(root, target, +1);
            break;
          case "Escape":
            if (open) {
              e.preventDefault();
              toggle(li, false);
              focusEl(target);
            }
            break;
        }
        return;
      }

      // Inside an open submenu:
      if (li && target.matches(".dropdown-menu a")) {
        var list = li.querySelectorAll(".dropdown-menu a");
        var idx = Array.prototype.indexOf.call(list, target);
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

    // Close on outside click / blur.
    document.addEventListener("click", function (e) {
      if (!root.contains(e.target)) closeAll(root);
    });
  }

  function topLevelControls(root) {
    return Array.prototype.filter.call(
      root.querySelectorAll(".nav-item > a, .nav-item > .dropdown-toggle"),
      function (el) {
        return el.offsetParent !== null;
      }
    );
  }

  function moveTopLevel(root, from, delta) {
    var controls = topLevelControls(root);
    if (!controls.length) return;
    var i = Array.prototype.indexOf.call(controls, from);
    if (i === -1) i = 0;
    if (delta === -1 && i === 0) i = controls.length - 1;
    else if (delta === 0) i = 0;
    else if (delta === -1) i -= 1;
    else if (i === controls.length - 1) i = 0;
    else i += 1;
    closeAll(root);
    focusEl(controls[i]);
  }

  /* ---------------------------- MOBILE ---------------------------------- */
  function bindMobile(burger, menu) {
    function setOpen(open) {
      burger.setAttribute("aria-expanded", open ? "true" : "false");
      menu.classList.toggle("is-open", open);
    }
    burger.addEventListener("click", function () {
      var open = burger.getAttribute("aria-expanded") !== "true";
      setOpen(open);
    });
    // In mobile, tapping a dropdown parent expands its submenu in place.
    menu.addEventListener("click", function (e) {
      if (isDesktop()) return;
      var btn = e.target.closest(".dropdown-toggle");
      if (!btn) return;
      var li = btn.closest(".nav-item.has-dropdown");
      var open = btn.getAttribute("aria-expanded") !== "true";
      toggle(li, open);
      // don't navigate (button has no href)
    });
    menu.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && burger.getAttribute("aria-expanded") === "true") {
        setOpen(false);
        burger.focus();
      }
    });
  }

  function init() {
    bind();
    restoreFocus();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
