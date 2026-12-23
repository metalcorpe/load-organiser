/**
 * The signed-in session through the provider (design section 3.2): one HttpOnly cookie
 * holding the sealed tokens. The request hook opens it once per request (and refreshes
 * the access token when less than five minutes are left); `readSessionSecret` then
 * hands the access token to the API calls of that request.
 */
import type { Cookies } from '@sveltejs/kit';
import { SESSION_ENCRYPTION_KEY, SESSION_ENCRYPTION_KEY_PREVIOUS } from '$app/env/private';
import { cookieSecure } from '../session.ts';
import type { NeonAuthConfig } from './config.ts';
import { refreshTokens, revokeToken } from './oidc.ts';
import { cookieExpiry, seal, unseal, type SessionTokens } from './sealed.ts';

/** Refresh when the access token has less than this many seconds left. */
export const REFRESH_MARGIN = 300;

const opened = new WeakMap<Cookies, SessionTokens | null>();
/** Requests whose access token expired and could not be refreshed (provider unavailable). */
const stale = new WeakSet<Cookies>();

export function sessionCookieName(): string {
	return cookieSecure() ? '__Host-lo_auth' : 'lo_auth';
}

function keys(): string[] {
	return [SESSION_ENCRYPTION_KEY, SESSION_ENCRYPTION_KEY_PREVIOUS].filter((k): k is string => Boolean(k));
}

export function sessionSealingConfigured(): boolean {
	return Boolean(SESSION_ENCRYPTION_KEY);
}

const now = () => Math.floor(Date.now() / 1000);

/** The access token opened for this request, if any (set by `openSession`). */
export function openedAccessToken(cookies: Cookies): string | undefined {
	return opened.get(cookies)?.access;
}

/** When the sign-in behind `access` happened, if it is this request's opened token. */
export function openedSignedInAt(cookies: Cookies, access: string): number | undefined {
	const tokens = opened.get(cookies);
	return tokens && tokens.access === access ? tokens.signedInAt : undefined;
}

export function hasProviderCookie(cookies: Cookies): boolean {
	return Boolean(cookies.get(sessionCookieName()));
}

export async function storeTokens(cookies: Cookies, tokens: SessionTokens): Promise<void> {
	const key = SESSION_ENCRYPTION_KEY;
	if (!key) throw new Error('SESSION_ENCRYPTION_KEY is not configured');
	const name = sessionCookieName();
	cookies.set(name, await seal(tokens, name, key), {
		path: '/',
		httpOnly: true,
		secure: cookieSecure(),
		sameSite: 'lax',
		expires: new Date(cookieExpiry(tokens) * 1000)
	});
	opened.set(cookies, tokens);
}

export function clearTokens(cookies: Cookies): void {
	cookies.delete(sessionCookieName(), { path: '/', httpOnly: true, secure: cookieSecure(), sameSite: 'lax' });
	opened.set(cookies, null);
}

/**
 * Opens this request's session cookie and refreshes the access token when it is close
 * to expiry. A request that loses a refresh race to another tab or isolate still holds
 * a valid access token (refresh starts five minutes early) and carries on with it,
 * leaving the cookie alone; only an expired token with a refused refresh signs out.
 */
export async function openSession(cookies: Cookies, config: NeonAuthConfig | undefined): Promise<void> {
	const raw = cookies.get(sessionCookieName());
	if (!raw) return;
	const tokens = await unseal(raw, sessionCookieName(), keys(), now());
	if (!tokens) {
		clearTokens(cookies);
		return;
	}
	opened.set(cookies, tokens);
	if (!config || !tokens.refresh || tokens.accessExpiresAt - now() > REFRESH_MARGIN) return;
	const refreshed = await refreshTokens(config, tokens.refresh);
	if (refreshed.ok) {
		await storeTokens(cookies, {
			access: refreshed.access,
			refresh: refreshed.refresh,
			accessExpiresAt: refreshed.accessExpiresAt,
			signedInAt: tokens.signedInAt,
			// In use: the idle lifetime starts again (the absolute one does not).
			lastActiveAt: now()
		});
		return;
	}
	if (tokens.accessExpiresAt > now()) return; // lost a race, or the provider is busy: still valid
	if (refreshed.reason === 'refused') clearTokens(cookies);
	// Expired, and the provider did not answer: keep the cookie for the next request, but do
	// not send the expired token (the API would refuse it and the session would be dropped).
	else stale.add(cookies);
}

/** This request's session could not be refreshed in time: neither valid nor refused. */
export function openedSessionStale(cookies: Cookies): boolean {
	return stale.has(cookies);
}

/** Sign-out on this device: revoke at the provider (best effort) and clear the cookie. */
export async function endSession(cookies: Cookies, config: NeonAuthConfig | undefined): Promise<boolean> {
	const tokens = opened.get(cookies);
	let confirmed = true;
	if (config && tokens) {
		const results = await Promise.all([
			tokens.refresh ? revokeToken(config, tokens.refresh, 'refresh_token') : Promise.resolve(true),
			revokeToken(config, tokens.access, 'access_token')
		]);
		confirmed = results.every(Boolean);
	}
	clearTokens(cookies);
	return confirmed;
}

/** When this request's session ends (seconds), from the sealed cookie. */
export function openedSessionEnds(cookies: Cookies): number | undefined {
	const tokens = opened.get(cookies);
	return tokens ? cookieExpiry(tokens) : undefined;
}

/** Whether this request carries a session signed in through the provider. */
export function isProviderSession(cookies: Cookies): boolean {
	return Boolean(opened.get(cookies));
}
