import { fail, redirect } from '@sveltejs/kit';
import { message, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters/valibot';
import { directoryStatus } from '#lib/features/explore/directory-messages.ts';
import { placeForm } from '#lib/features/explore/place-form.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { isUuid } from '#lib/server/api/transport.ts';
import {
	createPlace,
	deletePlace,
	listPlaces,
	searchVenues,
	updatePlace
} from '#lib/server/directory.ts';
import { field } from '#lib/server/forms.ts';
import { readSessionSecret } from '#lib/server/session.ts';
import { requireViewer } from '#lib/server/viewer.ts';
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
	const places = await listPlaces(api, secret);

	// Linking mode: search listed dropzones for one of the viewer's places.
	const linking = event.url.searchParams.get('link') ?? '';
	const q = (event.url.searchParams.get('q') ?? '').trim().slice(0, 80);
	let matches = null;
	if (isUuid(linking) && q) {
		const found = await searchVenues(api, { q, limit: 10 });
		matches = found.ok ? { ok: true as const, items: found.value.items } : { ok: false as const, reason: found.reason };
	}

	// Each place's edit form starts from the place as saved (known good, so no errors on load).
	const placeForms = Object.fromEntries(
		await Promise.all(
			(places.ok ? places.value : []).map(async (place) => [
				place.id,
				await superValidate(
					{ id: place.id, name: place.name, country: place.country },
					valibot(placeForm),
					{ id: `rename-${place.id}`, errors: false }
				)
			])
		)
	);

	return {
		addForm: await superValidate(valibot(placeForm), { id: 'create' }),
		placeForms,
		emailVerified: viewer.emailVerified,
		places: places.ok ? { ok: true as const, items: places.value } : { ok: false as const, reason: places.reason },
		linking: isUuid(linking) ? linking : null,
		q,
		matches
	};
};

function placeId(data: FormData): string | null {
	const id = field(data, 'id', { max: 64 });
	return isUuid(id) ? id : null;
}

export const actions: Actions = {
	create: async (event) => {
		const secret = secretFor(event);
		const form = await superValidate(event.request, valibot(placeForm), { id: 'create' });
		if (!form.valid) return fail(400, { addForm: form });
		const { name, country } = form.data;
		const outcome = await createPlace(createRequestApi(), secret, { name, country });
		// A refusal keeps what was typed (the form), so nothing has to be entered again.
		if (!outcome.ok) return message(form, outcome.reason, { status: directoryStatus(outcome.reason) });
		return message(form, 'saved');
	},

	rename: async (event) => {
		const secret = secretFor(event);
		const data = await event.request.formData();
		const id = placeId(data);
		if (!id) return fail(404, { form: 'rename', error: 'not_found' });
		const form = await superValidate(data, valibot(placeForm), { id: `rename-${id}` });
		if (!form.valid) return fail(400, { renameForm: form });
		const { name, country } = form.data;
		const outcome = await updatePlace(createRequestApi(), secret, id, { name, country });
		if (!outcome.ok) return message(form, outcome.reason, { status: directoryStatus(outcome.reason) });
		return message(form, 'saved');
	},

	link: async (event) => {
		const secret = secretFor(event);
		const data = await event.request.formData();
		const id = placeId(data);
		const venueId = field(data, 'venue_id', { max: 64 });
		if (!id || !isUuid(venueId)) return fail(404, { form: 'link', error: 'not_found' });
		const outcome = await updatePlace(createRequestApi(), secret, id, { venue_id: venueId });
		if (!outcome.ok) return fail(directoryStatus(outcome.reason), { form: 'link', id, error: outcome.reason });
		redirect(303, '/places');
	},

	unlink: async (event) => {
		const secret = secretFor(event);
		const id = placeId(await event.request.formData());
		if (!id) return fail(404, { form: 'unlink', error: 'not_found' });
		const outcome = await updatePlace(createRequestApi(), secret, id, { venue_id: null });
		if (!outcome.ok) return fail(directoryStatus(outcome.reason), { form: 'unlink', id, error: outcome.reason });
		return { form: 'unlink', id, done: true };
	},

	remove: async (event) => {
		const secret = secretFor(event);
		const id = placeId(await event.request.formData());
		if (!id) return fail(404, { form: 'remove', error: 'not_found' });
		const outcome = await deletePlace(createRequestApi(), secret, id);
		if (!outcome.ok) return fail(directoryStatus(outcome.reason), { form: 'remove', id, error: outcome.reason });
		return { form: 'remove', done: true };
	}
};
