import * as v from 'valibot';
import { vPlanIn } from '#lib/contracts/generated/valibot.gen.ts';
import { contractRule } from '#lib/forms/contract-rule.ts';
import { firstErrorKey } from '#lib/forms/first-error.ts';
import { LISTING_MESSAGES } from './listings.ts';

const optionalId = v.pipe(
	v.string(),
	v.maxLength(64, 'invalid_input'),
	v.union([v.literal(''), contractRule(vPlanIn, 'place_id')], 'invalid_input')
);

/**
 * The visit-plan form (new plan and edit plan), shared by the actions and the page. The title,
 * dates, note and ids are the contract's own rules (`PlanIn`, generated from the API); the
 * non-empty checks in front of them give the messages the page already had. Messages are
 * `LISTING_MESSAGES` keys.
 */
export const planForm = v.object({
	id: v.pipe(v.optional(v.string(), ''), v.maxLength(64, 'invalid_input')),
	title: v.pipe(
		v.optional(v.string(), ''),
		v.maxLength(400, 'title_too_long'),
		v.trim(),
		v.nonEmpty('title_required'),
		contractRule(vPlanIn, 'title')
	),
	starts_on: v.pipe(v.optional(v.string(), ''), v.maxLength(10, 'dates_required'), v.nonEmpty('dates_required'), contractRule(vPlanIn, 'starts_on')),
	ends_on: v.pipe(v.optional(v.string(), ''), v.maxLength(10, 'dates_required'), v.nonEmpty('dates_required'), contractRule(vPlanIn, 'ends_on')),
	note: v.pipe(v.optional(v.string(), ''), v.maxLength(2000, 'note_too_long'), v.trim(), contractRule(vPlanIn, 'note')),
	opportunity_id: v.optional(optionalId, ''),
	venue_id: v.optional(optionalId, ''),
	place_id: v.optional(optionalId, '')
});

/** The one message key to show, in the order the person fills the form in. */
export function planError(errors: object): string | undefined {
	return firstErrorKey(
		errors,
		['title', 'starts_on', 'ends_on', 'note', 'opportunity_id', 'venue_id', 'place_id'],
		LISTING_MESSAGES,
		'invalid_input'
	);
}
