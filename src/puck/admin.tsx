// Admin entry for emdash-plugin-puck: registers the Held in Humanity component kit
// inside EmDash's admin UI (puck:canvas widget).
//
// The canvas iframe links /canvas-theme, which serves the site's own
// theme.css + puck.css + the current design-system palette — so the preview
// re-themes live when the site_theme entry changes in the admin. The raw
// `css` is only structure (body padding, section wrapper), kept after the
// links so it always wins over the theme.
import { createPuckAdmin } from "emdash-plugin-puck/admin";
import { config } from "./config";

export const { fields } = createPuckAdmin({
	config,
	canvas: {
		stylesheets: ["/canvas-theme"],
		css: "body { margin: 0; padding: 1.5rem 1.25rem; background: var(--cream); color: var(--ink); }\n.puck-root { margin-inline: auto; }",
		colorScheme: "light",
	},
});
