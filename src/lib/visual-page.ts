// Shared loader for optional component-locked Puck visual pages (`visual_pages` collection).
// Returns `{ entry, puckData, hasContent }` when a published Puck layout exists for the slug,
// so any page view can render 0 KB SSR Puck markup instead of native copy_* content.
import { getEmDashEntry } from "emdash";
import { isEntryEditing } from "../utils/editing";

interface PageLike {
	request: Request;
	cache?: { enabled?: boolean; set(hint: any): void };
}

export interface VisualPageResult {
	entry: { id: string; data: { id: string; title?: string; description?: string; puck_data?: unknown } } | null;
	puckData: unknown;
	hasContent: boolean;
}

export async function loadVisualPage(Astro: PageLike, slug: string, isEditingNative = false): Promise<VisualPageResult> {
	try {
		const res = await getEmDashEntry("visual_pages", slug);
		const entry = res?.entry ?? null;
		if (!entry) return { entry: null, puckData: null, hasContent: false };

		const raw = entry.data.puck_data as { content?: unknown[] } | string | null | undefined;
		let items: unknown[] = [];
		if (typeof raw === "string") {
			try {
				const parsed = JSON.parse(raw);
				items = Array.isArray(parsed?.content) ? parsed.content : [];
			} catch {
				items = [];
			}
		} else if (raw && typeof raw === "object" && Array.isArray(raw.content)) {
			items = raw.content;
		}

		const hasContent = items.length > 0;
		const isEditingVisual = !!entry.edit && Object.keys(entry.edit).length > 0;
		if (hasContent && Astro.cache?.enabled && !isEditingNative && !isEditingVisual && Astro.request.method !== "POST" && res.cacheHint) {
			Astro.cache.set(res.cacheHint);
		}
		return { entry: entry as VisualPageResult["entry"], puckData: raw, hasContent };
	} catch {
		return { entry: null, puckData: null, hasContent: false };
	}
}

export interface VisualPageMeta {
	title: string;
	description: string | null;
	editing: boolean;
	slug: string;
}

// Converged metadata from a `loadVisualPage()` result: title/description come
// from the visual_pages entry, falling back to caller-supplied values (slug /
// site tagline). `editing` keeps the callers' existing semantics —
// `isEntryEditing(entry)` gated on hasContent, so a visual page without Puck
// content is never in editing mode. Routes that render an entry they already
// hold (visual/[slug].astro) pass hasContent: true.
export function visualPageMeta(
	result: Pick<VisualPageResult, "entry" | "hasContent">,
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
