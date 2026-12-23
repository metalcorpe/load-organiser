import { redirect } from '@sveltejs/kit';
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
		// Revoke the provider's tokens there (neon/session.ts); unconfirmed if it did not answer.
		const confirmed = isProviderSession(cookies) ? await endSession(cookies, neonSettings()) : true;
		clearSession(cookies);
		locals.clearSiteCache = true;
		redirect(303, confirmed ? '/sign-in?notice=signed-out' : '/sign-in?notice=signed-out-unconfirmed');
	}
};
