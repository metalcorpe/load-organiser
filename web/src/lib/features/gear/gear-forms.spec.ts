import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { parseCanopySize, parseInterval, parseJumpLimit } from './gear.ts';
import { COMPONENT_ORDER, SERVICE_ORDER, componentForm, deleteComponentForm, gearFormError, placeForm, rigForm, serviceForm } from './gear-forms.ts';

const errors = (schema: v.GenericSchema, input: unknown) => {
	const result = v.safeParse(schema, input);
	return result.success ? {} : (v.flatten(result.issues as never).nested ?? {});
};
const KEY = '5f0d2c1e-9b1e-4c52-8a4e-0f9a1b2c3d4e';

describe('gear forms', () => {
	it('a rig needs a name and a key', () => {
		expect(gearFormError(errors(rigForm, { client_key: KEY }), ['label'])).toBe('label_required');
		expect(v.parse(rigForm, { client_key: KEY, label: ' Rig A ' }).label).toBe('Rig A');
	});

	it('a component needs a type and a label, and checks the number fields', () => {
		const order = COMPONENT_ORDER;
		expect(gearFormError(errors(componentForm, {}), order)).toBe('missing');
		expect(gearFormError(errors(componentForm, { kind: 'main' }), order)).toBe('label_required');
		expect(gearFormError(errors(componentForm, { kind: 'main', label: 'x', canopy_size_sqft: '5' }), order)).toBe('canopy_size_invalid');
		expect(gearFormError(errors(componentForm, { kind: 'main', label: 'x', jump_limit: 'many' }), order)).toBe('jump_limit_invalid');
		expect(gearFormError(errors(componentForm, { kind: 'aad', label: 'x', end_of_life_on: '2030-13-45' }), order)).toBe('end_of_life_invalid');
		expect(gearFormError(errors(componentForm, { kind: 'bogus', label: 'x' }), order)).toBe('invalid_input');
		expect(errors(componentForm, { kind: 'reserve', label: 'x', canopy_size_sqft: '170', end_of_life_on: '' })).toEqual({});
	});

	it('moving a component needs a rig (or none) and a date', () => {
		expect(gearFormError(errors(placeForm, { rig_id: '', on: '2027-01-01' }), ['rig_id', 'on'])).toBe('invalid_input');
		expect(errors(placeForm, { rig_id: 'none', on: '2027-01-01' })).toEqual({});
		expect(gearFormError(errors(placeForm, { rig_id: 'none' }), ['rig_id', 'on'])).toBe('invalid_input');
	});

	it('a service entry needs the date it was done; the due date is optional', () => {
		expect(gearFormError(errors(serviceForm, { client_key: KEY }), SERVICE_ORDER)).toBe('service_incomplete');
		expect(errors(serviceForm, { client_key: KEY, done_on: '2027-01-01', due_on: '' })).toEqual({});
		expect(gearFormError(errors(serviceForm, { client_key: KEY, done_on: '2027-01-01', due_on: 'soon' }), SERVICE_ORDER)).toBe('service_incomplete');
	});

	it('deleting needs the box ticked', () => {
		expect(gearFormError(errors(deleteComponentForm, {}), ['confirm'])).toBe('confirm_delete');
		expect(errors(deleteComponentForm, { confirm: true })).toEqual({});
	});

	it('rejects a huge whitespace input quickly (no regex backtracking, caps kept)', () => {
		const huge = '1' + ' '.repeat(100_000);
		const started = performance.now();
		const order = COMPONENT_ORDER;
		for (const field of ['canopy_size_sqft', 'jump_limit', 'repack_interval_days', 'label', 'notes', 'serial']) {
			const bad = errors(componentForm, { kind: 'main', label: 'x', [field]: huge });
			expect(bad, field).toHaveProperty(field);
			expect(gearFormError(bad, order)).toBeDefined();
		}
		expect(parseCanopySize(huge)).toBe('invalid');
		expect(parseJumpLimit(huge)).toBe('invalid');
		expect(parseInterval(huge)).toBe('invalid');
		expect(performance.now() - started).toBeLessThan(500);
	});
});
