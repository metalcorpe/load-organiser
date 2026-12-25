import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { planError, planForm } from './plan-form.ts';

const errors = (input: unknown) => {
	const result = v.safeParse(planForm, input);
	return result.success ? {} : (v.flatten<typeof planForm>(result.issues).nested ?? {});
};
const good = { title: ' Skydive Spain ', starts_on: '2027-07-11', ends_on: '2027-07-14' };

describe('planForm', () => {
	it('names what is missing, in the order the form asks for it', () => {
		expect(planError(errors({}))).toBe('title_required');
		expect(planError(errors({ title: 'x' }))).toBe('dates_required');
		expect(planError(errors({ ...good, ends_on: '' }))).toBe('dates_required');
	});

	it("applies the contract's rules and falls back to a general message for them", () => {
		expect(planError(errors({ ...good, starts_on: '11/07/2027' }))).toBe('invalid_input');
		expect(planError(errors({ ...good, title: 'x'.repeat(401) }))).toBe('title_too_long');
		expect(planError(errors({ ...good, place_id: 'not-an-id' }))).toBe('invalid_input');
	});

	it('trims, and accepts the empty link a form posts', () => {
		expect(v.parse(planForm, { ...good, place_id: '' }).title).toBe('Skydive Spain');
		expect(planError(errors(good))).toBeUndefined();
	});
});
