/**
 * The one message key a form shows: the first error of the first field in `order` that has one.
 * Rules taken from the API contract carry their own default text, so a key a feature does not
 * know (`known`) becomes `fallback`; the keys it does know are the ones the schema sets itself.
 */
export function firstErrorKey(
	errors: object,
	order: readonly string[],
	known: Record<string, unknown>,
	fallback: string
): string | undefined {
	const bag = errors as Record<string, unknown>;
	for (const name of order) {
		const list = bag[name];
		const first = Array.isArray(list) ? list[0] : undefined;
		if (typeof first === 'string') return first in known ? first : fallback;
	}
	return undefined;
}

/** The first error key of the first field in `order` that has one (the page maps the key to text). */
export function firstFieldError(errors: object, order: readonly string[]): string | undefined {
	const bag = errors as Record<string, unknown>;
	for (const name of order) {
		const raw = bag[name];
		if (Array.isArray(raw)) {
			if (typeof raw[0] === 'string') return raw[0];
			continue;
		}
		// A list field keeps its own errors under `_errors`, and each item's under its index.
		if (raw && typeof raw === 'object') {
			for (const list of Object.values(raw as Record<string, unknown>)) {
				if (Array.isArray(list) && typeof list[0] === 'string') return list[0];
			}
		}
	}
	return undefined;
}
