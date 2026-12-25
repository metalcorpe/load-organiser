import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { exitWeightForm, licenceForm } from './preference-forms.ts';

describe('licenceForm', () => {
	it('requires a licence and caps its length', () => {
		expect(v.safeParse(licenceForm, {}).success).toBe(false);
		expect(v.safeParse(licenceForm, { licence: 'x'.repeat(100_000) }).success).toBe(false);
	});
});

describe('exitWeightForm', () => {
	it('accepts a weight with a comma and a unit', () => {
		expect(v.safeParse(exitWeightForm, { exit_weight: '80,5', exit_weight_unit: 'kg' }).success).toBe(true);
	});
	it('rejects a bad weight on the weight field, and an unknown unit', () => {
		const bad = v.safeParse(exitWeightForm, { exit_weight: 'abc', exit_weight_unit: 'kg' });
		expect(bad.success).toBe(false);
		expect(v.safeParse(exitWeightForm, { exit_weight: '80', exit_weight_unit: 'st' }).success).toBe(false);
	});
	it('rejects an over-long weight', () => {
		expect(v.safeParse(exitWeightForm, { exit_weight: ' '.repeat(100_000), exit_weight_unit: 'kg' }).success).toBe(false);
	});
});
