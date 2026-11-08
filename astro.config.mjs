import node from "@astrojs/node";
import react from "@astrojs/react";
import { defineConfig } from "astro/config";
import emdash, { local } from "emdash/astro";
import { sqlite } from "emdash/db";

export default defineConfig({
	output: "server",
	adapter: node({
		mode: "standalone",
	}),
	image: {
		layout: "constrained",
		responsiveStyles: true,
	},
	integrations: [
		react(),
		emdash({
			// Site self-hosts its fonts via @font-face (src/styles/theme.css).
			// Disable EmDash's default Noto Sans provider: it fetches from
			// fonts.google.com at build time, fatal for offline builds.
			fonts: false,
			database: sqlite({ url: "file:./data.db" }),
			storage: local({
				directory: "./uploads",
				baseUrl: "/_emdash/api/media/file",
			}),
		}),
	],
	devToolbar: { enabled: false },
	vite: {
		server: {
			allowedHosts: [
				"tawsifs-macbook-air",
				"tawsifs-macbook-air.tailb76e24.ts.net",
			],
		},
	},
});
