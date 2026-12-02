// Editable page copy: reads each page's `main` entry from EmDash.
// The v1 scoped pattern: one typed collection per page (copy_home, ...), single-locale (en).
// Design rules: docs/VISUAL-EDITOR.md.
// Never silently renders stale text: a missing or invalid entry makes the page throw.
import { getEmDashEntry } from "emdash";
import seed from "../../seed/seed.json" with { type: "json" };
import { escapeAttr, escapeText, isBlankText, richText, renderBlocks, renderRich } from "./rich.ts";

export type CopyFieldType = "string" | "text" | "portableText" | "repeater" | "image";

export interface Copy {
	/** Plain string, for title, meta and attributes. */
	t(key: string): string;
	/** Plain string escaped for set:html: only & < > change, so apostrophes stay byte-identical to the templates. */
	h(key: string): string;
	/** Rich field as inline HTML (strong, em, links). */
	r(key: string): string;
	/** Rich field as block HTML (paragraphs and bullet lists, with strong, em, links). */
	blocks(key: string): string;
	/** Repeater as a list of non-blank strings (one sub-field "item"). */
	list(key: string): string[];
	/** Image field resolved for rendering (src, alt, dimensions). Throws when missing. */
	image(key: string): ImageValue;
	/** True when an editor is viewing the page with EmDash visual editing on. Visitors always get false. */
	editing: boolean;
	/** Attributes to spread on the element that shows this field: EmDash's field ref plus the field type. Frozen and empty when not editing. */
	edit(key: string): Readonly<Record<string, string>>;
	/** Exact raw Portable Text array from the live entry (keeping EmDash's non-enumerable edit symbol) when editing, else undefined. */
	raw(key: string): unknown;
}

/**
 * A rendered image field value: where the image is and what to say about it.
 * Built from the stored image value (local media record or a legacy src-only value).
 */
export interface ImageValue {
	src: string;
	alt: string;
	width?: number;
	height?: number;
}

/** The internal media file route for a stored storageKey. Mirrors the admin's localMediaFileUrl. */
export const localMediaUrl = (storageKey: string) => `/_emdash/api/media/file/${encodeURIComponent(storageKey)}`;

/** Resolve a stored image value to a renderable src, or null when it has none. */
const imageSrcOf = (v: unknown): string | null => {
	if (!v || typeof v !== "object" || Array.isArray(v)) return null;
	const o = v as Record<string, unknown>;
	if (typeof o.src === "string" && !isBlankText(o.src)) return o.src.trim();
	const meta = o.meta as Record<string, unknown> | undefined;
	const storageKey = meta && typeof meta.storageKey === "string" ? meta.storageKey.trim() : "";
	if (storageKey) return localMediaUrl(storageKey);
	// External media carries a previewUrl for display; use it as the render src.
	if (typeof o.previewUrl === "string" && !isBlankText(o.previewUrl)) return o.previewUrl.trim();
	return null;
};

/** Normalize a stored image value, or null when it has neither a usable src nor a storageKey. */
export const imageOf = (v: unknown): ImageValue | null => {
	const src = imageSrcOf(v);
	if (!src) return null;
	const o = v as Record<string, unknown>;
	const alt = typeof o.alt === "string" ? o.alt : "";
	const width = typeof o.width === "number" && o.width > 0 ? o.width : undefined;
	const height = typeof o.height === "number" && o.height > 0 ? o.height : undefined;
	return { src, alt, ...(width !== undefined ? { width } : {}), ...(height !== undefined ? { height } : {}) };
};

type EditProxy = Record<string, Record<string, string> | undefined>;

const NO_ATTRS: Readonly<Record<string, string>> = Object.freeze({});

interface SeedField {
	slug: string;
	type: CopyFieldType;
	validation?: { maxLength?: number; subFields?: { slug: string; maxLength?: number }[] };
}

interface SeedCollectionShape {
	slug: string;
	fields: SeedField[];
}

const seedCollections = seed.collections as unknown as SeedCollectionShape[];

const isProd = () => (import.meta as unknown as { env?: { PROD?: boolean } }).env?.PROD === true;

/** Field types and limits for one collection, from the seed. Throws on an unknown collection. */
function seedOf(collection: string) {
	const def = seedCollections.find((c) => c.slug === collection);
	if (!def) throw new Error(`copy: ${collection} is not a copy collection in seed/seed.json`);
	const types = new Map(def.fields.map((f) => [f.slug, f.type]));
	const fields = new Map(def.fields.map((f) => [f.slug, f]));
	return { types, fields };
}

const nonBlankString = (v: unknown): v is string => typeof v === "string" && !isBlankText(v);

const listOf = (v: unknown): string[] =>
	Array.isArray(v)
		? v.flatMap((row) => {
				const item = (row as { item?: unknown } | null)?.item;
				return typeof item === "string" && !isBlankText(item) ? [item.trim()] : [];
			})
		: [];

/** EmDash enforces maxLength only on string and text fields, never on portableText or repeater fields. */
const overLimit = (field: SeedField | undefined, type: CopyFieldType, v: unknown): number | null => {
	if (type === "portableText") {
		const max = field?.validation?.maxLength;
		return Number.isInteger(max) && richText(v).length > (max as number) ? (max as number) : null;
	}
	if (type === "repeater") {
		const max = field?.validation?.subFields?.[0]?.maxLength;
		if (!Number.isInteger(max) || !Array.isArray(v)) return null;
		const tooLong = v.some((row) => {
			const item = (row as { item?: unknown } | null)?.item;
			return typeof item === "string" && item.trim().length > (max as number);
		});
		return tooLong ? (max as number) : null;
	}
	return null;
};

const hasValue = (type: CopyFieldType, v: unknown) => {
	if (type === "repeater") return listOf(v).length > 0;
	if (type === "portableText") return richText(v) !== "";
	if (type === "image") return imageOf(v) !== null;
	return nonBlankString(v);
};

export function makeCopy(
	collection: string,
	data: Record<string, unknown> | null | undefined,
	edit?: EditProxy,
	seedOverride?: Record<string, unknown>,
): Copy {
	const { types, fields } = seedOf(collection);
	const seedData = seedOverride;
	const entry: Record<string, unknown> = data ?? {};

	const usable = (key: string, slot: string, type: CopyFieldType) => {
		const v = entry[slot];
		if (!hasValue(type, v)) return false;
		const max = overLimit(fields.get(key), type, v);
		if (max === null) return true;
		throw new Error(`copy: ${collection}.${slot} is over its limit of ${max} characters`);
	};

	const typeOf = (key: string, expected: CopyFieldType[]): CopyFieldType => {
		const type = types.get(key);
		if (!type) throw new Error(`copy: "${key}" is not a field of ${collection}`);
		if (!expected.includes(type)) {
			throw new Error(`copy: ${collection}.${key} is a ${type} field, which this call does not read`);
		}
		return type;
	};

	const pick = (key: string, type: CopyFieldType): unknown => {
		if (usable(key, key, type)) return entry[key];
		if (seedData) {
			const fallback = seedData[key];
			if (hasValue(type, fallback)) {
				console.warn(`copy: ${collection}.${key} is blank or invalid in the live entry, using the seed text`);
				return fallback;
			}
		}
		throw new Error(`copy: ${collection}.${key} is missing or invalid in the main entry`);
	};

	const guard = <T>(key: string, expected: CopyFieldType[], read: (type: CopyFieldType) => T, empty: T): T => {
		try {
			return read(typeOf(key, expected));
		} catch (error) {
			// A wrong key is a bug: loud in dev and tests, quiet and empty in production.
			if (isProd()) {
				console.error(error);
				return empty;
			}
			throw error;
		}
	};

	const editing = !!edit && Object.keys(edit).length > 0;

	const image = (key: string): ImageValue =>
		guard(
			key,
			["image"],
			(type) => {
				const v = imageOf(pick(key, type));
				if (!v) throw new Error(`copy: ${collection}.${key} is missing or invalid in the main entry`);
				return v;
			},
			// Prod-quiet path must still return a usable-shape value; the throw above is the dev/test path.
			{ src: "", alt: "" },
		);

	const text = (key: string) =>
		guard(
			key,
			["string", "text"],
			(type) => String(pick(key, type) ?? ""),
			"",
		);

	const editAttrs = (key: string): Readonly<Record<string, string>> =>
		guard(
			key,
			["string", "text", "portableText", "repeater", "image"],
			(type) => (editing ? { ...edit![key], "data-copy-kind": type } : NO_ATTRS),
			NO_ATTRS,
		);

	return {
		editing,
		edit: editAttrs,
		raw: (key) =>
			guard(
				key,
				["portableText"],
				() => {
					if (!editing) return undefined;
					const value = entry[key];
					return Array.isArray(value) ? value : undefined;
				},
				undefined,
			),
		t: text,
		h: (key) => escapeText(text(key)),
		r: (key) =>
			guard(
				key,
				["portableText"],
				(type) => renderRich(pick(key, type), { collection, field: key }),
				"",
			),
		blocks: (key) =>
			guard(
				key,
				["portableText"],
				(type) => renderBlocks(pick(key, type), { collection, field: key }),
				"",
			),
		list: (key) =>
			guard(
				key,
				["repeater"],
				(type) => listOf(pick(key, type)),
				[],
			),
		image,
	};
}

// One load per collection and request.
const perRequest = new WeakMap<Request, Map<string, Promise<Copy>>>();

interface PageLike {
	request: Request;
	cache?: { enabled?: boolean; set(hint: any): void };
}

/**
 * Loads a page's copy. A missing collection, entry or error makes the page throw.
 * The entry's cache hint goes to Astro.cache, like any other content query.
 */
export function loadCopy(Astro: PageLike, collection: string): Promise<Copy> {
	let loads = perRequest.get(Astro.request);
	if (!loads) perRequest.set(Astro.request, (loads = new Map()));
	let load = loads.get(collection);
	if (!load) {
		load = (async () => {
			const { entry, error, cacheHint } = await getEmDashEntry<string, Record<string, unknown>>(collection, "main");
			// Never on a POST (the contact form): a later set(hint) would undo the POST handler's set(false).
			if (Astro.cache?.enabled && cacheHint && Astro.request.method !== "POST") Astro.cache.set(cacheHint);
			if (error) throw new Error(`copy: ${collection} could not be read: ${error}`);
			if (!entry) throw new Error(`copy: ${collection} has no published "main" entry`);
			const data = entry.data;
			const edit = entry.edit as EditProxy | undefined;
			const copy = makeCopy(collection, data, edit);
			// An editor's page carries edit attributes, so it must never be cached for visitors.
			if (copy.editing) Astro.cache?.set(false);
			return copy;
		})();
		loads.set(collection, load);
	}
	return load;
}
