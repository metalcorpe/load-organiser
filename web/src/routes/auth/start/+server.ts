/** Starts a sign-in through Neon: a pending state/nonce/PKCE cookie, then Neon's authorize endpoint. */
import { error } from '@sveltejs/kit';
import { redirectTo } from '#lib/server/neon/redirect.ts';
import { safeReturnPath } from '#lib/safe-return.ts';
import { storePending } from '#lib/server/neon/cookies.ts';
import { startAuthorization } from '#lib/server/neon/oidc.ts';
import { neonSettings } from '#lib/server/neon/settings.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, cookies }) => {
	const config = neonSettings();
	if (!config) error(404, 'Not found');
	const returnTo = safeReturnPath(url.searchParams.get('returnTo')) ?? null;
	const { pending, url: next } = await startAuthorization(config, returnTo, Math.floor(Date.now() / 1000));
	storePending(cookies, pending);
	redirectTo(config, next);
};
