import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { firstFieldError } from '#lib/forms/first-error.ts';
import {
	PROFILE_ORDER,
	REPORT_ORDER,
	audienceForm,
	blockForm,
	profileForm,
	reportForm,
	unpublishForm
} from './social-forms.ts';

const errors = (schema: v.GenericSchema, input: unknown) => {
	const result = v.safeParse(schema, input);
	return result.success ? {} : (v.flatten(result.issues as never).nested ?? {});
};

describe('social forms', () => {
	it('a report needs a reason from the list', () => {
		expect(firstFieldError(errors(reportForm, {}), REPORT_ORDER)).toBe('reason_invalid');
		expect(firstFieldError(errors(reportForm, { reason: 'nope' }), REPORT_ORDER)).toBeDefined();
		expect(errors(reportForm, { reason: 'spam', note: '' })).toEqual({});
		expect(firstFieldError(errors(reportForm, { reason: 'spam', note: 'x'.repeat(4001) }), REPORT_ORDER)).toBe('note_too_long');
	});

	it('block, unpublish and audience', () => {
		expect(firstFieldError(errors(blockForm, {}), ['confirm'])).toBe('confirm_block');
		expect(errors(blockForm, { handle: 'ana', confirm: true })).toEqual({});
		expect(firstFieldError(errors(unpublishForm, {}), ['confirm'])).toBe('confirm_unpublish');
		expect(errors(audienceForm, { audience: 'public' })).toEqual({});
		expect(firstFieldError(errors(audienceForm, { audience: 'everyone' }), ['audience'])).toBeDefined();
		expect(firstFieldError(errors(audienceForm, { audience: 'x'.repeat(100_000) }), ['audience'])).toBe('invalid_input');
	});

	it('a profile needs a display name; its lists and choices come from the contract', () => {
		expect(firstFieldError(errors(profileForm, {}), PROFILE_ORDER)).toBe('display_name_required');
		expect(errors(profileForm, { display_name: 'Ana', disciplines: ['wingsuit'], home: '', visibility: 'link' })).toEqual({});
		expect(Object.keys(errors(profileForm, { display_name: 'Ana', disciplines: ['kite'] }))).toContain('disciplines.0');
		expect(firstFieldError(errors(profileForm, { display_name: 'Ana', visibility: 'everyone' }), PROFILE_ORDER)).toBeDefined();
	});
});
