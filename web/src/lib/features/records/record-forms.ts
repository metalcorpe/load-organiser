import * as v from 'valibot';

/*
 * The records forms that only carry a confirmation box. The box is a form-only field (the API
 * takes `confirm: true` as a literal in its body, set by the action); the id and version are
 * posted beside it as the page has them. Messages are `IMPORT_MESSAGES` / `HISTORY_MESSAGES` keys.
 */

/** Undo one import: the box. */
export const undoImportForm = v.object({
	confirm: v.pipe(v.optional(v.boolean(), false), v.value(true, 'confirm_undo'))
});

/** Remove the prior jump count: the box. */
export const removeBaselineForm = v.object({
	confirm: v.pipe(v.optional(v.boolean(), false), v.value(true, 'confirm_remove'))
});
