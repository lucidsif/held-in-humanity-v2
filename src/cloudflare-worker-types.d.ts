/**
 * Ambient declarations for the Cloudflare Workers runtime names used by
 * src/worker.ts and src/lib/contact-server.ts.
 *
 * App code keeps the DOM types (astro/tsconfigs/base) — loading
 * @cloudflare/workers-types globally would clash with DOM types (its
 * globals, e.g. HTMLElement/ParentNode, shadow the DOM ones and break client
 * code), and the generated `wrangler types` environment is not available in
 * this sandbox. Only the surface actually used here is declared.
 * When the owner can run `wrangler types`, replace this file with real
 * generated types and drop the globals/module declarations below.
 */

declare class HTMLRewriter {
	on(
		selector: string,
		handlers: {
			element?: (el: { getAttribute(name: string): string | null; remove(): void }) => void;
		},
	): this;
	transform(response: Response): Response;
}

type ExportedHandler = {
	fetch?: (request: Request, env: unknown, ctx: unknown) => Response | Promise<Response>;
	scheduled?: (event: unknown, env: unknown, ctx: unknown) => void | Promise<void>;
};

declare module "cloudflare:workers" {
	export const env: unknown;
}
