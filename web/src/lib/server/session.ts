/** Reads and writes the session cookie. The raw secret never leaves server code. */
import type { Cookies } from '@sveltejs/kit';
import { APP_ORIGIN, SESSION_COOKIE_MODE } from '$app/env/private';
import { sessionCookieConfig } from './session-config.ts';
import { clearTokens, openedAccessToken } from './neon/session.ts';

function config() {
	return sessionCookieConfig(SESSION_COOKIE_MODE, APP_ORIGIN);
}

/** Whether cookies must be Secure here (false only in the loopback dev mode). */
export function cookieSecure(): boolean {
	return config().secure;
}

/**
 * The credential for this request's API calls: the provider's access token opened from the
 * sealed cookie (neon/session.ts). The old password-session cookie is no longer read; signing
 * out or in clears it.
 */
export function readSessionSecret(cookies: Cookies): string | undefined {
	return openedAccessToken(cookies);
}

export function clearSession(cookies: Cookies): void {
	const { name, secure } = config();
	cookies.delete(name, { path: '/', httpOnly: true, secure, sameSite: 'lax' });
	clearTokens(cookies);
}
