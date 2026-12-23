/**
 * Our own login page for Neon (design section 3.1). Neon sends the browser here with
 * the signed authorization request; every call to Neon runs on this server, so the
 * browser never needs a cookie for Neon's domain. The request travels between steps
 * in a hidden field (`q`), re-checked each time, because form actions replace the URL's
 * query.
 */
import { error, fail, redirect } from '@sveltejs/kit';
import { field } from '#lib/server/forms.ts';
import { redirectTo } from '#lib/server/neon/redirect.ts';
import { clearCodeEmail, readCodeEmail, storeCodeEmail, takeChallenge } from '#lib/server/neon/cookies.ts';
import { allowedNext, signedAuthorizationQuery } from '#lib/server/neon/flow.ts';
import { callbackUrl } from '#lib/server/neon/oidc.ts';
import { neonDebug, neonSettings } from '#lib/server/neon/settings.ts';
import {
	continueAuthorization,
	finishSocial,
	sendCode,
	signInWithCode,
	type NeonOutcome
} from '#lib/server/neon/signin.ts';
import type { NeonAuthConfig } from '#lib/server/neon/config.ts';
import type { Actions, PageServerLoad } from './$types';

const now = () => Math.floor(Date.now() / 1000);

function settings(): NeonAuthConfig {
	const config = neonSettings();
	if (!config) error(404, 'Not found');
	return config;
}

function checkedQuery(raw: string | null): string | undefined {
	if (!raw || raw.length > 4096) return undefined;
	return signedAuthorizationQuery(new URL(`http://query.invalid/?${raw}`), now());
}

/** Follows Neon's answer: to our callback, or Neon's next page; otherwise continue with the session. */
async function proceed(config: NeonAuthConfig, outcome: NeonOutcome, query: string): Promise<string | undefined> {
	if (!outcome.ok) return undefined;
	const allowed = { callback: callbackUrl(config), issuer: config.issuer };
	const direct = outcome.next ? allowedNext(outcome.next, allowed) : undefined;
	if (direct && direct.startsWith(allowed.callback)) return direct;
	if (outcome.cookies.length === 0) return direct;
	const continued = await continueAuthorization(config, query, outcome.cookies);
	if (!continued.ok || !continued.next) {
		neonDebug(config, 'continue', continued);
		return undefined;
	}
	return allowedNext(continued.next, allowed);
}

export const load: PageServerLoad = async ({ url, cookies }) => {
	const config = settings();
	const query = signedAuthorizationQuery(url, now());
	const verifier = url.searchParams.get('neon_auth_session_verifier');
	if (query && verifier) {
		// Back from Google through Neon: trade the verifier for a session, then continue.
		const session = await finishSocial(config, verifier, takeChallenge(cookies));
		neonDebug(config, 'social return', session);
		const next = await proceed(config, session, query);
		if (next) redirectTo(config, next);
		return { query, expired: false, googleFailed: true, codeEmail: null, resent: false };
	}
	// The code step (after "Email me a code" redirected here): the address is in a cookie.
	const codeEmail = url.searchParams.get('step') === 'code' ? readCodeEmail(cookies) : undefined;
	return {
		query: query ?? null,
		expired: !query,
		googleFailed: false,
		codeEmail: codeEmail ?? null,
		resent: url.searchParams.get('resent') === '1'
	};
};

export const actions: Actions = {
	sendCode: async ({ request, cookies }) => {
		const config = settings();
		const data = await request.formData();
		const query = checkedQuery(field(data, 'q'));
		if (!query) return fail(400, { error: 'expired' as const });
		const email = field(data, 'email', { max: 254, trim: true });
		if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
			return fail(400, { error: 'email' as const, email });
		}
		const resend = field(data, 'resend', { max: 4 }) === '1';
		const outcome = await sendCode(config, email);
		neonDebug(config, 'send code', outcome);
		// The same answer whether or not the address has an account (design section 6). A rate
		// limit is said plainly: the provider applies it before any lookup, so it reveals nothing
		// about the address, and pretending a code was sent leaves the person waiting for nothing.
		if (!outcome.ok && outcome.status >= 500) return fail(503, { error: 'unavailable' as const, email });
		if (!outcome.ok && (outcome.status === 429 || outcome.code === 'TOO_MANY_ATTEMPTS')) {
			return fail(429, { error: 'limited' as const, email, sent: resend });
		}
		// Back to this page with Neon's request in the URL, so a reload stays on the code step.
		storeCodeEmail(cookies, email);
		redirect(303, `/sign-in/neon?${query}&step=code${resend ? '&resent=1' : ''}`);
	},

	verifyCode: async ({ request, cookies }) => {
		const config = settings();
		const data = await request.formData();
		const query = checkedQuery(field(data, 'q'));
		if (!query) return fail(400, { error: 'expired' as const });
		const email = field(data, 'email', { max: 254, trim: true }) ?? '';
		const code = (field(data, 'code', { max: 12, trim: true }) ?? '').replace(/\s+/g, '');
		if (!/^[0-9]{4,10}$/.test(code)) return fail(400, { error: 'code' as const, email, sent: true as const });
		const outcome = await signInWithCode(config, email, code, query);
		neonDebug(config, 'code sign-in', outcome);
		if (!outcome.ok) {
			const reason =
				outcome.status >= 500
					? ('unavailable' as const)
					: outcome.status === 429 || outcome.code === 'TOO_MANY_ATTEMPTS'
						? ('attempts' as const)
						: outcome.code === 'OTP_EXPIRED'
							? ('code_expired' as const)
							: ('code' as const);
			return fail(outcome.status >= 500 ? 503 : 400, { error: reason, email, sent: true as const });
		}
		const next = await proceed(config, outcome, query);
		if (!next) return fail(502, { error: 'unavailable' as const, email, sent: true as const });
		clearCodeEmail(cookies);
		redirectTo(config, next);
	}
};
