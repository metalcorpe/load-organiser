/**
 * Fresh email-code confirmation for provider sign-ins (design 3.4), against the local test
 * identity provider: sign out everywhere and account deletion ask for a code emailed to the
 * person's own address, checked by the provider in the same request.
 */
import { expect, test } from '@playwright/test';
import {
	confirmationCode,
	providerToken,
	providerUser,
	sessionStatus,
	signInByCode,
	uniqueEmail
} from './support/accounts.ts';
import { SECURE_ORIGIN } from './support/origins.ts';

const ORIGIN = SECURE_ORIGIN;
test.use({ baseURL: ORIGIN, ignoreHTTPSErrors: true });

test('sign out everywhere needs a fresh code and ends every sign-in', async ({ page }) => {
	const email = uniqueEmail('everywhere');
	await signInByCode(page, email, '/profile/account');
	// Another device, signed in earlier, straight against the API.
	const otherDevice = await providerToken(email);
	expect(await sessionStatus(otherDevice)).toBe(200);

	await expect(page.getByRole('heading', { name: 'Change password' })).toHaveCount(0);
	const section = page.getByRole('region', { name: 'Sign out everywhere' });
	await expect(section.getByLabel('Password')).toHaveCount(0);

	const code = await confirmationCode(page, 'Sign out everywhere', email);
	// After sending, the code field has focus and says where the code went.
	const field = section.getByLabel('Code from the email');
	await expect(field).toBeFocused();
	await expect(field).toHaveAccessibleDescription(new RegExp(`We sent a code to ${email}`));
	const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
	await section.getByLabel('Code from the email').fill(wrong);
	await section.getByRole('button', { name: 'Sign out everywhere' }).click();
	await expect(page.getByRole('region', { name: 'Sign out everywhere' }).getByRole('alert')).toHaveText(
		'That code is wrong, expired or already used. Ask for a new one.'
	);
	expect(await sessionStatus(otherDevice)).toBe(200);

	const again = page.getByRole('region', { name: 'Sign out everywhere' });
	// Enter (a phone keyboard's Go) confirms; it does not ask for another code.
	await again.getByLabel('Code from the email').fill(code);
	await again.getByLabel('Code from the email').press('Enter');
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

	const code = await confirmationCode(page, 'Delete account', email);
	const section = page.getByRole('region', { name: 'Delete account' });
	await section.getByLabel('Code from the email').fill(code);
	await section.getByLabel('Delete my account and records').check();
	await section.getByRole('button', { name: 'Delete account' }).click();
	await page.waitForURL((url) => url.pathname === '/sign-in');

	expect(await sessionStatus(token)).toBe(401);
	expect(await providerUser(email)).toMatchObject({ exists: false });
});

test('a fourth code within the hour is refused plainly, not pretended', async ({ page }) => {
	const email = uniqueEmail('limit');
	await signInByCode(page, email, '/profile/account');
	const section = () => page.getByRole('region', { name: 'Sign out everywhere' });
	for (let sent = 0; sent < 3; sent++) {
		await section().getByRole('button', { name: /^Email me a (new )?code$/ }).click();
		await expect(section().getByText(`We sent a code to ${email}`)).toBeVisible();
	}
	await section().getByRole('button', { name: /^Email me a (new )?code$/ }).click();
	await expect(section().getByRole('alert')).toHaveText(
		'You asked for several codes in the last hour. Use the newest one you received, or try again later.'
	);
});
