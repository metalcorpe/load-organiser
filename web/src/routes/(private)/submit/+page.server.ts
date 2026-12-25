import { fail, redirect } from '@sveltejs/kit';
import { message, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters/valibot';
import { submissionForm } from '#lib/features/review/review-forms.ts';
import type {
	OwnSubmissionOut as OwnSubmission,
	SubmissionIntakeOut as Intake
} from '#lib/contracts/index.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { isUuid } from '#lib/server/api/transport.ts';
import { call, failStatus, isList, isRecord } from '#lib/server/maintenance.ts';
import { readSessionSecret } from '#lib/server/session.ts';
import { requireViewer } from '#lib/server/viewer.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';
import { intakePaused } from '#lib/intake.ts';

const KINDS = ['suggest_venue', 'suggest_listing', 'correction', 'report', 'feedback'] as const;
const TARGETS = ['venue', 'provider', 'opportunity'] as const;

function secretFor(event: Pick<RequestEvent, 'locals' | 'url' | 'cookies'>): string {
	requireViewer(event.locals.viewer, event.url);
	const secret = readSessionSecret(event.cookies);
	if (!secret) redirect(303, '/sign-in');
	return secret;
}

function pick<T extends string>(raw: string | null, allowed: readonly T[]): T | null {
	return raw && (allowed as readonly string[]).includes(raw) ? (raw as T) : null;
}

export const load: PageServerLoad = async (event) => {
	const secret = secretFor(event);
	const viewer = requireViewer(event.locals.viewer, event.url);
	const params = event.url.searchParams;
	const targetKind = pick(params.get('target_kind'), TARGETS);
	const targetId = params.get('target_id');
	const api = createRequestApi();
	const [mine, intake] = await Promise.all([
		call<OwnSubmission[]>(api, 'listOwnSubmissions', { bearer: secret }, isList),
		call<Intake>(
			api,
			'getSubmissionIntake',
			{ bearer: secret },
			(v) => isRecord(v) && typeof v.open === 'boolean'
		)
	]);
	const target = targetKind && isUuid(targetId) ? { kind: targetKind, id: targetId } : null;
	const kind = pick(params.get('kind'), KINDS) ?? 'suggest_listing';
	// What the radios offer: a form about an item is a correction or a report, else a suggestion.
	const kinds: readonly (typeof KINDS)[number][] = target
		? ['correction', 'report']
		: ['suggest_listing', 'suggest_venue', 'feedback'];
	return {
		// One key per rendered form: resubmitting the same form is not a duplicate.
		submitForm: await superValidate(
			{
				client_key: crypto.randomUUID(),
				kind: kinds.includes(kind) ? kind : kinds[0],
				target_kind: target?.kind ?? '',
				target_id: target?.id ?? ''
			},
			valibot(submissionForm),
			{ errors: false }
		),
		emailVerified: viewer.emailVerified,
		paused: intakePaused(intake),
		kind,
		kinds,
		target,
		title: (params.get('title') ?? '').slice(0, 160),
		mine: mine.ok
			? { ok: true as const, items: mine.value }
			: { ok: false as const, reason: mine.reason }
	};
};

export const actions: Actions = {
	default: async (event) => {
		const secret = secretFor(event);
		const form = await superValidate(event.request, valibot(submissionForm));
		if (!form.valid) return fail(400, { submitForm: form });
		const f = form.data;
		const kind = pick(f.kind, KINDS);
		if (!kind) return message(form, 'invalid_input', { status: 400 });
		const targetKind = pick(f.target_kind, TARGETS);
		const targetId = f.target_id;
		const outcome = await call<OwnSubmission>(createRequestApi(), 'createSubmission', {
			bearer: secret,
			body: {
				client_key: f.client_key,
				kind,
				message: f.message,
				source_url: f.source_url || null,
				target_kind: targetKind && isUuid(targetId) ? targetKind : null,
				target_id: targetKind && isUuid(targetId) ? targetId : null
			}
		});
		if (!outcome.ok) return message(form, outcome.reason, { status: failStatus(outcome) });
		redirect(303, '/submit?sent=1');
	}
};
