import * as v from 'valibot';
import {
	vDecisionIn,
	vDuplicateIn,
	vModerationIn,
	vOpportunityCreateIn,
	vProviderCreateIn,
	vProviderMergeIn,
	vResolveIn,
	vSubmissionIn,
	vVenueCreateIn
} from '#lib/contracts/generated/valibot.gen.ts';
import { contractRule } from '#lib/forms/contract-rule.ts';
import { firstErrorKey } from '#lib/forms/first-error.ts';
import { OPERATOR_ROWS } from '#lib/features/explore/venue-details.ts';
import { PRICE_TIER_ROWS } from '#lib/features/explore/listings.ts';
import { REVIEW_MESSAGES } from '#lib/review-messages.ts';

/*
 * The reviewer editors' forms, shared by the actions and the pages. Every text field keeps the
 * length cap the old `text()` helper gave it (checked before anything else reads it); names,
 * choices, ids and dates are the contract's own rules (generated from the API). A field may be
 * left empty: the server sends nothing for it. Messages are `REVIEW_MESSAGES` keys.
 */

/** A text field: capped, trimmed, empty allowed. */
const text = (max: number) => v.pipe(v.optional(v.string(), ''), v.maxLength(max, 'invalid_input'), v.trim());

/** A required text field with the contract's rule behind the non-empty check. */
const required = <S extends v.GenericSchema<string>>(max: number, rule: S) =>
	v.pipe(v.optional(v.string(), ''), v.maxLength(max, 'invalid_input'), v.trim(), v.nonEmpty('missing'), rule);

/** An optional field with a contract rule that does not accept the empty string (dates, ids, choices). */
const orEmpty = <S extends v.GenericSchema<string>>(max: number, rule: S) =>
	v.pipe(v.optional(v.string(), ''), v.maxLength(max, 'invalid_input'), v.trim(), v.union([v.literal(''), rule], 'invalid_input'));

/** The one message key to show: the first error, in the order the form is filled in. */
export function reviewFormError(errors: object, order: readonly string[]): string | undefined {
	return firstErrorKey(errors, order, REVIEW_MESSAGES, 'invalid_input');
}

// -- organizer ----------------------------------------------------------------------

export const organizerForm = v.object({
	version: text(12),
	name: required(200, contractRule(vProviderCreateIn, 'name')),
	kind: required(16, contractRule(vProviderCreateIn, 'kind')),
	country: orEmpty(2, contractRule(vProviderCreateIn, 'country')),
	website_url: text(2048),
	source_url: text(2048),
	internal_note: v.pipe(text(400), contractRule(vProviderCreateIn, 'internal_note')),
	checked_on: orEmpty(10, contractRule(vProviderCreateIn, 'checked_on')),
	publish: v.optional(v.boolean(), false)
});
export const ORGANIZER_ORDER = ['name', 'kind', 'country', 'website_url', 'source_url', 'internal_note', 'checked_on'] as const;

export const mergeProviderForm = v.object({
	into: required(64, contractRule(vProviderMergeIn, 'into'))
});

// -- dropzone -----------------------------------------------------------------------

const operatorEntries = Object.fromEntries(
	Array.from({ length: OPERATOR_ROWS }, (_, i) => [
		[`operator_name_${i}`, text(200)],
		[`operator_url_${i}`, text(2048)]
	]).flat()
);

const coordinate = v.pipe(
	text(24),
	v.check((value) => value === '' || Number.isFinite(Number(value)), 'invalid_input')
);

export const venueForm = v.object({
	version: text(12),
	name: required(200, contractRule(vVenueCreateIn, 'name')),
	country: required(2, contractRule(vVenueCreateIn, 'country')),
	locality: text(200),
	latitude: coordinate,
	longitude: coordinate,
	source_url: text(2048),
	internal_note: text(400),
	checked_on: orEmpty(10, contractRule(vVenueCreateIn, 'checked_on')),
	...operatorEntries,
	season: text(240),
	aircraft: text(240),
	listed: v.optional(v.boolean(), true)
});
export const VENUE_ORDER = ['name', 'country', 'locality', 'latitude', 'longitude', 'source_url', 'internal_note', 'checked_on', 'season', 'aircraft'] as const;

export const aliasForm = v.object({
	name: v.pipe(v.optional(v.string(), ''), v.maxLength(200, 'invalid_input'), v.trim(), v.nonEmpty('missing'))
});

export const mergeVenueForm = v.object({
	into: v.pipe(v.optional(v.string(), ''), v.maxLength(64, 'invalid_input'), v.nonEmpty('missing'), contractRule(vProviderMergeIn, 'into'))
});

// -- listing ------------------------------------------------------------------------

/** The price list rows: six of each field, named by row (`tier_label_0` …). */
const tierEntries = Object.fromEntries(
	Array.from({ length: PRICE_TIER_ROWS }, (_, i) => [
		[`tier_label_${i}`, text(120)],
		[`tier_amount_${i}`, text(16)],
		[`tier_currency_${i}`, text(3)],
		[`tier_basis_${i}`, text(16)],
		[`tier_from_${i}`, text(10)],
		[`tier_until_${i}`, text(10)],
		[`tier_optional_${i}`, v.optional(v.boolean(), false)]
	]).flat()
);

const shortList = v.optional(v.array(v.pipe(v.string(), v.maxLength(32))), []);

export const listingForm = v.object({
	version: text(12),
	title: required(400, contractRule(vOpportunityCreateIn, 'title')),
	category: required(16, contractRule(vOpportunityCreateIn, 'category')),
	provider_id: required(64, contractRule(vOpportunityCreateIn, 'provider_id')),
	venue_id: orEmpty(64, contractRule(vOpportunityCreateIn, 'venue_id')),
	country: required(2, contractRule(vOpportunityCreateIn, 'country')),
	location_note: v.pipe(text(400), contractRule(vOpportunityCreateIn, 'location_note')),
	starts_on: orEmpty(10, contractRule(vOpportunityCreateIn, 'starts_on')),
	ends_on: orEmpty(10, contractRule(vOpportunityCreateIn, 'ends_on')),
	time_zone: text(64),
	disciplines: shortList,
	audience: shortList,
	languages: text(100),
	summary: v.pipe(text(4000), contractRule(vOpportunityCreateIn, 'summary')),
	prerequisites: v.pipe(text(4000), contractRule(vOpportunityCreateIn, 'prerequisites')),
	price_amount: text(16),
	price_currency: text(3),
	price_basis: text(16),
	...tierEntries,
	price_note: v.pipe(text(400), contractRule(vOpportunityCreateIn, 'price_note')),
	registration_url: text(2048),
	source_url: text(2048),
	internal_note: v.pipe(text(400), contractRule(vOpportunityCreateIn, 'internal_note')),
	checked_on: orEmpty(10, contractRule(vOpportunityCreateIn, 'checked_on'))
});
export const LISTING_ORDER = ['title', 'category', 'provider_id', 'summary', 'venue_id', 'location_note', 'country', 'starts_on', 'ends_on', 'time_zone', 'disciplines', 'audience', 'languages', 'prerequisites', 'price_amount', 'price_currency', 'price_basis', 'price_note', 'registration_url', 'source_url', 'internal_note', 'checked_on'] as const;

export const duplicateForm = v.object({
	of: v.pipe(v.optional(v.string(), ''), v.maxLength(64, 'invalid_input'), v.trim(), v.nonEmpty('missing'), contractRule(vDuplicateIn, 'of'))
});

// -- submissions --------------------------------------------------------------------

/** The note to the sender; the outcome is the button pressed (and the version posted beside). */
export const resolveForm = v.object({
	id: text(64),
	note: v.pipe(text(1000), contractRule(vResolveIn, 'note'))
});

// -- social reports -----------------------------------------------------------------

/** Decide a social report (the report id is posted beside the fields). */
export const decideForm = v.object({
	id: text(64),
	decision: v.pipe(
		v.optional(v.string(), ''),
		v.maxLength(24, 'decision_invalid'),
		v.nonEmpty('decision_invalid'),
		contractRule(vDecisionIn, 'decision')
	),
	reason: v.pipe(text(1000), contractRule(vDecisionIn, 'reason'))
});

/** Change a reported profile's restrictions. */
export const moderateForm = v.object({
	handle: text(40),
	hidden: v.optional(v.boolean(), false),
	restricted: v.optional(v.boolean(), false),
	reason: v.pipe(text(1000), contractRule(vModerationIn, 'reason'))
});

// -- a member's submission ----------------------------------------------------------

export const submissionForm = v.object({
	client_key: v.pipe(v.string(), v.maxLength(64, 'invalid_input'), contractRule(vSubmissionIn, 'client_key')),
	kind: required(24, contractRule(vSubmissionIn, 'kind')),
	message: v.pipe(
		v.optional(v.string(), ''),
		v.maxLength(4000, 'invalid_input'),
		v.trim(),
		v.nonEmpty('message_required'),
		contractRule(vSubmissionIn, 'message')
	),
	source_url: v.pipe(text(2048), contractRule(vSubmissionIn, 'source_url')),
	target_kind: orEmpty(16, contractRule(vSubmissionIn, 'target_kind')),
	target_id: orEmpty(64, contractRule(vSubmissionIn, 'target_id'))
});
export const SUBMISSION_ORDER = ['kind', 'message', 'source_url', 'client_key'] as const;
