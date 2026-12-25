import * as v from 'valibot';
import { vRevokeAllSessionsBody } from '#lib/contracts/generated/valibot.gen.ts';
import { contractRule } from '#lib/forms/contract-rule.ts';

/**
 * The "sign out everywhere" form, shared by the action and the page: the emailed code, which is
 * the contract's own rule (`ConfirmIn.code`) after the spaces an email client adds are removed.
 * Messages are auth-message keys (`authMessage`).
 */
export const revokeAllForm = v.object({
	code: v.pipe(
		v.optional(v.string(), ''),
		v.maxLength(64, 'code_required'),
		v.transform((code) => code.replace(/\s+/g, '').slice(0, 16)),
		v.nonEmpty('code_required'),
		contractRule(vRevokeAllSessionsBody, 'code')
	)
});
