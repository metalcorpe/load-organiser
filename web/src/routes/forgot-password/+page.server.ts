import { redirect } from '@sveltejs/kit';
import { safeReturnPath } from '#lib/safe-return.ts';
import type { PageServerLoad } from './$types';

/**
 * Passwords are gone: sign-in through the provider creates the account (design 4). A 303,
 * not a permanent redirect, so browsers do not remember it; the notice explains the change
 * to someone arriving from an old email.
 */
export const load: PageServerLoad = ({ url }) => {
	const returnTo = safeReturnPath(url.searchParams.get('returnTo'));
	const back = returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : '';
	redirect(303, `/sign-in?notice=passwordless${back}`);
};
