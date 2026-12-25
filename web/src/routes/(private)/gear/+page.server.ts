import { fail, redirect } from '@sveltejs/kit';
import { message, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters/valibot';
import { rigForm } from '#lib/features/gear/gear-forms.ts';
import type { ComponentSummaryOut, GearDueOut, RigOut } from '#lib/contracts/index.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { field } from '#lib/server/forms.ts';
import { call, failStatus, isList } from '#lib/server/maintenance.ts';
import { readSessionSecret } from '#lib/server/session.ts';
import { requireViewer } from '#lib/server/viewer.ts';
import { isUuid } from '#lib/server/api/transport.ts';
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
	const archived = event.url.searchParams.get('archived') === '1';
	const api = createRequestApi();
	const [components, rigs, due] = await Promise.all([
		call<ComponentSummaryOut[]>(
			api,
			'listComponents',
			{ bearer: secret, query: { archived: archived ? 'true' : undefined } },
			isList
		),
		call<RigOut[]>(api, 'listRigs', { bearer: secret }, isList),
		// Dates coming due on current gear; not shown with the archived list.
		archived
			? null
			: call<GearDueOut[]>(
					api,
					'listGearDue',
					{ bearer: secret, query: { unknown: 'true' } },
					isList
				)
	]);
	return {
		emailVerified: viewer.emailVerified,
		archived,
		// One key per rendered form: resubmitting the same form is not a duplicate.
		rigForm: await superValidate({ client_key: crypto.randomUUID() }, valibot(rigForm), { errors: false }),
		components: components.ok
			? { ok: true as const, items: components.value }
			: { ok: false as const, reason: components.reason },
		rigs: rigs.ok
			? { ok: true as const, items: rigs.value }
			: { ok: false as const, reason: rigs.reason },
		due: due?.ok ? due.value : [],
		// not_found: an API without due dates yet (the Worker deployed first during a
		// rollover). Like the Logbook, that is an empty list, not a failure.
		dueFailed: due ? !due.ok && due.reason !== 'not_found' : false,
		// UTC day for the first render; the due list then uses the jumper's own day.
		today: new Date().toISOString().slice(0, 10)
	};
};

export const actions: Actions = {
	rig: async (event) => {
		const secret = secretFor(event);
		const form = await superValidate(event.request, valibot(rigForm));
		if (!form.valid) return fail(400, { rigForm: form });
		const { client_key, label } = form.data;
		const result = await call<RigOut>(createRequestApi(), 'createRig', {
			bearer: secret,
			body: { client_key, label }
		});
		if (!result.ok) return message(form, result.reason, { status: failStatus(result) });
		redirect(303, '/gear?rig=1');
	},

	archiveRig: async (event) => {
		const secret = secretFor(event);
		const data = await event.request.formData();
		const id = field(data, 'id', { max: 64 });
		const version = Number(field(data, 'version', { max: 12 }));
		if (!isUuid(id)) return fail(404, { form: 'archiveRig', error: 'not_found' });
		const result = await call<RigOut>(createRequestApi(), 'updateRig', {
			bearer: secret,
			id,
			body: { archived: field(data, 'archived', { max: 5 }) === 'true', version: version || null }
		});
		if (!result.ok) return fail(failStatus(result), { form: 'archiveRig', error: result.reason });
		return { form: 'archiveRig', done: true };
	},

	// The usual rig: its current components are ticked on a new jump (one at most).
	usualRig: async (event) => {
		const secret = secretFor(event);
		const data = await event.request.formData();
		const id = field(data, 'id', { max: 64 });
		const version = Number(field(data, 'version', { max: 12 }));
		const usual = field(data, 'usual', { max: 5 }) === 'true';
		if (!isUuid(id)) return fail(404, { form: 'usualRig', error: 'not_found' });
		const result = await call<RigOut>(createRequestApi(), 'updateRig', {
			bearer: secret,
			id,
			body: { usual, version: version || null }
		});
		if (!result.ok) return fail(failStatus(result), { form: 'usualRig', error: result.reason });
		return { form: 'usualRig', done: true, usual };
	}
};
