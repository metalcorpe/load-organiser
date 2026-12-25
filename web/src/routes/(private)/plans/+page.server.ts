import { fail, redirect } from '@sveltejs/kit';
import { message, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters/valibot';
import { planForm } from '#lib/features/explore/plan-form.ts';
import { listingStatus } from '#lib/features/explore/listings.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { isUuid } from '#lib/server/api/transport.ts';
import { getVenue, listPlaces } from '#lib/server/directory.ts';
import { field } from '#lib/server/forms.ts';
import {
	createPlan,
	deletePlan,
	getOpportunity,
	listPlans,
	listSaved,
	unsaveOpportunity,
	updatePlan
} from '#lib/server/opportunities.ts';
import { readSessionSecret } from '#lib/server/session.ts';
import { requireViewer } from '#lib/server/viewer.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

function secretFor(event: Pick<RequestEvent, 'locals' | 'url' | 'cookies'>): string {
	requireViewer(event.locals.viewer, event.url);
	const secret = readSessionSecret(event.cookies);
	if (!secret) redirect(303, '/sign-in');
	return secret;
}

/** Optional starting point for a new plan, from a listing or dropzone page. */
async function startingPoint(api: ReturnType<typeof createRequestApi>, url: URL) {
	const opportunity = url.searchParams.get('opportunity');
	if (isUuid(opportunity)) {
		const found = await getOpportunity(api, opportunity);
		if (found.ok) {
			const item = found.value.value;
			return {
				kind: 'opportunity' as const,
				id: item.id,
				title: item.title,
				startsOn: item.starts_on ?? '',
				endsOn: item.ends_on ?? ''
			};
		}
	}
	const venue = url.searchParams.get('venue');
	if (isUuid(venue)) {
		const found = await getVenue(api, venue);
		if (found.ok) {
			const dz = found.value.venue;
			return {
				kind: 'venue' as const,
				id: dz.id,
				title: dz.name,
				startsOn: '',
				endsOn: ''
			};
		}
	}
	return null;
}

export const load: PageServerLoad = async (event) => {
	const secret = secretFor(event);
	const viewer = requireViewer(event.locals.viewer, event.url);
	const api = createRequestApi();
	const [plans, saved, places, start] = await Promise.all([
		listPlans(api, secret),
		listSaved(api, secret),
		listPlaces(api, secret),
		startingPoint(api, event.url)
	]);
	// Each plan's edit form starts from the plan as saved; the new-plan form from the listing or
	// dropzone the person came from, if any. The values are known good, so no errors on load.
	const planForms = Object.fromEntries(
		await Promise.all(
			(plans.ok ? plans.value : []).map(async (plan) => [
				plan.id,
				await superValidate(
					{
						id: plan.id,
						title: plan.title,
						starts_on: plan.starts_on,
						ends_on: plan.ends_on,
						note: plan.note ?? ''
					},
					valibot(planForm),
					{ id: `update-${plan.id}`, errors: false }
				)
			])
		)
	);
	const createForm = await superValidate(
		{
			title: start?.title ?? '',
			starts_on: start?.startsOn ?? '',
			ends_on: start?.endsOn ?? '',
			opportunity_id: start?.kind === 'opportunity' ? start.id : '',
			venue_id: start?.kind === 'venue' ? start.id : ''
		},
		valibot(planForm),
		{ id: 'create', errors: false }
	);
	return {
		createForm,
		planForms,
		emailVerified: viewer.emailVerified,
		plans: plans.ok
			? { ok: true as const, items: plans.value }
			: { ok: false as const, reason: plans.reason },
		// Saved events: bookmarks, kept apart from plans (saving is not a plan or a registration).
		saved: saved.ok
			? { ok: true as const, items: saved.value }
			: { ok: false as const, reason: saved.reason },
		places: places.ok ? places.value.map((p) => ({ id: p.id, name: p.name })) : [],
		start
	};
};

export const actions: Actions = {
	create: async (event) => {
		const secret = secretFor(event);
		const form = await superValidate(event.request, valibot(planForm), { id: 'create' });
		if (!form.valid) return fail(400, { createForm: form });
		const { title, starts_on, ends_on, note, opportunity_id, venue_id, place_id } = form.data;
		const link: Record<string, string> = {};
		if (opportunity_id) link.opportunity_id = opportunity_id;
		if (venue_id) link.venue_id = venue_id;
		if (place_id) link.place_id = place_id;
		const outcome = await createPlan(createRequestApi(), secret, {
			title,
			starts_on,
			ends_on,
			note: note || null,
			...link
		});
		// A refusal keeps what was typed (the form), so nothing has to be entered again.
		if (!outcome.ok) {
			return message(form, outcome.reason, { status: listingStatus(outcome.reason) });
		}
		// Back to the event or dropzone the plan was started from.
		const back = link.opportunity_id
			? `/events/${link.opportunity_id}`
			: link.venue_id
				? `/dz/${link.venue_id}`
				: null;
		redirect(303, back ? `/plans?created=1&back=${encodeURIComponent(back)}` : '/plans?created=1');
	},

	update: async (event) => {
		const secret = secretFor(event);
		const data = await event.request.formData();
		const planId = field(data, 'id', { max: 64 });
		if (!isUuid(planId)) return fail(404, { form: 'update', error: 'not_found' });
		const form = await superValidate(data, valibot(planForm), { id: `update-${planId}` });
		if (!form.valid) return fail(400, { updateForm: form });
		const { title, starts_on, ends_on, note } = form.data;
		const outcome = await updatePlan(createRequestApi(), secret, planId, {
			title,
			starts_on,
			ends_on,
			note: note || null
		});
		if (!outcome.ok) return message(form, outcome.reason, { status: listingStatus(outcome.reason) });
		return message(form, 'saved');
	},

	remove: async (event) => {
		const secret = secretFor(event);
		const id = field(await event.request.formData(), 'id', { max: 64 });
		if (!isUuid(id)) return fail(404, { form: 'remove', error: 'not_found' });
		const outcome = await deletePlan(createRequestApi(), secret, id);
		if (!outcome.ok) {
			return fail(listingStatus(outcome.reason), {
				form: 'remove',
				id,
				error: outcome.reason
			});
		}
		return { form: 'remove', done: true };
	},

	/** Remove a saved event (a bookmark); its plans, if any, stay. */
	unsave: async (event) => {
		const secret = secretFor(event);
		const id = field(await event.request.formData(), 'id', { max: 64 });
		if (!isUuid(id)) return fail(404, { form: 'unsave', error: 'not_found' });
		const outcome = await unsaveOpportunity(createRequestApi(), secret, id);
		if (!outcome.ok) {
			return fail(listingStatus(outcome.reason), { form: 'unsave', id, error: outcome.reason });
		}
		return { form: 'unsave', done: true };
	}
};
