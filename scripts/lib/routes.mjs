// Shared route list for the test harnesses (snapshot.mjs, links.mjs).
//
// Draft pages 404 by design — asserted so a future publish/republish flips
// the result and shows up here.
export const ROUTES = [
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
  { path: "/reiki", status: 404, note: "draft — must stay hidden" },
];
