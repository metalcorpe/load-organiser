/** The two short-lived HttpOnly cookies of a sign-in through Neon. Neither holds a token of ours. */
import type { Cookies } from '@sveltejs/kit';
import { cookieSecure } from '../session.ts';
import { PENDING_MAX_AGE, decodePending, encodePending, type PendingSignIn } from './flow.ts';

const PENDING = 'lo_neon_pending';
const CHALLENGE = 'lo_neon_challenge';
const CODE_EMAIL = 'lo_neon_code_email';

function options(path: string) {
	return { path, httpOnly: true, secure: cookieSecure(), sameSite: 'lax' as const, maxAge: PENDING_MAX_AGE };
}

/** state, nonce and PKCE verifier between /auth/start and /auth/callback. */
export function storePending(cookies: Cookies, pending: PendingSignIn): void {
	cookies.set(PENDING, encodePending(pending), options('/auth'));
}

export function takePending(cookies: Cookies, nowSeconds: number): PendingSignIn | undefined {
	const pending = decodePending(cookies.get(PENDING), nowSeconds);
	cookies.delete(PENDING, options('/auth'));
	return pending;
}

/** Neon's challenge cookies while the browser is away at Google. */
export function storeChallenge(cookies: Cookies, values: string[]): void {
	cookies.set(CHALLENGE, btoa(JSON.stringify(values)), options('/sign-in/neon'));
}

export function takeChallenge(cookies: Cookies): string[] {
	const raw = cookies.get(CHALLENGE);
	cookies.delete(CHALLENGE, options('/sign-in/neon'));
	if (!raw || raw.length > 4096) return [];
	try {
		const values: unknown = JSON.parse(atob(raw));
		return Array.isArray(values)
			? values.filter((v): v is string => typeof v === 'string' && /^__Secure-neon-auth\.[A-Za-z0-9_.-]+=/.test(v))
			: [];
	} catch {
		return [];
	}
}

/** The address a code was sent to, so the code step survives a reload without the address in the URL. */
export function storeCodeEmail(cookies: Cookies, email: string): void {
	cookies.set(CODE_EMAIL, encodeURIComponent(email), options('/sign-in/neon'));
}

export function readCodeEmail(cookies: Cookies): string | undefined {
	const raw = cookies.get(CODE_EMAIL);
	if (!raw || raw.length > 1024) return undefined;
	try {
		const email = decodeURIComponent(raw);
		return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? email : undefined;
	} catch {
		return undefined;
	}
}

export function clearCodeEmail(cookies: Cookies): void {
	cookies.delete(CODE_EMAIL, options('/sign-in/neon'));
}
