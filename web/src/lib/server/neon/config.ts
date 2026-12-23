/**
 * Settings for sign-in through Neon's Managed Better Auth (docs/superpowers/specs/
 * 2026-11-25-auth-provider-design.md). All four are private and optional: while any is
 * unset, Neon sign-in is off and the pages say so instead of failing half-way.
 */
import { isLoopbackOrigin } from '../api/origin.ts';

/**
 * The issuer, e.g. https://ep-….neonauth.….aws.neon.tech/neondb/auth (no trailing slash).
 * https, or http on a loopback address only: the local test identity provider (design 11).
 */
export function parseNeonIssuer(raw: string | undefined): string | undefined {
	if (raw === undefined || raw.trim() === '') return undefined;
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		throw new Error('NEON_AUTH_ISSUER must be an absolute https URL');
	}
	if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopbackOrigin(url.origin))) {
		throw new Error('NEON_AUTH_ISSUER must use https unless it is a loopback address');
	}
	if (url.search || url.hash || url.username || url.password) {
		throw new Error('NEON_AUTH_ISSUER must be a plain URL without query, fragment or credentials');
	}
	return url.href.replace(/\/+$/, '');
}

export function parseNeonClientId(raw: string | undefined): string | undefined {
	if (raw === undefined || raw.trim() === '') return undefined;
	if (!/^[A-Za-z0-9_-]{8,128}$/.test(raw)) throw new Error('NEON_AUTH_CLIENT_ID has an unexpected format');
	return raw;
}

export function parseNeonClientSecret(raw: string | undefined): string | undefined {
	if (raw === undefined || raw === '') return undefined;
	if (raw.length < 16) throw new Error('NEON_AUTH_CLIENT_SECRET is too short');
	return raw;
}

/** The API the access token is for (the OAuth `resource`): an origin, http only on loopback. */
export function parseNeonResource(raw: string | undefined): string | undefined {
	if (raw === undefined || raw.trim() === '') return undefined;
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		throw new Error('NEON_AUTH_RESOURCE must be an absolute URL');
	}
	if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopbackOrigin(url.origin))) {
		throw new Error('NEON_AUTH_RESOURCE must use https unless it is a loopback address');
	}
	return url.origin;
}

export interface NeonAuthConfig {
	issuer: string;
	clientId: string;
	clientSecret: string;
	resource: string;
	/** This app's origin; Neon only accepts calls and redirects from trusted domains. */
	appOrigin: string;
}

/** All settings, or `undefined` while any is missing (Neon sign-in is then off). */
export function neonAuthConfig(values: {
	issuer?: string;
	clientId?: string;
	clientSecret?: string;
	resource?: string;
	appOrigin?: string;
}): NeonAuthConfig | undefined {
	const { issuer, clientId, clientSecret, resource, appOrigin } = values;
	if (!issuer || !clientId || !clientSecret || !resource || !appOrigin) return undefined;
	return { issuer, clientId, clientSecret, resource, appOrigin };
}
