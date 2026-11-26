import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import {
	PASSWORD,
	apiCall,
	apiSession,
	createAccount,
	reviewerSession
} from './support/accounts.ts';
import { SECURE_ORIGIN } from './support/origins.ts';

// Calendar files (plan item 4.1): made by the web from the event or plan, no calendar service.
const ORIGIN = SECURE_ORIGIN;
test.use({ baseURL: ORIGIN, ignoreHTTPSErrors: true });

const SOURCE = { source_url: 'https://example.org/calendar', checked_on: '2026-11-01' };

async function signIn(page: Page, email: string, returnTo: string) {
	await page.goto(`/sign-in?returnTo=${encodeURIComponent(returnTo)}`);
	await page.getByLabel('Email', { exact: true }).fill(email);
	await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(`${ORIGIN}${returnTo}`);
}

async function created(path: string, bearer: string, body: unknown): Promise<{ id: string }> {
	const response = await apiCall('POST', path, { bearer, body });
	expect(response.status, `${path}: ${await response.clone().text()}`).toBeLessThan(300);
	return (await response.json()) as { id: string };
}

/**
 * The file behind a calendar link, as the browser would get it. Fetched rather than clicked:
 * Safari on a phone hands an .ics link to the Calendar app instead of downloading it.
 */
async function download(page: Page, link: ReturnType<Page['getByRole']>): Promise<string> {
	const href = await link.getAttribute('href');
	expect(await link.getAttribute('download')).not.toBeNull();
	const response = await page.request.get(href!);
	expect(response.status()).toBe(200);
	expect(response.headers()['content-type']).toBe('text/calendar; charset=utf-8');
	expect(response.headers()['content-disposition']).toMatch(/^attachment; filename="[a-z0-9-]+\.ics"$/);
	return response.text();
}

test('an event and a plan download as calendar files', async ({ page }) => {
	const tag = randomBytes(3).toString('hex');
	const reviewer = await reviewerSession();
	const provider = await created('/directory/providers', reviewer, {
		name: `Calendar Org ${tag}`,
		kind: 'organization',
		...SOURCE,
		publish: true
	});
	const event = await created('/directory/opportunities', reviewer, {
		title: `New year boogie, ${tag}`,
		category: 'boogie',
		provider_id: provider.id,
		country: 'PT',
		location_note: 'Evora airfield',
		starts_on: '2027-12-30',
		ends_on: '2028-01-01',
		time_zone: 'Europe/Lisbon',
		registration_url: 'https://example.org/register',
		...SOURCE
	});
	for (const next of ['review', 'published']) {
		await created(`/directory/opportunities/${event.id}/status`, reviewer, { status: next });
	}

	// Anyone can take a public event into their calendar.
	await page.goto(`/events/${event.id}`);
	const ics = await download(page, page.getByRole('link', { name: 'Add to your calendar' }));
	expect(ics).toMatch(/^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/);
	expect(ics).toContain(`SUMMARY:New year boogie\\, ${tag}\r\n`);
	expect(ics).toContain('DTSTART;VALUE=DATE:20271230\r\nDTEND;VALUE=DATE:20280102\r\n');
	expect(ics).toContain('LOCATION:Evora airfield\\, Portugal\r\n');
	expect(ics).toContain(`UID:event-${event.id}@load-organiser\r\n`);

	// A plan is private: its file comes only with the owner's session.
	const email = await createAccount({ label: 'calendar' });
	const bearer = await apiSession(email);
	expect((await apiCall('PUT', `/saved/${event.id}`, { bearer })).status).toBeLessThan(300);
	const plan = await created('/plans', bearer, {
		title: `Trip ${tag}`,
		starts_on: '2027-12-29',
		ends_on: '2028-01-02',
		note: 'Drive down; share a room',
		opportunity_id: event.id
	});
	const anonymous = await page.request.get(`/plans/${plan.id}/calendar.ics`, { maxRedirects: 0 });
	expect(anonymous.status()).toBe(303);
	expect(anonymous.headers()['location']).toContain('/sign-in');

	await signIn(page, email, '/plans');
	const planIcs = await download(
		page,
		page.getByRole('link', { name: new RegExp(`^Add to your calendar\\s*: Trip ${tag}$`) })
	);
	expect(planIcs).toContain('DESCRIPTION:Drive down\\; share a room\\n\\nEvent: New year boogie\\,');
	expect(planIcs).toContain('DTEND;VALUE=DATE:20280103\r\n');
	const saved = page.getByRole('list', { name: 'Saved events' });
	await expect(
		saved.getByRole('link', { name: new RegExp(`^Add to calendar\\s*: New year boogie, ${tag}$`) })
	).toHaveAttribute('href', `/events/${event.id}/calendar.ics`);

	// Someone else's plan is the same 404 as a missing one.
	const other = await createAccount({ label: 'calendar2' });
	await page.context().clearCookies();
	await signIn(page, other, '/plans');
	const foreign = await page.request.get(`/plans/${plan.id}/calendar.ics`);
	expect(foreign.status()).toBe(404);
});
