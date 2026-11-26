import { fail, redirect } from '@sveltejs/kit';
import { safeReturnPath } from '#lib/safe-return.ts';
import { statusFor } from '#lib/auth-messages.ts';
import { firstInvalid, signInErrors } from '#lib/account-form.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { field } from '#lib/server/forms.ts';
import { signIn, signOut } from '#lib/server/identity.ts';
import { clearSession, readSessionSecret, storeSession } from '#lib/server/session.ts';
import { signedAuthorizationQuery } from '#lib/server/neon/flow.ts';
import { endSession, isProviderSession, sessionSealingConfigured } from '#lib/server/neon/session.ts';
import { neonSettings } from '#lib/server/neon/settings.ts';
import type { Actions, PageServerLoad } from './$types';

const NOTICES = new Set([
	'reset',
	'signed-out',
	'signed-out-everywhere',
	'signed-out-unconfirmed',
	'verified',
	'account-deleted'
]);

export const load: PageServerLoad = ({ locals, url }) => {
	// Neon's signed authorization request (sign-in through Neon, preview): its own page.
	if (signedAuthorizationQuery(url, Math.floor(Date.now() / 1000))) redirect(303, `/sign-in/neon${url.search}`);
	const returnTo = safeReturnPath(url.searchParams.get('returnTo'));
	// Signed in already, or just now, without a destination: the Logbook.
	if (locals.viewer) redirect(303, returnTo ?? '/jumps');
	const notice = url.searchParams.get('notice');
	return {
		returnTo,
		// Sign-in through Neon (Google or an email code), while both ways exist.
		providerSignIn: Boolean(neonSettings() && sessionSealingConfigured()),
		notice: notice && NOTICES.has(notice) ? notice : null,
		sessionUnconfirmed: locals.sessionUnconfirmed
	};
};

export const actions: Actions = {
	default: async ({ request, cookies, url, getClientAddress, locals }) => {
		const data = await request.formData();
		const email = field(data, 'email', { max: 254, trim: true });
		const password = field(data, 'password');
		const fields = signInErrors({ email, password });
		const first = firstInvalid(fields);
		// `error` is the first problem's code, so FormGuard focuses that field.
		if (first) return fail(400, { email, error: fields[first], fields });

		const api = createRequestApi();
		const outcome = await signIn(api, { email, password }, getClientAddress());
		if (!outcome.ok) {
			// The same answer for a wrong password and an unknown account (the API's single code).
			return fail(statusFor(outcome.reason), {
				email,
				error: outcome.reason,
				fields: {},
				retryAfter: outcome.retryAfter ?? null
			});
		}

		// A new sign-in replaces any session this browser still holds.
		// Including a session signed in through the provider: ended there, so the new
		// password session is the only one this browser holds.
		if (isProviderSession(cookies)) {
			await endSession(cookies, neonSettings());
		} else {
			const previous = readSessionSecret(cookies);
			if (previous) await signOut(api, previous);
		}
		clearSession(cookies);
		storeSession(cookies, outcome.value.secret, new Date(outcome.value.viewer.sessionExpiresAt));
		// Drop any cached pages (including back/forward cache) from a previous account.
		locals.clearSiteCache = true;
		redirect(303, safeReturnPath(url.searchParams.get('returnTo')) ?? '/jumps');
	}
};
