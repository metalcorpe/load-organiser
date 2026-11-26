import { expect, test, type Browser, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { PASSWORD, apiCall, createAccount, reviewerSession } from './support/accounts.ts';
import { openJumpSections } from './support/jump-form.ts';
import { SECURE_ORIGIN } from './support/origins.ts';

// Same production-cookie preview as the account tests.
const ORIGIN = SECURE_ORIGIN;
test.use({ baseURL: ORIGIN, ignoreHTTPSErrors: true });

async function newPerson(browser: Browser, label: string) {
	const context = await browser.newContext({ baseURL: ORIGIN, ignoreHTTPSErrors: true });
	const page = await context.newPage();
	await page.goto('/sign-in?returnTo=%2Fjumps');
	await page.getByLabel('Email', { exact: true }).fill(await createAccount({ label }));
	await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(`${ORIGIN}/jumps`);
	return { context, page };
}

async function createProfile(page: Page, name: string): Promise<string> {
	const handle = `p${randomBytes(5).toString('hex')}`;
	await page.goto('/profile/public');
	await page.getByLabel('Handle').fill(handle);
	await page.getByLabel('Display name').fill(name);
	await page.getByLabel('Anyone can find me').check();
	await page.getByRole('button', { name: 'Create profile' }).click();
	await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
	return handle;
}

/** A private jump at a new private place with a private note; returns its id. */
async function logJump(page: Page): Promise<string> {
	await page.goto('/jumps/new');
	await page.getByLabel('Place name').fill('Farm strip');
	await page.getByLabel('Country', { exact: true }).selectOption('PT');
	await page.getByRole('button', { name: 'Use this place' }).click();
	await page.getByLabel('Date', { exact: true }).fill('2026-10-10');
	await page.getByLabel('Type', { exact: true }).selectOption('freefly');
	await openJumpSections(page);
	await page.getByLabel('Notes (optional, private)').fill('secret detail');
	await page.getByRole('button', { name: 'Save private jump' }).first().click();
	await expect(page.getByText('Saved privately.')).toBeVisible();
	return page.url().split('/jumps/')[1].split('?')[0];
}

test.describe('shared jump summaries', () => {
	test('preview, publish to followers, widen to public, withdraw on edit', async ({ browser }) => {
		test.slow(); // three people, two edits; WebKit on a phone took close to 30s
		const tag = randomBytes(3).toString('hex');
		const alex = await newPerson(browser, 'poster');
		const sam = await newPerson(browser, 'reader');
		const alexHandle = await createProfile(alex.page, `Alex ${tag}`);
		await createProfile(sam.page, `Sam ${tag}`);
		const visitor = await (
			await browser.newContext({ baseURL: ORIGIN, ignoreHTTPSErrors: true })
		).newPage();

		const jumpId = await logJump(alex.page);
		await expect(alex.page.getByText('Private: not shared with anyone.')).toBeVisible();
		await alex.page.getByRole('link', { name: 'Share a summary of this jump' }).click();
		// The page opens on a preview of the plain defaults (nothing shared before): followers,
		// the jump type, and one Publish.
		await expect(alex.page.getByRole('heading', { name: 'Preview' })).toBeVisible();
		await expect(alex.page.getByRole('article')).toContainText('Freefly');
		await expect(alex.page.getByRole('button', { name: 'Publish' })).toHaveCount(1);
		await alex.page.getByText('Change what is shared').click();
		// A private place is never shared.
		await expect(alex.page.getByLabel(/Dropzone \(only a listed dropzone/)).toBeDisabled();
		await alex.page.getByLabel(/Caption/).fill(`Sunset load ${tag}`);
		await expect(alex.page.getByLabel('Approved followers', { exact: true })).toBeChecked();
		// Public says where else the jump appears.
		await expect(alex.page.getByLabel('Public', { exact: true })).toHaveAccessibleDescription(
			/also appears on the dropzone's page/
		);
		await alex.page.getByRole('button', { name: 'Update preview' }).click();
		const preview = alex.page.getByRole('article');
		await expect(preview).toContainText('Freefly');
		await expect(preview).toContainText('Not published yet');
		await expect(preview).not.toContainText('secret detail');
		await alex.page.getByRole('button', { name: 'Publish' }).click();
		await expect(alex.page.getByText('Published.', { exact: true })).toBeVisible();
		const postHref = await alex.page
			.getByRole('article')
			.getByRole('link', { name: /^Jump on / })
			.getAttribute('href');
		expect(postHref).toMatch(/^\/posts\//);

		// Follower-only: a signed-out visitor sees neither the list entry nor the post.
		await visitor.goto(`/people/${alexHandle}`);
		await expect(visitor.getByText('Nothing shared that you can see.')).toBeVisible();
		expect((await visitor.goto(postHref!))?.status()).toBe(404);

		// Sam is approved and then sees the post shared before the approval.
		await sam.page.goto(`/people/${alexHandle}`);
		await sam.page.getByRole('button', { name: 'Ask to follow' }).click();
		await alex.page.goto('/people');
		await alex.page
			.getByRole('list', { name: 'Follow requests' })
			.getByRole('button', { name: 'Approve' })
			.click();
		await sam.page.goto(`/people/${alexHandle}`);
		await expect(sam.page.getByRole('list', { name: 'Shared jumps' })).toContainText(
			`Sunset load ${tag}`
		);

		// Widened to public: the visitor can read it, never the private note.
		await alex.page.goto(`/jumps/${jumpId}/share`);
		await alex.page.getByLabel('Public', { exact: true }).check();
		await alex.page.getByRole('button', { name: 'Change audience' }).click();
		await expect(alex.page.getByText('Audience changed.')).toBeVisible();
		await visitor.goto(postHref!);
		await expect(visitor.getByText(`Sunset load ${tag}`)).toBeVisible();
		await expect(visitor.locator('#main')).not.toContainText('secret detail');
		await expect(visitor.locator('#main')).not.toContainText('Farm strip');

		// Editing a private note leaves it; editing the shared type withdraws it.
		await alex.page.goto(`/jumps/${jumpId}`);
		await openJumpSections(alex.page);
		await alex.page.getByLabel('Notes (optional, private)').fill('another secret');
		await alex.page.getByRole('button', { name: 'Save changes' }).first().click();
		await expect(alex.page.getByText('Saved privately.')).toBeVisible();
		expect((await visitor.goto(postHref!))?.status()).toBe(200);
		await alex.page.getByLabel('Type', { exact: true }).selectOption('angle');
		await alex.page.getByRole('button', { name: 'Save changes' }).first().click();
		await expect(alex.page.getByRole('list', { name: 'History' })).toContainText(
			'Post withdrawn: you changed a value it shared'
		);
		await expect(alex.page.getByText('Private: not shared with anyone.')).toBeVisible();
		expect((await visitor.goto(postHref!))?.status()).toBe(404);
		await expect(visitor.getByText('This page is unavailable.')).toBeVisible();

		await Promise.all([alex.context.close(), sam.context.close(), visitor.context().close()]);
	});

	test('share right after saving: profile first, back to the share, remembered choices', async ({
		browser
	}) => {
		test.slow(); // two jumps, a profile and two publishes
		const tag = randomBytes(3).toString('hex');
		const sharer = await newPerson(browser, 'sharer');
		const { page } = sharer;
		const first = await logJump(page);
		// The saved confirmation offers Share.
		await page.getByRole('status').getByRole('link', { name: 'Share', exact: true }).click();
		await expect(page.getByRole('heading', { name: 'Create a public profile first' })).toBeVisible();
		await page.getByRole('link', { name: 'Create your public profile' }).click();
		await page.getByLabel('Handle').fill(`s${randomBytes(5).toString('hex')}`);
		await page.getByLabel('Display name').fill(`Sharer ${tag}`);
		// A new profile starts at the link level; public posts need "Anyone can find me".
		await expect(page.getByLabel('People with my link can ask to follow')).toBeChecked();
		await page.getByLabel('Anyone can find me').check();
		await page.getByRole('button', { name: 'Create profile' }).click();
		// Back to the share it started from, on a preview with one Publish.
		await expect(page).toHaveURL(/\/jumps\/[0-9a-f-]+\/share$/);
		await expect(page.getByRole('heading', { name: 'Preview' })).toBeVisible();
		await page.getByText('Change what is shared').click();
		await page.getByLabel('Public', { exact: true }).check();
		await page.getByRole('button', { name: 'Update preview' }).click();
		await expect(page.getByText(/^Public: Anyone/)).toBeVisible();
		await page.getByRole('button', { name: 'Publish' }).click();
		await expect(page.getByText('Published.', { exact: true })).toBeVisible();

		// The next jump's share opens on the remembered audience and parts.
		await page.goto(`/jumps/${first}`);
		await page.getByRole('link', { name: 'Log the next jump' }).click();
		await page.getByRole('button', { name: 'Save private jump' }).first().click();
		await expect(page.getByText('Saved privately.')).toBeVisible();
		await page.getByRole('status').getByRole('link', { name: 'Share', exact: true }).click();
		await expect(page.getByText(/It starts from your last share: public, with jump type\./)).toBeVisible();
		await expect(page.getByRole('article')).toContainText('Freefly');
		await page.getByRole('button', { name: 'Publish' }).click();
		await expect(page.getByText('Published.', { exact: true })).toBeVisible();
		await expect(page.getByRole('article')).toContainText('Public');
		await sharer.context.close();
	});

	test('Friends leads a newcomer to a profile first, then back to finding people', async ({
		browser
	}) => {
		const newcomer = await newPerson(browser, 'friendsnew');
		await newcomer.page.goto('/activity');
		const start = newcomer.page.getByRole('region', { name: 'Start with a public profile' });
		await expect(start).toContainText('To ask to follow someone you need a public profile');
		// Looking around is still possible.
		await expect(start.getByRole('link', { name: 'Look for people first' })).toHaveAttribute(
			'href',
			'/people'
		);
		await start.getByRole('link', { name: 'Create your public profile' }).click();
		await newcomer.page.getByLabel('Handle').fill(`n${randomBytes(5).toString('hex')}`);
		await newcomer.page.getByLabel('Display name').fill('Newcomer');
		await newcomer.page.getByRole('button', { name: 'Create profile' }).click();
		// Saved, and on to finding people.
		await expect(newcomer.page).toHaveURL(`${ORIGIN}/people`);
		await expect(newcomer.page.getByLabel('Find people by handle or name')).toBeVisible();
		await newcomer.page.goto('/activity');
		await expect(newcomer.page.getByRole('region', { name: 'Find people you jump with' })).toBeVisible();
		await newcomer.context.close();
	});

	test('the feed and dropzone activity show only what each reader may see', async ({ browser }) => {
		test.slow(); // three readers and four audience changes; close to 30s on WebKit
		const tag = randomBytes(3).toString('hex');
		const name = `Fd${tag} Skydive`;
		const created = await apiCall('POST', '/directory/venues', {
			bearer: await reviewerSession(),
			body: { name, country: 'ES', source_url: 'https://example.org/dz', checked_on: '2026-11-01' }
		});
		expect(created.status).toBe(201);
		const venueId = ((await created.json()) as { id: string }).id;
		const alex = await newPerson(browser, 'feedposter');
		const sam = await newPerson(browser, 'feedreader');
		const alexHandle = await createProfile(alex.page, `Alex ${tag}`);
		await createProfile(sam.page, `Sam ${tag}`);
		const visitor = await (
			await browser.newContext({ baseURL: ORIGIN, ignoreHTTPSErrors: true })
		).newPage();

		// The Friends tab's page is called Friends; with a profile and following no one yet, it
		// leads to Find people.
		await sam.page.goto('/activity');
		await expect(sam.page).toHaveTitle('Friends · Load Organiser');
		await expect(sam.page.getByRole('heading', { level: 1 })).toHaveText('Friends');
		const noOne = sam.page.getByRole('region', { name: 'Find people you jump with' });
		await expect(noOne.getByRole('link', { name: 'Find people' })).toHaveAttribute('href', '/people');
		await sam.page.goto(`/people/${alexHandle}`);
		await sam.page.getByRole('button', { name: 'Ask to follow' }).click();
		// Asked, not approved: waiting, told apart from following, with whom it is waiting on.
		await sam.page.goto('/activity');
		await expect(sam.page.getByRole('region', { name: 'Waiting for approval' })).toBeVisible();
		await expect(
			sam.page.getByRole('list', { name: 'Waiting for approval' }).getByRole('link', { name: `Alex ${tag}` })
		).toBeVisible();
		// Alex follows no one, and on a phone still sees the waiting request on Friends.
		await alex.page.setViewportSize({ width: 390, height: 844 });
		await alex.page.goto('/activity');
		await expect(alex.page.getByRole('region', { name: 'Find people you jump with' })).toBeVisible();
		await expect(alex.page.getByRole('link', { name: '1 follow request waiting' })).toBeVisible();
		await expect(
			alex.page.getByRole('link', { name: 'Requests, followers and blocking' })
		).toBeVisible();
		await alex.page.goto('/people');
		await alex.page
			.getByRole('list', { name: 'Follow requests' })
			.getByRole('button', { name: 'Approve' })
			.click();

		// Alex logs a jump at the listed dropzone and shares it publicly, venue included.
		await alex.page.goto('/jumps/new');
		await alex.page.getByLabel('Search listed dropzones').fill(name.slice(0, 12));
		await alex.page.getByRole('button', { name: 'Search' }).click();
		await alex.page.getByRole('link', { name }).click();
		await alex.page.getByLabel('Date', { exact: true }).fill('2026-08-15');
		await alex.page.getByLabel('Type', { exact: true }).selectOption('wingsuit');
		await alex.page.getByRole('button', { name: 'Save private jump' }).first().click();
		await expect(alex.page.getByText('Saved privately.')).toBeVisible();
		await alex.page.getByRole('link', { name: 'Share a summary of this jump' }).click();
		await alex.page.getByText('Change what is shared').click();
		await alex.page.getByLabel('Dropzone', { exact: true }).check();
		await alex.page.getByLabel(/Caption/).fill(`Big way ${tag}`);
		await alex.page.getByLabel('Public', { exact: true }).check();
		await alex.page.getByRole('button', { name: 'Update preview' }).click();
		await alex.page.getByRole('button', { name: 'Publish' }).click();
		await expect(alex.page.getByText('Published.', { exact: true })).toBeVisible();

		const feed = sam.page.getByRole('list', { name: 'Shared jumps' });
		await sam.page.goto('/activity');
		await expect(feed).toContainText(`Big way ${tag}`);
		// Find people stays in reach above the feed.
		await expect(sam.page.getByRole('link', { name: 'Find people' })).toHaveAttribute('href', '/people');
		await expect(feed).toContainText('Jump on 15 August 2026');
		const here = visitor.getByRole('list', { name: 'Shared jumps here' });
		await visitor.goto(`/dz/${venueId}`);
		await expect(here).toContainText(`Big way ${tag}`);

		// Narrowed to followers: gone for the visitor, still there for Sam.
		await alex.page.getByLabel('Approved followers', { exact: true }).check();
		await alex.page.getByRole('button', { name: 'Change audience' }).click();
		await expect(alex.page.getByText('Audience changed.')).toBeVisible();
		await visitor.goto(`/dz/${venueId}`);
		// A guest with nothing public to see gets no empty section at all.
		await expect(visitor.getByRole('heading', { name: 'Shared jumps here' })).toHaveCount(0);
		await expect(visitor.getByText('No shared jumps here')).toHaveCount(0);
		await sam.page.goto(`/dz/${venueId}`);
		await expect(sam.page.getByRole('list', { name: 'Shared jumps here' })).toContainText(
			`Big way ${tag}`
		);

		// Unpublished: gone from the feed too.
		await alex.page.getByLabel('Unpublish this post').check();
		await alex.page.getByRole('button', { name: 'Unpublish' }).click();
		await expect(alex.page.getByText('Unpublished.', { exact: false })).toBeVisible();
		// Following someone who shares nothing is told apart from following no one, without
		// the setup steps again.
		await sam.page.goto('/activity');
		const nothing = sam.page.getByRole('region', { name: 'No shared jumps yet' });
		await expect(nothing).toBeVisible();
		await expect(nothing.getByRole('link')).toHaveCount(0);
		await expect(sam.page.getByRole('list', { name: 'Waiting for approval' })).toHaveCount(0);

		await Promise.all([alex.context.close(), sam.context.close(), visitor.context().close()]);
	});
});
