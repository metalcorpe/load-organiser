import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { firstFieldError } from '#lib/forms/first-error.ts';
import {
	LISTING_ORDER,
	ORGANIZER_ORDER,
	VENUE_ORDER,
	decideForm,
	duplicateForm,
	listingForm,
	mergeProviderForm,
	moderateForm,
	organizerForm,
	resolveForm,
	reviewFormError,
	venueForm
} from './review-forms.ts';

const errors = (schema: v.GenericSchema, input: unknown) => {
	const result = v.safeParse(schema, input);
	return result.success ? {} : (v.flatten(result.issues as never).nested ?? {});
};
const ID = '5f0d2c1e-9b1e-4c52-8a4e-0f9a1b2c3d4e';

describe('reviewer forms', () => {
	it('an organizer needs a name and a kind; dates and country come from the contract', () => {
		expect(reviewFormError(errors(organizerForm, {}), ORGANIZER_ORDER)).toBe('missing');
		const ok = { name: 'Skydive', kind: 'organization', country: '', checked_on: '' };
		expect(errors(organizerForm, ok)).toEqual({});
		expect(reviewFormError(errors(organizerForm, { ...ok, checked_on: 'yesterday' }), ORGANIZER_ORDER)).toBe('invalid_input');
		expect(reviewFormError(errors(organizerForm, { ...ok, name: 'x'.repeat(100_000) }), ORGANIZER_ORDER)).toBe('invalid_input');
	});

	it('a dropzone needs a name and a country, and numeric coordinates', () => {
		expect(reviewFormError(errors(venueForm, {}), VENUE_ORDER)).toBe('missing');
		expect(errors(venueForm, { name: 'DZ', country: 'PT', latitude: '38.7', longitude: '' })).toEqual({});
		expect(reviewFormError(errors(venueForm, { name: 'DZ', country: 'PT', latitude: 'north' }), VENUE_ORDER)).toBe('invalid_input');
	});

	it('a listing needs a title, category, organizer and country', () => {
		expect(reviewFormError(errors(listingForm, {}), LISTING_ORDER)).toBe('missing');
		const ok = { title: 'Boogie', category: 'boogie', provider_id: ID, country: 'PT' };
		expect(errors(listingForm, ok)).toEqual({});
		expect(reviewFormError(errors(listingForm, { ...ok, starts_on: '1 July' }), LISTING_ORDER)).toBe('invalid_input');
		expect(reviewFormError(errors(listingForm, { ...ok, tier_label_0: 'x'.repeat(500) }), ['tier_label_0'])).toBe('invalid_input');
	});

	it('merge, duplicate, resolve, decide and moderate', () => {
		expect(reviewFormError(errors(mergeProviderForm, {}), ['into'])).toBe('missing');
		expect(errors(mergeProviderForm, { into: ID })).toEqual({});
		expect(reviewFormError(errors(duplicateForm, { of: 'abc' }), ['of'])).toBe('invalid_input');
		expect(errors(resolveForm, { id: ID, note: 'ok' })).toEqual({});
		expect(reviewFormError(errors(resolveForm, { id: ID, note: 'x'.repeat(1001) }), ['note'])).toBe('invalid_input');
		expect(firstFieldError(errors(decideForm, {}), ['decision'])).toBe('decision_invalid');
		expect(errors(decideForm, { id: ID, decision: 'no_action' })).toEqual({});
		expect(errors(moderateForm, { handle: 'ana', hidden: true, restricted: false, reason: '' })).toEqual({});
	});
});

describe('submissionForm', () => {
	it('needs a message and caps it', async () => {
		const { submissionForm } = await import('./review-forms.ts');
		const base = { client_key: 'k', kind: 'correction', message: 'hello', source_url: '', target_kind: '', target_id: '' };
		expect(v.safeParse(submissionForm, { ...base, message: '   ' }).success).toBe(false);
		expect(v.safeParse(submissionForm, { ...base, message: 'x'.repeat(4001) }).success).toBe(false);
	});
});
