/**
 * Sessions on the production build (HTTPS workerd preview, `__Host-` cookie), signed in through
 * the local test identity provider: where sign-in starts and returns, sign-out, switching
 * accounts, caching, cookies and origin checks. Passwords, registration, verification and
 * reset are gone (design 4); their old pages lead to sign-in.
 */
import { expect, test, type Browser, type BrowserContext } from '@playwright/test';
import { randomBytes, randomUUID } from 'node:crypto';
import {
	apiCall,
	finishCodeSignIn,
	providerAccount,
	providerUser,
	signInByCode,
	uniqueEmail
} from './support/accounts.ts';
import { PRIVATE_PATHS } from './support/paths.ts';
import { SECURE_ORIGIN } from './support/origins.ts';

const ORIGIN = SECURE_ORIGIN;
const COOKIE = '__Host-lo_auth';
test.use({ baseURL: ORIGIN, ignoreHTTPSErrors: true });

async function sessionCookie(context: BrowserContext) {
	return (await context.cookies(ORIGIN)).find((cookie) => cookie.name === COOKIE);
}

async function newContext(browser: Browser) {
	return browser.newContext({ baseURL: ORIGIN, ignoreHTTPSErrors: true });
}

test.describe('where sign-in starts and returns', () => {
	test('the old account pages lead to sign-in, keeping a safe destination', async ({ request }) => {
		for (const path of ['/register', '/forgot-password', '/reset-password?token=x', '/verify-email?token=x']) {
			const response = await request.get(path, { maxRedirects: 0 });
			expect(response.status(), path).toBe(303);
			expect(response.headers().location, path).toBe('/sign-in?notice=passwordless');
		}
		const kept = await request.get('/register?returnTo=%2Fprofile%2Fdata', { maxRedirects: 0 });
		expect(kept.headers().location).toBe('/sign-in?notice=passwordless&returnTo=%2Fprofile%2Fdata');
		const unsafe = await request.get('/register?returnTo=https%3A%2F%2Fevil.example', { maxRedirects: 0 });
		expect(unsafe.headers().location).toBe('/sign-in?notice=passwordless');
	});

	test('a private page signs in by code and returns to it', async ({ page }) => {
		await page.goto('/profile/data');
		await expect(page.getByRole('button', { name: 'Email me a code' })).toBeVisible();
		await finishCodeSignIn(page, uniqueEmail('deeplink'));
		await expect(page).toHaveURL(`${ORIGIN}/profile/data`);
		await expect(page.getByRole('heading', { level: 1, name: 'Your data' })).toBeVisible();
	});

	test('Sign in in the header returns to the page it was pressed on', async ({ page }) => {
		await page.goto('/dz');
		await page.getByRole('banner').getByRole('link', { name: 'Sign in', exact: true }).click();
		await finishCodeSignIn(page, uniqueEmail('header'));
		await expect(page).toHaveURL(`${ORIGIN}/dz`);
		await expect(page.getByTestId('current-account')).toBeVisible();
	});

	test('an old reset link explains that passwords are gone', async ({ page }) => {
		await page.goto('/reset-password?token=old-link');
		await expect(page.getByRole('heading', { name: 'Passwords are gone' })).toBeVisible();
		await expect(page.getByText('your records are unchanged')).toBeVisible();
		await page.getByRole('link', { name: 'Sign in with Google or an email code' }).click();
		await expect(page.getByRole('button', { name: 'Email me a code' })).toBeVisible();
	});

	test('on the code step the address can be changed and a new code is confirmed', async ({ page }) => {
		await page.goto('/sign-in');
		await page.getByLabel('Email').fill(uniqueEmail('typo'));
		await page.getByRole('button', { name: 'Email me a code' }).click();
		await expect(page.getByLabel('Code')).toBeVisible();
		await page.getByRole('button', { name: 'Email me a new code' }).click();
		await expect(page.getByRole('status').filter({ hasText: 'We sent a new code' })).toBeVisible();
		await page.getByRole('link', { name: 'Use a different address' }).click();
		await expect(page.getByLabel('Email')).toBeVisible();
		await expect(page.getByRole('link', { name: 'Continue with Google' })).toBeVisible();
	});

	test('a notice is shown before signing in again', async ({ page }) => {
		await page.goto('/sign-in?notice=signed-out');
		await expect(page.getByText('You are signed out on this device.')).toBeVisible();
		await page.getByRole('link', { name: 'Sign in with Google or an email code' }).click();
		await expect(page.getByRole('button', { name: 'Email me a code' })).toBeVisible();
	});
});

test.describe('sessions', () => {
	test('sign-out revokes the tokens at the provider and private back navigation re-checks', async ({
		page,
		context,
		browserName
	}) => {
		const email = uniqueEmail('signout');
		await signInByCode(page, email, '/profile');
		await expect(page.getByTestId('account-email')).toHaveText(email);
		expect((await providerUser(email)).tokens).toBeGreaterThan(0);

		const signOutResponse = page.waitForResponse(
			(response) => response.url() === `${ORIGIN}/sign-out` && response.request().method() === 'POST'
		);
		await page.getByRole('button', { name: 'Sign out', exact: true }).click();
		const headers = await (await signOutResponse).allHeaders();
		// WebKit's instrumentation omits Clear-Site-Data and Set-Cookie from the redirect it
		// reports (seen in its trace); the server sets them for every browser alike
		// (hooks.server.ts). The cookie, revocation and back-navigation checks below run
		// in every engine.
		if (browserName !== 'webkit') expect(headers['clear-site-data']).toBe('"cache"');
		await expect(page).toHaveURL(`${ORIGIN}/sign-in?notice=signed-out`);
		expect(await sessionCookie(context)).toBeUndefined();
		expect((await providerUser(email)).tokens).toBe(0);

		await page.goBack();
		await expect(page.getByTestId('account-email')).toHaveCount(0);
		await expect(page.getByText(email)).toHaveCount(0);
	});

	test('switching accounts in one browser never shows the previous account', async ({ page }) => {
		const first = uniqueEmail('first');
		const second = uniqueEmail('second');

		await signInByCode(page, first, '/profile');
		await expect(page.getByTestId('account-email')).toHaveText(first);
		await page.getByRole('button', { name: 'Sign out', exact: true }).click();
		await expect(page).toHaveURL(`${ORIGIN}/sign-in?notice=signed-out`);

		await signInByCode(page, second, '/profile');
		await expect(page.getByTestId('account-email')).toHaveText(second);
		expect(await page.content()).not.toContain(first);
	});

	test('after switching accounts none of the previous records appear anywhere', async ({ page }) => {
		const { email: first, token: bearer } = await providerAccount('first');
		const second = uniqueEmail('second');
		const secret = `switch-${randomBytes(5).toString('hex')}`;
		const created = async (path: string, body: unknown) => {
			const response = await apiCall('POST', path, { bearer, body });
			expect(response.status, path).toBeLessThan(300);
			return (await response.json()) as Record<string, unknown>;
		};
		const place = await created('/places', { name: `${secret} place`, country: 'PT' });
		await created('/jumps', {
			client_key: randomUUID(),
			jumped_on: '2026-10-10',
			jump_type: 'belly',
			place_id: place.id,
			notes: `${secret} note`
		});
		await created('/plans', {
			title: `${secret} plan`,
			starts_on: '2026-12-03',
			ends_on: '2026-12-04',
			place_id: place.id
		});

		await signInByCode(page, first, '/jumps');
		// In the list: the filter form's place menu also holds the name, in a hidden option.
		await expect(
			page.getByRole('list', { name: 'Jumps' }).getByText(`${secret} place`).first()
		).toBeVisible();
		await page.goto('/profile');
		await page.getByRole('button', { name: 'Sign out', exact: true }).click();
		await expect(page).toHaveURL(`${ORIGIN}/sign-in?notice=signed-out`);
		await signInByCode(page, second, '/profile');
		await expect(page.getByTestId('account-email')).toHaveText(second);

		for (const path of ['/jumps', '/places', '/plans', '/profile/data', '/history', '/activity', '/saved']) {
			const html = await page.request.get(path);
			expect(await html.text(), path).not.toContain(secret);
			const data = await page.request.get(`${path}/__data.json`);
			expect(await data.text(), `${path}/__data.json`).not.toContain(secret);
		}
		// The client-side router must not reuse the first account's loaded pages either.
		await page.goto('/jumps');
		await expect(page.getByText('No jumps yet.')).toBeVisible();
		expect(await page.content()).not.toContain(secret);
	});

	test('signed-in private pages and their data are never cached', async ({ page }) => {
		await signInByCode(page, uniqueEmail('cache'), '/profile');
		await expect(page.getByTestId('account-email')).toBeVisible();
		for (const path of PRIVATE_PATHS) {
			for (const url of [path, `${path}/__data.json`]) {
				const response = await page.request.get(url, { maxRedirects: 0 });
				expect(response.status(), url).toBeLessThan(500);
				expect(response.headers()['cache-control'], url).toBe('no-store');
			}
		}
	});

	test('two signed-in browsers keep request-local identities', async ({ browser }) => {
		const alice = uniqueEmail('alice');
		const bob = uniqueEmail('bob');
		const [a, b] = await Promise.all([newContext(browser), newContext(browser)]);
		const [pageA, pageB] = await Promise.all([a.newPage(), b.newPage()]);
		await signInByCode(pageA, alice, '/profile');
		await signInByCode(pageB, bob, '/profile');
		await Promise.all([pageA.reload(), pageB.reload()]);
		await expect(pageA.getByTestId('account-email')).toHaveText(alice);
		await expect(pageB.getByTestId('account-email')).toHaveText(bob);
		await Promise.all([a.close(), b.close()]);
	});

	test('a forged or stale cookie is treated as signed out and cleared', async ({ page, context }) => {
		await context.addCookies([
			{
				name: COOKIE,
				value: `v1.${'x'.repeat(80)}`,
				url: ORIGIN,
				secure: true,
				httpOnly: true,
				sameSite: 'Lax'
			}
		]);
		await page.goto('/profile');
		await expect(page.getByRole('button', { name: 'Email me a code' })).toBeVisible();
		await expect(page.getByTestId('account-email')).toHaveCount(0);
		expect(await sessionCookie(context)).toBeUndefined();
	});
});

test.describe('origin enforcement on the production build', () => {
	for (const [label, headers] of [
		['cross-site', { origin: 'https://evil.example' }],
		['null', { origin: 'null' }],
		['absent', {}]
	] as const) {
		test(`a sign-in code POST with ${label} Origin is refused`, async ({ playwright }) => {
			const request = await playwright.request.newContext({ ignoreHTTPSErrors: true });
			const response = await request.post(`${ORIGIN}/sign-in/neon?/sendCode`, {
				headers: { ...headers, 'content-type': 'application/x-www-form-urlencoded' },
				data: 'email=a%40example.com',
				maxRedirects: 0
			});
			expect(response.status()).toBe(403);
			await request.dispose();
		});
	}

	test('sign-out POST from another site does not end the session', async ({ page, context, playwright }) => {
		const email = uniqueEmail('origin');
		await signInByCode(page, email, '/profile');
		const sealed = (await sessionCookie(context))!.value;
		const request = await playwright.request.newContext({ ignoreHTTPSErrors: true });
		const response = await request.post(`${ORIGIN}/sign-out`, {
			headers: {
				origin: 'https://evil.example',
				cookie: `${COOKIE}=${sealed}`,
				'content-type': 'application/x-www-form-urlencoded'
			},
			data: '',
			maxRedirects: 0
		});
		expect(response.status()).toBe(403);
		await request.dispose();
		await page.goto('/profile');
		await expect(page.getByTestId('account-email')).toHaveText(email);
	});
});
