import type * as v from 'valibot';

type Unwrapped<S> = S extends { type: 'optional' | 'nullish' | 'nullable'; wrapped: infer W } ? Unwrapped<W> : S;

/**
 * The rule a generated contract schema (`valibot.gen.ts`) sets for one field, without the
 * optional / nullish / nullable wrapper the generator puts around fields that may be left out.
 * Forms always post a value, so they apply the inner rule. Throws if the generator's shape changes.
 */
export function contractRule<E extends v.ObjectEntries, K extends keyof E & string>(
	schema: v.ObjectSchema<E, v.ErrorMessage<v.ObjectIssue> | undefined>,
	key: K
): Unwrapped<E[K]> {
	let rule = schema.entries[key] as { type: string; wrapped?: unknown } | undefined;
	if (!rule) throw new Error(`contract has no field ${key}`);
	while (rule.type === 'optional' || rule.type === 'nullish' || rule.type === 'nullable') {
		rule = rule.wrapped as typeof rule;
		if (!rule) throw new Error(`contract field ${key} has an unexpected shape`);
	}
	return rule as Unwrapped<E[K]>;
}
