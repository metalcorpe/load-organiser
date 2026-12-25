import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { revokeAllForm } from './revoke-all.ts';

describe('revokeAllForm', () => {
	it('asks for a code and strips the spaces an email adds', () => {
		expect(v.safeParse(revokeAllForm, { code: '  \n ' }).success).toBe(false);
		expect(v.parse(revokeAllForm, { code: ' 123 456 ' })).toEqual({ code: '123456' });
	});
	it('rejects an over-long code before transforming it', () => {
		expect(v.safeParse(revokeAllForm, { code: ' '.repeat(100_000) + '1' }).success).toBe(false);
	});
});
