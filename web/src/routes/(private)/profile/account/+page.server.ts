import { fail, redirect } from '@sveltejs/kit';
import { message, superValidate, type ErrorStatus } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters/valibot';
import { deleteAccountForm } from '#lib/features/account/delete-account.ts';
import { statusFor } from '#lib/auth-messages.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { field } from '#lib/server/forms.ts';
import {
	deleteAccount,
	revokeAllSessions,
	sendConfirmationCode,
	type Confirmation
} from '#lib/server/identity.ts';
import { endSession, openedSessionEnds } from '#lib/server/neon/session.ts';
import { neonSettings } from '#lib/server/neon/settings.ts';
import { clearSession, readSessionSecret } from '#lib/server/session.ts';
import { requireViewer } from '#lib/server/viewer.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * Account and security, split from the Me overview (/profile): the sign-in details, sign out
 * everywhere and account deletion. Each change needs a fresh code emailed to the person's own
 * address (design 3.4).
 */
export const load: PageServerLoad = async ({ locals, url, cookies }) => {
	const viewer = requireViewer(locals.viewer, url);
	// The session's own end (idle or absolute), not the access token's hourly expiry.
	const ends = openedSessionEnds(cookies);
	return {
		account: {
			email: viewer.email,
			displayName: viewer.displayName,
			emailVerified: viewer.emailVerified,
			sessionExpiresAt: ends ? new Date(ends * 1000).toISOString() : viewer.sessionExpiresAt
		},
		deleteForm: await superValidate(valibot(deleteAccountForm))
	};
};

function secretOrSignIn(locals: App.Locals, url: URL, cookies: Parameters<typeof readSessionSecret>[0]) {
	requireViewer(locals.viewer, url);
	const secret = readSessionSecret(cookies);
	if (!secret) redirect(303, '/sign-in');
	return secret;
}

const CODE_FORMS = new Set(['revokeAll', 'deleteAccount']);

/** The code the form carries (stray spaces from the email removed), or the error to show. */
function confirmationFrom(data: FormData): Confirmation | 'code_required' {
	const code = field(data, 'code', { max: 64 }).replace(/\s+/g, '').slice(0, 16);
	return code ? { code } : 'code_required';
}

/** Ends this device's provider session (tokens revoked at the provider) and our cookie. */
async function signOutHere(cookies: Parameters<typeof clearSession>[0]) {
	await endSession(cookies, neonSettings());
	clearSession(cookies);
}

export const actions: Actions = {
	sendCode: async ({ locals, url, cookies, request, getClientAddress }) => {
		const secret = secretOrSignIn(locals, url, cookies);
		const target = field(await request.formData(), 'for', { max: 32 });
		const form = CODE_FORMS.has(target) ? target : 'revokeAll';
		const outcome = await sendConfirmationCode(createRequestApi(), secret, getClientAddress());
		if (!outcome.ok) {
			const error = outcome.reason === 'too_many_attempts' ? 'code_send_limited' : outcome.reason;
			return fail(statusFor(outcome.reason), { form, error });
		}
		return { form, codeSent: true };
	},

	revokeAll: async ({ locals, url, cookies, request, getClientAddress }) => {
		const secret = secretOrSignIn(locals, url, cookies);
		const data = await request.formData();
		const confirmation = confirmationFrom(data);
		if (typeof confirmation === 'string') return fail(400, { form: 'revokeAll', error: confirmation });
		const outcome = await revokeAllSessions(createRequestApi(), secret, confirmation, getClientAddress());
		if (!outcome.ok) {
			// A code was sent for this form (one was typed): keep saying so.
			return fail(statusFor(outcome.reason), { form: 'revokeAll', error: outcome.reason, codeSent: true });
		}
		await signOutHere(cookies);
		locals.clearSiteCache = true;
		redirect(303, '/sign-in?notice=signed-out-everywhere');
	},

	deleteAccount: async ({ locals, url, cookies, request, getClientAddress }) => {
		const secret = secretOrSignIn(locals, url, cookies);
		const deleteForm = await superValidate(request, valibot(deleteAccountForm));
		if (!deleteForm.valid) return fail(400, { deleteForm });
		const outcome = await deleteAccount(createRequestApi(), secret, { code: deleteForm.data.code }, getClientAddress());
		// A code was typed, so one was sent: the page keeps saying so while it shows the reason.
		if (!outcome.ok) return message(deleteForm, outcome.reason, { status: statusFor(outcome.reason) as ErrorStatus });
		await signOutHere(cookies);
		locals.clearSiteCache = true;
		redirect(303, '/sign-in?notice=account-deleted');
	}
};
