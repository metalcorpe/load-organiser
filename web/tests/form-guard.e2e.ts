import { expect, test, type Page } from '@playwright/test';
import { createAccount, signInByCode } from './support/accounts.ts';
import { SECURE_ORIGIN } from './support/origins.ts';

// Same production-cookie preview as the account tests.
const ORIGIN = SECURE_ORIGIN;
test.use({ baseURL: ORIGIN, ignoreHTTPSErrors: true });

async function signIn(page: Page, email: string, returnTo: string) {
	await signInByCode(page, email, returnTo);
	await expect(page).toHaveURL(`${ORIGIN}${returnTo}`);
}

const guardReady = (page: Page) =>
	expect(page.locator('html[data-form-guard="ready"]')).toHaveCount(1);

test.describe('form errors after a save', () => {
	test('a form without field errors still links the field to the summary', async ({ page }) => {
		const email = await createAccount({ label: 'guard-summary' });
		await signIn(page, email, '/profile/public');
		await guardReady(page);

		await page.getByLabel('Handle').fill('Not A Handle!');
		await page.getByLabel('Display name').fill('Guard test');
		await page.getByRole('button', { name: 'Create profile' }).click();

		const handle = page.getByLabel('Handle');
		await expect(handle).toBeFocused();
		await expect(handle).toHaveAttribute('aria-invalid', 'true');
		const summary = page.locator('main form .form-error').first();
		const summaryId = await summary.getAttribute('id');
		expect(summaryId).toBeTruthy();
		await expect(handle).toHaveAttribute('aria-describedby', summaryId!);
	});

	test('a field described only by a hint keeps the hint and gains the summary', async ({ page }) => {
		const email = await createAccount({ label: 'guard-hint' });
		await signIn(page, email, '/profile/account');
		await guardReady(page);

		// No code typed: the code field is marked, focused and told why, keeping its hint.
		const section = page.getByRole('region', { name: 'Sign out everywhere' });
		await section.getByRole('button', { name: 'Sign out everywhere' }).click();

		const code = page.getByRole('region', { name: 'Sign out everywhere' }).getByLabel('Code from the email');
		await expect(code).toBeFocused();
		await expect(code).toHaveAttribute('aria-invalid', 'true');
		const summary = page.getByRole('region', { name: 'Sign out everywhere' }).locator('.form-error');
		const summaryId = await summary.getAttribute('id');
		await expect(code).toHaveAttribute('aria-describedby', `revoke-code-hint ${summaryId}`);
	});
});
