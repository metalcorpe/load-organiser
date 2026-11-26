import { redirect } from '@sveltejs/kit';
import { safeReturnPath } from '#lib/safe-return.ts';
import type { PageServerLoad } from './$types';

/** Passwords are gone: sign-in through the provider creates the account (design 4). */
export const load: PageServerLoad = ({ url }) => {
	const returnTo = safeReturnPath(url.searchParams.get('returnTo'));
	redirect(308, returnTo ? `/sign-in?returnTo=${encodeURIComponent(returnTo)}` : '/sign-in');
};
