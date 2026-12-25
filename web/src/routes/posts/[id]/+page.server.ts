import { error, fail, redirect } from '@sveltejs/kit';
import { message, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters/valibot';
import { reportForm } from '#lib/features/social/social-forms.ts';
import type { PostOut } from '#lib/contracts/index.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { isUuid } from '#lib/server/api/transport.ts';
import { call, failStatus } from '#lib/server/maintenance.ts';
import { readSessionSecret } from '#lib/server/session.ts';
import { requireViewer } from '#lib/server/viewer.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	if (!isUuid(event.params.id)) error(404, 'This post is not available.');
	// Signed-in readers send their session so follows and blocks apply.
	const bearer = event.locals.viewer ? (readSessionSecret(event.cookies) ?? undefined) : undefined;
	const post = await call<PostOut>(createRequestApi(), 'getPost', { bearer, id: event.params.id });
	if (!post.ok) {
		// One answer for missing, unpublished, withdrawn, follower-only and blocked.
		if (post.reason === 'not_found') error(404, 'This post is not available.');
		error(503, 'Posts are unavailable right now. Try again later.');
	}
	return {
		post: post.value,
		reportForm: await superValidate(valibot(reportForm)),
		signedIn: Boolean(event.locals.viewer),
		emailVerified: event.locals.viewer?.emailVerified ?? false
	};
};

export const actions: Actions = {
	report: async (event) => {
		requireViewer(event.locals.viewer, event.url);
		const secret = readSessionSecret(event.cookies);
		if (!secret) redirect(303, '/sign-in');
		const form = await superValidate(event.request, valibot(reportForm));
		if (!form.valid) return fail(400, { reportForm: form });
		const { reason, note } = form.data;
		const result = await call(createRequestApi(), 'reportPost', {
			bearer: secret,
			id: event.params.id,
			body: { reason, note: note || null }
		});
		if (!result.ok) return message(form, result.reason, { status: failStatus(result) });
		return message(form, 'reported');
	}
};
