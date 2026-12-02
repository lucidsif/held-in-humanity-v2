// Edit-mode detection and Astro.cache guards.
//
// EmDash attaches a non-enumerable symbol-keyed edit proxy to every entry it
// returns when the request carries an edit token (Cookie-based edit mode).
// For visitors the proxy exists but is empty — `!!entry.edit` is always truthy,
// so it must NEVER be used as the editing check.
export function isEntryEditing(entry: unknown): boolean {
	const edit = (entry as { edit?: unknown } | null | undefined)?.edit;
	return !!edit && typeof edit === "object" && Object.keys(edit).length > 0;
}

// House rule: never cache a POST response (a later set(hint) would undo the
// set(false) the POST handler made) and never cache in edit mode.
export function setCacheHint(
	Astro: { cache?: { enabled?: boolean; set: (hint: unknown) => void }; request: { method: string } },
	hint: unknown,
	editing: boolean,
) {
	if (!Astro.cache?.enabled) return;
	if (editing) return;
	if (Astro.request.method !== "GET") return;
	Astro.cache.set(hint);
}
