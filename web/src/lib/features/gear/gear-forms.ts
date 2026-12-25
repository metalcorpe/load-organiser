import * as v from 'valibot';
import {
	vComponentIn,
	vRigIn,
	vRigPlacementIn,
	vServiceIn
} from '#lib/contracts/generated/valibot.gen.ts';
import { contractRule } from '#lib/forms/contract-rule.ts';
import { GEAR_MESSAGES, parseCanopySize, parseJumpLimit } from './gear.ts';

/*
 * The gear forms, shared by the actions and the pages. Text, ids, dates and choices are the
 * contract's own rules (generated from the API); the checks in front of them give the messages
 * the pages already had, and the number fields (typed as text) go through the same parsers the
 * server used. Messages are `GEAR_MESSAGES` keys; a contract rule's own text shows as
 * `invalid_input` (`gearMessage`).
 */

/** What a contract rule's own text shows as, for the fields where one message fits better. */
const FALLBACK: Record<string, string> = {
	end_of_life_on: 'end_of_life_invalid',
	due_on: 'service_incomplete',
	done_on: 'service_incomplete',
	jump_limit_service_kind: 'jump_limit_service_kind_invalid'
};

/** The one message key to show: the first error, in the order the form is filled in. */
export function gearFormError(errors: object, order: readonly string[]): string | undefined {
	const bag = errors as Record<string, unknown>;
	for (const name of order) {
		const list = bag[name];
		const first = Array.isArray(list) ? list[0] : undefined;
		if (typeof first === 'string') return first in GEAR_MESSAGES ? first : (FALLBACK[name] ?? 'invalid_input');
	}
	return undefined;
}

// -- new rig ------------------------------------------------------------------------

export const rigForm = v.object({
	client_key: contractRule(vRigIn, 'client_key'),
	label: v.pipe(
		v.optional(v.string(), ''),
		v.trim(),
		v.nonEmpty('label_required'),
		contractRule(vRigIn, 'label')
	)
});

// -- a component (new and edit) -----------------------------------------------------

export const componentForm = v.object({
	version: v.optional(v.string(), ''),
	client_key: v.optional(v.string(), ''),
	kind: v.pipe(v.optional(v.string(), ''), v.nonEmpty('missing'), contractRule(vComponentIn, 'kind')),
	label: v.pipe(
		v.optional(v.string(), ''),
		v.trim(),
		v.nonEmpty('label_required'),
		contractRule(vComponentIn, 'label')
	),
	canopy_size_sqft: v.pipe(
		v.optional(v.string(), ''),
		v.check((size) => parseCanopySize(size) !== 'invalid', 'canopy_size_invalid')
	),
	manufacturer: v.pipe(v.optional(v.string(), ''), v.trim(), contractRule(vComponentIn, 'manufacturer')),
	model: v.pipe(v.optional(v.string(), ''), v.trim(), contractRule(vComponentIn, 'model')),
	// Serial whitespace inside the value is kept; the API trims only the edges.
	serial: v.pipe(v.optional(v.string(), ''), contractRule(vComponentIn, 'serial')),
	manufactured: v.pipe(v.optional(v.string(), ''), v.trim(), contractRule(vComponentIn, 'manufactured')),
	relation: v.pipe(v.optional(v.string(), 'owned'), contractRule(vComponentIn, 'relation')),
	acquisition_method: v.optional(
		v.union([v.literal(''), contractRule(vComponentIn, 'acquisition_method')], 'invalid_input'),
		''
	),
	acquired: v.pipe(v.optional(v.string(), ''), v.trim(), contractRule(vComponentIn, 'acquired')),
	repack_interval: v.optional(v.picklist(['unset', 'uspa', 'own']), 'unset'),
	repack_interval_days: v.pipe(v.optional(v.string(), ''), v.trim()),
	end_of_life_on: v.optional(
		v.union([v.literal(''), contractRule(vComponentIn, 'end_of_life_on')], 'end_of_life_invalid'),
		''
	),
	jump_limit: v.pipe(
		v.optional(v.string(), ''),
		v.check((limit) => parseJumpLimit(limit) !== 'invalid', 'jump_limit_invalid')
	),
	jump_limit_label: v.pipe(v.optional(v.string(), ''), v.trim(), contractRule(vComponentIn, 'jump_limit_label')),
	jump_limit_service_kind: v.optional(
		v.union([v.literal(''), contractRule(vComponentIn, 'jump_limit_service_kind')], 'jump_limit_service_kind_invalid'),
		'maintenance'
	),
	notes: v.pipe(v.optional(v.string(), ''), v.trim(), contractRule(vComponentIn, 'notes'))
});

export const COMPONENT_ORDER = [
	'kind',
	'label',
	'canopy_size_sqft',
	'manufacturer',
	'model',
	'serial',
	'manufactured',
	'relation',
	'acquisition_method',
	'acquired',
	'repack_interval_days',
	'end_of_life_on',
	'jump_limit',
	'jump_limit_label',
	'jump_limit_service_kind',
	'notes'
] as const;

// -- moving a component to a rig (the component's version is posted beside these fields) ----------------------------------------------------

export const placeForm = v.object({
	// A rig's id, or `none` to take it out of its rig; nothing chosen is not sent.
	rig_id: v.union([v.literal('none'), contractRule(vRigPlacementIn, 'rig_id')], 'invalid_input'),
	on: v.pipe(v.optional(v.string(), ''), v.nonEmpty('invalid_input'), contractRule(vRigPlacementIn, 'on'))
});

// -- a service entry ----------------------------------------------------------------

export const serviceForm = v.object({
	client_key: contractRule(vServiceIn, 'client_key'),
	kind: v.pipe(v.optional(v.string(), 'repack'), contractRule(vServiceIn, 'kind')),
	done_on: v.pipe(v.optional(v.string(), ''), v.nonEmpty('service_incomplete'), contractRule(vServiceIn, 'done_on')),
	due_on: v.optional(v.union([v.literal(''), contractRule(vServiceIn, 'due_on')], 'service_incomplete'), ''),
	performed_by: v.pipe(v.optional(v.string(), ''), v.trim(), contractRule(vServiceIn, 'performed_by')),
	notes: v.pipe(v.optional(v.string(), ''), v.trim(), contractRule(vServiceIn, 'notes'))
});

export const SERVICE_ORDER = ['kind', 'done_on', 'due_on', 'performed_by', 'notes'] as const;

// -- deleting a component -----------------------------------------------------------

/** The box is a form-only field. (The component's version is posted beside it, as the page has it.) */
export const deleteComponentForm = v.object({
	confirm: v.pipe(v.optional(v.boolean(), false), v.value(true, 'confirm_delete'))
});
