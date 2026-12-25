/**
 * Without JavaScript the server's schema is the only check. A submission it refuses (a blank
 * code, or the delete box left unticked) never reaches the provider. A code was already emailed,
 * so the code field stays, the error shows, and the form keeps saying a code was sent.
 */
import { randomInt } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { confirmationCode, signInByCode, uniqueEmail } from './support/accounts.ts';
import { SECURE_ORIGIN } from './support/origins.ts';

test.use({ baseURL: SECURE_ORIGIN, ignoreHTTPSErrors: true });

async function readyToType(
	{ page, browser }: { page: import('@playwright/test').Page; browser: import('@playwright/test').Browser },
	region: string
) {
	const email = uniqueEmail('code-format');
	await signInByCode(page, email, '/profile/account');
	const nojs = await browser.newContext({
		baseURL: SECURE_ORIGIN,
		storageState: await page.context().storageState(),
		javaScriptEnabled: false,
		ignoreHTTPSErrors: true,
		extraHTTPHeaders: { 'cf-connecting-ip': `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}` }
	});
	const plain = await nojs.newPage();
	await plain.goto('/profile/account');
	await confirmationCode(plain, region, email);
	const section = plain.getByRole('region', { name: region });
	return { section, field: section.getByLabel('Code from the email'), close: () => nojs.close() };
}

test('Sign out everywhere: a blank code keeps the code field and names the code', async ({ page, browser }) => {
	const { section, field, close } = await readyToType({ page, browser }, 'Sign out everywhere');
	await field.fill('   ');
	await section.getByRole('button', { name: 'Sign out everywhere', exact: true }).click();
	await expect(section.getByRole('alert')).toContainText(/code/i);
	await expect(field).toBeVisible();
	await close();
});

test('Delete account: a blank code keeps the code field and names the code', async ({ page, browser }) => {
	const { section, field, close } = await readyToType({ page, browser }, 'Delete account');
	await field.fill('   ');
	await section.getByLabel('Delete my account and records').check();
	await section.getByRole('button', { name: 'Delete account', exact: true }).click();
	await expect(section.getByRole('alert')).toContainText(/code/i);
	await expect(field).toBeVisible();
	await close();
});

test('Delete account: a typed code with the box unticked keeps the code field', async ({ page, browser }) => {
	const { section, field, close } = await readyToType({ page, browser }, 'Delete account');
	await field.fill('123456');
	await section.getByRole('button', { name: 'Delete account', exact: true }).click();
	await expect(section.getByRole('alert')).toBeVisible();
	await expect(field).toBeVisible();
	await expect(field).toHaveValue('123456');
	await expect(section.getByText('We sent a code to')).toBeVisible();
	await expect(section.getByRole('button', { name: 'Email me a new code' })).toBeVisible();
	await close();
});
