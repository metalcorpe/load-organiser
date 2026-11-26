/**
 * Fresh email-code confirmation for provider sign-ins (design 3.4), against the local test
 * identity provider: sign out everywhere and account deletion ask for a code emailed to the
 * person's own address, checked by the provider in the same request.
 */
import { expect, test, type Page } from '@playwright/test';
import { mailedCode, providerToken, sessionStatus, signInByCode, uniqueEmail } from './support/accounts.ts';
import { SECURE_ORIGIN } from './support/origins.ts';

const ORIGIN = SECURE_ORIGIN;
test.use({ baseURL: ORIGIN, ignoreHTTPSErrors: true });

/** The test provider's own view of a user: does it exist, and how many sessions does it hold? */
async function providerUser(email: string): Promise<{ exists: boolean; count: number }> {
	const response = await fetch(
		`${process.env.E2E_IDP_ISSUER}/test/sessions?email=${encodeURIComponent(email)}`,
		{ headers: { 'x-test-key': process.env.E2E_IDP_TEST_KEY ?? '' } }
	);
	return (await response.json()) as { exists: boolean; count: number };
}

/** Asks for a code in one section of the account page and returns it from the outbox. */
async function emailedCode(page: Page, section: string, email: string): Promise<string> {
	const since = Date.now();
	const region = page.getByRole('region', { name: section });
	await region.getByRole('button', { name: 'Email me a code' }).click();
	await expect(page.getByRole('region', { name: section }).getByText(`We sent a code to ${email}`)).toBeVisible();
	return mailedCode(email, since);
}

test('sign out everywhere needs a fresh code and ends every sign-in', async ({ page }) => {
	const email = uniqueEmail('everywhere');
	await signInByCode(page, email, '/profile/account');
	// Another device, signed in earlier, straight against the API.
	const otherDevice = await providerToken(email);
	expect(await sessionStatus(otherDevice)).toBe(200);

	await expect(page.getByRole('heading', { name: 'Change password' })).toHaveCount(0);
	const section = page.getByRole('region', { name: 'Sign out everywhere' });
	await expect(section.getByLabel('Password')).toHaveCount(0);

	const code = await emailedCode(page, 'Sign out everywhere', email);
	const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
	await section.getByLabel('Code from the email').fill(wrong);
	await section.getByRole('button', { name: 'Sign out everywhere' }).click();
	await expect(page.getByRole('region', { name: 'Sign out everywhere' }).getByRole('alert')).toHaveText(
		'That code is wrong, expired or already used. Ask for a new one.'
	);
	expect(await sessionStatus(otherDevice)).toBe(200);

	const again = page.getByRole('region', { name: 'Sign out everywhere' });
	await again.getByLabel('Code from the email').fill(code);
	await again.getByRole('button', { name: 'Sign out everywhere' }).click();
	await page.waitForURL((url) => url.pathname === '/sign-in');
	expect(await sessionStatus(otherDevice)).toBe(401);
	await page.goto('/profile/account');
	await expect(page).toHaveURL(/\/sign-in/);
});

test('deleting the account needs a fresh code and deletes the provider user too', async ({ page }) => {
	const email = uniqueEmail('delete');
	await signInByCode(page, email, '/profile/account');
	const token = await providerToken(email);
	expect((await providerUser(email)).exists).toBe(true);

	const code = await emailedCode(page, 'Delete account', email);
	const section = page.getByRole('region', { name: 'Delete account' });
	await section.getByLabel('Code from the email').fill(code);
	await section.getByLabel('Delete my account and records').check();
	await section.getByRole('button', { name: 'Delete account' }).click();
	await page.waitForURL((url) => url.pathname === '/sign-in');

	expect(await sessionStatus(token)).toBe(401);
	expect(await providerUser(email)).toMatchObject({ exists: false });
});
