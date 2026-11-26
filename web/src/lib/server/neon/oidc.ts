/**
 * The standards-only half (design section 3): this web server is a confidential OpenID
 * Connect client of the issuer. Discovery, authorization code with PKCE, state and
 * nonce, the token exchange, ID token claim checks and RFC 7662 introspection.
 * Nothing here is specific to Neon.
 */
import * as oauth from 'oauth4webapi';
import type { NeonAuthConfig } from './config.ts';
import { authenticatedAt, PENDING_MAX_AGE, type PendingSignIn } from './flow.ts';

export const CALLBACK_PATH = '/auth/callback';
export const SCOPES = 'openid email profile offline_access';

let cached: { issuer: string; server: oauth.AuthorizationServer; at: number } | undefined;

/** The issuer's metadata, cached per isolate for an hour. */
export async function authorizationServer(config: NeonAuthConfig): Promise<oauth.AuthorizationServer> {
	if (cached && cached.issuer === config.issuer && Date.now() - cached.at < 3_600_000) return cached.server;
	const issuer = new URL(config.issuer);
	const response = await oauth.discoveryRequest(issuer, {
		algorithm: 'oidc',
		signal: AbortSignal.timeout(5000),
		...transport(config.issuer)
	});
	const server = await oauth.processDiscoveryResponse(issuer, response);
	cached = { issuer: config.issuer, server, at: Date.now() };
	return server;
}

/**
 * oauth4webapi refuses plain http; only the local test identity provider (a loopback
 * issuer, checked by parseNeonIssuer) is allowed it.
 */
function transport(issuer: string): { [oauth.allowInsecureRequests]?: boolean } {
	return issuer.startsWith('http:') ? { [oauth.allowInsecureRequests]: true } : {};
}

function client(config: NeonAuthConfig): oauth.Client {
	return { client_id: config.clientId };
}

function clientAuth(config: NeonAuthConfig): oauth.ClientAuth {
	return oauth.ClientSecretBasic(config.clientSecret);
}

export function callbackUrl(config: NeonAuthConfig): string {
	return new URL(CALLBACK_PATH, config.appOrigin).href;
}

/** A new pending sign-in and the authorization URL to send the browser to. */
export async function startAuthorization(
	config: NeonAuthConfig,
	returnTo: string | null,
	nowSeconds: number
): Promise<{ pending: PendingSignIn; url: string }> {
	const server = await authorizationServer(config);
	if (!server.authorization_endpoint) throw new Error('issuer has no authorization endpoint');
	const pending: PendingSignIn = {
		state: oauth.generateRandomState(),
		nonce: oauth.generateRandomNonce(),
		verifier: oauth.generateRandomCodeVerifier(),
		returnTo,
		startedAt: nowSeconds
	};
	const url = new URL(server.authorization_endpoint);
	url.searchParams.set('response_type', 'code');
	url.searchParams.set('client_id', config.clientId);
	url.searchParams.set('redirect_uri', callbackUrl(config));
	url.searchParams.set('scope', SCOPES);
	url.searchParams.set('state', pending.state);
	url.searchParams.set('nonce', pending.nonce);
	url.searchParams.set('code_challenge', await oauth.calculatePKCECodeChallenge(pending.verifier));
	url.searchParams.set('code_challenge_method', 'S256');
	url.searchParams.set('resource', config.resource);
	return { pending, url: url.href };
}

export interface SignedIn {
	subject: string;
	email: string | undefined;
	emailVerified: boolean | undefined;
	name: string | undefined;
	accessToken: string;
	refreshToken: string | undefined;
	/** Seconds since the epoch. */
	accessExpiresAt: number;
	scope: string | undefined;
	/** When the person authenticated (ID token `auth_time`, seconds since the epoch). */
	authTime: number;
}

/**
 * Checks the callback (state, issuer), exchanges the code with PKCE and the client
 * secret, and validates the ID token claims (issuer, audience, nonce, auth_time). The ID
 * token comes straight from the token endpoint over TLS with client authentication, so its
 * signature is not checked again (OpenID Connect Core 3.1.3.7, as oauth4webapi does).
 * Throws on anything wrong; the caller shows one plain message.
 */
export async function finishAuthorization(
	config: NeonAuthConfig,
	currentUrl: URL,
	pending: PendingSignIn
): Promise<SignedIn> {
	const server = await authorizationServer(config);
	const params = oauth.validateAuthResponse(server, client(config), currentUrl, pending.state);
	const response = await oauth.authorizationCodeGrantRequest(
		server,
		client(config),
		clientAuth(config),
		params,
		callbackUrl(config),
		pending.verifier,
		{
			additionalParameters: { resource: config.resource },
			signal: AbortSignal.timeout(5000),
			...transport(config.issuer)
		}
	);
	const result = await oauth.processAuthorizationCodeResponse(server, client(config), response, {
		expectedNonce: pending.nonce,
		requireIdToken: true,
		maxAge: PENDING_MAX_AGE
	});
	const claims = oauth.getValidatedIdTokenClaims(result);
	if (!claims) throw new Error('no ID token');
	// Neon's ID token carries only the subject; email and name come from userinfo, which
	// must answer for the same subject.
	const userInfoResponse = await oauth.userInfoRequest(server, client(config), result.access_token, {
		signal: AbortSignal.timeout(5000),
		...transport(config.issuer)
	});
	const info = await oauth.processUserInfoResponse(server, client(config), claims.sub, userInfoResponse);
	const now = Math.floor(Date.now() / 1000);
	return {
		subject: claims.sub,
		email: typeof info.email === 'string' ? info.email : undefined,
		emailVerified: typeof info.email_verified === 'boolean' ? info.email_verified : undefined,
		name: typeof info.name === 'string' ? info.name : undefined,
		accessToken: result.access_token,
		refreshToken: result.refresh_token,
		accessExpiresAt: now + (result.expires_in ?? 0),
		scope: result.scope,
		authTime: authenticatedAt(claims as Record<string, unknown>, now)
	};
}

export interface Introspection {
	active: boolean;
	subject: string | undefined;
	clientId: string | undefined;
	audience: string | string[] | undefined;
	expiresAt: number | undefined;
}

/** RFC 7662: what the API will ask on every request (design section 3.3). */
export async function introspect(config: NeonAuthConfig, token: string): Promise<Introspection> {
	const server = await authorizationServer(config);
	const response = await oauth.introspectionRequest(server, client(config), clientAuth(config), token, {
		signal: AbortSignal.timeout(2000),
		...transport(config.issuer)
	});
	const result = await oauth.processIntrospectionResponse(server, client(config), response);
	return {
		active: result.active,
		subject: result.sub,
		clientId: result.client_id,
		audience: result.aud,
		expiresAt: result.exp
	};
}

export type RefreshOutcome =
	| { ok: true; access: string; refresh: string | undefined; accessExpiresAt: number }
	/** The refresh token was refused (revoked, expired, or already used by another request). */
	| { ok: false; reason: 'refused' | 'unavailable' };

/** A new access token for the refresh token (design section 3.2). */
export async function refreshTokens(config: NeonAuthConfig, refreshToken: string): Promise<RefreshOutcome> {
	try {
		const server = await authorizationServer(config);
		const response = await oauth.refreshTokenGrantRequest(server, client(config), clientAuth(config), refreshToken, {
			additionalParameters: { resource: config.resource },
			signal: AbortSignal.timeout(5000),
			...transport(config.issuer)
		});
		const result = await oauth.processRefreshTokenResponse(server, client(config), response);
		return {
			ok: true,
			access: result.access_token,
			// A rotating provider returns a new refresh token; otherwise keep the old one.
			refresh: result.refresh_token ?? refreshToken,
			accessExpiresAt: Math.floor(Date.now() / 1000) + (result.expires_in ?? 0)
		};
	} catch (cause) {
		if (cause instanceof oauth.ResponseBodyError && cause.status >= 400 && cause.status < 500) {
			return { ok: false, reason: 'refused' };
		}
		return { ok: false, reason: 'unavailable' };
	}
}

/** RFC 7009: best effort on sign-out; the cookie is cleared whatever the answer. */
export async function revokeToken(config: NeonAuthConfig, token: string, hint: 'refresh_token' | 'access_token') {
	try {
		const server = await authorizationServer(config);
		const response = await oauth.revocationRequest(server, client(config), clientAuth(config), token, {
			additionalParameters: { token_type_hint: hint },
			signal: AbortSignal.timeout(3000),
			...transport(config.issuer)
		});
		await oauth.processRevocationResponse(response);
		return true;
	} catch {
		return false;
	}
}
