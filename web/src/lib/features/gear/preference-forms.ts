import * as v from 'valibot';
import { vLicenceIn } from '#lib/contracts/generated/valibot.gen.ts';
import { contractRule } from '#lib/forms/contract-rule.ts';
import { parseWeight } from './wing-loading.ts';

/*
 * The jump-preferences forms, shared by the actions and the page. The licence is the contract's
 * own rule (`LicenceIn`); the exit weight is typed as text (it may use a comma and is checked by
 * the same `parseWeight` the server used), with the length the old `field()` call gave it.
 * Messages are `licenceMessage` / `weightMessage` keys.
 */

export const licenceForm = v.object({
	licence: v.pipe(
		v.optional(v.string(), ''),
		v.maxLength(8, 'missing'),
		v.nonEmpty('missing'),
		contractRule(vLicenceIn, 'licence')
	)
});

export const exitWeightForm = v.pipe(
	v.object({
		exit_weight: v.pipe(v.optional(v.string(), ''), v.maxLength(12, 'exit_weight_invalid'), v.trim()),
		exit_weight_unit: v.pipe(
			v.optional(v.string(), ''),
			v.maxLength(2, 'missing'),
			v.nonEmpty('missing'),
			v.picklist(['kg', 'lb'], 'missing')
		)
	}),
	v.forward(
		v.partialCheck(
			[['exit_weight'], ['exit_weight_unit']],
			(input) => parseWeight(input.exit_weight, input.exit_weight_unit as 'kg' | 'lb') !== 'invalid',
			'exit_weight_invalid'
		),
		['exit_weight']
	)
);
