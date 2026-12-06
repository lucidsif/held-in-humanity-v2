#!/usr/bin/env node
// scripts/media-webp.mjs — HISTORICAL one-shot WP-port tool. public/media no
// longer exists; media lives in the EmDash media library. Do not run this against
// current content — the live path is scripts/migrate-media-to-library.mjs for the
// library, with new media converted via the admin/media API.
// Owns the "2x display width" rule for any future re-conversion.
//
// Usage:
//   node scripts/media-webp.mjs <basename>   (e.g. media/B69EE9F6-....jpeg or the bare filename)
//   node scripts/media-webp.mjs --check       (report only, exit 1 if any referenced photo is unconverted)
//
// What it does:
//   1. Loads public/media/<basename>, downsizes to MAX_W wide (about 2x the
//      actual ~460-560px display size — 920px on the home page, the tightest
//      audit target), re-encodes as WebP q82, writes the .webp next to the original.
//   2. Regenerates src/data/media-dimensions.json (width/height/bytes manifest).
//   3. Rewrites media refs in seed/seed.json (visual_pages data.puck_data).
//   The local D1 + production D1 are updated separately via the admin API
//   (see scripts/data/sync-local-to-prod.mjs) — this script is build-time only.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MEDIA = path.join(repoRoot, "public", "media");
const MAX_W = 920; // ~2x the actual ~460px display width (audit target)

function referencedImages() {
	const seedPath = path.join(repoRoot, "seed", "seed.json");
	const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
	const refs = new Set();
	for (const entry of seed.content?.visual_pages ?? []) {
		for (const m of JSON.stringify(entry).matchAll(/\/media\/([^"'\\]+)/g)) {
			refs.add(m[1]);
		}
	}
	return refs;
}

function check() {
	const refs = [...referencedImages()].sort();
	let unconverted = 0;
	for (const r of refs) {
		const webp = r.replace(/\.(?:jpe?g|png)$/i, ".webp");
		const isWebp = /\.webp$/i.test(r);
		const webpExists = fs.existsSync(path.join(MEDIA, webp));
		const status = isWebp && webpExists ? "webp" : webpExists ? "pending" : "missing";
		if (!isWebp) unconverted += 1;
		console.log(`${r}\t${status}`);
	}
	if (unconverted) {
		console.error(`\n${unconverted} referenced image(s) not yet converted to .webp`);
		process.exit(1);
	}
}

function tmpDims(file) {
	const buf = fs.readFileSync(file);
	if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47) {
		return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
	}
	if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
		let o = 2;
		while (o + 4 <= buf.length) {
			if (buf[o] !== 0xff) { o++; continue; }
			const marker = buf[o + 1];
			const len = buf.readUInt16BE(o + 2);
			const isSOF = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
			if (isSOF) return { h: buf.readUInt16BE(o + 5), w: buf.readUInt16BE(o + 7) };
			o += 2 + len;
		}
	}
	if (buf.length >= 30 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
		const chunk = buf.toString("ascii", 12, 16);
		if (chunk === "VP8X") {
			return { w: 1 + (buf[24] | buf[25] << 8 | buf[26] << 16), h: 1 + (buf[27] | buf[28] << 8 | buf[29] << 16) };
		}
		if (chunk === "VP8L" && buf[20] === 0x2f) {
			const bits = buf[20] | (buf[21] << 8) | (buf[22] << 16) | (buf[23] << 24);
			return { w: 1 + (bits & 0x3fff), h: 1 + ((bits >> 14) & 0x3fff) };
		}
		if (chunk === "VP8 ") {
			for (let i = 20; i < Math.min(buf.length - 2, 40); i++) {
				if (buf[i] === 0x9d && buf[i + 1] === 0x01 && buf[i + 2] === 0x2a) {
					return { w: buf.readUInt16LE(i + 3) & 0x3fff, h: buf.readUInt16LE(i + 5) & 0x3fff };
				}
			}
		}
	}
	throw new Error(`could not read dimensions of ${file}`);
}

function convert(basename) {
	const src = path.join(MEDIA, basename.replace(/^\/?media\//, ""));
	if (!fs.existsSync(src)) {
		console.error(`missing: ${src}`);
		process.exit(1);
	}
	const renamed = basename.replace(/\.(?:jpe?g|png)$/i, ".webp");
	const out = path.join(MEDIA, renamed);
	const dims = tmpDims(src);
	const scale = dims.w > MAX_W ? MAX_W / dims.w : 1;
	const targetW = Math.round(dims.w * scale);
	const targetH = Math.round(dims.h * scale);
	const fresh = fs.existsSync(out) && fs.statSync(out).mtimeMs >= fs.statSync(src).mtimeMs;
	if (fresh) {
		console.log(`fresh: ${renamed} (${Math.round(fs.statSync(out).size / 1024)} KB)`);
	} else {
		console.log(`resizing ${dims.w}x${dims.h} -> ${targetW}x${targetH}`);
		const args = ["-quiet", "-q", "82", ...(scale < 1 ? ["-resize", String(targetW), String(targetH)] : []), src, "-o", out];
		execFileSync("cwebp", args, { stdio: "inherit" });
	}
	// Regenerate the manifest so width/height reflect the real files.
	execFileSync("node", [path.join(repoRoot, "scripts", "media-dimensions.mjs")], { stdio: "inherit" });
	// Rewrite refs in the seed.
	const seedPath = path.join(repoRoot, "seed", "seed.json");
	const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
	let rewrites = 0;
	for (const entry of seed.content?.visual_pages ?? []) {
		if (!entry.data?.puck_data) continue;
		const before = JSON.stringify(entry.data);
		const after = before.split(`/media/${basename}`).join(`/media/${renamed}`);
		if (after !== before) {
			entry.data = JSON.parse(after);
			rewrites += 1;
		}
	}
	fs.writeFileSync(seedPath, JSON.stringify(seed, (k, v) => v, "\t") + "\n");
	console.log(`seed rewritten: ${rewrites} visual_pages entries reference ${renamed}`);
}

const arg = process.argv[2];
if (arg === "--check") check();
else if (arg) convert(arg);
else {
	console.error("usage: node scripts/media-webp.mjs <basename|path> | --check");
	process.exit(2);
}
