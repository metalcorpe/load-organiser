/**
 * The provider returns here with an authorization code (design section 3.1): check
 * state, exchange the code (PKCE + client secret), validate the ID token, then let the
 * API link the identity to its account. Only then is the sealed session cookie set.
 * Any failure shows one plain page; no tokens are kept.
 */
import { error, redirect } from '@sveltejs/kit';
import { createRequestApi } from '#lib/server/api/client.ts';
import { linkProviderSession } from '#lib/server/identity.ts';
import { safeReturnPath } from '#lib/safe-return.ts';
import { takePending } from '#lib/server/neon/cookies.ts';
import { finishAuthorization } from '#lib/server/neon/oidc.ts';
import {
	endSession,
	isProviderSession,
	sessionSealingConfigured,
	storeTokens
} from '#lib/server/neon/session.ts';
import { neonSettings } from '#lib/server/neon/settings.ts';
import { clearSession } from '#lib/server/session.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, cookies, locals, getClientAddress, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const config = neonSettings();
	if (!config || !sessionSealingConfigured()) error(404, 'Not found');
	const now = Math.floor(Date.now() / 1000);
	const pending = takePending(cookies, now);
	if (!pending) return { reason: 'expired' as const, start: '/auth/start' };
	// Starting again keeps where the person was going.
	const start = pending.returnTo ? `/auth/start?returnTo=${encodeURIComponent(pending.returnTo)}` : '/auth/start';

	let signedIn;
	try {
		signedIn = await finishAuthorization(config, url, pending);
	} catch (cause) {
		console.warn('[neon] callback failed:', cause instanceof Error ? `${cause.name}: ${cause.message}` : typeof cause);
		return { reason: 'failed' as const, start };
	}

	const linked = await linkProviderSession(
		createRequestApi(),
		signedIn.accessToken,
		signedIn.authTime,
		getClientAddress()
	);
	if (!linked.ok) {
		if (linked.reason === 'registration_closed') return { reason: 'closed' as const, start };
		if (linked.reason === 'email_unverified') return { reason: 'unverified' as const, start };
		if (linked.reason === 'identity_deleted') return { reason: 'deleted' as const, start };
		return { reason: 'unavailable' as const, start };
	}

	// A new sign-in ends whatever this browser held, where it was issued, and its cached pages.
	if (isProviderSession(cookies)) await endSession(cookies, config);
	// Also drops the old password-session cookie, if this browser still has one.
	clearSession(cookies);
	await storeTokens(cookies, {
		access: signedIn.accessToken,
		refresh: signedIn.refreshToken,
		accessExpiresAt: signedIn.accessExpiresAt,
		signedInAt: signedIn.authTime,
		lastActiveAt: now
	});
	locals.clearSiteCache = true;
	redirect(303, safeReturnPath(pending.returnTo) ?? '/jumps');
};
