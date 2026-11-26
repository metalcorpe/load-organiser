import { redirect } from '@sveltejs/kit';
import { safeReturnPath } from '#lib/safe-return.ts';
import { signedAuthorizationQuery } from '#lib/server/neon/flow.ts';
import type { PageServerLoad } from './$types';

const NOTICES = new Set([
	'signed-out',
	'signed-out-everywhere',
	'signed-out-unconfirmed',
	'account-deleted',
	'passwordless'
]);

/**
 * Sign-in goes through the provider (Google or an email code; design 3.1). This page only
 * starts it, except when there is something to say first: a notice after signing out or
 * deleting, or a session the service could not confirm.
 */
export const load: PageServerLoad = ({ locals, url }) => {
	// The provider's signed authorization request: our page for Google or an email code.
	if (signedAuthorizationQuery(url, Math.floor(Date.now() / 1000))) redirect(303, `/sign-in/neon${url.search}`);
	const returnTo = safeReturnPath(url.searchParams.get('returnTo'));
	// Signed in already, or just now, without a destination: the Logbook.
	if (locals.viewer) redirect(303, returnTo ?? '/jumps');
	const start = returnTo ? `/auth/start?returnTo=${encodeURIComponent(returnTo)}` : '/auth/start';
	const notice = url.searchParams.get('notice');
	const known = notice && NOTICES.has(notice) ? notice : null;
	if (!known && !locals.sessionUnconfirmed) redirect(303, start);
	return { start, returnTo, notice: known, sessionUnconfirmed: locals.sessionUnconfirmed };
};
