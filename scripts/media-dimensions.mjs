#!/usr/bin/env node
// scripts/media-dimensions.mjs — scan public/media/ and emit
// src/data/media-dimensions.json: { "<basename>": { "w": number, "h": number, "bytes": number } }.
//
// The public pages render images with explicit width/height so the browser
// reserves space (no CLS) and can fetch the right size. The file is static
// (media is copied once and never mutated on the server), so a manifest
// beats reading headers at request time — which workers cannot do.
// Re-run after adding or changing a file in public/media/:
//   node scripts/media-dimensions.mjs
//
// No third-party dependencies: reads PNG/JPEG dimensions from file headers.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mediaDir = path.join(repoRoot, "public", "media");
const outFile = path.join(repoRoot, "src", "data", "media-dimensions.json");

function pngDims(buf) {
	// PNG: 8-byte signature, then 4-byte IHDR length, "IHDR", width(4) height(4)
	if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return null;
	return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

function jpegDims(buf) {
	if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
	let o = 2;
	while (o + 4 <= buf.length) {
		if (buf[o] !== 0xff) { o++; continue; }
		const marker = buf[o + 1];
		const len = buf.readUInt16BE(o + 2);
		const isSOF = marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC;
		if (isSOF) {
			return { h: buf.readUInt16BE(o + 5), w: buf.readUInt16BE(o + 7) };
		}
		o += 2 + len;
	}
	return null;
}

const files = fs.readdirSync(mediaDir).filter((f) => !f.startsWith("."));
const manifest = {};
let missing = 0;

for (const f of files) {
	const full = path.join(mediaDir, f);
	const stat = fs.statSync(full);
	if (!stat.isFile()) continue;
	const buf = fs.readFileSync(full);
	const ext = f.toLowerCase().split(".").pop();
	const dims = ext === "png" ? pngDims(buf) : ext === "jpg" || ext === "jpeg" ? jpegDims(buf) : null;
	if (!dims) {
		console.error(`SKIP (unparseable): ${f}`);
		missing++;
		continue;
	}
	manifest[f] = { w: dims.w, h: dims.h, bytes: stat.size };
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(manifest, null, 2) + "\n");

console.log(`Wrote ${outFile} (${files.length} files, ${missing} skipped):`);
for (const [f, d] of Object.entries(manifest).sort()) {
	console.log(`  ${f.padEnd(52)} ${String(d.w).padStart(5)}x${String(d.h).padEnd(5)} ${(d.bytes / 1024).toFixed(0).padStart(5)} KiB`);
}
