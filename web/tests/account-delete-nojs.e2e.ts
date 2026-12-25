import { expect, test } from '@playwright/test';
import { randomInt } from 'node:crypto';
import { confirmationCode, signInByCode, uniqueEmail } from './support/accounts.ts';
import { SECURE_ORIGIN } from './support/origins.ts';

// The delete-account form (Superforms, the forms spike) without JavaScript: a plain post gets the
// same errors from the server and still deletes the account.
const ORIGIN = SECURE_ORIGIN;
test.use({ baseURL: ORIGIN, ignoreHTTPSErrors: true });

test('delete account works with JavaScript off', async ({ page, browser }) => {
	const email = uniqueEmail('nojsdelete');
	await signInByCode(page, email, '/profile/account');
	const nojs = await browser.newContext({
		baseURL: ORIGIN,
		storageState: await page.context().storageState(),
		javaScriptEnabled: false,
		ignoreHTTPSErrors: true,
		// Its own client address, as the shared sign-in helpers give each page (per-IP limits).
		extraHTTPHeaders: { 'cf-connecting-ip': `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}` }
	});
	const plain = await nojs.newPage();
	await plain.goto('/profile/account');
	const section = plain.getByRole('region', { name: 'Delete account' });

	await section.getByRole('button', { name: 'Delete account' }).click();
	await expect(plain.getByRole('alert')).toContainText('Tick the box');
	await section.getByLabel('Delete my account and records').check();
	await section.getByRole('button', { name: 'Delete account' }).click();
	await expect(plain.getByRole('alert')).toContainText('Enter the code from the email.');
	// The box stays ticked after the round trip (the server sends the posted values back).
	await expect(section.getByLabel('Delete my account and records')).toBeChecked();

	const code = await confirmationCode(plain, 'Delete account', email);
	await section.getByLabel('Code from the email').fill(code);
	await section.getByLabel('Delete my account and records').check();
	await section.getByRole('button', { name: 'Delete account' }).click();
	await expect(plain).toHaveURL(`${ORIGIN}/sign-in?notice=account-deleted`);
	await nojs.close();
});

test('with JavaScript on, the typed code reaches the server', async ({ page }) => {
	const email = uniqueEmail('jsdelete');
	await signInByCode(page, email, '/profile/account');
	const section = page.getByRole('region', { name: 'Delete account' });
	const code = await confirmationCode(page, 'Delete account', email);
	await section.getByLabel('Code from the email').fill(` ${code} `);
	await section.getByLabel('Delete my account and records').check();
	const posted = page.waitForRequest((r) => r.method() === 'POST' && r.url().includes('?/deleteAccount'));
	await section.getByRole('button', { name: 'Delete account' }).click();
	// Superforms' enhanced post (a fetch, not a navigation) carries the field as typed.
	const request = await posted;
	expect(request.resourceType()).toBe('fetch');
	expect(new URLSearchParams(request.postData() ?? '').get('code')?.trim()).toBe(code);
	await expect(page).toHaveURL(`${ORIGIN}/sign-in?notice=account-deleted`);
});
