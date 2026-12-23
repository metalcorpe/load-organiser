import { fail, redirect } from '@sveltejs/kit';
import type { RecordsOut, RestoreCheckOut, RestoreOut } from '#lib/contracts/index.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { dateParam } from '#lib/print.ts';
import { call, failStatus, type Refusal } from '#lib/server/maintenance.ts';
import { readRestoreUpload } from '#lib/server/restore-upload.ts';
import { readSessionSecret } from '#lib/server/session.ts';
import { sendConfirmationCode } from '#lib/server/identity.ts';
import { statusFor } from '#lib/auth-messages.ts';
import { requireViewer } from '#lib/server/viewer.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

function secretFor(event: Pick<RequestEvent, 'locals' | 'url' | 'cookies'>): string {
	requireViewer(event.locals.viewer, event.url);
	const secret = readSessionSecret(event.cookies);
	if (!secret) redirect(303, '/sign-in');
	return secret;
}

/** Where an archive failed (position and rule code only; the API sends no content). */
function problemOf(refusal: Refusal): string | null {
	const problem = 'body' in refusal ? refusal.body?.problem : undefined;
	return typeof problem === 'string' && /^[\w.[\]]{1,200}$/.test(problem) ? problem : null;
}

export const load: PageServerLoad = async (event) => {
	const viewer = requireViewer(event.locals.viewer, event.url);
	const secret = secretFor(event);
	const records = await call<RecordsOut>(createRequestApi(), 'getRecords', { bearer: secret });
	return {
		emailVerified: viewer.emailVerified,
		email: viewer.email,
		records: records.ok
			? { ok: true as const, ...records.value }
			: { ok: false as const, reason: records.reason },
		exportRefused: event.url.searchParams.get('export')?.slice(0, 40) ?? null,
		// A refused spreadsheet download comes back here with its reason and dates.
		sheet: {
			error: (event.url.searchParams.get('spreadsheet') ?? '').slice(0, 40) || null,
			from: dateParam(event.url.searchParams.get('from')),
			until: dateParam(event.url.searchParams.get('until'))
		}
	};
};

export const actions: Actions = {
	/** Emails a fresh code to the person's own address, for the restore (provider sign-ins). */
	sendCode: async (event) => {
		const secret = secretFor(event);
		const outcome = await sendConfirmationCode(createRequestApi(), secret, event.getClientAddress());
		if (!outcome.ok) {
			const error = outcome.reason === 'too_many_attempts' ? 'code_send_limited' : outcome.reason;
			return fail(statusFor(outcome.reason), { form: 'restore', error });
		}
		return { form: 'restore', codeSent: true };
	},

	check: async (event) => {
		const secret = secretFor(event);
		const upload = await readRestoreUpload(event.request, { need: 'nothing' });
		if (!upload.ok) return fail(upload.status, { form: 'check', error: upload.error });
		const result = await call<RestoreCheckOut>(createRequestApi(), 'checkRestore', {
			bearer: secret,
			rawBody: upload.bytes
		});
		if (!result.ok) {
			return fail(failStatus(result), {
				form: 'check',
				error: result.reason,
				problem: problemOf(result)
			});
		}
		return { form: 'check', check: result.value };
	},

	restore: async (event) => {
		const secret = secretFor(event);
		const upload = await readRestoreUpload(event.request, { need: 'code' });
		if (!upload.ok) return fail(upload.status, { form: 'restore', error: upload.error });
		const result = await call<RestoreOut>(createRequestApi(), 'restoreRecords', {
			bearer: secret,
			rawBody: upload.bytes,
			confirmCode: upload.code,
			clientIp: event.getClientAddress()
		});
		if (!result.ok) {
			return fail(failStatus(result), {
				form: 'restore',
				error: result.reason,
				problem: problemOf(result),
				codeSent: true
			});
		}
		return { form: 'restore', result: result.value };
	}
};
