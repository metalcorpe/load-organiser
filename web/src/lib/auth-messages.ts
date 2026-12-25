/** User-facing text for identity outcomes. No upstream detail is ever shown. */
export const AUTH_MESSAGES: Record<string, string> = {
	missing: 'Fill in every field.',
	not_authenticated: 'Your session has ended. Sign in again.',
	too_many_attempts: 'Too many attempts. Wait a while, then try again.',
	code_required: 'Enter the code from the email.',
	code_send_limited: 'You asked for several codes in the last hour. Use the newest one you received, or try again later.',
	code_confirmation_failed: 'That code is wrong, expired or already used. Ask for a new one.',
	confirm_delete: 'Tick the box to confirm that you want to delete your account.',
	mail_unavailable: 'Email cannot be sent right now, so this cannot continue. Try again later.',
	invalid_input: 'Check the details you entered.',
	uncertain:
		'The service did not answer in time. Your request may or may not have gone through; check before trying again.',
	unavailable: 'The service is unavailable right now. Try again later.'
};

import type { ErrorStatus } from 'sveltekit-superforms';

export function authMessage(code: string | undefined): string | undefined {
	return code ? (AUTH_MESSAGES[code] ?? AUTH_MESSAGES.unavailable) : undefined;
}

export function statusFor(reason: string): ErrorStatus {
	switch (reason) {
		case 'too_many_attempts':
			return 429;
		case 'unavailable':
		case 'uncertain':
		case 'mail_unavailable':
			return 503;
		case 'registration_closed':
			return 403;
		default:
			return 400;
	}
}
