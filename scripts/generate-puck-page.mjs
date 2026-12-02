// Generic Puck visual-page generator — one command, per-page specs.
//
// A spec lives in scripts/visual-pages/<slug>.mjs and exports:
//   export const slug = "my-page";           // optional — defaults to the file name
//   export const description = "...";        // optional — defaults to the live pages title
//   export default async function build() {
//     // read the live local pages entry via fetchLocalEntry("pages", slug)
//     // return { title, description?, puckData: { content: [...] } }
//   }
//
// The CLI then validates the document (registered components, one H1 hero, no unsafe
// markup, no freeform styling), writes seed/seed.json's visual_pages entry (keeping the
// entry first) and optionally pushes it to the local D1 via the dev server.
//
// Usage:
//   node scripts/generate-puck-page.mjs <spec>              # update seed/seed.json only
//   node scripts/generate-puck-page.mjs <spec> --post-local # also create/publish in local D1
//   node scripts/generate-puck-page.mjs <spec> --dry-run    # print the document only
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
import { validatePuckDoc, puckEntry, assert } from "./lib-puck-build.mjs";
import { readSeed, writeSeed, upsertSeedVisualPage, pushVisualPageLocal } from "./lib-visual-page.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const postLocal = args.includes("--post-local");
const spec = args.find((a) => !a.startsWith("-"));
assert(spec, "usage: node scripts/generate-puck-page.mjs <spec> [--post-local] [--dry-run]");

const specPath = resolve(ROOT, "scripts", "visual-pages", `${spec}.mjs`);
let mod;
try {
	mod = await import(specPath);
} catch (err) {
	throw new Error(`could not import spec "${spec}" from ${specPath} — ${err.message}`);
}
const slug = mod.slug ?? spec;
assert(typeof mod.default === "function", `spec "${spec}" must default-export an async build() function`);

const built = await mod.default();
const { title, description = mod.description, puckData } = built ?? {};
assert(puckData && Array.isArray(puckData.content), `spec "${spec}" returned no puckData.content array`);

validatePuckDoc({ slug, content: puckData.content });
const entry = puckEntry({ slug, title, description, puckData });

if (dryRun) {
	console.log("dry-run: not writing");
	console.log(JSON.stringify(entry, (k, v) => v, 2));
	process.exit(0);
}

const { seed: currentSeed, seedPath } = readSeed();
upsertSeedVisualPage(currentSeed, entry);
writeSeed(currentSeed, seedPath);
console.log(`seed.json: wrote visual_pages ${slug} entry (slug=${slug}, status=published)`);

if (postLocal) {
	await pushVisualPageLocal(entry);
}
