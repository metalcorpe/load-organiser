import { redirect } from '@sveltejs/kit';
import { requireViewer } from '#lib/server/viewer.ts';
import type { RequestHandler } from './$types';

/**
 * The Records hub is retired (plan item 4.3): its links are on Me, and the export, restore,
 * spreadsheet and printable logbook are together under Me → Your data. Old links land there.
 */
export const GET: RequestHandler = ({ locals, url }) => {
	requireViewer(locals.viewer, url);
	redirect(308, `/profile/data${url.search}`);
};
