import { error, fail, redirect } from '@sveltejs/kit';
import { message, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters/valibot';
import { blockForm, reportForm } from '#lib/features/social/social-forms.ts';
import type { OwnProfileOut, PostPageOut, ProfileViewOut } from '#lib/contracts/index.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { isHandle, isUuid } from '#lib/server/api/transport.ts';
import { call, failStatus } from '#lib/server/maintenance.ts';
import { readSessionSecret } from '#lib/server/session.ts';
import { requireViewer } from '#lib/server/viewer.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

/** Signed-in viewers send their session (blocks and follows apply); others are anonymous. */
function optionalSecret(event: Pick<RequestEvent, 'locals' | 'cookies'>): string | undefined {
	return event.locals.viewer ? (readSessionSecret(event.cookies) ?? undefined) : undefined;
}

function secretFor(event: Pick<RequestEvent, 'locals' | 'url' | 'cookies'>): string {
	requireViewer(event.locals.viewer, event.url);
	const secret = readSessionSecret(event.cookies);
	if (!secret) redirect(303, '/sign-in');
	return secret;
}

const INVITE = /^[A-Za-z0-9_-]{8,64}$/;

/** The code of an invite link (`?invite=`), when the address carries a well-formed one. */
function inviteOf(url: URL): string | undefined {
	const code = url.searchParams.get('invite') ?? '';
	return INVITE.test(code) ? code : undefined;
}

export const load: PageServerLoad = async (event) => {
	const handle = event.params.handle.toLowerCase();
	if (!isHandle(handle)) error(404, 'This profile is not available.');
	if (handle !== event.params.handle) redirect(301, `/people/${handle}${event.url.search}`);
	const api = createRequestApi();
	const bearer = optionalSecret(event);
	const invite = inviteOf(event.url);
	const before = event.url.searchParams.get('before') ?? '';
	const [person, posts, own] = await Promise.all([
		call<ProfileViewOut>(api, 'getPerson', { bearer, handle, query: { invite } }),
		call<PostPageOut>(api, 'listPersonPosts', {
			bearer,
			handle,
			query: { before: isUuid(before) ? before : undefined, invite }
		}),
		// Following needs your own profile: say so before the button, not after it.
		bearer
			? call<OwnProfileOut | null>(api, 'getOwnProfile', { bearer }, () => true)
			: Promise.resolve(null)
	]);
	if (!person.ok) {
		// An invite link opened signed out: the profile may be open to signed-in people with
		// the link. Ask to sign in without saying whether it exists (the same page for any).
		if (person.reason === 'not_found' && invite && !event.locals.viewer) {
			return {
				blockForm: await superValidate(valibot(blockForm), { id: 'block' }),
				reportForm: await superValidate(valibot(reportForm), { id: 'report' }),
				person: null,
				invite,
				posts: null,
				older: false,
				signedIn: false,
				hasProfile: false,
				emailVerified: false
			};
		}
		// One answer for missing, hidden, blocked and not open to this viewer.
		if (person.reason === 'not_found') error(404, 'This profile is not available.');
		error(503, 'Profiles are unavailable right now. Try again later.');
	}
	return {
		blockForm: await superValidate(valibot(blockForm), { id: 'block' }),
		reportForm: await superValidate(valibot(reportForm), { id: 'report' }),
		person: person.value,
		invite: invite ?? null,
		// Each post is checked again by the API; a failure only hides the list.
		posts: posts.ok ? posts.value : null,
		older: isUuid(before),
		signedIn: Boolean(event.locals.viewer),
		// Unknown (the check failed) counts as having one: the follow form then answers.
		hasProfile: own === null || !own.ok || own.value !== null,
		emailVerified: event.locals.viewer?.emailVerified ?? false
	};
};

async function act(
	event: RequestEvent,
	form: string,
	operation: 'followPerson' | 'unfollowPerson'
) {
	const secret = secretFor(event);
	const result = await call(createRequestApi(), operation, {
		bearer: secret,
		handle: event.params.handle,
		// The forms post to an address that keeps the invite code (see the page).
		query: operation === 'unfollowPerson' ? undefined : { invite: inviteOf(event.url) }
	});
	if (!result.ok) return fail(failStatus(result), { form, error: result.reason });
	return { form, done: true };
}

export const actions: Actions = {
	follow: (event) => act(event, 'follow', 'followPerson'),
	unfollow: (event) => act(event, 'follow', 'unfollowPerson'),

	block: async (event) => {
		const secret = secretFor(event);
		const form = await superValidate(event.request, valibot(blockForm), { id: 'block' });
		if (!form.valid) return fail(400, { blockForm: form });
		const result = await call(createRequestApi(), 'blockPerson', {
			bearer: secret,
			handle: event.params.handle,
			query: { invite: inviteOf(event.url) }
		});
		if (!result.ok) return message(form, result.reason, { status: failStatus(result) });
		redirect(303, '/people?blocked=1');
	},

	report: async (event) => {
		const secret = secretFor(event);
		const form = await superValidate(event.request, valibot(reportForm), { id: 'report' });
		if (!form.valid) return fail(400, { reportForm: form });
		const { reason, note } = form.data;
		const result = await call(createRequestApi(), 'reportPerson', {
			bearer: secret,
			handle: event.params.handle,
			query: { invite: inviteOf(event.url) },
			body: { reason, note: note || null }
		});
		if (!result.ok) return message(form, result.reason, { status: failStatus(result) });
		return message(form, 'reported');
	}
};
