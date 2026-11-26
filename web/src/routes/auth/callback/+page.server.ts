/**
 * Neon returns here with an authorization code. Preview stage: check state, exchange
 * the code (PKCE + client secret), validate the ID token and introspect the access
 * token, then show the result. It does not create an app session yet; the tokens are
 * discarded at the end of this request.
 */
import { error } from '@sveltejs/kit';
import { takePending } from '#lib/server/neon/cookies.ts';
import { finishAuthorization, introspect } from '#lib/server/neon/oidc.ts';
import { neonSettings } from '#lib/server/neon/settings.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, cookies, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const config = neonSettings();
	if (!config) error(404, 'Not found');
	const pending = takePending(cookies, Math.floor(Date.now() / 1000));
	if (!pending) return { ok: false as const, reason: 'expired' as const };
	try {
		const signedIn = await finishAuthorization(config, url, pending);
		const check = await introspect(config, signedIn.accessToken);
		return {
			ok: true as const,
			email: signedIn.email ?? null,
			emailVerified: signedIn.emailVerified ?? null,
			name: signedIn.name ?? null,
			subject: signedIn.subject,
			scope: signedIn.scope ?? null,
			hasRefreshToken: Boolean(signedIn.refreshToken),
			accessExpiresIn: signedIn.accessExpiresAt - Math.floor(Date.now() / 1000),
			introspection: {
				active: check.active,
				sameSubject: check.subject === signedIn.subject,
				clientId: check.clientId === config.clientId,
				audience: check.audience ?? null
			}
		};
	} catch (cause) {
		console.warn('[neon] callback failed:', cause instanceof Error ? `${cause.name}: ${cause.message}` : typeof cause);
		return { ok: false as const, reason: 'failed' as const };
	}
};
