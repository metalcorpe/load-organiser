import { error, fail, redirect } from '@sveltejs/kit';
import { superValidate, type SuperValidated } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters/valibot';
import type { ComponentDetailOut, JumpDetailOut, SharingOut } from '#lib/contracts/index.ts';
import { isCountryCode } from '#lib/countries.ts';
import { formLoading, inUnit } from '#lib/features/gear/wing-loading.ts';
import { jumpForm, type JumpFields } from '#lib/features/logbook/jump-form.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { isUuid } from '#lib/server/api/transport.ts';
import { createPlace } from '#lib/server/directory.ts';
import { field } from '#lib/server/forms.ts';
import { jumpBody, newComponent } from '#lib/server/jump-form.ts';
import {
	chosenLocation,
	gearFor,
	loadingFor,
	pickerData,
	placesFor
} from '#lib/server/jump-page.ts';
import { call, failStatus } from '#lib/server/maintenance.ts';
import { version } from '#lib/server/review-forms.ts';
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
	if (!isUuid(event.params.id)) error(404, 'Not found');
	const api = createRequestApi();
	const detail = await call<JumpDetailOut>(api, 'getJump', { bearer: secret, id: event.params.id });
	if (!detail.ok) {
		if (detail.reason === 'not_found') error(404, 'Not found');
		error(503, 'Your logbook is unavailable right now. Try again later.');
	}
	const jump = detail.value.jump;
	const [places, sharing, loading] = await Promise.all([
		placesFor(api, secret),
		call<SharingOut>(api, 'getJumpSharing', { bearer: secret, id: jump.id }),
		// The highest wing loading among the other jumps, for the edit form's note.
		loadingFor(api, secret, jump.id)
	]);
	const changing = event.url.searchParams.get('change') === '1';
	const override = await chosenLocation(api, secret, event.url, places ?? []);
	// The form starts from the jump as saved, with the version it is based on. The weight is
	// shown in the form's unit; the saved grams and how they were shown go along, so an
	// untouched weight is never rounded through the unit (jump-form.ts).
	const unit = formLoading(loading, jump.wing_loading.unit).unit;
	const shownWeight = jump.exit_weight_grams === null ? '' : String(inUnit(jump.exit_weight_grams, unit));
	const saved: Partial<JumpFields> = {
		version: String(jump.version),
		jumped_on: jump.jumped_on,
		jump_type: jump.jump_type,
		tandem_role: jump.tandem_role ?? '',
		jump_number: jump.jump_number?.toString() ?? '',
		exit_time: jump.exit_time?.slice(0, 5) ?? '',
		time_zone: jump.time_zone ?? '',
		exit_altitude: jump.exit_altitude?.toString() ?? '',
		deployment_altitude: jump.deployment_altitude?.toString() ?? '',
		altitude_unit: jump.altitude_unit ?? '',
		altitude_datum: jump.altitude_datum,
		freefall_seconds: jump.freefall_seconds?.toString() ?? '',
		component_ids: jump.components.map((c) => c.id),
		other_gear: jump.other_gear ?? '',
		aircraft: jump.aircraft ?? '',
		exit_weight: shownWeight,
		exit_weight_unit: unit,
		exit_weight_saved: jump.exit_weight_grams?.toString() ?? '',
		exit_weight_shown: shownWeight,
		notes: jump.notes ?? '',
		links: jump.links.join('\n'),
		new_component_key: crypto.randomUUID()
	};
	return {
		saveForm: await superValidate(saved, valibot(jumpForm), { id: 'save', errors: false }),
		emailVerified: viewer.emailVerified,
		detail: detail.value,
		places: places ?? [],
		// Null when sharing could not be read; the page then only links to it.
		post: sharing.ok ? sharing.value.post : null,
		sharingOk: sharing.ok,
		changing,
		override,
		picker: changing ? await pickerData(api, event.url) : null,
		gear: await gearFor(api, secret, jump.components),
		loading
	};
};

/**
 * A refused save: the form as sent, with the reason. It keeps the version it was based on,
 * so resending after an edit conflict conflicts again instead of overwriting.
 */
function refuse(status: number, form: SuperValidated<JumpFields>, reason: string) {
	form.message = reason;
	return fail(status, { saveForm: form });
}

export const actions: Actions = {
	place: async (event) => {
		const secret = secretFor(event);
		const data = await event.request.formData();
		const name = field(data, 'name', { max: 200, trim: true });
		const country = field(data, 'country', { max: 2 });
		if (!name || !isCountryCode(country)) return fail(400, { form: 'place', error: 'missing' });
		const created = await createPlace(createRequestApi(), secret, { name, country });
		if (!created.ok) return fail(400, { form: 'place', error: created.reason });
		redirect(303, `/jumps/${event.params.id}?place=${created.value.id}`);
	},

	save: async (event) => {
		const secret = secretFor(event);
		const form = await superValidate(event.request, valibot(jumpForm), { id: 'save' });
		if (!form.valid) return fail(400, { saveForm: form });
		const based = Number(form.data.version);
		const parsed = jumpBody(form.data);
		if ('error' in parsed) return refuse(400, form, parsed.error);
		const extra = newComponent(form.data);
		if (extra === 'invalid') return refuse(400, form, 'label_required');
		const api = createRequestApi();
		const body = parsed.body;
		if (extra) {
			const component = await call<ComponentDetailOut>(api, 'createComponent', {
				bearer: secret,
				body: { client_key: extra.clientKey, kind: extra.kind, label: extra.label }
			});
			if (!component.ok) return refuse(failStatus(component), form, component.reason);
			body.component_ids = [...(body.component_ids as string[]), component.value.component.id];
		}
		const updated = await call<JumpDetailOut>(api, 'updateJump', {
			bearer: secret,
			id: event.params.id,
			body: { ...body, version: Number.isInteger(based) && based > 0 ? based : null }
		});
		if (!updated.ok) return refuse(failStatus(updated), form, updated.reason);
		redirect(303, `/jumps/${event.params.id}?saved=1`);
	},

	delete: async (event) => {
		const secret = secretFor(event);
		const data = await event.request.formData();
		if (field(data, 'confirm', { max: 4 }) !== 'on') {
			return fail(400, { form: 'delete', error: 'confirm_delete' });
		}
		const v = version(data);
		const result = await call<null>(createRequestApi(), 'deleteJump', {
			bearer: secret,
			id: event.params.id,
			query: { version: v ? String(v) : undefined }
		});
		if (!result.ok) return fail(failStatus(result), { form: 'delete', error: result.reason });
		redirect(303, '/jumps?deleted=1');
	}
};
