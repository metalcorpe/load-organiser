import { expect, test, type Page } from '@playwright/test';
import { apiCall, apiSession, createAccount, signInByCode } from './support/accounts.ts';
import { openJumpSections } from './support/jump-form.ts';
import { SECURE_ORIGIN } from './support/origins.ts';

// Guards for the UI migration, written against today's code: Add jump keeps what a person types
// on a slow phone connection before the app has loaded, and saves with JavaScript off.
const ORIGIN = SECURE_ORIGIN;
test.use({ baseURL: ORIGIN, ignoreHTTPSErrors: true });

/** A private place made through the API; returns its id. */
async function place(secret: string, name: string): Promise<string> {
	const response = await apiCall('POST', '/places', { bearer: secret, body: { name, country: 'PT' } });
	expect(response.status).toBe(201);
	return ((await response.json()) as { id: string }).id;
}

async function signIn(page: Page, email: string, returnTo: string) {
	await signInByCode(page, email, returnTo);
	await expect(page).toHaveURL(`${ORIGIN}${returnTo}`);
}

test.describe('Add jump on a slow connection', () => {
	test('text typed before the app loads is kept', async ({ page }, info) => {
		test.skip(info.project.name !== 'pixel-7', 'one phone profile is enough for this guard');
		const email = await createAccount({ label: 'slow-signal' });
		const secret = await apiSession(email);
		const strip = await place(secret, 'Slow signal strip');
		await signIn(page, email, '/jumps');

		const cdp = await page.context().newCDPSession(page);
		await cdp.send('Network.enable');
		// Signing in cached the app's files; a first visit on a slow phone has to fetch them.
		await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
		await cdp.send('Network.emulateNetworkConditions', {
			offline: false,
			latency: 400,
			downloadThroughput: 50_000,
			uploadThroughput: 50_000
		});
		await page.goto(`/jumps/new?place=${strip}`, { waitUntil: 'commit' });
		await expect(page.getByLabel('Date', { exact: true })).toBeVisible();
		// The section holding Notes is a <details>; unfold it by hand, as the app is not loaded yet.
		await page.locator('form details.section:not([open]) > summary').last().click();
		const notes = page.getByLabel('Notes (optional, private)');
		await notes.fill('Typed before the app loaded.');
		await expect(page.locator('html[data-form-guard="ready"]')).toHaveCount(0);

		await expect(page.locator('html[data-form-guard="ready"]')).toHaveCount(1, { timeout: 60_000 });
		await openJumpSections(page);
		await expect(page.getByLabel('Notes (optional, private)')).toHaveValue(
			'Typed before the app loaded.'
		);
		await page.getByLabel('Date', { exact: true }).fill('2026-10-12');
		await page.getByLabel('Type', { exact: true }).selectOption('belly');
		await page.getByRole('button', { name: 'Save private jump' }).first().click();
		await expect(page.getByText('Saved privately.')).toBeVisible({ timeout: 60_000 });
	});
});

test.describe('Add jump without JavaScript', () => {
	test.use({ javaScriptEnabled: false });

	test('saves, and shows the server error for a bad date', async ({ page }, info) => {
		test.skip(info.project.name !== 'pixel-7', 'one phone profile is enough for this guard');
		const email = await createAccount({ label: 'no-js-add' });
		const secret = await apiSession(email);
		const strip = await place(secret, 'No script strip');
		await signIn(page, email, `/jumps/new?place=${strip}`);

		await page.getByLabel('Date', { exact: true }).fill('2026-10-13');
		await page.getByLabel('Type', { exact: true }).selectOption('freefly');
		await page.getByRole('button', { name: 'Save private jump' }).first().click();
		await expect(page.getByText('Saved privately.')).toBeVisible();

		await page.goto(`/jumps/new?place=${strip}`);
		await page.getByLabel('Date', { exact: true }).fill('');
		await page.getByLabel('Type', { exact: true }).selectOption('freefly');
		// The browser's own required-field check would stop an empty date; the server's answer is
		// what this checks, so the form is told not to validate first.
		await page.evaluate(() => {
			const form = document.getElementById('jumped_on')?.closest('form');
			if (form) form.noValidate = true;
		});
		await page.getByRole('button', { name: 'Save private jump' }).first().click();
		await expect(page.getByRole('alert')).toContainText('Enter the date and choose the jump type.');
	});
});
