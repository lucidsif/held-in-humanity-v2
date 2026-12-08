// Converged metadata for a `loadVisualPage()` result — the shared source of truth for
// title/description/editing across the slug routes. Kept in its own module so it is
// importable (and unit-testable) without pulling in "emdash" — see loadVisualPage.
import { isEntryEditing } from "../utils/editing.ts";

export interface VisualEntryLike {
	id: string;
	data: { id: string; title?: string; description?: string; puck_data?: unknown };
	edit?: unknown;
}

export interface VisualPageMeta {
	title: string;
	description: string | null;
	editing: boolean;
	slug: string;
}

// title/description come from the visual_pages entry, falling back to caller-supplied
// values (slug / site tagline). `editing` keeps the callers' existing semantics —
// `isEntryEditing(entry)` gated on hasContent, so a visual page without Puck content
// is never in editing mode. Routes that render an entry they already hold
// (visual/[slug].astro) pass hasContent: true.
export function visualPageMeta(
	result: { entry: VisualEntryLike | null; hasContent: boolean },
	fallbacks: { slug: string; fallbackTitle: string; fallbackDescription: string | null },
): VisualPageMeta {
	const data = result.entry?.data;
	return {
		title: data?.title || fallbacks.fallbackTitle,
		description: data?.description || fallbacks.fallbackDescription,
		editing: result.hasContent ? isEntryEditing(result.entry) : false,
		slug: fallbacks.slug,
	};
}
