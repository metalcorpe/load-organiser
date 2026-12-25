import * as v from 'valibot';
import { vPlaceCreateIn } from '#lib/contracts/generated/valibot.gen.ts';
import { isCountryCode } from '#lib/countries.ts';
import { contractRule } from '#lib/forms/contract-rule.ts';
import { firstErrorKey } from '#lib/forms/first-error.ts';
import { DIRECTORY_MESSAGES } from './directory-messages.ts';

/**
 * The private-place form (add and edit), shared by the actions and the page. Name and country are
 * the contract's own rules (`PlaceCreateIn`, generated from the API), behind the non-empty checks
 * and the country list that give the messages the page already had. Messages are
 * `DIRECTORY_MESSAGES` keys.
 */
export const placeForm = v.object({
	id: v.pipe(v.optional(v.string(), ''), v.maxLength(64, 'invalid_input')),
	name: v.pipe(
		v.optional(v.string(), ''),
		v.maxLength(200, 'name_too_long'),
		v.trim(),
		v.nonEmpty('name_required'),
		contractRule(vPlaceCreateIn, 'name')
	),
	country: v.pipe(
		v.optional(v.string(), ''),
		v.maxLength(2, 'country_invalid'),
		v.nonEmpty('country_invalid'),
		v.check(isCountryCode, 'country_invalid'),
		contractRule(vPlaceCreateIn, 'country')
	)
});

/** The one message key to show, in the order the form asks for it. */
export function placeError(errors: object): string | undefined {
	return firstErrorKey(errors, ['name', 'country'], DIRECTORY_MESSAGES, 'invalid_input');
}
