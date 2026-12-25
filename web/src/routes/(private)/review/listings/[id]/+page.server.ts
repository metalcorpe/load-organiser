import { error, fail, redirect } from '@sveltejs/kit';
import { message, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters/valibot';
import { duplicateForm, listingForm } from '#lib/features/review/review-forms.ts';
import { PRICE_TIER_ROWS } from '#lib/features/explore/listings.ts';
import type {
	ReviewerOpportunityOut,
	ReviewProviderPageOut,
	ReviewVenuePageOut
} from '#lib/contracts/index.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { isUuid } from '#lib/server/api/transport.ts';
import { field } from '#lib/server/forms.ts';
import { call, failStatus, isPage } from '#lib/server/maintenance.ts';
import { requireReviewer } from '#lib/server/reviewer.ts';
import { list, priceTiers, text, version } from '#lib/server/review-forms.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const secret = requireReviewer(event);
	const id = event.params.id;
	if (id !== 'new' && !isUuid(id)) error(404, 'Not found');
	const api = createRequestApi();
	const params = event.url.searchParams;
	const orgQ = (params.get('org_q') ?? '').trim().slice(0, 80);
	const dzQ = (params.get('dz_q') ?? '').trim().slice(0, 80);
	const [listing, providers, venues] = await Promise.all([
		id === 'new'
			? Promise.resolve(null)
			: call<ReviewerOpportunityOut>(api, 'reviewOpportunity', { bearer: secret, id }),
		call<ReviewProviderPageOut>(
			api,
			'listReviewProviders',
			{ bearer: secret, query: { q: orgQ || undefined, limit: '50' } },
			isPage
		),
		call<ReviewVenuePageOut>(
			api,
			'listReviewVenues',
			{ bearer: secret, query: { q: dzQ || undefined, status: 'listed', limit: '50' } },
			isPage
		)
	]);
	if (listing && !listing.ok) {
		if (listing.reason === 'not_found') error(404, 'Not found');
		error(503, 'Reviewer tools are unavailable right now. Try again later.');
	}
	let zones: string[] = [];
	try {
		zones = Intl.supportedValuesOf('timeZone').filter((z) => /^(Europe|Atlantic)\//.test(z));
	} catch {
		zones = [];
	}
	const l = listing ? listing.value : null;
	const tiers: Record<string, string | boolean> = {};
	for (let i = 0; i < PRICE_TIER_ROWS; i++) {
		const tier = l?.price_tiers[i];
		tiers[`tier_label_${i}`] = tier?.label ?? '';
		tiers[`tier_amount_${i}`] = tier?.amount ?? '';
		tiers[`tier_currency_${i}`] = tier?.currency ?? '';
		tiers[`tier_basis_${i}`] = tier?.basis ?? '';
		tiers[`tier_from_${i}`] = tier?.from_on ?? '';
		tiers[`tier_until_${i}`] = tier?.until_on ?? '';
		tiers[`tier_optional_${i}`] = Boolean(tier?.optional);
	}
	return {
		// The editor starts from the record as saved (known good, so no errors on load).
		saveForm: await superValidate(
			{
				version: l ? String(l.version) : '',
				title: l?.title ?? '',
				category: l?.category ?? 'event',
				provider_id: l?.provider_id ?? '',
				venue_id: l?.venue_id ?? '',
				country: l?.country ?? '',
				location_note: l?.location_note ?? '',
				starts_on: l?.starts_on ?? '',
				ends_on: l?.ends_on ?? '',
				time_zone: l?.time_zone ?? '',
				disciplines: l?.disciplines ?? [],
				audience: l?.audience ?? [],
				languages: l?.languages.join(', ') ?? '',
				summary: l?.summary ?? '',
				prerequisites: l?.prerequisites ?? '',
				price_amount: String(l?.price_amount ?? ''),
				price_currency: l?.price_currency ?? '',
				price_basis: l?.price_basis ?? '',
				price_note: l?.price_note ?? '',
				registration_url: l?.registration_url ?? '',
				source_url: l?.source_url ?? '',
				internal_note: l?.internal_note ?? '',
				checked_on: l?.checked_on ?? '',
				...tiers
			},
			valibot(listingForm),
			{ id: 'save', errors: false }
		),
		duplicateForm: await superValidate(valibot(duplicateForm), { id: 'duplicate' }),
		listing: l,
		orgQ,
		dzQ,
		providers: providers.ok ? providers.value.items.filter((p) => p.status !== 'merged') : [],
		venues: venues.ok ? venues.value.items : [],
		zones
	};
};

function body(data: FormData) {
	const languages = (text(data, 'languages', 100) ?? '')
		.split(/[\s,]+/)
		.filter(Boolean)
		.slice(0, 8);
	const price = text(data, 'price_amount', 16);
	return {
		title: text(data, 'title', 400),
		category: text(data, 'category', 16),
		provider_id: text(data, 'provider_id', 64),
		venue_id: text(data, 'venue_id', 64),
		country: text(data, 'country', 2),
		location_note: text(data, 'location_note', 400),
		starts_on: text(data, 'starts_on', 10),
		ends_on: text(data, 'ends_on', 10),
		time_zone: text(data, 'time_zone', 64),
		disciplines: list(data, 'disciplines'),
		audience: list(data, 'audience'),
		languages,
		summary: text(data, 'summary', 4000),
		prerequisites: text(data, 'prerequisites', 4000),
		price_amount: price,
		price_currency: text(data, 'price_currency', 3)?.toUpperCase() ?? null,
		price_basis: text(data, 'price_basis', 16),
		price_tiers: priceTiers(data),
		price_note: text(data, 'price_note', 400),
		registration_url: text(data, 'registration_url'),
		source_url: text(data, 'source_url'),
		internal_note: text(data, 'internal_note', 400),
		checked_on: text(data, 'checked_on', 10)
	};
}

export const actions: Actions = {
	save: async (event) => {
		const secret = requireReviewer(event);
		const data = await event.request.formData();
		const form = await superValidate(data, valibot(listingForm), { id: 'save' });
		if (!form.valid) return fail(400, { saveForm: form });
		const values = body(data);
		const api = createRequestApi();
		if (event.params.id === 'new') {
			const created = await call<ReviewerOpportunityOut>(api, 'createOpportunity', {
				bearer: secret,
				body: values
			});
			if (!created.ok) return message(form, created.reason, { status: failStatus(created) });
			redirect(303, `/review/listings/${created.value.id}?saved=1`);
		}
		const updated = await call<ReviewerOpportunityOut>(api, 'updateOpportunity', {
			bearer: secret,
			id: event.params.id,
			body: { ...values, version: version(data) }
		});
		if (!updated.ok) return message(form, updated.reason, { status: failStatus(updated) });
		return message(form, 'saved');
	},

	status: async (event) => {
		const secret = requireReviewer(event);
		const data = await event.request.formData();
		const result = await call<ReviewerOpportunityOut>(createRequestApi(), 'setOpportunityStatus', {
			bearer: secret,
			id: event.params.id,
			body: { status: field(data, 'status', { max: 16 }), version: version(data) }
		});
		if (!result.ok) return fail(failStatus(result), { form: 'status', error: result.reason });
		return { form: 'status', done: true };
	},

	duplicate: async (event) => {
		const secret = requireReviewer(event);
		const data = await event.request.formData();
		const form = await superValidate(data, valibot(duplicateForm), { id: 'duplicate' });
		if (!form.valid) return fail(400, { duplicateForm: form });
		const of = form.data.of;
		const result = await call<ReviewerOpportunityOut>(
			createRequestApi(),
			'markOpportunityDuplicate',
			{ bearer: secret, id: event.params.id, body: { of, version: version(data) } }
		);
		if (!result.ok) return message(form, result.reason, { status: failStatus(result) });
		redirect(303, `/review/listings/${of}?absorbed=1`);
	}
};
