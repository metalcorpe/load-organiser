import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { apiCall, apiSession, createAccount, signInByCode } from './support/accounts.ts';
import { openJumpSections } from './support/jump-form.ts';
import { SECURE_ORIGIN } from './support/origins.ts';

// Same production-cookie preview as the account tests.
const ORIGIN = SECURE_ORIGIN;
test.use({ baseURL: ORIGIN, ignoreHTTPSErrors: true });

/** Signs in with an emailed code and checks it lands on `returnTo`, query included. */
async function signIn(page: Page, email: string, returnTo = '/jumps') {
	await signInByCode(page, email, returnTo);
	await expect(page).toHaveURL(`${ORIGIN}${returnTo}`);
}

const guardReady = (page: Page) =>
	expect(page.locator('html[data-form-guard="ready"]')).toHaveCount(1);

/** A private place made through the API; returns its id. */
async function place(secret: string, name: string): Promise<string> {
	const response = await apiCall('POST', '/places', { bearer: secret, body: { name, country: 'PT' } });
	expect(response.status).toBe(201);
	return ((await response.json()) as { id: string }).id;
}

async function jumpCount(secret: string): Promise<number> {
	const response = await apiCall('GET', '/jumps?limit=50', { bearer: secret });
	return ((await response.json()) as { items: unknown[] }).items.length;
}

test.describe('a jump entry kept on the device', () => {
	test('survives a reload and Change place, says it is unsent, and goes once saved', async ({
		page
	}) => {
		const email = await createAccount({ label: 'draft' });
		const secret = await apiSession(email);
		const first = await place(secret, 'North strip');
		await place(secret, 'South strip');
		await signIn(page, email, `/jumps/new?place=${first}`);
		await guardReady(page);
		await page.getByLabel('Date', { exact: true }).fill('2026-10-10');
		await page.getByLabel('Type', { exact: true }).selectOption('freefly');
		await openJumpSections(page);
		await page.getByLabel('Notes (optional, private)').fill('Kept while the signal drops.');

		await page.reload();
		await guardReady(page);
		await expect(page.getByRole('heading', { name: 'Not saved yet' })).toBeVisible();
		await expect(page.getByLabel('Date', { exact: true })).toHaveValue('2026-10-10');
		await expect(page.getByLabel('Type', { exact: true })).toHaveValue('freefly');
		await expect(page.locator('form details.section').last()).toContainText('Filled in: notes');

		// Change place: the picker says a jump is waiting; another place carries it there.
		await page.getByRole('link', { name: 'Change place' }).click();
		await expect(page.getByRole('heading', { name: 'A jump not saved yet' })).toBeVisible();
		await expect(page.getByText('You were entering a jump at North strip')).toBeVisible();
		await page.getByRole('link', { name: /South strip/ }).first().click();
		await expect(page.getByText('South strip', { exact: true })).toBeVisible();
		await guardReady(page);
		await expect(page.getByLabel('Type', { exact: true })).toHaveValue('freefly');
		await openJumpSections(page);
		await expect(page.getByLabel('Notes (optional, private)')).toHaveValue(
			'Kept while the signal drops.'
		);

		await page.getByRole('button', { name: 'Save private jump' }).first().click();
		await expect(page.getByText('Saved privately.')).toBeVisible();
		await page.goto('/jumps/new');
		await guardReady(page);
		await expect(page.getByRole('heading', { name: 'A jump not saved yet' })).toHaveCount(0);
		expect(await jumpCount(secret)).toBe(1);
	});

	test('a kept tandem brings back its role after a reload', async ({ page }) => {
		const email = await createAccount({ label: 'draft-tandem' });
		const secret = await apiSession(email);
		const strip = await place(secret, 'Tandem kept strip');
		await signIn(page, email, `/jumps/new?place=${strip}`);
		await guardReady(page);
		await page.getByLabel('Type', { exact: true }).selectOption('tandem');
		await page.getByRole('radio', { name: 'Passenger' }).check();

		await page.reload();
		await guardReady(page);
		await expect(page.getByRole('heading', { name: 'Not saved yet' })).toBeVisible();
		await expect(page.getByLabel('Type', { exact: true })).toHaveValue('tandem');
		await expect(page.getByRole('radio', { name: 'Passenger' })).toBeChecked();
		await page.getByRole('button', { name: 'Save private jump' }).first().click();
		await expect(page.getByText('Saved privately.')).toBeVisible();
		await expect(page.getByText(/^Tandem \(passenger\) · /)).toBeVisible();
	});

	test('a resend after a lost answer returns the jump already saved, not a second one', async ({
		page,
		context
	}) => {
		const email = await createAccount({ label: 'draft-resend' });
		const secret = await apiSession(email);
		const strip = await place(secret, 'Lost signal strip');
		await signIn(page, email, `/jumps/new?place=${strip}`);
		await guardReady(page);
		await page.getByLabel('Date', { exact: true }).fill('2026-10-11');
		await page.getByLabel('Type', { exact: true }).selectOption('belly');

		// The save reaches the server, but its answer never reaches the phone.
		await page.route('**/jumps/new?**', async (route) => {
			if (route.request().method() !== 'POST') return route.continue();
			await route.fetch({ maxRedirects: 0 });
			await route.abort('internetdisconnected');
		});
		await page.getByRole('button', { name: 'Save private jump' }).first().click().catch(() => {});
		await expect.poll(() => jumpCount(secret)).toBe(1);
		await page.unroute('**/jumps/new?**');
		// route.fetch shares the browser's cookie jar; a lost answer brings no cookie either.
		await context.clearCookies({ name: 'organiser_jump_saved' });

		await page.goto(`/jumps/new?place=${strip}`);
		await guardReady(page);
		await expect(page.getByRole('heading', { name: 'Not saved yet' })).toBeVisible();
		await page.getByRole('button', { name: 'Save private jump' }).first().click();
		await expect(page.getByText('Saved privately.')).toBeVisible();
		expect(await jumpCount(secret)).toBe(1);
	});

	test('can be discarded, and is never shown to another account', async ({ page, context }) => {
		const email = await createAccount({ label: 'draft-owner' });
		const secret = await apiSession(email);
		const strip = await place(secret, 'Shared phone strip');
		await signIn(page, email, `/jumps/new?place=${strip}`);
		await guardReady(page);
		await page.getByLabel('Type', { exact: true }).selectOption('wingsuit');

		// Another account signs in on the same browser (the session just ended).
		await context.clearCookies();
		const other = await createAccount({ label: 'draft-other' });
		await signIn(page, other, '/jumps/new');
		await guardReady(page);
		await expect(page.getByRole('heading', { name: 'A jump not saved yet' })).toHaveCount(0);
		await expect(page.getByText('Shared phone strip')).toHaveCount(0);

		// Back as the owner: the draft is there and can be discarded.
		await context.clearCookies();
		await signIn(page, email, `/jumps/new?place=${strip}`);
		await guardReady(page);
		await expect(page.getByLabel('Type', { exact: true })).toHaveValue('wingsuit');
		await page.getByRole('button', { name: 'Discard this draft' }).click();
		await expect(page.getByRole('heading', { name: 'Not saved yet' })).toHaveCount(0);
		await guardReady(page);
		await expect(page.getByLabel('Type', { exact: true })).toHaveValue('unspecified');
	});
});

test.describe('refused saves keep what was typed', () => {
	test('a plan, a private place and a service entry', async ({ page }) => {
		const email = await createAccount({ label: 'keep-typed' });
		const secret = await apiSession(email);
		const plan = await apiCall('POST', '/plans', {
			bearer: secret,
			body: { title: 'Spring camp', starts_on: '2027-04-01', ends_on: '2027-04-05' }
		});
		expect(plan.status).toBe(201);
		await signIn(page, email, '/plans');
		await guardReady(page);

		// Plan: the last day before the first is refused; the editor stays open as typed.
		await page.getByText('Edit or delete').click();
		await page.getByLabel('Title', { exact: true }).first().fill('Spring camp, longer');
		await page.getByLabel('Last day').first().fill('2027-03-01');
		await page.getByLabel('Note').first().fill('Bring the camera mount.');
		await page.getByRole('button', { name: 'Save changes' }).click();
		await expect(page.getByRole('alert')).toBeVisible();
		await expect(page.getByLabel('Last day').first()).toBeFocused();
		await expect(page.getByLabel('Title', { exact: true }).first()).toHaveValue('Spring camp, longer');
		await expect(page.getByLabel('Note').first()).toHaveValue('Bring the camera mount.');

		// Private place: no country chosen; the name stays.
		await page.goto('/places');
		await guardReady(page);
		await page.getByLabel('Name', { exact: true }).first().fill('Hilltop field');
		await page.getByRole('button', { name: 'Save place' }).click();
		await expect(page.getByRole('alert')).toBeVisible();
		await expect(page.getByLabel('Name', { exact: true }).first()).toHaveValue('Hilltop field');

		// Service entry: a date in the future; everything else stays.
		const component = await apiCall('POST', '/gear/components', {
			bearer: secret,
			body: { client_key: randomUUID(), kind: 'reserve', label: 'Reserve' }
		});
		const id = ((await component.json()) as { component: { id: string } }).component.id;
		await page.goto(`/gear/${id}`);
		await guardReady(page);
		await page.getByLabel('Service', { exact: true }).selectOption('repack');
		await page.getByLabel('Done on', { exact: true }).fill('2099-01-01');
		await page.getByLabel('Done by (optional)').fill('Rigger at the DZ');
		await page.getByLabel('Notes (optional)').last().fill('Seal 42');
		await page.getByRole('button', { name: 'Add service entry' }).click();
		await expect(page.getByLabel('Done on', { exact: true })).toBeFocused();
		await expect(page.getByLabel('Service', { exact: true })).toHaveValue('repack');
		await expect(page.getByLabel('Done by (optional)')).toHaveValue('Rigger at the DZ');
		await expect(page.getByLabel('Notes (optional)').last()).toHaveValue('Seal 42');
	});
});

test.describe('usual rig', () => {
	test('is ticked on a new jump and named in the folded summary', async ({ page }) => {
		const email = await createAccount({ label: 'usual-rig' });
		const secret = await apiSession(email);
		const main = await apiCall('POST', '/gear/components', {
			bearer: secret,
			body: { client_key: randomUUID(), kind: 'main', label: 'Sabre 170' }
		});
		const mainId = ((await main.json()) as { component: { id: string } }).component.id;
		await apiCall('POST', '/gear/components', {
			bearer: secret,
			body: { client_key: randomUUID(), kind: 'main', label: 'Spare main' }
		});
		const rig = await apiCall('POST', '/gear/rigs', {
			bearer: secret,
			body: { client_key: randomUUID(), label: 'Blue rig' }
		});
		const rigId = ((await rig.json()) as { id: string }).id;
		await apiCall('POST', `/gear/components/${mainId}/rig`, {
			bearer: secret,
			body: { rig_id: rigId, on: '2026-01-01' }
		});
		const strip = await place(secret, 'Usual strip');

		await signIn(page, email, '/gear');
		await guardReady(page);
		await page.getByRole('button', { name: 'Mark as usual: Blue rig' }).click();
		await expect(page.getByText('Usual rig set.')).toBeVisible();
		await expect(page.getByRole('list', { name: 'Rigs' })).toContainText('Blue rig · Usual rig');

		await page.goto(`/jumps/new?place=${strip}`);
		await guardReady(page);
		const equipment = page.locator('form details.section').nth(1);
		await expect(equipment).not.toHaveAttribute('open', '');
		await expect(equipment).toContainText('Filled in: usual rig (Blue rig)');
		await openJumpSections(page);
		await expect(page.getByLabel(/Sabre 170/)).toBeChecked();
		await expect(page.getByLabel(/Spare main/)).not.toBeChecked();
		// This time the spare: the summary stops naming the usual rig.
		await page.getByLabel(/Sabre 170/).uncheck();
		await page.getByLabel(/Spare main/).check();
		await expect(equipment).toContainText('Filled in: 1 item of gear');
		await page.getByLabel('Date', { exact: true }).fill('2026-10-12');
		await page.getByRole('button', { name: 'Save private jump' }).first().click();
		await expect(page.getByText('Saved privately.')).toBeVisible();

		// "Log the next jump" carries the previous jump's gear, not the usual rig.
		await page.getByRole('link', { name: 'Log the next jump' }).click();
		await guardReady(page);
		await openJumpSections(page);
		await expect(page.getByLabel(/Spare main/)).toBeChecked();
		await expect(page.getByLabel(/Sabre 170/)).not.toBeChecked();

		// Unmarked: a new jump starts with nothing ticked again.
		await page.goto('/gear');
		await page.getByRole('button', { name: 'Not my usual rig: Blue rig' }).click();
		await expect(page.getByText('No usual rig')).toBeVisible();
		await page.goto(`/jumps/new?place=${strip}`);
		await guardReady(page);
		await openJumpSections(page);
		await expect(page.getByLabel(/Sabre 170/)).not.toBeChecked();
	});
});
