import * as v from 'valibot';
import { vAudienceChangeIn, vProfileIn, vReportIn } from '#lib/contracts/generated/valibot.gen.ts';
import { contractRule } from '#lib/forms/contract-rule.ts';

/*
 * The social forms, shared by the actions and the pages. Reason, note and audience are the
 * contract's own rules (generated from the API); the confirm boxes are form-only. Messages are
 * `SOCIAL_MESSAGES` / `POST_MESSAGES` keys (`socialMessage`, `postMessage`).
 */

/** Report a person or a post. */
export const reportForm = v.object({
	reason: v.pipe(
		v.optional(v.string(), ''),
		v.maxLength(16, 'reason_invalid'),
		v.nonEmpty('reason_invalid'),
		contractRule(vReportIn, 'reason')
	),
	note: v.pipe(
		v.optional(v.string(), ''),
		v.maxLength(4000, 'note_too_long'),
		v.trim(),
		contractRule(vReportIn, 'note')
	)
});
export const REPORT_ORDER = ['reason', 'note'] as const;

/** Block a person; `handle` is posted by the lists that block from a row. */
export const blockForm = v.object({
	handle: v.pipe(v.optional(v.string(), ''), v.maxLength(40, 'invalid_input')),
	confirm: v.pipe(v.optional(v.boolean(), false), v.value(true, 'confirm_block'))
});

/** Unpublish a post (the post id and version are posted beside the box). */
export const unpublishForm = v.object({
	confirm: v.pipe(v.optional(v.boolean(), false), v.value(true, 'confirm_unpublish'))
});

/** Change who can see a post (the post id and version are posted beside the choice). */
export const audienceForm = v.object({
	audience: v.pipe(
		v.optional(v.string(), ''),
		v.maxLength(16, 'invalid_input'),
		contractRule(vAudienceChangeIn, 'audience')
	)
});

/** The public profile (the profile's version is posted beside the fields, as the page has it). */
export const profileForm = v.object({
	version: v.pipe(v.optional(v.string(), ''), v.maxLength(12, 'invalid_input')),
	handle: v.pipe(v.optional(v.string(), ''), v.maxLength(40, 'handle_invalid'), v.trim(), contractRule(vProfileIn, 'handle')),
	display_name: v.pipe(
		v.optional(v.string(), ''),
		v.maxLength(200, 'display_name_too_long'),
		v.nonEmpty('display_name_required'),
		contractRule(vProfileIn, 'display_name')
	),
	bio: v.pipe(v.optional(v.string(), ''), v.maxLength(2000, 'bio_too_long'), contractRule(vProfileIn, 'bio')),
	disciplines: v.optional(contractRule(vProfileIn, 'disciplines'), []),
	home: v.pipe(
		v.optional(v.string(), ''),
		v.maxLength(64, 'invalid_input'),
		v.union([v.literal(''), contractRule(vProfileIn, 'home_venue_id')], 'invalid_input')
	),
	// An unknown level is left out of the request: a new profile gets the link level, an edit keeps its own.
	visibility: v.pipe(
		v.optional(v.string(), ''),
		v.maxLength(16, 'visibility_invalid'),
		v.union([v.literal(''), contractRule(vProfileIn, 'visibility')], 'visibility_invalid')
	)
});
export const PROFILE_ORDER = ['handle', 'display_name', 'bio', 'disciplines', 'home', 'visibility'] as const;
