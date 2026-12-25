import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { jumpForm } from './jump-form.ts';
import { jumpFormError } from './jump-form-error.ts';
import { JUMP_MESSAGES } from './jumps.ts';

const PLACE = '0b3e4f0c-1d2e-4f5a-8b6c-7d8e9f0a1b2c';
const BASE = { jumped_on: '2026-10-10', jump_type: 'belly', place_id: PLACE };

/** The message key the form would show, or null when the schema accepts it. */
function refusal(fields: Record<string, unknown>): string | null {
	const result = v.safeParse(jumpForm, fields);
	if (result.success) return null;
	// Shaped as Superforms reports it: a list item's errors under the list, by index.
	const errors: Record<string, unknown> = {};
	for (const [path, list] of Object.entries(v.flatten(result.issues).nested ?? {})) {
		const [name, index] = path.split('.');
		errors[name] = index === undefined ? list : { ...(errors[name] as object), [index]: list };
	}
	return jumpFormError(errors, JUMP_MESSAGES) ?? null;
}

describe('jumpForm', () => {
	it('accepts the essentials and keeps text as typed', () => {
		const parsed = v.parse(jumpForm, { ...BASE, notes: ' Hop ' });
		expect(parsed.notes).toBe(' Hop ');
		expect(parsed.component_ids).toEqual([]);
	});

	it('asks for the date and type first, as the server always did', () => {
		expect(refusal({ ...BASE, jumped_on: '' })).toBe('missing');
		expect(refusal({ ...BASE, jumped_on: '10/10/2026', notes: 'x'.repeat(5000) })).toBe('missing');
		expect(refusal({ ...BASE, jump_type: '' })).toBe('missing');
		expect(refusal({ ...BASE, jump_type: 'skydive' })).toBe('jump_type_invalid');
		expect(refusal({ ...BASE, place_id: 'not-an-id' })).toBe('location_required');
	});

	it('refuses each field over the length the server read', () => {
		const caps: [string, number, string][] = [
			['jumped_on', 10, 'missing'],
			['jump_type', 16, 'missing'],
			['venue_id', 64, 'location_required'],
			['place_id', 64, 'location_required'],
			['tandem_role', 12, 'invalid_input'],
			['jump_number', 12, 'jump_number_invalid'],
			['freefall_seconds', 12, 'freefall_invalid'],
			['exit_time', 8, 'exit_time_invalid'],
			['time_zone', 64, 'time_zone_invalid'],
			['exit_altitude', 12, 'altitude_invalid'],
			['deployment_altitude', 12, 'deployment_altitude_invalid'],
			['altitude_unit', 2, 'invalid_input'],
			['altitude_datum', 12, 'invalid_input'],
			['aircraft', 120, 'aircraft_too_long'],
			['other_gear', 400, 'other_gear_too_long'],
			['new_component_kind', 16, 'label_required'],
			['new_component_label', 200, 'label_required'],
			['exit_weight', 12, 'exit_weight_invalid'],
			['exit_weight_unit', 2, 'invalid_input'],
			['exit_weight_saved', 12, 'invalid_input'],
			['exit_weight_shown', 12, 'invalid_input'],
			['notes', 4000, 'notes_too_long'],
			['links', 12_000, 'too_many_links'],
			['client_key', 64, 'invalid_input'],
			['new_component_key', 64, 'invalid_input'],
			['version', 12, 'invalid_input']
		];
		for (const [name, max, code] of caps) {
			expect(refusal({ ...BASE, [name]: 'x'.repeat(max + 1) }), name).toBe(code);
		}
		expect(refusal({ ...BASE, component_ids: ['x'.repeat(65)] })).toBe('component_unknown');
	});

	it('takes contract rules for text and choices', () => {
		expect(refusal({ ...BASE, jumped_on: '2026-13-45' })).toBe('jump_date_invalid');
		expect(refusal({ ...BASE, altitude_unit: 'yd' })).toBe('invalid_input');
		expect(refusal({ ...BASE, altitude_unit: 'm', altitude_datum: 'agl' })).toBeNull();
		expect(refusal({ ...BASE, client_key: 'not-a-key' })).toBe('invalid_input');
	});

	it('parses a long whitespace field quickly', () => {
		const started = performance.now();
		refusal({ ...BASE, notes: ' '.repeat(100_000), links: ' '.repeat(100_000) });
		expect(performance.now() - started).toBeLessThan(500);
	});
});
