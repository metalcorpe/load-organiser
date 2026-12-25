import { error, fail, redirect } from '@sveltejs/kit';
import { message, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters/valibot';
import type { ComponentDetailOut, GearDueOut, RigOut, ServiceOut } from '#lib/contracts/index.ts';
import {
	CANOPY_KINDS,
	intervalChoice,
	parseCanopySize,
	parseJumpLimit,
	readInterval
} from '#lib/features/gear/gear.ts';
import {
	componentForm,
	deleteComponentForm,
	placeForm,
	serviceForm
} from '#lib/features/gear/gear-forms.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { isUuid } from '#lib/server/api/transport.ts';
import { field } from '#lib/server/forms.ts';
import { call, failStatus, isList } from '#lib/server/maintenance.ts';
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
	const secret = secretFor(event);
	const viewer = requireViewer(event.locals.viewer, event.url);
	const id = event.params.id;
	if (id !== 'new' && !isUuid(id)) error(404, 'Not found');
	const api = createRequestApi();
	const [detail, rigs, due] = await Promise.all([
		id === 'new'
			? Promise.resolve(null)
			: call<ComponentDetailOut>(api, 'getComponent', { bearer: secret, id }),
		call<RigOut[]>(api, 'listRigs', { bearer: secret }, isList),
		// One owner-scoped list for all gear; this page shows this component's dates.
		id === 'new'
			? Promise.resolve(null)
			: call<GearDueOut[]>(
					api,
					'listGearDue',
					{ bearer: secret, query: { unknown: 'true' } },
					isList
				)
	]);
	if (detail && !detail.ok) {
		if (detail.reason === 'not_found') error(404, 'Not found');
		error(503, 'Gear is unavailable right now. Try again later.');
	}
	// The component form starts from the record as saved (known good, so no errors on load), or
	// from an empty one with a fresh key for a new component.
	const c = detail?.value.component ?? null;
	const choice = intervalChoice(c?.repack_interval_days);
	const saveForm = await superValidate(
		c
			? {
					version: String(c.version),
					kind: c.kind,
					label: c.label,
					canopy_size_sqft: c.canopy_size_sqft?.toString() ?? '',
					manufacturer: c.manufacturer ?? '',
					model: c.model ?? '',
					serial: c.serial ?? '',
					manufactured: c.manufactured ?? '',
					relation: c.relation,
					acquisition_method: c.acquisition_method ?? '',
					acquired: c.acquired ?? '',
					repack_interval: choice,
					repack_interval_days: choice === 'own' ? (c.repack_interval_days?.toString() ?? '') : '',
					end_of_life_on: c.end_of_life_on ?? '',
					jump_limit: c.jump_limit?.toString() ?? '',
					jump_limit_label: c.jump_limit_label ?? '',
					jump_limit_service_kind: c.jump_limit_service_kind ?? 'maintenance',
					notes: c.notes ?? ''
				}
			: { kind: 'main', client_key: crypto.randomUUID() },
		valibot(componentForm),
		{ id: 'save', errors: false }
	);
	return {
		saveForm,
		// Nothing chosen yet: the rig select starts on its "Choose…" option.
		placeForm: await superValidate({ rig_id: '' }, valibot(placeForm), { id: 'place', errors: false }),
		// One key per rendered form: resubmitting the same form is not a duplicate.
		serviceForm: await superValidate({ client_key: crypto.randomUUID() }, valibot(serviceForm), {
			id: 'service',
			errors: false
		}),
		deleteForm: await superValidate(valibot(deleteComponentForm), { id: 'delete' }),
		emailVerified: viewer.emailVerified,
		detail: detail ? detail.value : null,
		rigs: rigs.ok ? rigs.value.filter((r) => !r.archived) : [],
		due: due?.ok ? due.value.filter((d) => d.component.id === id) : [],
		// UTC day for the first render; the due list then uses the jumper's own day.
		today: new Date().toISOString().slice(0, 10)
	};
};

export const actions: Actions = {
	save: async (event) => {
		const secret = secretFor(event);
		const form = await superValidate(event.request, valibot(componentForm), { id: 'save' });
		if (!form.valid) return fail(400, { saveForm: form });
		const f = form.data;
		// A refused edit keeps the version it was based on, so resending after an edit
		// conflict conflicts again instead of overwriting.
		const based = Number(f.version) || null;
		const refuse = (reason: string) => message(form, reason, { status: 400 });
		const repack = readInterval(f.repack_interval, f.repack_interval_days);
		if (repack === 'invalid') return refuse('repack_interval_invalid');
		const jumpLimit = parseJumpLimit(f.jump_limit);
		const canopy = CANOPY_KINDS.includes(f.kind) ? parseCanopySize(f.canopy_size_sqft) : null;
		if (jumpLimit === 'invalid') return refuse('jump_limit_invalid');
		if (canopy === 'invalid') return refuse('canopy_size_invalid');
		const owned = f.relation === 'owned';
		const body = {
			kind: f.kind,
			label: f.label,
			manufacturer: f.manufacturer || null,
			model: f.model || null,
			serial: f.serial || null,
			manufactured: f.manufactured || null,
			relation: f.relation,
			acquisition_method: owned ? f.acquisition_method || null : null,
			acquired: owned ? f.acquired || null : null,
			notes: f.notes || null,
			// Only a reserve shows the interval choice; anything else sends none (not chosen).
			repack_interval_days: repack,
			end_of_life_on: f.end_of_life_on || null,
			// All three together; empty number and label clear the limit.
			jump_limit: jumpLimit,
			jump_limit_label: f.jump_limit_label || null,
			jump_limit_service_kind:
				jumpLimit === null && !f.jump_limit_label ? null : f.jump_limit_service_kind || null,
			canopy_size_sqft: canopy
		};
		const api = createRequestApi();
		if (event.params.id === 'new') {
			if (!isUuid(f.client_key)) return refuse('invalid_input');
			const created = await call<ComponentDetailOut>(api, 'createComponent', {
				bearer: secret,
				body: { ...body, client_key: f.client_key }
			});
			if (!created.ok) return message(form, created.reason, { status: failStatus(created) });
			redirect(303, `/gear/${created.value.component.id}?saved=1`);
		}
		const updated = await call<ComponentDetailOut>(api, 'updateComponent', {
			bearer: secret,
			id: event.params.id,
			body: { ...body, version: based }
		});
		if (!updated.ok) return message(form, updated.reason, { status: failStatus(updated) });
		// The form now stands on the saved version, so the next save is not a conflict.
		form.data.version = String(updated.value.component.version);
		return message(form, 'saved');
	},

	place: async (event) => {
		const secret = secretFor(event);
		const data = await event.request.formData();
		const form = await superValidate(data, valibot(placeForm), { id: 'place' });
		if (!form.valid) return fail(400, { placeForm: form });
		const { rig_id, on } = form.data;
		const result = await call<ComponentDetailOut>(createRequestApi(), 'placeComponent', {
			bearer: secret,
			id: event.params.id,
			body: { rig_id: rig_id === 'none' ? null : rig_id, on, version: version(data) }
		});
		if (!result.ok) return message(form, result.reason, { status: failStatus(result) });
		return message(form, 'saved');
	},

	service: async (event) => {
		const secret = secretFor(event);
		const form = await superValidate(event.request, valibot(serviceForm), { id: 'service' });
		if (!form.valid) return fail(400, { serviceForm: form });
		const f = form.data;
		const result = await call<ServiceOut>(createRequestApi(), 'addServiceEntry', {
			bearer: secret,
			id: event.params.id,
			body: {
				client_key: f.client_key,
				kind: f.kind,
				done_on: f.done_on,
				due_on: f.due_on || null,
				performed_by: f.performed_by || null,
				notes: f.notes || null
			}
		});
		if (!result.ok) return message(form, result.reason, { status: failStatus(result) });
		redirect(303, `/gear/${event.params.id}?service=1`);
	},

	removeService: async (event) => {
		const secret = secretFor(event);
		const sub = field(await event.request.formData(), 'entry', { max: 64 });
		if (!isUuid(sub)) return fail(404, { form: 'removeService', error: 'not_found' });
		const result = await call<null>(createRequestApi(), 'deleteServiceEntry', {
			bearer: secret,
			id: event.params.id,
			sub
		});
		if (!result.ok)
			return fail(failStatus(result), { form: 'removeService', error: result.reason });
		return { form: 'removeService', done: true };
	},

	archive: async (event) => {
		const secret = secretFor(event);
		const data = await event.request.formData();
		const result = await call<ComponentDetailOut>(createRequestApi(), 'archiveComponent', {
			bearer: secret,
			id: event.params.id,
			body: { archived: field(data, 'archived', { max: 5 }) === 'true', version: version(data) }
		});
		if (!result.ok) return fail(failStatus(result), { form: 'archive', error: result.reason });
		return { form: 'archive', done: true };
	},

	delete: async (event) => {
		const secret = secretFor(event);
		const data = await event.request.formData();
		const form = await superValidate(data, valibot(deleteComponentForm), { id: 'delete' });
		if (!form.valid) return fail(400, { deleteForm: form });
		const v = version(data);
		const result = await call<null>(createRequestApi(), 'deleteComponent', {
			bearer: secret,
			id: event.params.id,
			query: { version: v ? String(v) : undefined }
		});
		if (!result.ok) return message(form, result.reason, { status: failStatus(result) });
		redirect(303, '/gear?deleted=1');
	}
};
