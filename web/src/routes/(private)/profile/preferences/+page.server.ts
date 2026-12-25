import { fail, redirect } from '@sveltejs/kit';
import { message, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters/valibot';
import { exitWeightForm, licenceForm } from '#lib/features/gear/preference-forms.ts';
import type { ExitWeightSettingOut, LicenceOut } from '#lib/contracts/index.ts';
import { isLicence } from '#lib/currency.ts';
import { inUnit, parseWeight } from '#lib/features/gear/wing-loading.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { call, failStatus, isRecord } from '#lib/server/maintenance.ts';
import { readSessionSecret } from '#lib/server/session.ts';
import { requireViewer } from '#lib/server/viewer.ts';
import type { Actions, PageServerLoad } from './$types';

const isLicenceOut = (body: unknown) => isRecord(body) && isLicence(body.licence);
const isWeightOut = (body: unknown) =>
	isRecord(body) && (body.unit === 'kg' || body.unit === 'lb') && 'exit_weight' in body;

export const load: PageServerLoad = async ({ locals, url, cookies }) => {
	requireViewer(locals.viewer, url);
	const secret = readSessionSecret(cookies);
	// Without an answer the forms still show; only the current value is unknown.
	const api = createRequestApi();
	const [licence, weight] = secret
		? await Promise.all([
				call<LicenceOut>(api, 'getLicence', { bearer: secret }, isLicenceOut),
				call<ExitWeightSettingOut>(api, 'getExitWeight', { bearer: secret }, isWeightOut)
			])
		: [null, null];
	const saved = weight?.ok ? weight.value.exit_weight : null;
	return {
		// The forms start from what is saved (known good, so no errors on load).
		licenceForm: await superValidate(
			{ licence: licence?.ok ? licence.value.licence : 'none' },
			valibot(licenceForm),
			{ id: 'licence', errors: false }
		),
		exitWeightForm: await superValidate(
			{
				exit_weight: saved ? String(inUnit(saved.grams, saved.unit)) : '',
				exit_weight_unit: weight?.ok ? weight.value.unit : 'kg'
			},
			valibot(exitWeightForm),
			{ id: 'exitWeight', errors: false }
		),
		licence: licence?.ok ? licence.value.licence : null,
		exitWeight: weight?.ok ? weight.value : null
	};
};

function secretOrSignIn(locals: App.Locals, url: URL, cookies: Parameters<typeof readSessionSecret>[0]) {
	requireViewer(locals.viewer, url);
	const secret = readSessionSecret(cookies);
	if (!secret) redirect(303, '/sign-in');
	return secret;
}

// The licence and the exit weight, edited here; Me shows them as a summary.
export const actions: Actions = {
	licence: async ({ locals, url, cookies, request }) => {
		const secret = secretOrSignIn(locals, url, cookies);
		const form = await superValidate(request, valibot(licenceForm), { id: 'licence' });
		if (!form.valid) return fail(400, { licenceForm: form });
		const outcome = await call<LicenceOut>(
			createRequestApi(),
			'setLicence',
			{ bearer: secret, body: { licence: form.data.licence as LicenceOut['licence'] } },
			isLicenceOut
		);
		if (!outcome.ok) return message(form, outcome.reason, { status: failStatus(outcome) });
		return message(form, 'saved');
	},

	exitWeight: async ({ locals, url, cookies, request }) => {
		const secret = secretOrSignIn(locals, url, cookies);
		const form = await superValidate(request, valibot(exitWeightForm), { id: 'exitWeight' });
		if (!form.valid) return fail(400, { exitWeightForm: form });
		const raw = form.data.exit_weight;
		const unit = form.data.exit_weight_unit as 'kg' | 'lb';
		const grams = parseWeight(raw, unit);
		const outcome = await call<ExitWeightSettingOut>(
			createRequestApi(),
			'setExitWeight',
			{
				bearer: secret,
				body: { value: grams === null ? null : Number(raw.replace(',', '.')), unit }
			},
			isWeightOut
		);
		if (!outcome.ok) return message(form, outcome.reason, { status: failStatus(outcome) });
		return message(form, grams === null ? 'cleared' : 'saved');
	}
};
