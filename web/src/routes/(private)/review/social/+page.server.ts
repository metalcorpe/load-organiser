import { message, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters/valibot';
import { decideForm, moderateForm } from '#lib/features/review/review-forms.ts';
import { fail } from '@sveltejs/kit';
import type { ReportPageOut } from '#lib/contracts/index.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { isHandle, isUuid } from '#lib/server/api/transport.ts';
import { field } from '#lib/server/forms.ts';
import { call, failStatus, isPage } from '#lib/server/maintenance.ts';
import { requireReviewer } from '#lib/server/reviewer.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const secret = requireReviewer(event);
	const status = event.url.searchParams.get('status') === 'closed' ? 'closed' : 'open';
	const raw = event.url.searchParams.get('cursor') ?? '';
	const cursor = isUuid(raw) ? raw : undefined;
	// Open reports come oldest first (the longest waiting on top), decided ones newest first.
	const reports = await call<ReportPageOut>(
		createRequestApi(),
		'listSocialReports',
		{ bearer: secret, query: { status, cursor } },
		isPage
	);
	return {
		status,
		paged: cursor !== undefined,
		reports: reports.ok
			? {
					ok: true as const,
					items: reports.value.items,
					next: reports.value.next_cursor,
					open: reports.value.open_count
				}
			: { ok: false as const, reason: reports.reason }
	};
};

export const actions: Actions = {
	decide: async (event) => {
		const secret = requireReviewer(event);
		const data = await event.request.formData();
		const id = field(data, 'id', { max: 64 });
		if (!isUuid(id)) return fail(404, { form: 'decide', id, error: 'not_found' });
		const form = await superValidate(data, valibot(decideForm), { id: `decide-${id}` });
		if (!form.valid) return fail(400, { decideForm: form });
		const result = await call(createRequestApi(), 'decideSocialReport', {
			bearer: secret,
			id,
			body: { decision: form.data.decision, reason: form.data.reason || null }
		});
		if (!result.ok) return message(form, result.reason, { status: failStatus(result) });
		return message(form, 'decided');
	},

	moderate: async (event) => {
		const secret = requireReviewer(event);
		const data = await event.request.formData();
		const handle = field(data, 'handle', { max: 40 });
		if (!isHandle(handle)) return fail(404, { form: 'moderate', handle, error: 'not_found' });
		// The report this action came from names the form on the page; it is an id, like `decide`'s.
		const report = field(data, 'report', { max: 64 });
		if (report && !isUuid(report)) return fail(404, { form: 'moderate', handle, error: 'not_found' });
		const form = await superValidate(data, valibot(moderateForm), { id: `moderate-${report || handle}` });
		if (!form.valid) return fail(400, { moderateForm: form });
		const result = await call(createRequestApi(), 'moderateProfile', {
			bearer: secret,
			handle,
			body: {
				hidden: form.data.hidden,
				publishing_restricted: form.data.restricted,
				reason: form.data.reason
			}
		});
		if (!result.ok) return message(form, result.reason, { status: failStatus(result) });
		return message(form, 'updated');
	}
};
