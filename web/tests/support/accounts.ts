/**
 * Test-only account helpers for the isolated backend. Accounts are created by their first
 * sign-in through the local test identity provider (scripts/verify.sh), linked with the test
 * proxy key, so each gets its own client address and the per-IP registration limit applies
 * per account rather than to the whole run.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, randomInt } from 'node:crypto';
import type { Page } from '@playwright/test';

function required(name: string): string {
	const value = process.env[name];
	if (!value) throw new Error(`${name} must be set for the account e2e tests`);
	return value;
}

const api = () => required('E2E_API_ORIGIN');
const outbox = () => required('E2E_MAIL_OUTBOX');
const proxyKey = () => required('E2E_API_PROXY_KEY');

export function uniqueEmail(label = 'jumper'): string {
	return `${label}-${randomBytes(6).toString('hex')}@example.com`;
}

function clientIp(): string {
	return `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
}

/** When each provider token's sign-in happened (Unix seconds), as the web server's sealed cookie would say. */
const signedIn = new Map<string, number>();

/**
 * The bearer headers the web server sends: a provider token also says when its sign-in
 * happened, which the API requires (sign out everywhere cuts off earlier sign-ins).
 */
export function bearerHeaders(bearer: string): Record<string, string> {
	const at = signedIn.get(bearer);
	// The API trusts the sign-in time only alongside the web server's proxy key.
	return at === undefined
		? { authorization: `Bearer ${bearer}` }
		: {
				authorization: `Bearer ${bearer}`,
				'x-organiser-signed-in-at': String(at),
				'x-organiser-proxy-key': proxyKey()
			};
}

async function post(path: string, body: unknown, bearer?: string): Promise<Response> {
	const headers: Record<string, string> = {
		'content-type': 'application/json',
		'x-organiser-proxy-key': proxyKey(),
		'x-organiser-client-ip': clientIp()
	};
	if (bearer) Object.assign(headers, bearerHeaders(bearer));
	return fetch(`${api()}/api/skydiver/v1/auth${path}`, {
		method: 'POST',
		headers,
		body: JSON.stringify(body)
	});
}



/** Direct API probe: does this raw session secret still authenticate? */
export async function sessionStatus(secret: string): Promise<number> {
	const response = await fetch(`${api()}/api/skydiver/v1/auth/session`, {
		headers: bearerHeaders(secret)
	});
	return response.status;
}


/** Email of the reviewer account that scripts/verify.sh granted the role to. */
export function reviewerEmail(): string {
	return required('E2E_REVIEWER_EMAIL');
}

/** An access token of the reviewer account that scripts/verify.sh granted the role to. */
export async function reviewerSession(): Promise<string> {
	return providerToken(reviewerEmail());
}

/** Direct call to a beta API path (not the auth namespace). */
export async function apiCall(
	method: string,
	path: string,
	{ bearer, body }: { bearer?: string; body?: unknown } = {}
): Promise<Response> {
	const headers: Record<string, string> = {};
	if (body !== undefined) headers['content-type'] = 'application/json';
	if (bearer) Object.assign(headers, bearerHeaders(bearer));
	return fetch(`${api()}/api/skydiver/v1${path}`, {
		method,
		headers,
		body: body === undefined ? undefined : JSON.stringify(body)
	});
}

/** Sign-in code the test identity provider mailed to `to` at or after `since` (ms). */
export async function mailedCode(to: string, since: number): Promise<string> {
	for (let attempt = 0; attempt < 40; attempt++) {
		const files = readdirSync(outbox())
			.map((file) => ({ file, at: statSync(join(outbox(), file)).mtimeMs }))
			.filter(({ at }) => at >= since - 1000)
			.sort((a, b) => b.at - a.at);
		for (const { file } of files) {
			const message = JSON.parse(readFileSync(join(outbox(), file), 'utf8')) as { to: string; text: string };
			const match = message.to === to ? /sign-in code is ([0-9]{6})/.exec(message.text) : null;
			if (match) return match[1];
		}
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	throw new Error(`no sign-in code for ${to}`);
}

/**
 * Signs `email` in through the browser, as a person does: our sign-in page, an emailed code
 * (from the test identity provider), back to `returnTo`. The first sign-in creates the account.
 */
export async function signInByCode(page: Page, email: string, returnTo = '/jumps'): Promise<void> {
	await page.goto(`/auth/start?returnTo=${encodeURIComponent(returnTo)}`);
	await finishCodeSignIn(page, email);
	const path = returnTo.split('?')[0];
	await page.waitForURL((url) => url.pathname === path);
}

/**
 * Gives this page a client address of its own, as `post` does for direct API calls: the
 * API's per-IP limits (new accounts, code sends and checks) then apply per test, not to the
 * whole run, which all comes from 127.0.0.1. Local previews only: wrangler dev keeps a
 * `CF-Connecting-IP` the client sends (the adapter's `getClientAddress`); Cloudflare replaces it.
 */
async function ownClientAddress(page: Page): Promise<void> {
	await page.setExtraHTTPHeaders({ 'cf-connecting-ip': clientIp() });
}

/**
 * Completes a sign-in from our code page (where `/sign-in`, a private page or `/auth/start`
 * lands a signed-out browser): the address, the emailed code, Sign in. Waits only for the
 * page to leave the code form; the caller checks where it landed.
 */
export async function finishCodeSignIn(page: Page, email: string): Promise<void> {
	await ownClientAddress(page);
	const since = Date.now();
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Email me a code' }).click();
	const code = page.getByLabel('Code');
	await code.waitFor();
	await code.fill(await mailedCode(email, since));
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
	// Past the code page and the callback (which redirects on), at the destination.
	await page.waitForURL((url) => !url.pathname.startsWith('/sign-in') && !url.pathname.startsWith('/auth/'));
}

/**
 * Asks for a confirmation code in one section (region) of a page, such as "Delete account",
 * and returns the code from the outbox (design 3.4).
 */
export async function confirmationCode(page: Page, section: string, email: string): Promise<string> {
	const since = Date.now();
	await page.getByRole('region', { name: section }).getByRole('button', { name: /^Email me a (new )?code$/ }).click();
	await page.getByRole('region', { name: section }).getByText(`We sent a code to ${email}`).waitFor();
	return mailedCode(email, since);
}

/** The test provider's own view of a user: exists, its provider sessions, its live tokens. */
export async function providerUser(email: string): Promise<{ exists: boolean; count: number; tokens: number }> {
	const response = await fetch(`${required('E2E_IDP_ISSUER')}/test/sessions?email=${encodeURIComponent(email)}`, {
		headers: { 'x-test-key': required('E2E_IDP_TEST_KEY') }
	});
	return (await response.json()) as { exists: boolean; count: number; tokens: number };
}

/** An access token for `email` straight from the test identity provider (no browser). */
export async function providerToken(email: string): Promise<string> {
	const response = await fetch(`${required('E2E_IDP_ISSUER')}/test/token`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', 'x-test-key': required('E2E_IDP_TEST_KEY') },
		body: JSON.stringify({ email })
	});
	if (response.status !== 200) throw new Error(`test token failed: ${response.status}`);
	const token = ((await response.json()) as { access_token: string }).access_token;
	signedIn.set(token, Math.floor(Date.now() / 1000));
	return token;
}

/**
 * A new account signed in through the provider, and its access token for direct API calls.
 * Linking is the same call the web server makes after the callback.
 */
export async function providerAccount(label = 'jumper'): Promise<{ email: string; token: string }> {
	const email = uniqueEmail(label);
	const token = await providerToken(email);
	const linked = await post('/provider-session', {}, token);
	if (linked.status !== 200) throw new Error(`linking failed: ${linked.status}`);
	return { email, token };
}

/** A new account (created by its first sign-in through the provider); returns its email. */
export async function createAccount({ label = 'jumper' }: { label?: string } = {}): Promise<string> {
	return (await providerAccount(label)).email;
}

/** An access token for `email`, for direct API setup and probes (the account must exist). */
export async function apiSession(email: string): Promise<string> {
	return providerToken(email);
}
