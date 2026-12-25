import { redirect } from '@sveltejs/kit';
import { yearParam } from '#lib/features/records/stats.ts';
import { requireViewer } from '#lib/server/viewer.ts';
import type { RequestHandler } from './$types';

/** Statistics moved onto the History page (plan item 4.3); old links keep their year. */
export const GET: RequestHandler = ({ locals, url }) => {
	requireViewer(locals.viewer, url);
	const year = yearParam(url.searchParams.get('year'));
	redirect(308, year ? `/history?year=${year}#statistics` : '/history#statistics');
};
