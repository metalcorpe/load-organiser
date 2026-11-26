import { randomBytes, randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import {
	PASSWORD,
	apiCall,
	apiSession,
	createAccount,
	reviewerSession
} from './support/accounts.ts';
import { SECURE_ORIGIN } from './support/origins.ts';

// Same production-cookie preview as the account tests.
const ORIGIN = SECURE_ORIGIN;
test.use({ baseURL: ORIGIN, ignoreHTTPSErrors: true });

const SOURCE = { source_url: 'https://example.org/attention', checked_on: '2026-11-01' };

async function signIn(page: Page, email: string, returnTo: string) {
	await page.goto(`/sign-in?returnTo=${encodeURIComponent(returnTo)}`);
	await page.getByLabel('Email', { exact: true }).fill(email);
	await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(`${ORIGIN}${returnTo}`);
}

const pad = (n: number) => String(n).padStart(2, '0');
/** The local calendar day `offset` days from today, as YYYY-MM-DD. */
function day(offset: number): string {
	const d = new Date();
	d.setDate(d.getDate() + offset);
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function created(path: string, bearer: string, body: unknown): Promise<{ id: string }> {
	const response = await apiCall('POST', path, { bearer, body });
	expect(response.status, `${path}: ${await response.clone().text()}`).toBeLessThan(300);
	return (await response.json()) as { id: string };
}

async function profile(bearer: string, handle: string) {
	const made = await apiCall('PUT', '/me/profile', {
		bearer,
		body: { handle, display_name: handle, discoverable: true }
	});
	expect(made.status).toBeLessThan(300);
}

/** A published listing, then cancelled. */
async function cancelledListing(title: string, start: string, end: string): Promise<string> {
	const reviewer = await reviewerSession();
	const provider = await created('/directory/providers', reviewer, {
		name: `${title} Org`,
		kind: 'organization',
		...SOURCE,
		publish: true
	});
	const item = await created('/directory/opportunities', reviewer, {
		title,
		category: 'boogie',
		provider_id: provider.id,
		country: 'PT',
		location_note: 'Evora airfield',
		starts_on: start,
		ends_on: end,
		time_zone: 'Europe/Lisbon',
		registration_url: 'https://example.org/register',
		...SOURCE
	});
	for (const status of ['review', 'published', 'cancelled']) {
		await created(`/directory/opportunities/${item.id}/status`, reviewer, { status });
	}
	return item.id;
}

test.describe('what is waiting', () => {
	test('dots on the tabs say in words what waits; Friends lists changes and requests', async ({
		page
	}) => {
		const tag = randomBytes(3).toString('hex');
		const email = await createAccount({ label: 'waiting' });
		const bearer = await apiSession(email);
		const handle = `wait${tag}`;
		await profile(bearer, handle);
		// Gear overdue: an AAD service date two days ago.
		const aad = (
			(await created('/gear/components', bearer, {
				client_key: randomUUID(),
				kind: 'aad',
				label: 'Cypres 2'
			})) as unknown as { component: { id: string } }
		).component;
		await created(`/gear/components/${aad.id}/service`, bearer, {
			client_key: randomUUID(),
			kind: 'aad_service',
			done_on: day(-400),
			due_on: day(-2)
		});
		// Someone asks to follow.
		const asker = await apiSession(await createAccount({ label: 'asker' }));
		await profile(asker, `ask${tag}`);
		expect((await apiCall('POST', `/people/${handle}/follow`, { bearer: asker })).status).toBeLessThan(300);
		// A plan for an event that is then cancelled.
		const event = await cancelledListing(`Winter boogie ${tag}`, day(20), day(21));
		const plan = await created('/plans', bearer, {
			title: `Boogie trip ${tag}`,
			starts_on: day(20),
			ends_on: day(21),
			opportunity_id: event
		});

		await signIn(page, email, '/jumps');
		const tabs = page.getByRole('navigation', { name: 'Primary' });
		// Not colour alone: each dot's meaning is part of its tab's name.
		await expect(
			tabs.getByRole('link', { name: /^Logbook\s*,\s*1 gear item due soon or overdue$/ })
		).toBeVisible();
		await expect(
			tabs.getByRole('link', { name: /^Friends\s*,\s*1 follow request waiting$/ })
		).toBeVisible();
		await expect(tabs.getByRole('link', { name: 'Me', exact: true })).toBeVisible();

		await tabs.getByRole('link', { name: /^Friends/ }).click();
		const changes = page.getByRole('region', { name: 'Changes and requests' });
		await expect(changes.getByRole('link', { name: '1 follow request waiting' })).toBeVisible();
		await expect(changes.getByRole('link', { name: `Your plan: Boogie trip ${tag}` })).toHaveAttribute(
			'href',
			`/plans#plan-${plan.id}`
		);
		await expect(changes).toContainText('The event was cancelled.');

		// Answering the request takes its dot away.
		await changes.getByRole('link', { name: '1 follow request waiting' }).click();
		await page.getByRole('button', { name: 'Approve' }).click();
		await expect(tabs.getByRole('link', { name: 'Friends', exact: true })).toBeVisible();
		await expect(tabs.getByRole('link', { name: /follow request/ })).toHaveCount(0);
	});

	test('nothing waiting: no dots and no section', async ({ page }) => {
		await signIn(page, await createAccount({ label: 'calm' }), '/activity');
		const tabs = page.getByRole('navigation', { name: 'Primary' });
		for (const name of ['Explore', 'Logbook', 'Friends', 'Me']) {
			await expect(tabs.getByRole('link', { name, exact: true })).toBeVisible();
		}
		await expect(page.getByRole('region', { name: 'Changes and requests' })).toHaveCount(0);
	});
});
