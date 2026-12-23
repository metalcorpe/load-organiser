/** The Neon sign-in settings of this deployment, or `undefined` while sign-in through Neon is off. */
import {
	APP_ORIGIN,
	NEON_AUTH_CLIENT_ID,
	NEON_AUTH_CLIENT_SECRET,
	NEON_AUTH_ISSUER,
	NEON_AUTH_RESOURCE
} from '$app/env/private';
import { neonAuthConfig, type NeonAuthConfig } from './config.ts';
import { isLoopbackOrigin } from '../api/origin.ts';
import type { NeonOutcome } from './signin.ts';

export function neonSettings(): NeonAuthConfig | undefined {
	return neonAuthConfig({
		issuer: NEON_AUTH_ISSUER,
		clientId: NEON_AUTH_CLIENT_ID,
		clientSecret: NEON_AUTH_CLIENT_SECRET,
		resource: NEON_AUTH_RESOURCE,
		appOrigin: APP_ORIGIN
	});
}

/**
 * Diagnostics for a local preview only (loopback origin): what Neon answered, never a
 * cookie, code or token.
 */
export function neonDebug(config: NeonAuthConfig, step: string, outcome: NeonOutcome): void {
	if (!isLoopbackOrigin(config.appOrigin)) return;
	console.info(
		`[neon] ${step}`,
		JSON.stringify(
			outcome.ok
				? { ok: true, next: outcome.next ? new URL(outcome.next, config.issuer).pathname : null, cookies: outcome.cookies.map((c) => c.split('=', 1)[0]) }
				: outcome
		)
	);
}
