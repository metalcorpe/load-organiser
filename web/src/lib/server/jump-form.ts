/**
 * Jump form parsing for the private logbook (#153). The API is the authority on
 * every rule; this only turns the form's fields (already capped by the schema,
 * features/logbook/jump-form.ts) into the request body and refuses malformed input
 * before sending. Empty optional fields become null, never zero.
 */
import { parseWeight } from '../features/gear/wing-loading.ts';
import type { JumpFields } from '../features/logbook/jump-form.ts';
import { isUuid } from './api/transport.ts';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TANDEM_ROLES = ['instructor', 'passenger'];
const TIME = /^\d{2}:\d{2}$/;

export type JumpBody = Record<string, unknown>;

/** Trimmed text, or null when empty. */
const text = (value: string): string | null => value.trim() || null;

function whole(value: string): number | null | 'invalid' {
	const raw = value.trim().replace(/[\s,]/g, '');
	if (!raw) return null;
	return /^\d+$/.test(raw) ? Number(raw) : 'invalid';
}

/** The jump fields, or an error code when the form itself is malformed. */
export function jumpBody(f: JumpFields): { body: JumpBody } | { error: string } {
	const jumpedOn = f.jumped_on;
	const jumpType = f.jump_type;
	if (!DATE.test(jumpedOn) || !jumpType) return { error: 'missing' };

	const venue = f.venue_id;
	const place = f.place_id;
	if (!(isUuid(venue) ? !place : isUuid(place) && !venue)) return { error: 'location_required' };

	const numbers: Record<string, number | null> = {};
	// Each malformed number names its own field, so the form can open its section and focus it.
	const NUMBER_ERROR = {
		jump_number: 'jump_number_invalid',
		exit_altitude: 'altitude_invalid',
		deployment_altitude: 'deployment_altitude_invalid',
		freefall_seconds: 'freefall_invalid'
	} as const;
	for (const [name, error] of Object.entries(NUMBER_ERROR)) {
		const value = whole(f[name as keyof typeof NUMBER_ERROR]);
		if (value === 'invalid') return { error };
		numbers[name] = value;
	}
	const hasAltitude = numbers.exit_altitude !== null || numbers.deployment_altitude !== null;

	const unit = f.exit_weight_unit === 'lb' ? 'lb' : 'kg';
	const typedWeight = f.exit_weight.trim();
	const weight = parseWeight(typedWeight, unit);
	if (weight === 'invalid') return { error: 'exit_weight_invalid' };
	// An edit leaves an untouched weight out, so it is never rounded through the unit.
	const weightUnchanged = /^\d+$/.test(f.exit_weight_saved) && typedWeight === f.exit_weight_shown.trim();

	const exitTime = f.exit_time;
	if (exitTime && !TIME.test(exitTime)) return { error: 'exit_time_invalid' };

	const components = f.component_ids.filter((id) => isUuid(id)).slice(0, 20);
	const links = f.links
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean);

	return {
		body: {
			jumped_on: jumpedOn,
			jump_type: jumpType,
			// Only a tandem has a role; the form hides it otherwise, but sends it without JS.
			tandem_role: jumpType === 'tandem' && TANDEM_ROLES.includes(f.tandem_role) ? f.tandem_role : null,
			venue_id: isUuid(venue) ? venue : null,
			place_id: isUuid(place) ? place : null,
			jump_number: numbers.jump_number,
			// A time zone without a time means nothing: neither is sent.
			exit_time: exitTime || null,
			time_zone: exitTime ? text(f.time_zone) : null,
			exit_altitude: numbers.exit_altitude,
			deployment_altitude: numbers.deployment_altitude,
			// Unit and datum only accompany an altitude; none is implied otherwise.
			altitude_unit: hasAltitude ? text(f.altitude_unit) : null,
			altitude_datum: hasAltitude
				? (text(f.altitude_datum) ?? 'unspecified')
				: 'unspecified',
			freefall_seconds: numbers.freefall_seconds,
			component_ids: components,
			other_gear: text(f.other_gear),
			aircraft: text(f.aircraft),
			// Empty: the jumper's usual exit weight applies.
			...(weightUnchanged ? {} : { exit_weight_grams: weight }),
			notes: text(f.notes),
			links
		}
	};
}

/** The optional "new component used on this jump" branch, when filled in. */
export function newComponent(
	f: Pick<JumpFields, 'new_component_label' | 'new_component_key' | 'new_component_kind'>
): { kind: string; label: string; clientKey: string } | null | 'invalid' {
	const label = f.new_component_label.trim();
	if (!label) return null;
	const clientKey = f.new_component_key;
	const kind = f.new_component_kind;
	if (!isUuid(clientKey) || !kind) return 'invalid';
	return { kind, label, clientKey };
}
