/**
 * The provider returns here with an authorization code (design section 3.1): check
 * state, exchange the code (PKCE + client secret), validate the ID token, then let the
 * API link the identity to its account. Only then is the sealed session cookie set.
 * Any failure shows one plain page; no tokens are kept.
 */
import { error, redirect } from '@sveltejs/kit';
import { createRequestApi } from '#lib/server/api/client.ts';
import { linkProviderSession } from '#lib/server/identity.ts';
import { takePending } from '#lib/server/neon/cookies.ts';
import { finishAuthorization } from '#lib/server/neon/oidc.ts';
import { hasProviderCookie, sessionSealingConfigured, storeTokens } from '#lib/server/neon/session.ts';
import { neonSettings } from '#lib/server/neon/settings.ts';
import { clearSession, readSessionSecret } from '#lib/server/session.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, cookies, locals, getClientAddress, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const config = neonSettings();
	if (!config || !sessionSealingConfigured()) error(404, 'Not found');
	const now = Math.floor(Date.now() / 1000);
	const pending = takePending(cookies, now);
	if (!pending) return { reason: 'expired' as const };

	let signedIn;
	try {
		signedIn = await finishAuthorization(config, url, pending);
	} catch (cause) {
		console.warn('[neon] callback failed:', cause instanceof Error ? `${cause.name}: ${cause.message}` : typeof cause);
		return { reason: 'failed' as const };
	}

	const linked = await linkProviderSession(createRequestApi(), signedIn.accessToken, getClientAddress());
	if (!linked.ok) {
		if (linked.reason === 'registration_closed') return { reason: 'closed' as const };
		if (linked.reason === 'email_unverified') return { reason: 'unverified' as const };
		return { reason: 'unavailable' as const };
	}

	// A new sign-in replaces whatever this browser held, and its cached pages.
	if (readSessionSecret(cookies) || hasProviderCookie(cookies)) clearSession(cookies);
	await storeTokens(cookies, {
		access: signedIn.accessToken,
		refresh: signedIn.refreshToken,
		accessExpiresAt: signedIn.accessExpiresAt,
		signedInAt: now
	});
	locals.clearSiteCache = true;
	redirect(303, pending.returnTo ?? '/jumps');
};
