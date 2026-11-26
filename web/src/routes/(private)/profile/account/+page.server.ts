import { fail, redirect } from '@sveltejs/kit';
import { statusFor } from '#lib/auth-messages.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { field } from '#lib/server/forms.ts';
import {
	changePassword,
	deleteAccount,
	revokeAllSessions,
	sendConfirmationCode,
	type Confirmation
} from '#lib/server/identity.ts';
import { endSession, isProviderSession } from '#lib/server/neon/session.ts';
import { neonSettings } from '#lib/server/neon/settings.ts';
import { clearSession, readSessionSecret } from '#lib/server/session.ts';
import { requireViewer } from '#lib/server/viewer.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * Account and security, split from the Me overview (/profile): the sign-in details, sign out
 * everywhere and account deletion. Each change needs a fresh confirmation: a code emailed to
 * the person's own address for provider sign-ins (design 3.4), the password for the legacy
 * sessions until passwords go.
 */
export const load: PageServerLoad = async ({ locals, url, cookies }) => {
	const viewer = requireViewer(locals.viewer, url);
	return {
		provider: isProviderSession(cookies),
		account: {
			email: viewer.email,
			displayName: viewer.displayName,
			emailVerified: viewer.emailVerified,
			sessionExpiresAt: viewer.sessionExpiresAt
		}
	};
};

function secretOrSignIn(locals: App.Locals, url: URL, cookies: Parameters<typeof readSessionSecret>[0]) {
	requireViewer(locals.viewer, url);
	const secret = readSessionSecret(cookies);
	if (!secret) redirect(303, '/sign-in');
	return secret;
}

const CODE_FORMS = new Set(['revokeAll', 'deleteAccount']);

/** The confirmation the form carries, or the error to show. */
function confirmationFrom(data: FormData, provider: boolean): Confirmation | 'code_required' | 'missing' {
	if (provider) {
		const code = field(data, 'code', { max: 64 }).replace(/\s+/g, '').slice(0, 16);
		return code ? { code } : 'code_required';
	}
	const password = field(data, 'password', { max: 1024 });
	return password ? { password } : 'missing';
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
		if (!outcome.ok) return fail(statusFor(outcome.reason), { form, error: outcome.reason });
		return { form, codeSent: true };
	},

	password: async ({ locals, url, cookies, request, getClientAddress }) => {
		const secret = secretOrSignIn(locals, url, cookies);
		const data = await request.formData();
		const current = field(data, 'current_password');
		const next = field(data, 'new_password');
		const confirm = field(data, 'new_password_confirm');
		if (!current || !next) return fail(400, { form: 'password', error: 'missing' });
		if (next !== confirm) return fail(400, { form: 'password', error: 'password_mismatch' });
		const outcome = await changePassword(
			createRequestApi(),
			secret,
			{ current_password: current, new_password: next },
			getClientAddress()
		);
		if (!outcome.ok) return fail(statusFor(outcome.reason), { form: 'password', error: outcome.reason });
		return { form: 'password', done: true };
	},

	revokeAll: async ({ locals, url, cookies, request, getClientAddress }) => {
		const secret = secretOrSignIn(locals, url, cookies);
		const data = await request.formData();
		const confirmation = confirmationFrom(data, isProviderSession(cookies));
		if (typeof confirmation === 'string') return fail(400, { form: 'revokeAll', error: confirmation });
		const outcome = await revokeAllSessions(createRequestApi(), secret, confirmation, getClientAddress());
		if (!outcome.ok) return fail(statusFor(outcome.reason), { form: 'revokeAll', error: outcome.reason });
		await signOutHere(cookies);
		locals.clearSiteCache = true;
		redirect(303, '/sign-in?notice=signed-out-everywhere');
	},

	deleteAccount: async ({ locals, url, cookies, request, getClientAddress }) => {
		const secret = secretOrSignIn(locals, url, cookies);
		const data = await request.formData();
		if (field(data, 'confirm', { max: 4 }) !== 'on') {
			return fail(400, { form: 'deleteAccount', error: 'confirm_delete' });
		}
		const confirmation = confirmationFrom(data, isProviderSession(cookies));
		if (typeof confirmation === 'string') return fail(400, { form: 'deleteAccount', error: confirmation });
		const outcome = await deleteAccount(createRequestApi(), secret, confirmation, getClientAddress());
		if (!outcome.ok) {
			return fail(statusFor(outcome.reason), { form: 'deleteAccount', error: outcome.reason });
		}
		await signOutHere(cookies);
		locals.clearSiteCache = true;
		redirect(303, '/sign-in?notice=account-deleted');
	}
};
