/**
 * "Continue with Google": a link, not a form, because the CSP allows forms to send the
 * browser only to this origin (form-action 'self'). Starts Google at Neon from this
 * server, keeps Neon's challenge cookie for the return, and sends the browser to Neon.
 */
import { error, redirect } from '@sveltejs/kit';
import { redirectTo } from '#lib/server/neon/redirect.ts';
import { storeChallenge } from '#lib/server/neon/cookies.ts';
import { allowedNext, signedAuthorizationQuery } from '#lib/server/neon/flow.ts';
import { callbackUrl } from '#lib/server/neon/oidc.ts';
import { neonDebug, neonSettings } from '#lib/server/neon/settings.ts';
import { startGoogle } from '#lib/server/neon/signin.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, cookies }) => {
	const config = neonSettings();
	if (!config) error(404, 'Not found');
	const raw = url.searchParams.get('q') ?? '';
	const query = raw.length <= 4096 ? signedAuthorizationQuery(new URL(`http://query.invalid/?${raw}`), Math.floor(Date.now() / 1000)) : undefined;
	if (!query) redirect(303, '/auth/start');
	const back = new URL('/sign-in/neon', config.appOrigin);
	back.search = query;
	const outcome = await startGoogle(config, back.href);
	neonDebug(config, 'google start', outcome);
	const next = outcome.ok && outcome.next ? allowedNext(outcome.next, { callback: callbackUrl(config), issuer: config.issuer }) : undefined;
	if (!outcome.ok || !next) error(503, 'Google sign-in is unavailable right now. Try the email code instead.');
	storeChallenge(cookies, outcome.cookies);
	redirectTo(config, next);
};
