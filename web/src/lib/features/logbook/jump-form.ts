import * as v from 'valibot';
import { vJumpIn } from '#lib/contracts/generated/valibot.gen.ts';
import { contractRule } from '#lib/forms/contract-rule.ts';

/*
 * The private jump form (Add jump and edit jump), shared by both actions and JumpForm. Every
 * field is posted as text, as typed, so a refused form comes back exactly as sent. The schema
 * caps each field (the lengths the server always read) and applies the contract's own rules for
 * text and choices; numbers, times, the weight and the place pair are read by `jumpBody`
 * (server), which gives each its own message. Messages are `jumpMessage` keys.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Text up to `max` characters; longer is refused with `code`. */
const capped = (max: number, code = 'invalid_input') =>
	v.pipe(v.optional(v.string(), ''), v.maxLength(max, code));

/** Text that may be left empty, else must pass the contract's rule. */
const emptyOr = <S extends v.GenericSchema<string>>(max: number, rule: S, code: string) =>
	v.pipe(
		v.optional(v.string(), ''),
		v.maxLength(max, code),
		v.check((value) => value === '' || v.is(rule, value), code)
	);

export const jumpForm = v.object({
	// Retry keys and the version an edit is based on, as hidden fields.
	client_key: emptyOr(64, contractRule(vJumpIn, 'client_key'), 'invalid_input'),
	new_component_key: capped(64),
	version: capped(12),
	venue_id: emptyOr(64, contractRule(vJumpIn, 'venue_id'), 'location_required'),
	place_id: emptyOr(64, contractRule(vJumpIn, 'place_id'), 'location_required'),
	jumped_on: v.pipe(
		v.optional(v.string(), ''),
		v.maxLength(10, 'missing'),
		v.regex(DATE, 'missing'),
		contractRule(vJumpIn, 'jumped_on')
	),
	jump_type: v.pipe(
		v.optional(v.string(), 'unspecified'),
		v.maxLength(16, 'missing'),
		v.nonEmpty('missing'),
		// Kept as text: the select posts one of the contract's types.
		v.check((value) => v.is(contractRule(vJumpIn, 'jump_type'), value), 'jump_type_invalid')
	),
	// Sent without JavaScript for any type; only a tandem's known role is used.
	tandem_role: capped(12),
	jump_number: capped(12, 'jump_number_invalid'),
	freefall_seconds: capped(12, 'freefall_invalid'),
	exit_time: capped(8, 'exit_time_invalid'),
	time_zone: emptyOr(64, contractRule(vJumpIn, 'time_zone'), 'time_zone_invalid'),
	exit_altitude: capped(12, 'altitude_invalid'),
	deployment_altitude: capped(12, 'deployment_altitude_invalid'),
	altitude_unit: emptyOr(2, contractRule(vJumpIn, 'altitude_unit'), 'invalid_input'),
	altitude_datum: v.pipe(
		v.optional(v.string(), 'unspecified'),
		v.maxLength(12, 'invalid_input'),
		v.check((value) => value === '' || v.is(contractRule(vJumpIn, 'altitude_datum'), value), 'invalid_input')
	),
	aircraft: v.pipe(v.optional(v.string(), ''), v.maxLength(120, 'aircraft_too_long'), contractRule(vJumpIn, 'aircraft')),
	// Ticked gear; ids that are not gear ids are dropped by `jumpBody`.
	component_ids: v.optional(v.array(v.pipe(v.string(), v.maxLength(64, 'component_unknown'))), []),
	other_gear: v.pipe(v.optional(v.string(), ''), v.maxLength(400, 'other_gear_too_long'), contractRule(vJumpIn, 'other_gear')),
	new_component_kind: v.pipe(v.optional(v.string(), 'main'), v.maxLength(16, 'label_required')),
	new_component_label: capped(200, 'label_required'),
	exit_weight: capped(12, 'exit_weight_invalid'),
	exit_weight_unit: capped(2),
	exit_weight_saved: capped(12),
	exit_weight_shown: capped(12),
	notes: v.pipe(v.optional(v.string(), ''), v.maxLength(4000, 'notes_too_long'), contractRule(vJumpIn, 'notes')),
	links: capped(12_000, 'too_many_links')
});

export type JumpFields = v.InferOutput<typeof jumpForm>;

/** A form with nothing typed: every field at its default. */
export const blankJump = (): JumpFields => v.getDefaults(jumpForm) as unknown as JumpFields;
