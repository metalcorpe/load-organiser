import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { deleteAccountError, deleteAccountForm } from './delete-account.ts';

const errors = (input: unknown) => {
	const result = v.safeParse(deleteAccountForm, input);
	return result.success ? {} : (v.flatten<typeof deleteAccountForm>(result.issues).nested ?? {});
};

describe('deleteAccountForm', () => {
	it('asks for the box before the code', () => {
		expect(deleteAccountError(errors({}))).toBe('confirm_delete');
		expect(deleteAccountError(errors({ confirm: true }))).toBe('code_required');
		expect(deleteAccountError(errors({ confirm: true, code: '  \n ' }))).toBe('code_required');
	});

	it('removes the spaces an email adds and keeps the contract length', () => {
		expect(v.parse(deleteAccountForm, { confirm: true, code: ' 123 456 ' })).toEqual({ confirm: true, code: '123456' });
		expect(v.parse(deleteAccountForm, { confirm: true, code: '1'.repeat(40) }).code).toHaveLength(16);
	});
});
