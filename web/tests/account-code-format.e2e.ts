/**
 * A code was already emailed: a delete refused for the unticked box keeps the code field, the
 * typed code and the "code sent" state, instead of saying no code was sent.
 */
import { expect, test } from '@playwright/test';
import { confirmationCode, signInByCode, uniqueEmail } from './support/accounts.ts';
import { SECURE_ORIGIN } from './support/origins.ts';

test.use({ baseURL: SECURE_ORIGIN, ignoreHTTPSErrors: true });

test('Delete account: a typed code with the box unticked keeps "We sent a code"', async ({ page }) => {
	const email = uniqueEmail('code-format');
	await signInByCode(page, email, '/profile/account');
	await expect(page.locator('html[data-hydrated="ready"]')).toHaveCount(1);
	await confirmationCode(page, 'Delete account', email);
	const section = page.getByRole('region', { name: 'Delete account' });
	const field = section.getByLabel('Code from the email');
	await field.fill('123456');
	await section.getByRole('button', { name: 'Delete account', exact: true }).click();
	await expect(section.getByRole('alert')).toBeVisible();
	await expect(field).toBeVisible();
	await expect(field).toHaveValue('123456');
	await expect(section.getByText('We sent a code to')).toBeVisible();
	await expect(section.getByRole('button', { name: 'Email me a new code' })).toBeVisible();
});
