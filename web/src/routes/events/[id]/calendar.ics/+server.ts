import { error, redirect } from '@sveltejs/kit';
import { APP_ORIGIN } from '$app/env/private';
import { calendarFile, calendarFilename, eventEntry } from '#lib/calendar.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { parseAppOrigin } from '#lib/server/api/origin.ts';
import { isUuid } from '#lib/server/api/transport.ts';
import { getOpportunity } from '#lib/server/opportunities.ts';
import type { RequestHandler } from './$types';

function appOrigin(): string | undefined {
	try {
		return parseAppOrigin(APP_ORIGIN);
	} catch {
		return undefined;
	}
}

/**
 * A public event as a calendar file (plan item 4.1), made here from the event's own page data;
 * no calendar service is contacted and nothing about the visitor is in it.
 */
export const GET: RequestHandler = async ({ params, url }) => {
	if (!isUuid(params.id)) error(404, 'Not found');
	const outcome = await getOpportunity(createRequestApi(), params.id);
	if (!outcome.ok) {
		if (outcome.reason === 'not_found') error(404, 'Not found');
		error(503, 'Events are unavailable right now. Try again later.');
	}
	const item = outcome.value.value;
	if (outcome.value.replacedId) redirect(301, `/events/${item.id}/calendar.ics`);
	const entry = eventEntry(item, appOrigin() ?? url.origin);
	// Postponed without new dates: nothing to put in a calendar yet.
	if (!entry) error(404, 'This event has no dates yet.');
	return new Response(calendarFile(entry, new Date()), {
		headers: {
			'content-type': 'text/calendar; charset=utf-8',
			'content-disposition': `attachment; filename="${calendarFilename(item.title)}"`,
			'cache-control': 'no-store',
			'x-content-type-options': 'nosniff'
		}
	});
};
