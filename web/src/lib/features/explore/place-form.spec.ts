import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { placeError, placeForm } from './place-form.ts';

const errors = (input: unknown) => {
	const result = v.safeParse(placeForm, input);
	return result.success ? {} : (v.flatten<typeof placeForm>(result.issues).nested ?? {});
};

describe('placeForm', () => {
	it('asks for the name before the country', () => {
		expect(placeError(errors({}))).toBe('name_required');
		expect(placeError(errors({ name: '  ' }))).toBe('name_required');
		expect(placeError(errors({ name: 'Farm strip' }))).toBe('country_invalid');
	});

	it('only takes a country from the list, and the contract name length', () => {
		expect(placeError(errors({ name: 'Farm strip', country: 'ZZ' }))).toBe('country_invalid');
		expect(placeError(errors({ name: 'x'.repeat(201), country: 'PT' }))).toBe('name_too_long');
		expect(v.parse(placeForm, { name: ' Farm strip ', country: 'PT' })).toMatchObject({
			name: 'Farm strip',
			country: 'PT'
		});
	});
});
