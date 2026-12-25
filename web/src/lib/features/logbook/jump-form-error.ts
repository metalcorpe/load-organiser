/*
 * The jump form's one message for a refusal by its schema (jump-form.ts). Kept apart from the
 * schema so the pages, which validate nothing themselves, do not load it.
 */

/** The order the form is filled in, so the first problem shown is the first on the page. */
const ORDER = [
	'jumped_on',
	'jump_type',
	'venue_id',
	'place_id',
	'tandem_role',
	'jump_number',
	'freefall_seconds',
	'exit_time',
	'time_zone',
	'exit_altitude',
	'deployment_altitude',
	'altitude_unit',
	'altitude_datum',
	'aircraft',
	'component_ids',
	'other_gear',
	'new_component_kind',
	'new_component_label',
	'exit_weight',
	'exit_weight_unit',
	'exit_weight_saved',
	'exit_weight_shown',
	'notes',
	'links',
	'client_key',
	'new_component_key',
	'version'
] as const;

/** What a contract rule's own text shows as, per field. */
const FALLBACK: Record<string, string> = {
	jumped_on: 'jump_date_invalid',
	jump_type: 'jump_type_invalid',
	aircraft: 'aircraft_too_long',
	other_gear: 'other_gear_too_long',
	notes: 'notes_too_long'
};

/** The one message key the form shows for a refusal by the schema. */
export function jumpFormError(errors: object, known: Record<string, unknown>): string | undefined {
	const bag = errors as Record<string, unknown>;
	for (const name of ORDER) {
		const raw = bag[name];
		// A list keeps its own errors under `_errors` and each item's under its index.
		const list = Array.isArray(raw)
			? raw
			: raw && typeof raw === 'object'
				? Object.values(raw as Record<string, unknown>).find(Array.isArray)
				: undefined;
		const first = Array.isArray(list) ? list[0] : undefined;
		if (typeof first === 'string') return first in known ? first : (FALLBACK[name] ?? 'invalid_input');
	}
	return undefined;
}
