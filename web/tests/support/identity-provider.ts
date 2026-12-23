/**
 * Test identity provider for dev and e2e (design section 11): a small local stand-in for
 * Neon Managed Better Auth, so the sign-in code cannot tell it from Neon on the paths it
 * covers. Node only, no dependencies; everything lives in memory and goes with the process.
 *
 * Standards part: discovery, authorize (PKCE S256), token (authorization code, refresh with
 * rotation), userinfo, introspection (RFC 7662), revocation (RFC 7009), JWKS, an EdDSA
 * ID token. Neon-shaped part: the signed query handed to our /sign-in page, email codes
 * (written to the local mail outbox, as the API's file outbox does) and code sign-in that
 * continues the authorization. Google is not offered here.
 *
 * Test-only behaviour, never in a real provider:
 * - any loopback `…/auth/callback` is an accepted redirect URI, and the login page is
 *   `/sign-in` on that same origin (e2e runs several previews on different ports);
 * - `POST /test/token {email}` with `x-test-key` mints tokens for that address directly, for
 *   tests that set data up through the API; `GET /test/sessions?email=` counts that user's
 *   provider sessions (to check that temporary ones end) and live OAuth tokens (sign-out).
 *
 * Account calls the API makes (backend accounts.py): code sign-in without an authorization
 * request (a provider session, as Better Auth answers), `/sign-out`, `/revoke-sessions`, and
 * the Neon management API's user delete under `/api/v2/…`, with `IDP_ADMIN_KEY` as its key.
 *
 * Run: node tests/support/identity-provider.ts, with
 *   IDP_PORT, IDP_CLIENT_ID, IDP_CLIENT_SECRET, IDP_RESOURCE, IDP_OUTBOX, IDP_TEST_KEY
 *   and optionally IDP_ACCESS_TTL (seconds, default 3600).
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

function setting(name: string): string {
	const value = process.env[name];
	if (!value) throw new Error(`${name} must be set`);
	return value;
}

const port = Number(setting('IDP_PORT'));
const issuer = `http://127.0.0.1:${port}`;
const clientId = setting('IDP_CLIENT_ID');
const clientSecret = setting('IDP_CLIENT_SECRET');
const resource = new URL(setting('IDP_RESOURCE')).origin;
const outbox = setting('IDP_OUTBOX');
const testKey = setting('IDP_TEST_KEY');
const adminKey = process.env.IDP_ADMIN_KEY || testKey;
const accessTtl = Number(process.env.IDP_ACCESS_TTL || 3600);
const signingKey = randomBytes(32);
mkdirSync(outbox, { recursive: true });

const ed = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
const publicJwk = { ...(await crypto.subtle.exportKey('jwk', ed.publicKey)), kid: 'test-1', alg: 'EdDSA', use: 'sig' };

interface User {
	sub: string;
	email: string;
	name: string | null;
}
interface Grant {
	user: User;
	clientId: string;
	redirectUri: string;
	challenge: string;
	nonce: string | undefined;
	scope: string;
	expiresAt: number;
	authTime: number;
}
interface Token {
	user: User;
	scope: string;
	expiresAt: number;
	authTime: number;
}

const users = new Map<string, User>();
const codes = new Map<string, { code: string; expiresAt: number; attempts: number }>();
const grants = new Map<string, Grant>();
const accessTokens = new Map<string, Token>();
const refreshTokens = new Map<string, Token>();
/** Provider sessions (Better Auth's own, not OAuth tokens): token -> user. */
const sessions = new Map<string, User>();
const SESSION_COOKIE = '__Secure-neon-auth.session_token';

function sessionOf(request: IncomingMessage): string | undefined {
	const header = request.headers.authorization ?? '';
	if (header.startsWith('Bearer ')) return header.slice(7);
	for (const part of (request.headers.cookie ?? '').split(';')) {
		const [name, value] = part.trim().split('=');
		if (name === SESSION_COOKIE && value) return value;
	}
	return undefined;
}

function keyMatches(request: IncomingMessage, header: string, expected: string): boolean {
	const raw = String(request.headers[header] ?? '');
	const given = Buffer.from(header === 'authorization' ? raw.replace(/^Bearer /, '') : raw);
	const want = Buffer.from(expected);
	return given.length === want.length && timingSafeEqual(given, want);
}

const now = () => Math.floor(Date.now() / 1000);
const token = (prefix: string) => `${prefix}.${randomBytes(30).toString('base64url')}`;
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

function userFor(email: string): User {
	const key = email.trim().toLowerCase();
	let user = users.get(key);
	if (!user) {
		user = { sub: randomUUID(), email: key, name: null };
		users.set(key, user);
	}
	return user;
}

function sign(params: URLSearchParams): string {
	return createHmac('sha256', signingKey).update(params.toString()).digest('base64url');
}

/** The signed request Neon hands to the login page: original parameters, `exp`, `ba_param`s, `sig`. */
function signedQuery(original: URLSearchParams): URLSearchParams {
	const signed = new URLSearchParams(original);
	signed.set('exp', String(now() + 600));
	const names = [...new Set(signed.keys())];
	for (const name of names) signed.append('ba_param', name);
	signed.set('sig', sign(signed));
	return signed;
}

/** The authorization request, if `raw` is one this provider signed and it has not expired. */
function checkSigned(raw: unknown): URLSearchParams | undefined {
	if (typeof raw !== 'string') return undefined;
	const params = new URLSearchParams(raw);
	const sig = params.get('sig');
	if (!sig) return undefined;
	const names = new Set(params.getAll('ba_param'));
	const rebuilt = new URLSearchParams();
	for (const [key, value] of params) if (names.has(key)) rebuilt.append(key, value);
	for (const name of params.getAll('ba_param')) rebuilt.append('ba_param', name);
	const expected = Buffer.from(sign(rebuilt));
	const given = Buffer.from(sig);
	if (expected.length !== given.length || !timingSafeEqual(expected, given)) return undefined;
	if (Number(params.get('exp')) <= now()) return undefined;
	return params;
}

function loopbackCallback(raw: string | null): string | undefined {
	if (!raw) return undefined;
	try {
		const url = new URL(raw);
		const loopback = url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '[::1]';
		return loopback && url.pathname === '/auth/callback' && !url.search ? url.href : undefined;
	} catch {
		return undefined;
	}
}

async function idToken(user: User, nonce: string | undefined, authTime: number): Promise<string> {
	const header = b64({ alg: 'EdDSA', typ: 'JWT', kid: publicJwk.kid });
	const iat = now();
	const claims: Record<string, unknown> = { iss: issuer, sub: user.sub, aud: clientId, iat, exp: iat + 3600, auth_time: authTime };
	if (nonce) claims.nonce = nonce;
	const input = `${header}.${b64(claims)}`;
	const signature = await crypto.subtle.sign({ name: 'Ed25519' }, ed.privateKey, Buffer.from(input));
	return `${input}.${Buffer.from(signature).toString('base64url')}`;
}

function issue(user: User, scope: string, authTime: number) {
	const access = token('tpa');
	const refresh = token('tpr');
	accessTokens.set(access, { user, scope, expiresAt: now() + accessTtl, authTime });
	refreshTokens.set(refresh, { user, scope, expiresAt: now() + 7 * 86400, authTime });
	return { access, refresh };
}

function liveAccess(raw: string | undefined): Token | undefined {
	const entry = raw ? accessTokens.get(raw) : undefined;
	if (!entry) return undefined;
	if (entry.expiresAt <= now()) {
		accessTokens.delete(raw!);
		return undefined;
	}
	return entry;
}

function clientAuthenticated(request: IncomingMessage): boolean {
	const header = request.headers.authorization ?? '';
	if (!header.startsWith('Basic ')) return false;
	const [id, secret] = Buffer.from(header.slice(6), 'base64').toString().split(':');
	return decodeURIComponent(id ?? '') === clientId && decodeURIComponent(secret ?? '') === clientSecret;
}

async function body(request: IncomingMessage): Promise<Record<string, string>> {
	const chunks: Buffer[] = [];
	for await (const chunk of request) chunks.push(chunk as Buffer);
	const text = Buffer.concat(chunks).toString();
	if (!text) return {};
	if ((request.headers['content-type'] ?? '').includes('application/json')) {
		const parsed = JSON.parse(text) as Record<string, unknown>;
		return Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, typeof v === 'string' ? v : String(v)]));
	}
	return Object.fromEntries(new URLSearchParams(text));
}

function json(response: ServerResponse, status: number, value: unknown) {
	response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
	response.end(JSON.stringify(value));
}

const discovery = {
	issuer,
	authorization_endpoint: `${issuer}/oauth2/authorize`,
	token_endpoint: `${issuer}/oauth2/token`,
	userinfo_endpoint: `${issuer}/oauth2/userinfo`,
	introspection_endpoint: `${issuer}/oauth2/introspect`,
	revocation_endpoint: `${issuer}/oauth2/revoke`,
	jwks_uri: `${issuer}/jwks`,
	response_types_supported: ['code'],
	grant_types_supported: ['authorization_code', 'refresh_token'],
	code_challenge_methods_supported: ['S256'],
	id_token_signing_alg_values_supported: ['EdDSA'],
	token_endpoint_auth_methods_supported: ['client_secret_basic'],
	authorization_response_iss_parameter_supported: true,
	scopes_supported: ['openid', 'profile', 'email', 'offline_access']
};

async function handle(request: IncomingMessage, response: ServerResponse) {
	const url = new URL(request.url ?? '/', issuer);
	const route = `${request.method} ${url.pathname}`;
	switch (route) {
		case 'GET /.well-known/openid-configuration':
			return json(response, 200, discovery);
		case 'GET /jwks':
			return json(response, 200, { keys: [publicJwk] });
		case 'GET /health':
			return json(response, 200, { ok: true });

		case 'GET /oauth2/authorize': {
			const p = url.searchParams;
			const callback = loopbackCallback(p.get('redirect_uri'));
			if (p.get('client_id') !== clientId || !callback || p.get('response_type') !== 'code') {
				return json(response, 400, { error: 'invalid_request' });
			}
			if (p.get('code_challenge_method') !== 'S256' || !p.get('code_challenge')) {
				return json(response, 400, { error: 'invalid_request', error_description: 'PKCE S256 required' });
			}
			const login = new URL('/sign-in', callback);
			login.search = signedQuery(p).toString();
			response.writeHead(302, { location: login.href });
			return response.end();
		}

		case 'POST /email-otp/send-verification-otp': {
			const { email } = await body(request);
			if (!email || !email.includes('@')) return json(response, 400, { code: 'INVALID_EMAIL' });
			const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
			codes.set(email.trim().toLowerCase(), { code, expiresAt: now() + 300, attempts: 0 });
			const file = join(outbox, `${new Date().toISOString().replace(/[-:.]/g, '')}-${randomUUID()}.json`);
			writeFileSync(
				file,
				JSON.stringify({ to: email.trim(), subject: 'Your sign-in code', text: `Your sign-in code is ${code}.` }),
				{ mode: 0o600, flag: 'wx' }
			);
			return json(response, 200, { success: true });
		}

		case 'POST /sign-in/email-otp': {
			const { email, otp, oauth_query } = await body(request);
			const key = (email ?? '').trim().toLowerCase();
			const entry = codes.get(key);
			if (!entry || entry.expiresAt <= now() || entry.attempts >= 3) {
				codes.delete(key);
				return json(response, 400, { code: 'OTP_EXPIRED' });
			}
			if (entry.code !== otp) {
				entry.attempts += 1;
				return json(response, 400, { code: 'INVALID_OTP' });
			}
			codes.delete(key);
			if (oauth_query === undefined) {
				// A plain code sign-in (the API's fresh confirmation): a provider session.
				const user = userFor(email);
				const session = token('tps');
				sessions.set(session, user);
				response.writeHead(200, {
					'content-type': 'application/json',
					'set-cookie': `${SESSION_COOKIE}=${session}; Path=/; HttpOnly; Secure; SameSite=Lax`
				});
				return response.end(JSON.stringify({ token: session, user: { id: user.sub, email: user.email } }));
			}
			const authorization = checkSigned(oauth_query);
			if (!authorization) return json(response, 400, { code: 'INVALID_OAUTH_QUERY' });
			const user = userFor(email);
			const code = token('tpc');
			const redirectUri = authorization.get('redirect_uri')!;
			grants.set(code, {
				user,
				clientId: authorization.get('client_id')!,
				redirectUri,
				challenge: authorization.get('code_challenge')!,
				nonce: authorization.get('nonce') ?? undefined,
				scope: authorization.get('scope') ?? 'openid',
				expiresAt: now() + 60,
				authTime: now()
			});
			const back = new URL(redirectUri);
			back.searchParams.set('code', code);
			const state = authorization.get('state');
			if (state) back.searchParams.set('state', state);
			back.searchParams.set('iss', issuer);
			return json(response, 200, { redirect: true, url: back.href });
		}

		case 'POST /oauth2/token': {
			if (!clientAuthenticated(request)) return json(response, 401, { error: 'invalid_client' });
			const form = await body(request);
			if (form.grant_type === 'authorization_code') {
				const grant = grants.get(form.code ?? '');
				grants.delete(form.code ?? '');
				const verifierHash = createHash('sha256').update(form.code_verifier ?? '').digest('base64url');
				if (
					!grant ||
					grant.expiresAt <= now() ||
					grant.clientId !== clientId ||
					grant.redirectUri !== form.redirect_uri ||
					grant.challenge !== verifierHash
				) {
					return json(response, 400, { error: 'invalid_grant' });
				}
				const issued = issue(grant.user, grant.scope, grant.authTime);
				return json(response, 200, {
					access_token: issued.access,
					refresh_token: issued.refresh,
					id_token: await idToken(grant.user, grant.nonce, grant.authTime),
					token_type: 'Bearer',
					expires_in: accessTtl,
					scope: grant.scope
				});
			}
			if (form.grant_type === 'refresh_token') {
				const old = refreshTokens.get(form.refresh_token ?? '');
				refreshTokens.delete(form.refresh_token ?? '');
				if (!old || old.expiresAt <= now()) return json(response, 400, { error: 'invalid_grant' });
				const issued = issue(old.user, old.scope, old.authTime);
				return json(response, 200, {
					access_token: issued.access,
					refresh_token: issued.refresh,
					token_type: 'Bearer',
					expires_in: accessTtl,
					scope: old.scope
				});
			}
			return json(response, 400, { error: 'unsupported_grant_type' });
		}

		case 'GET /oauth2/userinfo': {
			const header = request.headers.authorization ?? '';
			const entry = liveAccess(header.startsWith('Bearer ') ? header.slice(7) : undefined);
			if (!entry) return json(response, 401, { error: 'invalid_token' });
			const { user } = entry;
			return json(response, 200, { sub: user.sub, email: user.email, email_verified: true, name: user.name });
		}

		case 'POST /oauth2/introspect': {
			if (!clientAuthenticated(request)) return json(response, 401, { error: 'invalid_client' });
			const form = await body(request);
			const entry = liveAccess(form.token);
			if (!entry) return json(response, 200, { active: false });
			return json(response, 200, {
				active: true,
				iss: issuer,
				sub: entry.user.sub,
				client_id: clientId,
				aud: [resource, `${issuer}/oauth2/userinfo`],
				scope: entry.scope,
				exp: entry.expiresAt,
				iat: entry.expiresAt - accessTtl,
				token_type: 'Bearer'
			});
		}

		case 'POST /oauth2/revoke': {
			if (!clientAuthenticated(request)) return json(response, 401, { error: 'invalid_client' });
			const form = await body(request);
			accessTokens.delete(form.token ?? '');
			refreshTokens.delete(form.token ?? '');
			response.writeHead(200);
			return response.end();
		}

		case 'POST /sign-out': {
			const session = sessionOf(request);
			if (session) sessions.delete(session);
			return json(response, 200, { success: true });
		}

		case 'POST /revoke-sessions': {
			const user = sessions.get(sessionOf(request) ?? '');
			if (!user) return json(response, 401, { code: 'UNAUTHORIZED' });
			for (const [key, owner] of sessions) if (owner.sub === user.sub) sessions.delete(key);
			return json(response, 200, { status: true });
		}

		case 'GET /test/sessions': {
			if (!keyMatches(request, 'x-test-key', testKey)) return json(response, 401, { error: 'test key required' });
			const email = (url.searchParams.get('email') ?? '').trim().toLowerCase();
			const count = [...sessions.values()].filter((user) => user.email === email).length;
			// Live OAuth tokens too, to check that sign-out revoked them here.
			const tokens = [...accessTokens.values(), ...refreshTokens.values()].filter(
				(token) => token.user.email === email && token.expiresAt > now()
			).length;
			return json(response, 200, { count, tokens, exists: users.has(email) });
		}

		case 'POST /test/token': {
			const given = Buffer.from(String(request.headers['x-test-key'] ?? ''));
			const expected = Buffer.from(testKey);
			if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
				return json(response, 401, { error: 'test key required' });
			}
			const { email } = await body(request);
			if (!email || !email.includes('@')) return json(response, 400, { error: 'email required' });
			const user = userFor(email);
			const issued = issue(user, 'openid profile email offline_access', now());
			return json(response, 200, { access_token: issued.access, refresh_token: issued.refresh, sub: user.sub });
		}

		default: {
			// Neon management API: DELETE /api/v2/projects/{p}/branches/{b}/auth/users/{id}
			const admin = /^\/api\/v2\/projects\/[^/]+\/branches\/[^/]+\/auth\/users\/([^/]+)$/.exec(url.pathname);
			if (request.method === 'DELETE' && admin) {
				if (!keyMatches(request, 'authorization', adminKey)) return json(response, 401, { error: 'unauthorized' });
				const sub = decodeURIComponent(admin[1]);
				const entry = [...users.entries()].find(([, user]) => user.sub === sub);
				if (!entry) return json(response, 404, { error: 'not_found' });
				users.delete(entry[0]);
				for (const [key, owner] of sessions) if (owner.sub === sub) sessions.delete(key);
				for (const map of [accessTokens, refreshTokens]) {
					for (const [key, value] of map) if (value.user.sub === sub) map.delete(key);
				}
				return json(response, 200, { id: sub });
			}
			return json(response, 404, { error: 'not_found' });
		}
	}
}

createServer((request, response) => {
	handle(request, response).catch((error: unknown) => {
		console.error('[idp]', error);
		if (!response.headersSent) json(response, 500, { error: 'server_error' });
	});
}).listen(port, '127.0.0.1', () => console.log(`[idp] test identity provider on ${issuer}`));
