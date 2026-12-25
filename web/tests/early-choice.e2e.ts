import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { apiCall, apiSession, createAccount, signInByCode } from './support/accounts.ts';
import { SECURE_ORIGIN } from './support/origins.ts';

// A choice made in a select before the app has loaded (a slow phone) is the one saved: the page
// becoming interactive must not put the select back to its first value.
const ORIGIN = SECURE_ORIGIN;
test.use({ baseURL: ORIGIN, ignoreHTTPSErrors: true });

async function slowNetwork(page: Page) {
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Network.enable');
	await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
	await cdp.send('Network.emulateNetworkConditions', {
		offline: false,
		latency: 400,
		downloadThroughput: 50_000,
		uploadThroughput: 50_000
	});
	return cdp;
}

test('a licence chosen before the app loads is the one saved', async ({ page }, info) => {
	test.skip(info.project.name !== 'pixel-7', 'one phone profile is enough for this guard');
	const email = await createAccount({ label: 'early-licence' });
	await signInByCode(page, email, '/profile');
	const cdp = await slowNetwork(page);
	await page.goto('/profile/preferences', { waitUntil: 'commit' });
	await page.getByRole('combobox', { name: 'Licence' }).selectOption({ label: 'B licence' });
	await expect(page.locator('html[data-hydrated="ready"]')).toHaveCount(0);
	await expect(page.locator('html[data-hydrated="ready"]')).toHaveCount(1, { timeout: 60_000 });
	await page.getByRole('button', { name: 'Save licence' }).click();
	await expect(page.getByText('Licence saved.')).toBeVisible({ timeout: 60_000 });
	await cdp.send('Network.emulateNetworkConditions', {
		offline: false,
		latency: 0,
		downloadThroughput: -1,
		uploadThroughput: -1
	});
	await page.reload();
	await expect(page.getByRole('combobox', { name: 'Licence' })).toHaveValue(/.+/);
	await expect(page.getByRole('combobox', { name: 'Licence' }).locator('option:checked')).toHaveText(
		'B licence'
	);
});

test('gear ticked on Add jump before the app loads is saved with the jump', async ({ page }, info) => {
	test.skip(info.project.name !== 'pixel-7', 'one phone profile is enough for this guard');
	const email = await createAccount({ label: 'early-gear' });
	const secret = await apiSession(email);
	const made = await apiCall('POST', '/gear/components', {
		bearer: secret,
		body: { client_key: randomUUID(), kind: 'main', label: 'Early Sabre' }
	});
	const gearId = ((await made.json()) as { component: { id: string } }).component.id;
	const placed = await apiCall('POST', '/places', { bearer: secret, body: { name: 'Early strip', country: 'PT' } });
	const place = ((await placed.json()) as { id: string }).id;
	await signInByCode(page, email, '/jumps');
	await slowNetwork(page);
	await page.goto(`/jumps/new?place=${place}`, { waitUntil: 'commit' });
	await expect(page.getByLabel('Date', { exact: true })).toBeVisible();
	await page.locator('form details.section > summary', { hasText: 'Equipment' }).click();
	await page.getByLabel(/Early Sabre/).check();
	await expect(page.locator('html[data-hydrated="ready"]')).toHaveCount(0);
	await expect(page.locator('html[data-hydrated="ready"]')).toHaveCount(1, { timeout: 60_000 });
	await page.getByLabel('Date', { exact: true }).fill('2026-10-14');
	await page.getByRole('button', { name: 'Save private jump' }).first().click();
	await expect(page.getByText('Saved privately.')).toBeVisible({ timeout: 60_000 });
	const list = await apiCall('GET', '/jumps?limit=5', { bearer: secret });
	const jumps = ((await list.json()) as { items: { id: string }[] }).items;
	expect(jumps).toHaveLength(1);
	const detail = await apiCall('GET', `/jumps/${jumps[0].id}`, { bearer: secret });
	const jump = ((await detail.json()) as { jump: { components: { id: string }[] } }).jump;
	expect(jump.components.map((c) => c.id)).toEqual([gearId]);
});
