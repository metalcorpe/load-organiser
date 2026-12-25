import { error, fail, redirect } from '@sveltejs/kit';
import { message, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters/valibot';
import { audienceForm, unpublishForm } from '#lib/features/social/social-forms.ts';
import type { PostOut, SharingOut } from '#lib/contracts/index.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { isUuid } from '#lib/server/api/transport.ts';
import { field } from '#lib/server/forms.ts';
import { call, failStatus } from '#lib/server/maintenance.ts';
import { list, version } from '#lib/server/review-forms.ts';
import { readSessionSecret } from '#lib/server/session.ts';
import { requireViewer } from '#lib/server/viewer.ts';
import { SHARE_PARTS } from '#lib/features/social/posts.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

function secretFor(event: Pick<RequestEvent, 'locals' | 'url' | 'cookies'>): string {
	requireViewer(event.locals.viewer, event.url);
	const secret = readSessionSecret(event.cookies);
	if (!secret) redirect(303, '/sign-in');
	return secret;
}

const PARTS: readonly string[] = SHARE_PARTS.map((p) => p.value);

/** The choices in a share form, limited to known values. */
function choices(data: FormData) {
	const audience = field(data, 'audience', { max: 16 });
	return {
		shares: list(data, 'shares').filter((v) => PARTS.includes(v)),
		caption: field(data, 'caption', { max: 2000 }),
		link: field(data, 'link', { max: 2048, trim: true }),
		audience: audience === 'public' || audience === 'followers' ? audience : ''
	};
}

export const load: PageServerLoad = async (event) => {
	const viewer = requireViewer(event.locals.viewer, event.url);
	const secret = secretFor(event);
	if (!isUuid(event.params.id)) error(404, 'Not found');
	const sharing = await call<SharingOut>(createRequestApi(), 'getJumpSharing', {
		bearer: secret,
		id: event.params.id
	});
	if (!sharing.ok) {
		if (sharing.reason === 'not_found') error(404, 'Not found');
		error(503, 'Sharing is unavailable right now. Try again later.');
	}
	return {
		audienceForm: await superValidate(
			{ audience: sharing.value.post?.audience ?? '' },
			valibot(audienceForm),
			{ id: 'audience', errors: false }
		),
		unpublishForm: await superValidate(valibot(unpublishForm), { id: 'unpublish' }),
		emailVerified: viewer.emailVerified,
		sharing: sharing.value
	};
};

export const actions: Actions = {
	// Nothing is sent: the page shows exactly what would be shared.
	preview: async (event) => {
		secretFor(event);
		const data = await event.request.formData();
		const chosen = choices(data);
		if (!chosen.audience) return fail(400, { form: 'share', error: 'audience_invalid', chosen });
		// The page reloads the jump; the preview shows, and Publish sends, that version.
		return { form: 'preview', chosen };
	},

	publish: async (event) => {
		const secret = secretFor(event);
		const data = await event.request.formData();
		const chosen = choices(data);
		const based = version(data);
		if (!chosen.audience || based === null) {
			return fail(400, { form: 'share', error: 'audience_invalid', chosen });
		}
		const result = await call<PostOut>(createRequestApi(), 'publishJump', {
			bearer: secret,
			id: event.params.id,
			body: {
				jump_version: based,
				shares: chosen.shares,
				caption: chosen.caption || null,
				link: chosen.link || null,
				audience: chosen.audience
			}
		});
		if (!result.ok)
			return fail(failStatus(result), { form: 'share', error: result.reason, chosen });
		redirect(303, `/jumps/${event.params.id}/share?published=1`);
	},

	audience: async (event) => {
		const secret = secretFor(event);
		const data = await event.request.formData();
		const form = await superValidate(data, valibot(audienceForm), { id: 'audience' });
		if (!form.valid) return fail(400, { audienceForm: form });
		const post = field(data, 'post', { max: 36 });
		const v = version(data);
		if (!isUuid(post) || v === null) return message(form, 'not_found', { status: 400 });
		const result = await call<null>(createRequestApi(), 'changePostAudience', {
			bearer: secret,
			id: post,
			body: { audience: form.data.audience, version: v }
		});
		if (!result.ok) return message(form, result.reason, { status: failStatus(result) });
		redirect(303, `/jumps/${event.params.id}/share?changed=1`);
	},

	unpublish: async (event) => {
		const secret = secretFor(event);
		const data = await event.request.formData();
		const form = await superValidate(data, valibot(unpublishForm), { id: 'unpublish' });
		if (!form.valid) return fail(400, { unpublishForm: form });
		const post = field(data, 'post', { max: 36 });
		const v = version(data);
		if (!isUuid(post)) return message(form, 'not_found', { status: 400 });
		const result = await call<null>(createRequestApi(), 'unpublishPost', {
			bearer: secret,
			id: post,
			query: { version: v ? String(v) : undefined }
		});
		if (!result.ok) return message(form, result.reason, { status: failStatus(result) });
		redirect(303, `/jumps/${event.params.id}/share?unpublished=1`);
	}
};
