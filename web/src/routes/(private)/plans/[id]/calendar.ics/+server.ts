import { error, redirect } from '@sveltejs/kit';
import { APP_ORIGIN } from '$app/env/private';
import { calendarFile, calendarFilename, planEntry } from '#lib/calendar.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { parseAppOrigin } from '#lib/server/api/origin.ts';
import { isUuid } from '#lib/server/api/transport.ts';
import { listPlans } from '#lib/server/opportunities.ts';
import { readSessionSecret } from '#lib/server/session.ts';
import { requireViewer } from '#lib/server/viewer.ts';
import type { RequestHandler } from './$types';

function appOrigin(): string | undefined {
	try {
		return parseAppOrigin(APP_ORIGIN);
	} catch {
		return undefined;
	}
}

/**
 * One of the owner's own plans as a calendar file (plan item 4.1). Private: read with the
 * owner's session from their plans (at most 100), never cached; another person's plan or a
 * missing one is the same 404.
 */
export const GET: RequestHandler = async ({ locals, params, url, cookies }) => {
	requireViewer(locals.viewer, url);
	const secret = readSessionSecret(cookies);
	if (!secret) redirect(303, '/sign-in');
	if (!isUuid(params.id)) error(404, 'Not found');
	const plans = await listPlans(createRequestApi(), secret);
	if (!plans.ok) error(503, 'Your plans are unavailable right now. Try again later.');
	const plan = plans.value.find((p) => p.id === params.id.toLowerCase());
	if (!plan) error(404, 'Not found');
	return new Response(calendarFile(planEntry(plan, appOrigin() ?? url.origin), new Date()), {
		headers: {
			'content-type': 'text/calendar; charset=utf-8',
			'content-disposition': `attachment; filename="${calendarFilename(plan.title)}"`,
			'cache-control': 'no-store',
			'x-content-type-options': 'nosniff'
		}
	});
};
