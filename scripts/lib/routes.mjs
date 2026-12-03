// Shared route list for the test harnesses (snapshot.mjs, links.mjs, axe.mjs,
// probe-routes.mjs). Single source of truth so the four harnesses never drift.
//
// Entries are either a plain path string (expects 200) or
//   { path, status, location?, note }
// - status 404: draft/unknown route — only the status is checked (no content).
// - status 301: deliberate redirect — fetch is manual; status + Location are
//   checked (e.g. the homepage entry is served at / only).
// - status 200: full check — snapshot baseline, link/CTA scan, axe run.
//
// Draft pages 404 by design — asserted so a future publish/republish flips the
// result and shows up here. The homepage entry (homepage-2) 301s to / by design.
export const ROUTES = [
  // --- published pages (200) ---
  "/",
  "/contact",
  "/posts",
  "/about-and-approach",
  "/resources",
  "/accessibility",
  "/mutual-aid-fund",
  "/privacy-policy",
  "/family-education-and-advising",
  "/values",
  "/bio",
  "/teen-and-adult-services",
  "/therapeutic-art",
  // --- published non-page routes (200) ---
  "/category/uncategorized", // empty category — renders its "No posts…" state
  // one public Puck preview route per Puck-managed page — every page is Puck-managed
  "/visual/home",
  "/visual/about-and-approach",
  "/visual/bio",
  "/visual/contact",
  "/visual/family-education-and-advising",
  "/visual/mutual-aid-fund",
  "/visual/privacy-policy",
  "/visual/resources",
  "/visual/teen-and-adult-services",
  "/visual/therapeutic-art",
  "/visual/values",
  "/visual/accessibility",

  // --- redirects (301) ---
  { path: "/homepage-2", status: 301, location: "/", note: "served at / only" },

  // --- expected 404s ---
  { path: "/reiki", status: 404, note: "draft — must stay hidden" },
  { path: "/2392-2", status: 404, note: "draft — must stay hidden" },
  { path: "/one-on-one-support", status: 404, note: "draft — must stay hidden" },
  { path: "/training-and-consulting", status: 404, note: "draft — must stay hidden" },
  { path: "/posts/does-not-exist", status: 404, note: "no posts — unknown slug" },
  { path: "/category/does-not-exist", status: 404, note: "unknown category term" },
  { path: "/tag/uncategorized", status: 404, note: "no tag term — must 404" },
  { path: "/visual/does-not-exist", status: 404, note: "unknown visual page" },
  { path: "/404", status: 404, note: "404 page serves 404 status" },
];
