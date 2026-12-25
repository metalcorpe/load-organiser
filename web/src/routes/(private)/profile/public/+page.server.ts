import { fail, redirect } from '@sveltejs/kit';
import { message, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters/valibot';
import type { InferOutput } from 'valibot';
import { profileForm } from '#lib/features/social/social-forms.ts';
import { safeReturnPath } from '#lib/safe-return.ts';
import type { OwnProfileOut } from '#lib/contracts/index.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { searchVenues } from '#lib/server/directory.ts';
import { call, failStatus } from '#lib/server/maintenance.ts';
import { readSessionSecret } from '#lib/server/session.ts';
import { requireViewer } from '#lib/server/viewer.ts';
import { DISCIPLINES, visibilityOf } from '#lib/features/social/social.ts';

type Discipline = NonNullable<InferOutput<typeof profileForm>['disciplines']>[number];
const isDiscipline = (value: string): value is Discipline =>
	(DISCIPLINES as readonly string[]).includes(value);
import type { Actions, PageServerLoad, RequestEvent } from './$types';

function secretFor(event: Pick<RequestEvent, 'locals' | 'url' | 'cookies'>): string {
	requireViewer(event.locals.viewer, event.url);
	const secret = readSessionSecret(event.cookies);
	if (!secret) redirect(303, '/sign-in');
	return secret;
}

export const load: PageServerLoad = async (event) => {
	const viewer = requireViewer(event.locals.viewer, event.url);
	const secret = secretFor(event);
	const api = createRequestApi();
	const own = await call<OwnProfileOut | null>(
		api,
		'getOwnProfile',
		{ bearer: secret },
		() => true
	);
	const q = (event.url.searchParams.get('q') ?? '').trim().slice(0, 80);
	const found = q ? await searchVenues(api, { q, limit: 10 }) : null;
	const profile = own.ok ? own.value : null;
	return {
		// The form starts from the profile as saved (known good, so no errors on load).
		profileForm: await superValidate(
			{
				version: profile ? String(profile.version) : '',
				display_name: profile?.display_name ?? '',
				bio: profile?.bio ?? '',
				disciplines: (profile?.disciplines ?? []).filter(isDiscipline),
				home: profile?.home_venue?.id ?? '',
				visibility: visibilityOf(profile)
			},
			valibot(profileForm),
			{ errors: false }
		),
		emailVerified: viewer.emailVerified,
		profileOk: own.ok,
		profile: own.ok ? own.value : null,
		q,
		venues: found === null ? null : found.ok ? found.value.items : []
	};
};

export const actions: Actions = {
	save: async (event) => {
		const secret = secretFor(event);
		const form = await superValidate(event.request, valibot(profileForm));
		if (!form.valid) return fail(400, { profileForm: form });
		const f = form.data;
		const result = await call<OwnProfileOut>(createRequestApi(), 'saveOwnProfile', {
			bearer: secret,
			body: {
				handle: f.handle || null,
				display_name: f.display_name,
				bio: f.bio || null,
				disciplines: f.disciplines,
				home_venue_id: f.home || null,
				visibility: f.visibility || null,
				version: Number(f.version) || null
			}
		});
		if (!result.ok) return message(form, result.reason, { status: failStatus(result) });
		// Arriving from someone's profile ("Create your profile" to follow them) goes back there.
		const back = safeReturnPath(event.url.searchParams.get('returnTo'));
		redirect(303, back ?? '/profile/public?saved=1');
	}
};
