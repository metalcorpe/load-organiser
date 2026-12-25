import { fail, redirect } from '@sveltejs/kit';
import { message, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters/valibot';
import { undoImportForm } from '#lib/features/records/record-forms.ts';
import type {
	ImportCheckOut,
	ImportOut,
	ImportResultOut,
	JumpPageOut
} from '#lib/contracts/index.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { isUuid } from '#lib/server/api/transport.ts';
import { field } from '#lib/server/forms.ts';
import { readImportUpload } from '#lib/server/import-upload.ts';
import { call, failStatus, isList, isPage, type Refusal } from '#lib/server/maintenance.ts';
import { readSessionSecret } from '#lib/server/session.ts';
import { requireViewer } from '#lib/server/viewer.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

function secretFor(event: Pick<RequestEvent, 'locals' | 'url' | 'cookies'>): string {
	requireViewer(event.locals.viewer, event.url);
	const secret = readSessionSecret(event.cookies);
	if (!secret) redirect(303, '/sign-in');
	return secret;
}

/** Place names the API listed for `country_required` (plain text, bounded). */
function namesOf(refusal: Refusal): string[] {
	const names = 'body' in refusal ? refusal.body?.names : undefined;
	return Array.isArray(names)
		? names
				.filter((n): n is string => typeof n === 'string')
				.slice(0, 50)
				.map((n) => n.slice(0, 120))
		: [];
}

export const load: PageServerLoad = async (event) => {
	const viewer = requireViewer(event.locals.viewer, event.url);
	const secret = secretFor(event);
	const api = createRequestApi();
	const [imports, logbook] = await Promise.all([
		call<ImportOut[]>(api, 'listJumpImports', { bearer: secret }, isList),
		// How many jumps the logbook holds now, to state the room left before a file is chosen.
		call<JumpPageOut>(
			api,
			'listJumps',
			{ bearer: secret, query: { limit: '1' } },
			(body) => isPage(body) && typeof (body as JumpPageOut).recorded_total === 'number'
		)
	]);
	// Each import's undo box is a form of its own (known good, so no errors on load).
	const undoForms = Object.fromEntries(
		await Promise.all(
			(imports.ok ? imports.value : []).map(async (item) => [
				item.id,
				await superValidate(valibot(undoImportForm), { id: `undo-${item.id}` })
			])
		)
	);
	return {
		undoForms,
		emailVerified: viewer.emailVerified,
		recorded: logbook.ok ? logbook.value.recorded_total : null,
		imports: imports.ok
			? { ok: true as const, items: imports.value }
			: { ok: false as const, reason: imports.reason }
	};
};

export const actions: Actions = {
	check: async (event) => {
		const secret = secretFor(event);
		const upload = await readImportUpload(event.request);
		if (!upload.ok) {
			return fail(upload.status, {
				form: 'check',
				error: upload.error,
				choices: upload.choices
			});
		}
		// "Check again" comes from the import form, which carries the checked fingerprint:
		// a check takes none (only an import compares it).
		const { expected: _checked, ...query } = upload.query;
		const result = await call<ImportCheckOut>(createRequestApi(), 'checkJumpImport', {
			bearer: secret,
			rawBody: upload.bytes,
			query
		});
		if (!result.ok) {
			return fail(failStatus(result), {
				form: 'check',
				error: result.reason,
				names: namesOf(result),
				choices: upload.choices
			});
		}
		return { form: 'check', check: result.value, choices: upload.choices };
	},

	import: async (event) => {
		const secret = secretFor(event);
		const upload = await readImportUpload(event.request);
		if (!upload.ok) {
			return fail(upload.status, {
				form: 'import',
				error: upload.error,
				choices: upload.choices
			});
		}
		const result = await call<ImportResultOut>(createRequestApi(), 'importJumps', {
			bearer: secret,
			rawBody: upload.bytes,
			query: upload.query
		});
		if (!result.ok) {
			return fail(failStatus(result), {
				form: 'import',
				error: result.reason,
				names: namesOf(result),
				choices: upload.choices
			});
		}
		return { form: 'import', result: result.value, choices: upload.choices };
	},

	undo: async (event) => {
		const secret = secretFor(event);
		const data = await event.request.formData();
		const id = field(data, 'id', { max: 64 });
		if (!isUuid(id)) return fail(400, { form: 'undo', id, error: 'not_found' });
		const form = await superValidate(data, valibot(undoImportForm), { id: `undo-${id}` });
		if (!form.valid) return fail(400, { undoForm: form });
		const result = await call<ImportOut>(createRequestApi(), 'undoJumpImport', {
			bearer: secret,
			id,
			body: { confirm: true }
		});
		if (!result.ok) return message(form, result.reason, { status: failStatus(result) });
		return { form: 'undo', id, undone: result.value, undoForm: form };
	}
};
