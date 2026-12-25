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
