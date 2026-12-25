import { error, fail, redirect } from '@sveltejs/kit';
import { message, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters/valibot';
import { mergeProviderForm, organizerForm } from '#lib/features/review/review-forms.ts';
import type { ReviewerProviderOut, ReviewProviderPageOut } from '#lib/contracts/index.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { isUuid } from '#lib/server/api/transport.ts';
import { field } from '#lib/server/forms.ts';
import { call, failStatus, isPage } from '#lib/server/maintenance.ts';
import { requireReviewer } from '#lib/server/reviewer.ts';
import { text, version } from '#lib/server/review-forms.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const secret = requireReviewer(event);
	const id = event.params.id;
	if (id !== 'new' && !isUuid(id)) error(404, 'Not found');
	const api = createRequestApi();
	const [provider, others] = await Promise.all([
		id === 'new'
			? Promise.resolve(null)
			: call<ReviewerProviderOut>(api, 'reviewProvider', { bearer: secret, id }),
		call<ReviewProviderPageOut>(
			api,
			'listReviewProviders',
			{ bearer: secret, query: { status: 'published', limit: '50' } },
			isPage
		)
	]);
	if (provider && !provider.ok) {
		if (provider.reason === 'not_found') error(404, 'Not found');
		error(503, 'Reviewer tools are unavailable right now. Try again later.');
	}
	const p = provider ? provider.value : null;
	return {
		// The editor starts from the record as saved (known good, so no errors on load).
		saveForm: await superValidate(
			{
				version: p ? String(p.version) : '',
				name: p?.name ?? '',
				kind: p?.kind ?? 'organization',
				country: p?.country ?? '',
				website_url: p?.website_url ?? '',
				source_url: p?.source_url ?? '',
				internal_note: p?.internal_note ?? '',
				checked_on: p?.checked_on ?? ''
			},
			valibot(organizerForm),
			{ id: 'save', errors: false }
		),
		mergeForm: await superValidate(valibot(mergeProviderForm), { id: 'merge' }),
		provider: p,
		mergeTargets: others.ok ? others.value.items.filter((p) => p.id !== id) : []
	};
};

function fields(data: FormData) {
	return {
		name: text(data, 'name', 200),
		kind: text(data, 'kind', 16),
		country: text(data, 'country', 2),
		website_url: text(data, 'website_url'),
		source_url: text(data, 'source_url'),
		internal_note: text(data, 'internal_note', 400),
		checked_on: text(data, 'checked_on', 10)
	};
}

export const actions: Actions = {
	save: async (event) => {
		const secret = requireReviewer(event);
		const data = await event.request.formData();
		const form = await superValidate(data, valibot(organizerForm), { id: 'save' });
		if (!form.valid) return fail(400, { saveForm: form });
		const body = fields(data);
		const api = createRequestApi();
		if (event.params.id === 'new') {
			const created = await call<ReviewerProviderOut>(api, 'createProvider', {
				bearer: secret,
				body: { ...body, publish: form.data.publish }
			});
			if (!created.ok) return message(form, created.reason, { status: failStatus(created) });
			redirect(303, `/review/organizers/${created.value.id}?saved=1`);
		}
		const updated = await call<ReviewerProviderOut>(api, 'updateProvider', {
			bearer: secret,
			id: event.params.id,
			body: { ...body, version: version(data) }
		});
		if (!updated.ok) return message(form, updated.reason, { status: failStatus(updated) });
		return message(form, 'saved');
	},

	status: async (event) => {
		const secret = requireReviewer(event);
		const data = await event.request.formData();
		const result = await call<ReviewerProviderOut>(createRequestApi(), 'setProviderStatus', {
			bearer: secret,
			id: event.params.id,
			body: { status: field(data, 'status', { max: 16 }), version: version(data) }
		});
		if (!result.ok) return fail(failStatus(result), { form: 'status', error: result.reason });
		return { form: 'status', done: true };
	},

	merge: async (event) => {
		const secret = requireReviewer(event);
		const data = await event.request.formData();
		const form = await superValidate(data, valibot(mergeProviderForm), { id: 'merge' });
		if (!form.valid) return fail(400, { mergeForm: form });
		const into = form.data.into;
		const result = await call<ReviewerProviderOut>(createRequestApi(), 'mergeProvider', {
			bearer: secret,
			id: event.params.id,
			body: { into, version: version(data) }
		});
		if (!result.ok) return message(form, result.reason, { status: failStatus(result) });
		redirect(303, `/review/organizers/${into}?merged=1`);
	}
};
