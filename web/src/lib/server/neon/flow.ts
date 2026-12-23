/**
 * Pure parts of the sign-in flow through Neon (design section 3.1): recognising Neon's
 * signed authorization query on our /sign-in page, the short-lived pending-sign-in
 * cookie, and where we may send the browser next.
 */

/** Seconds a started sign-in may take (Neon's signed query also expires after 10 minutes). */
export const PENDING_MAX_AGE = 600;

/**
 * Neon sends the browser to our /sign-in with the original authorization request,
 * signed (`sig`) and expiring (`exp`, seconds). Returns the raw query string to pass
 * back as `oauth_query`, or `undefined` when this is not such a request or it expired.
 */
export function signedAuthorizationQuery(url: URL, nowSeconds: number): string | undefined {
	const params = url.searchParams;
	const sig = params.get('sig');
	const exp = Number(params.get('exp'));
	if (!sig || !params.get('client_id') || !params.has('ba_param')) return undefined;
	if (!Number.isFinite(exp) || exp <= nowSeconds) return undefined;
	// Our own parameters (notice, step, verifier) are not part of Neon's signed set.
	const signed = new URLSearchParams();
	const names = new Set(params.getAll('ba_param').concat('ba_param', 'sig'));
	for (const [key, value] of params) if (names.has(key)) signed.append(key, value);
	return signed.toString();
}

export interface PendingSignIn {
	state: string;
	nonce: string;
	verifier: string;
	returnTo: string | null;
	/** Seconds since the epoch. */
	startedAt: number;
}

const TOKEN = /^[A-Za-z0-9_-]{16,128}$/;

export function encodePending(pending: PendingSignIn): string {
	return btoa(JSON.stringify(pending)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The pending sign-in, or `undefined` if the cookie is missing, malformed or too old. */
export function decodePending(raw: string | undefined, nowSeconds: number): PendingSignIn | undefined {
	if (!raw || raw.length > 2048) return undefined;
	let value: unknown;
	try {
		value = JSON.parse(atob(raw.replace(/-/g, '+').replace(/_/g, '/')));
	} catch {
		return undefined;
	}
	if (!value || typeof value !== 'object') return undefined;
	const { state, nonce, verifier, returnTo, startedAt } = value as Record<string, unknown>;
	if (typeof state !== 'string' || !TOKEN.test(state)) return undefined;
	if (typeof nonce !== 'string' || !TOKEN.test(nonce)) return undefined;
	if (typeof verifier !== 'string' || !/^[A-Za-z0-9_-]{43,128}$/.test(verifier)) return undefined;
	// Only an in-app path (checked again with safeReturnPath before any redirect).
	if (returnTo !== null && (typeof returnTo !== 'string' || !/^\/(?![/\\])/.test(returnTo))) return undefined;
	if (typeof startedAt !== 'number' || nowSeconds - startedAt > PENDING_MAX_AGE || startedAt > nowSeconds + 60) {
		return undefined;
	}
	return { state, nonce, verifier, returnTo, startedAt };
}

/**
 * Where Neon may send the browser after a sign-in step: only our own callback, or
 * Neon itself (Google's start page, the next step of its flow). Anything else is
 * refused, so a tampered answer cannot turn our server into an open redirect.
 */
export function allowedNext(
	raw: string,
	allowed: { callback: string; issuer: string }
): string | undefined {
	let url: URL;
	try {
		url = new URL(raw, allowed.issuer);
	} catch {
		return undefined;
	}
	const callback = new URL(allowed.callback);
	if (url.origin === callback.origin && url.pathname === callback.pathname) return url.href;
	if (url.origin === new URL(allowed.issuer).origin && url.protocol === 'https:') return url.href;
	return undefined;
}

/**
 * When the person actually authenticated: the ID token's `auth_time` (seconds). The session's
 * sign-in time, which sign-out everywhere compares against, so a provider session left from
 * before that cutoff cannot complete a new sign-in that looks fresh (design 3.4, step B).
 */
export function authenticatedAt(claims: Record<string, unknown>, nowSeconds: number): number {
	const value = claims.auth_time;
	if (typeof value !== 'number' || !Number.isFinite(value) || value > nowSeconds + 60) {
		throw new Error('the ID token has no usable auth_time');
	}
	return Math.floor(value);
}
