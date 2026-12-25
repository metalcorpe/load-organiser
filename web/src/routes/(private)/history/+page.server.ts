import { redirect } from '@sveltejs/kit';
import type { HistoryOut, MilestonesOut, StatsOut } from '#lib/contracts/index.ts';
import { createRequestApi } from '#lib/server/api/client.ts';
import { isHistory } from '#lib/server/history.ts';
import { call, isRecord } from '#lib/server/maintenance.ts';
import { readSessionSecret } from '#lib/server/session.ts';
import { requireViewer } from '#lib/server/viewer.ts';
import { yearParam } from '#lib/features/records/stats.ts';
import type { PageServerLoad } from './$types';

const isStats = (body: unknown) =>
	isRecord(body) &&
	isRecord((body as StatsOut).total) &&
	Array.isArray((body as StatsOut).per_year) &&
	Array.isArray((body as StatsOut).by_type);

/**
 * History and statistics on one page (plan item 4.3; /stats redirects here): three owner-only
 * calls side by side, each failing on its own, whatever the logbook's size.
 */
export const load: PageServerLoad = async (event) => {
	requireViewer(event.locals.viewer, event.url);
	const secret = readSessionSecret(event.cookies);
	if (!secret) redirect(303, '/sign-in');
	const year = yearParam(event.url.searchParams.get('year'));
	const api = createRequestApi();
	const [history, milestones, stats] = await Promise.all([
		call<HistoryOut>(api, 'getHistory', { bearer: secret }, isHistory),
		call<MilestonesOut>(
			api,
			'getMilestones',
			{ bearer: secret },
			(body) => isRecord(body) && Array.isArray(body.items)
		),
		call<StatsOut>(api, 'getStats', { bearer: secret, query: { year: year || undefined } }, isStats)
	]);
	return {
		milestones: milestones.ok
			? { ok: true as const, ...milestones.value }
			: { ok: false as const, reason: milestones.reason },
		// UTC day for the first render; the currency status then uses the jumper's own day.
		today: new Date().toISOString().slice(0, 10),
		history: history.ok
			? { ok: true as const, ...history.value }
			: { ok: false as const, reason: history.reason },
		year,
		stats: stats.ok
			? { ok: true as const, ...stats.value }
			: { ok: false as const, reason: stats.reason }
	};
};
