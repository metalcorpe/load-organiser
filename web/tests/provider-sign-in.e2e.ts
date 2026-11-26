/**
 * Sign-in through the identity provider (design section 3.1), against the local test
 * provider that scripts/verify.sh starts in place of Neon: our sign-in page, an emailed
 * code, the callback, the sealed session cookie, sign-out.
 */
import { expect, test, type BrowserContext } from '@playwright/test';
import { mailedCode, providerAccount, signInByCode, uniqueEmail } from './support/accounts.ts';
import { SECURE_ORIGIN } from './support/origins.ts';

const ORIGIN = SECURE_ORIGIN;
const COOKIE = '__Host-lo_auth';
test.use({ baseURL: ORIGIN, ignoreHTTPSErrors: true });

async function sessionCookie(context: BrowserContext) {
	return (await context.cookies(ORIGIN)).find((cookie) => cookie.name === COOKIE);
}

test.describe('sign-in by email code', () => {
	test('the first sign-in creates the account and lands where it started', async ({ page, context }) => {
		const email = uniqueEmail('code');
		await signInByCode(page, email, '/profile');
		await expect(page).toHaveURL(`${ORIGIN}/profile`);
		await expect(page.getByTestId('account-email')).toHaveText(email);

		const cookie = await sessionCookie(context);
		expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });
		expect(cookie?.domain).toBe('127.0.0.1'); // host-only: no Domain attribute
		// Sealed: the provider's tokens are not readable in the cookie.
		expect(cookie?.value).toMatch(/^v1\./);
		expect(cookie?.value).not.toContain('tpa.');
		// The short-lived sign-in cookies are gone once it finished.
		const names = (await context.cookies(ORIGIN)).map((c) => c.name);
		expect(names).not.toContain('lo_neon_pending');
		expect(names).not.toContain('lo_neon_code_email');
	});

	test('a wrong code is refused and the right one still works', async ({ page }) => {
		const email = uniqueEmail('wrong');
		const since = Date.now();
		await page.goto('/auth/start?returnTo=%2Fjumps');
		await page.getByLabel('Email').fill(email);
		await page.getByRole('button', { name: 'Email me a code' }).click();
		const code = await mailedCode(email, since);
		const wrong = code === '000000' ? '111111' : '000000';
		await page.getByLabel('Code').fill(wrong);
		await page.getByRole('button', { name: 'Sign in', exact: true }).click();
		await expect(page.getByRole('alert')).toBeVisible();
		await expect(page).toHaveURL(/\/sign-in\/neon/);

		await page.getByLabel('Code').fill(code);
		await page.getByRole('button', { name: 'Sign in', exact: true }).click();
		await expect(page).toHaveURL(`${ORIGIN}/jumps`);
	});

	test('signing out clears the session cookie', async ({ page, context }) => {
		await signInByCode(page, uniqueEmail('out'), '/profile');
		expect(await sessionCookie(context)).toBeDefined();
		await page.getByRole('button', { name: 'Sign out', exact: true }).click();
		await expect(page).toHaveURL(/\/sign-in/);
		expect(await sessionCookie(context)).toBeUndefined();
		await page.goto('/profile');
		await expect(page.getByTestId('account-email')).toHaveCount(0);
	});
});

test('an API call with a provider token reaches the linked account', async ({ request }) => {
	const { email, token } = await providerAccount('api');
	const response = await request.get(`${process.env.E2E_API_ORIGIN}/api/skydiver/v1/auth/session`, {
		headers: { authorization: `Bearer ${token}` }
	});
	expect(response.status()).toBe(200);
	expect(JSON.stringify(await response.json())).toContain(email);
});
