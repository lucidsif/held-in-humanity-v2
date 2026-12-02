// Served to the Puck editor canvas and block-panel preview iframes so the
// preview follows the live design-system palette. Production pages emit the
// identical override inline from Base.astro (default preset → nothing).
//
// Intentionally unauthenticated and public: this is the same static theme
// CSS the site already serves to visitors.
import themeCss from "../styles/theme.css?raw";
import puckCss from "../styles/puck.css?raw";
import { loadDesignSystem } from "../lib/design-system";

export async function GET() {
	const { css } = await loadDesignSystem();
	const body = `${themeCss}\n${puckCss}\n${css}`;
	return new Response(body, {
		headers: {
			"Content-Type": "text/css; charset=utf-8",
			"Cache-Control": "no-cache",
		},
	});
}
