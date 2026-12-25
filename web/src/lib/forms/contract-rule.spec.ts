import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { vConfirmIn } from '#lib/contracts/generated/valibot.gen.ts';
import { contractRule } from './contract-rule.ts';

describe('contractRule', () => {
	// Pins the generator's shape the forms rely on: a nullish wrapper around a string pipe.
	it('unwraps the generated ConfirmIn.code to its string rule', () => {
		const rule = contractRule(vConfirmIn, 'code');
		expect(rule.type).toBe('string');
		expect(v.safeParse(rule, '123456').success).toBe(true);
		expect(v.safeParse(rule, '').success).toBe(false);
		expect(v.safeParse(rule, '1'.repeat(17)).success).toBe(false);
		expect(v.safeParse(rule, null).success).toBe(false);
	});

	it('unwraps nested wrappers and leaves plain rules alone', () => {
		const schema = v.object({ a: v.optional(v.nullable(v.number())), b: v.string() });
		expect(contractRule(schema, 'a').type).toBe('number');
		expect(contractRule(schema, 'b').type).toBe('string');
	});
});
