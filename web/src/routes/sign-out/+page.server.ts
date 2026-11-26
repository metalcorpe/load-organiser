import { redirect } from '@sveltejs/kit';
import { createRequestApi } from '#lib/server/api/client.ts';
import { signOut } from '#lib/server/identity.ts';
import { clearSession, readSessionSecret } from '#lib/server/session.ts';
import { endSession, isProviderSession } from '#lib/server/neon/session.ts';
import { neonSettings } from '#lib/server/neon/settings.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, cookies }) => {
	// A cookie the API could not confirm (outage) is kept, so it must stay clearable.
	if (!locals.viewer && !readSessionSecret(cookies)) redirect(303, '/sign-in');
	return {};
};

export const actions: Actions = {
	// POST only: GET never changes session state.
	default: async ({ cookies, locals }) => {
		let confirmed = true;
		if (isProviderSession(cookies)) {
			// Signed in through the provider: revoke its tokens there (neon/session.ts).
			confirmed = await endSession(cookies, neonSettings());
		} else {
			const secret = readSessionSecret(cookies);
			if (secret) confirmed = (await signOut(createRequestApi(), secret)).ok;
		}
		clearSession(cookies);
		locals.clearSiteCache = true;
		redirect(303, confirmed ? '/sign-in?notice=signed-out' : '/sign-in?notice=signed-out-unconfirmed');
	}
};
