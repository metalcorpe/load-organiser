/**
 * The Neon-specific half (design section 11, "sign-in page calls"): the calls our own
 * /sign-in/neon page makes to Neon's Better Auth endpoints, all from this server so the
 * browser never needs a third-party cookie for Neon's domain (design gate G1).
 *
 * Neon answers with cookies for its own domain (a challenge while Google runs, a session
 * after sign-in). We forward them as a Cookie header on the next call and never hand
 * them to the browser.
 */
import type { NeonAuthConfig } from './config.ts';

export type NeonOutcome =
	| { ok: true; next: string | undefined; cookies: string[] }
	| { ok: false; status: number; code: string | undefined };

/** `name=value` pairs of Neon's own cookies from a response. */
export function neonCookies(headers: Headers): string[] {
	return headers
		.getSetCookie()
		.map((line) => line.split(';', 1)[0].trim())
		.filter((pair) => /^__Secure-neon-auth\.[A-Za-z0-9_.-]+=/.test(pair));
}

async function call(
	config: NeonAuthConfig,
	path: string,
	init: { method: 'GET' | 'POST'; body?: unknown; cookies?: string[] }
): Promise<NeonOutcome> {
	const headers = new Headers({ origin: config.appOrigin, accept: 'application/json' });
	if (init.body !== undefined) headers.set('content-type', 'application/json');
	if (init.cookies?.length) headers.set('cookie', init.cookies.join('; '));
	let response: Response;
	try {
		response = await fetch(`${config.issuer}${path}`, {
			method: init.method,
			headers,
			body: init.body === undefined ? undefined : JSON.stringify(init.body),
			redirect: 'manual',
			signal: AbortSignal.timeout(5000)
		});
	} catch {
		return { ok: false, status: 503, code: 'unavailable' };
	}
	const cookies = neonCookies(response.headers);
	const location = response.headers.get('location') ?? undefined;
	let body: Record<string, unknown> = {};
	try {
		const text = await response.text();
		body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
	} catch {
		body = {};
	}
	if (response.status >= 400) {
		return { ok: false, status: response.status, code: typeof body.code === 'string' ? body.code : undefined };
	}
	const next = typeof body.url === 'string' ? body.url : location;
	return { ok: true, next, cookies };
}

/** Emails a sign-in code (Neon creates, sends and later checks it). */
export function sendCode(config: NeonAuthConfig, email: string): Promise<NeonOutcome> {
	return call(config, '/email-otp/send-verification-otp', {
		method: 'POST',
		body: { email, type: 'sign-in' }
	});
}

/** Signs in with the code and continues the pending authorization (`oauth_query`). */
export function signInWithCode(
	config: NeonAuthConfig,
	email: string,
	otp: string,
	oauthQuery: string
): Promise<NeonOutcome> {
	return call(config, '/sign-in/email-otp', {
		method: 'POST',
		body: { email, otp, oauth_query: oauthQuery }
	});
}

/** Starts Google at Neon; `next` is Neon's page that sends the browser on to Google. */
export function startGoogle(config: NeonAuthConfig, returnUrl: string): Promise<NeonOutcome> {
	return call(config, '/sign-in/social', {
		method: 'POST',
		body: { provider: 'google', callbackURL: returnUrl }
	});
}

/** Back from Google: trade Neon's one-time verifier (plus the challenge cookie) for a session. */
export function finishSocial(config: NeonAuthConfig, verifier: string, challenge: string[]): Promise<NeonOutcome> {
	return call(config, `/get-session?neon_auth_session_verifier=${encodeURIComponent(verifier)}`, {
		method: 'GET',
		cookies: challenge
	});
}

/** With a Neon session, continue the pending authorization; `next` is our callback with a code. */
export function continueAuthorization(
	config: NeonAuthConfig,
	oauthQuery: string,
	session: string[]
): Promise<NeonOutcome> {
	return call(config, '/oauth2/continue', {
		method: 'POST',
		body: { selected: true, oauth_query: oauthQuery },
		cookies: session
	});
}
