import { expect, test, type Browser, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { PASSWORD, createAccount } from './support/accounts.ts';
import { SECURE_ORIGIN } from './support/origins.ts';

// Same production-cookie preview as the account tests.
const ORIGIN = SECURE_ORIGIN;
test.use({ baseURL: ORIGIN, ignoreHTTPSErrors: true });

async function signIn(page: Page, email: string, password = PASSWORD, returnTo = '/people') {
	await page.goto(`/sign-in?returnTo=${encodeURIComponent(returnTo)}`);
	await page.getByLabel('Email', { exact: true }).fill(email);
	await page.getByLabel('Password', { exact: true }).fill(password);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(`${ORIGIN}${returnTo}`);
}

async function newPerson(browser: Browser, label: string) {
	const context = await browser.newContext({ baseURL: ORIGIN, ignoreHTTPSErrors: true });
	const page = await context.newPage();
	await signIn(page, await createAccount({ label }));
	return { context, page };
}

const LEVEL = {
	public: 'Anyone can find me',
	link: 'People with my link can ask to follow',
	private: 'Only approved followers'
} as const;

async function createProfile(page: Page, name: string, level: keyof typeof LEVEL): Promise<string> {
	const handle = `e${randomBytes(5).toString('hex')}`;
	await page.goto('/profile/public');
	await page.getByLabel('Handle').fill(handle);
	await page.getByLabel('Display name').fill(name);
	await page.getByLabel('Belly / formation').check();
	// The link level is the default for a new profile.
	await expect(page.getByLabel(LEVEL.link)).toBeChecked();
	await page.getByLabel(LEVEL[level]).check();
	await page.getByRole('button', { name: 'Create profile' }).click();
	await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
	return handle;
}

test.describe('profiles and follows', () => {
	test('invite a jump buddy: link, join, create a profile, back to follow', async ({ browser }) => {
		const inviter = await newPerson(browser, 'inviter');
		const handle = await createProfile(inviter.page, 'Invite Sender', 'link');
		await inviter.page.goto('/people');
		await expect(inviter.page.getByText('people with your link can ask to follow')).toBeVisible();
		const link = await inviter.page
			.getByRole('link', { name: new RegExp(`/people/${handle}\\?invite=`) })
			.getAttribute('href');
		expect(link).toMatch(new RegExp(`^${ORIGIN}/people/${handle}\\?invite=[A-Za-z0-9_-]{16}$`));
		const path = link!.slice(ORIGIN.length);
		await expect(inviter.page.getByRole('button', { name: 'Invite jump buddies' })).toBeVisible();

		// A guest opening the link is asked to sign in or join, and comes back to the link;
		// nothing says whether the profile exists. Without the code there is nothing at all.
		const guest = await browser.newContext({ baseURL: ORIGIN, ignoreHTTPSErrors: true });
		const guestPage = await guest.newPage();
		await guestPage.goto(path);
		await expect(guestPage.getByRole('heading', { name: 'Sign in to see this profile' })).toBeVisible();
		await expect(guestPage.locator('#main')).not.toContainText('Invite Sender');
		await expect(guestPage.locator('#main').getByRole('link', { name: 'Join' })).toHaveAttribute(
			'href',
			`/register?returnTo=${encodeURIComponent(path)}`
		);
		expect((await guestPage.goto(`/people/${handle}`))?.status()).toBe(404);
		await guest.close();

		// A member without a profile: not by handle alone, but by the link; creates a profile and
		// lands back on the link, ready to follow.
		const friend = await newPerson(browser, 'invitee');
		expect((await friend.page.goto(`/people/${handle}`))?.status()).toBe(404);
		await friend.page.goto(path);
		await expect(friend.page.getByRole('heading', { name: 'Invite Sender', exact: true })).toBeVisible();
		await friend.page.getByRole('link', { name: 'Create your profile' }).click();
		await friend.page.getByLabel('Handle').fill(`f${randomBytes(5).toString('hex')}`);
		await friend.page.getByLabel('Display name').fill('Invited Friend');
		await friend.page.getByRole('button', { name: 'Create profile' }).click();
		await expect(friend.page).toHaveURL(`${ORIGIN}${path}`);
		// The follow action sits beside the name, before the shared jumps.
		const follow = friend.page.getByRole('button', { name: 'Ask to follow' });
		const shared = friend.page.getByRole('heading', { name: 'Shared jumps' });
		expect((await follow.boundingBox())!.y).toBeLessThan((await shared.boundingBox())!.y);
		await follow.click();
		await expect(friend.page.getByText('Requested; waiting for approval.')).toBeVisible();

		// A new link retires the old one for anyone not yet approved.
		await inviter.page.getByText('Make a new invite link').click();
		await inviter.page.getByRole('button', { name: 'Make a new link' }).click();
		await expect(inviter.page.getByText('New invite link made.')).toBeVisible();
		expect((await friend.page.goto(path))?.status()).toBe(404);

		await inviter.context.close();
		await friend.context.close();
	});

	test('a search refusal never moves focus, then or on a later load', async ({ browser }) => {
		const { context, page } = await newPerson(browser, 'searchfocus');
		await page.goto('/people');
		await expect(page.locator('html[data-form-guard="ready"]')).toHaveCount(1);
		await page.getByLabel('Find people by handle or name').fill('a');
		await page.getByRole('button', { name: 'Search' }).click();
		const alert = page.getByRole('alert');
		await expect(alert).toBeVisible();
		await expect(alert).not.toBeFocused();
		// The same refusal is on the page again after a reload: still an ordinary visit.
		await page.reload();
		await expect(page.locator('html[data-form-guard="ready"]')).toHaveCount(1);
		await expect(page.getByRole('alert')).toBeVisible();
		await expect(page.getByRole('alert')).not.toBeFocused();
		await context.close();
	});

	test('a refused field is marked invalid, described by the error and focused', async ({ browser }) => {
		const { context, page } = await newPerson(browser, 'fielderror');
		await page.goto('/profile/public');
		await expect(page.locator('html[data-form-guard="ready"]')).toHaveCount(1);
		await page.getByLabel('Handle').fill('Not valid!');
		await page.getByLabel('Display name').fill('Field Error');
		await page.getByRole('button', { name: 'Create profile' }).click();

		const alert = page.getByRole('alert');
		await expect(alert).toBeVisible();
		const handle = page.getByLabel('Handle');
		await expect(handle).toBeFocused();
		await expect(handle).toHaveAttribute('aria-invalid', 'true');
		const id = await alert.getAttribute('id');
		expect(id).toBeTruthy();
		await expect(handle).toHaveAttribute('aria-describedby', new RegExp(`(^| )${id}( |$)`));
		// The accessible description is the error text itself.
		await expect(handle).toHaveAccessibleDescription((await alert.textContent())!.trim());
		// Typing a new value clears the invalid mark.
		await handle.fill('better_handle');
		await expect(handle).not.toHaveAttribute('aria-invalid', 'true');
		await context.close();
	});

	test('find, ask to follow, approve, then block', async ({ browser }) => {
		const tag = randomBytes(3).toString('hex');
		const alex = await newPerson(browser, 'alex');
		const sam = await newPerson(browser, 'sam');
		const alexHandle = await createProfile(alex.page, `Alex ${tag}`, 'public');
		const samHandle = await createProfile(sam.page, `Sam ${tag}`, 'private');

		// Sam finds Alex (public); Alex cannot find Sam (private).
		await sam.page.goto(`/people?q=${tag}`);
		const results = sam.page.getByRole('list', { name: 'Search results' });
		await expect(results).toContainText(`Alex ${tag}`);
		await expect(results).not.toContainText(`Sam ${tag}`);
		await alex.page.goto(`/people?q=${tag}`);
		await expect(alex.page.getByText('No profile matches.')).toBeVisible();

		await sam.page.getByRole('link', { name: `Alex ${tag}` }).click();
		await expect(sam.page).toHaveURL(`${ORIGIN}/people/${alexHandle}`);
		await expect(sam.page.getByText('Belly / formation')).toBeVisible();
		await sam.page.getByRole('button', { name: 'Ask to follow' }).click();
		await expect(sam.page.getByText('Requested; waiting for approval.')).toBeVisible();

		await alex.page.goto('/people');
		const requests = alex.page.getByRole('list', { name: 'Follow requests' });
		await expect(requests).toContainText(`@${samHandle}`);
		await requests.getByRole('button', { name: 'Approve' }).click();
		await expect(alex.page.getByRole('list', { name: 'Followers' })).toContainText(`@${samHandle}`);
		await sam.page.reload();
		await expect(sam.page.getByText('Following.', { exact: true })).toBeVisible();

		// Alex blocks Sam from the followers list (Sam's profile is private).
		const followers = alex.page.getByRole('list', { name: 'Followers' });
		await followers.getByText(`Block @${samHandle}`).first().click();
		await followers.getByLabel(`Block @${samHandle}`).check();
		await followers.getByRole('button', { name: 'Block', exact: true }).click();
		await expect(alex.page).toHaveURL(`${ORIGIN}/people?blocked=1`);
		await expect(alex.page.getByRole('list', { name: 'Blocked' })).toContainText(`@${samHandle}`);
		await expect(alex.page.getByText('No followers yet.')).toBeVisible();

		// Signed in, Sam no longer sees Alex; anyone signed out still does.
		const blocked = await sam.page.goto(`/people/${alexHandle}`);
		expect(blocked?.status()).toBe(404);
		// The same page as for any missing address: nothing says why.
		await expect(sam.page.getByText('This page is unavailable.')).toBeVisible();
		const anonymous = await browser.newContext({ baseURL: ORIGIN, ignoreHTTPSErrors: true });
		const visitor = await anonymous.newPage();
		await visitor.goto(`/people/${alexHandle}`);
		await expect(visitor.getByRole('heading', { name: `Alex ${tag}`, exact: true })).toBeVisible();
		await expect(visitor.locator('#main').getByRole('link', { name: 'Sign in' })).toBeVisible();
		// A private profile is unavailable to visitors.
		expect((await visitor.goto(`/people/${samHandle}`))?.status()).toBe(404);

		await Promise.all([alex.context.close(), sam.context.close(), anonymous.close()]);
	});

	test('a report reaches the reviewer, who can hide the profile', async ({ browser }) => {
		const tag = randomBytes(3).toString('hex');
		const target = await newPerson(browser, 'target');
		const reporter = await newPerson(browser, 'reporter');
		const handle = await createProfile(target.page, `Official ${tag}`, 'public');
		await createProfile(reporter.page, `Reporter ${tag}`, 'private');

		await reporter.page.goto(`/people/${handle}`);
		await reporter.page.getByLabel('Report this profile').selectOption('impersonation');
		await reporter.page.getByLabel('What is wrong (optional)').fill('Claims to be the DZ.');
		await reporter.page.getByRole('button', { name: 'Send report' }).click();
		await expect(reporter.page.getByText('Report received.')).toBeVisible();

		const review = await browser.newContext({ baseURL: ORIGIN, ignoreHTTPSErrors: true });
		const reviewer = await review.newPage();
		await signIn(
			reviewer,
			process.env.E2E_REVIEWER_EMAIL ?? '',
			process.env.E2E_REVIEWER_PASSWORD ?? '',
			'/review'
		);
		// The hub counts open reports; the queue lists them oldest first, in pages.
		await expect(reviewer.getByRole('link', { name: /^Reports \(\d+ open\)$/ })).toBeVisible();
		await reviewer.getByRole('link', { name: /^Reports \(/ }).click();
		await expect(reviewer.getByRole('heading', { name: 'Reports', level: 1 })).toBeVisible();
		await expect(reviewer.getByText('Oldest first: the report waiting longest is at the top.')).toBeVisible();
		// Earlier tests' reports may come first: page on until this one is listed.
		const item = reviewer.getByRole('listitem').filter({ hasText: `@${handle}` });
		while ((await item.count()) === 0) {
			await reviewer.getByRole('link', { name: 'Next reports (newer)' }).click();
		}
		await expect(item).toContainText('Claims to be the DZ.');
		await item.getByLabel('Decision').selectOption('hide_profile');
		await item.getByLabel(/Reason \(shown to the profile owner/).fill('Impersonates a dropzone.');
		await item.getByRole('button', { name: 'Record decision' }).click();
		await expect(item).toHaveCount(0);

		expect((await reporter.page.goto(`/people/${handle}`))?.status()).toBe(404);
		await target.page.goto('/profile/public');
		await expect(target.page.getByRole('alert')).toContainText('Impersonates a dropzone.');
		await expect(target.page.getByRole('alert')).not.toContainText('Reporter');

		await Promise.all([target.context.close(), reporter.context.close(), review.close()]);
	});
});
