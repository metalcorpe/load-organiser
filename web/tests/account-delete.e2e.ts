import { expect, test } from '@playwright/test';
import { confirmationCode, signInByCode, uniqueEmail } from './support/accounts.ts';
import { SECURE_ORIGIN } from './support/origins.ts';

// The delete-account form (Superforms, the forms spike): the enhanced post carries the code as typed.
const ORIGIN = SECURE_ORIGIN;
test.use({ baseURL: ORIGIN, ignoreHTTPSErrors: true });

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
