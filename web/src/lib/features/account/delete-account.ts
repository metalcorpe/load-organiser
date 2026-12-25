import * as v from 'valibot';
import { vDeleteAccountBody } from '#lib/contracts/generated/valibot.gen.ts';
import { contractRule } from '#lib/forms/contract-rule.ts';

/**
 * The delete-account form, shared by the action and the page. `code` is the contract's own rule
 * (`ConfirmIn.code`, generated from the API), applied after the spaces an email client adds are
 * removed; `confirm` is the form-only box. Messages are auth-message keys (`authMessage`).
 */
export const deleteAccountForm = v.object({
	confirm: v.pipe(v.optional(v.boolean(), false), v.value(true, 'confirm_delete')),
	code: v.pipe(
		v.optional(v.string(), ''),
		v.maxLength(64, 'code_required'),
		v.transform((code) => code.replace(/\s+/g, '').slice(0, 16)),
		v.nonEmpty('code_required'),
		contractRule(vDeleteAccountBody, 'code')
	)
});

/** The one message to show, in the order the person fixes them: the box, then the code. */
export function deleteAccountError(errors: { confirm?: string[]; code?: string[] }): string | undefined {
	return errors.confirm?.[0] ?? errors.code?.[0];
}
