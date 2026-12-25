import { error, fail, redirect } from '@sveltejs/kit';
import { message, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters/valibot';
import { aliasForm, mergeVenueForm, venueForm } from '#lib/features/review/review-forms.ts';
import type { ReviewerVenueOut, ReviewVenuePageOut } from '#lib/contracts/index.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { isUuid } from '#lib/server/api/transport.ts';
import { field } from '#lib/server/forms.ts';
import { call, failStatus, isPage } from '#lib/server/maintenance.ts';
import { requireReviewer } from '#lib/server/reviewer.ts';
import { text, version } from '#lib/server/review-forms.ts';
import { OPERATOR_ROWS, type VenueOperator } from '#lib/features/explore/venue-details.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const secret = requireReviewer(event);
	const id = event.params.id;
	if (id !== 'new' && !isUuid(id)) error(404, 'Not found');
	const api = createRequestApi();
	const q = (event.url.searchParams.get('merge_q') ?? '').trim().slice(0, 80);
	const [venue, candidates] = await Promise.all([
		id === 'new'
			? Promise.resolve(null)
			: call<ReviewerVenueOut>(api, 'reviewVenue', { bearer: secret, id }),
		q
			? call<ReviewVenuePageOut>(
					api,
					'listReviewVenues',
					{ bearer: secret, query: { q, status: 'listed', limit: '20' } },
					isPage
				)
			: Promise.resolve(null)
	]);
	if (venue && !venue.ok) {
		if (venue.reason === 'not_found') error(404, 'Not found');
		error(503, 'Reviewer tools are unavailable right now. Try again later.');
	}
	const ven = venue ? venue.value : null;
	const fields: Record<string, string> = {};
	for (let i = 0; i < OPERATOR_ROWS; i++) {
		fields[`operator_name_${i}`] = ven?.operators[i]?.name ?? '';
		fields[`operator_url_${i}`] = ven?.operators[i]?.url ?? '';
	}
	const targets = candidates?.ok ? candidates.value.items.filter((v) => v.id !== id) : [];
	return {
		// The editor starts from the record as saved (known good, so no errors on load).
		saveForm: await superValidate(
			{
				version: ven ? String(ven.version) : '',
				name: ven?.name ?? '',
				country: ven?.country ?? '',
				locality: ven?.locality ?? '',
				latitude: String(ven?.latitude ?? ''),
				longitude: String(ven?.longitude ?? ''),
				source_url: ven?.source_url ?? '',
				internal_note: ven?.internal_note ?? '',
				checked_on: ven?.checked_on ?? '',
				season: ven?.season ?? '',
				aircraft: ven?.aircraft ?? '',
				...fields
			},
			valibot(venueForm),
			{ id: 'save', errors: false }
		),
		aliasForm: await superValidate(valibot(aliasForm), { id: 'alias' }),
		// The first match is the one the select starts on.
		mergeForm: await superValidate({ into: targets[0]?.id ?? '' }, valibot(mergeVenueForm), { id: 'merge', errors: false }),
		venue: ven,
		mergeQ: q,
		mergeTargets: candidates?.ok ? candidates.value.items.filter((v) => v.id !== id) : []
	};
};

/** The operator rows in order; a row without a name is ignored. */
function operators(data: FormData): VenueOperator[] {
	const rows: VenueOperator[] = [];
	for (let i = 0; i < OPERATOR_ROWS; i++) {
		const name = text(data, `operator_name_${i}`, 200);
		if (name) rows.push({ name, url: text(data, `operator_url_${i}`) });
	}
	return rows;
}

function number(data: FormData, name: string): number | null {
	const raw = text(data, name, 24);
	if (raw === null) return null;
	const value = Number(raw);
	return Number.isFinite(value) ? value : null;
}

export const actions: Actions = {
	save: async (event) => {
		const secret = requireReviewer(event);
		const data = await event.request.formData();
		const form = await superValidate(data, valibot(venueForm), { id: 'save' });
		if (!form.valid) return fail(400, { saveForm: form });
		const body = {
			name: text(data, 'name', 200),
			country: text(data, 'country', 2),
			locality: text(data, 'locality', 200),
			latitude: number(data, 'latitude'),
			longitude: number(data, 'longitude'),
			source_url: text(data, 'source_url'),
			internal_note: text(data, 'internal_note', 400),
			checked_on: text(data, 'checked_on', 10),
			operators: operators(data),
			season: text(data, 'season', 240),
			aircraft: text(data, 'aircraft', 240)
		};
		const api = createRequestApi();
		if (event.params.id === 'new') {
			const created = await call<ReviewerVenueOut>(api, 'createVenue', {
				bearer: secret,
				body: { ...body, listed: form.data.listed }
			});
			if (!created.ok) return message(form, created.reason, { status: failStatus(created) });
			redirect(303, `/review/dropzones/${created.value.id}?saved=1`);
		}
		const updated = await call<ReviewerVenueOut>(api, 'updateVenue', {
			bearer: secret,
			id: event.params.id,
			body: { ...body, version: version(data) }
		});
		if (!updated.ok) return message(form, updated.reason, { status: failStatus(updated) });
		return message(form, 'saved');
	},

	alias: async (event) => {
		const secret = requireReviewer(event);
		const data = await event.request.formData();
		const form = await superValidate(data, valibot(aliasForm), { id: 'alias' });
		if (!form.valid) return fail(400, { aliasForm: form });
		const name = form.data.name;
		const result = await call<ReviewerVenueOut>(createRequestApi(), 'addVenueAlias', {
			bearer: secret,
			id: event.params.id,
			body: { name, version: version(data) }
		});
		if (!result.ok) return message(form, result.reason, { status: failStatus(result) });
		return message(form, 'added');
	},

	status: async (event) => {
		const secret = requireReviewer(event);
		const data = await event.request.formData();
		const result = await call<ReviewerVenueOut>(createRequestApi(), 'setVenueStatus', {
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
		const form = await superValidate(data, valibot(mergeVenueForm), { id: 'merge' });
		if (!form.valid) return fail(400, { mergeForm: form });
		const into = form.data.into;
		const result = await call<ReviewerVenueOut>(createRequestApi(), 'mergeVenue', {
			bearer: secret,
			id: event.params.id,
			body: { into, version: version(data) }
		});
		if (!result.ok) return message(form, result.reason, { status: failStatus(result) });
		redirect(303, `/review/dropzones/${into}?merged=1`);
	}
};
