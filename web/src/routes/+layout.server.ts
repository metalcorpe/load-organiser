import { DEMO_DATA } from '$app/env/private';
import { createRequestApi } from '#lib/server/api/client.ts';
import { loadAttention } from '#lib/server/attention.ts';
import { readSessionSecret } from '#lib/server/session.ts';
import { THEME_COOKIE, parseTheme } from '#lib/theme.ts';
import type { LayoutServerLoad } from './$types';

// Minimal identity for rendering the current account. Never the session secret.
export const load: LayoutServerLoad = async ({ locals, cookies }) => {
	const viewer = locals.viewer;
	const secret = viewer ? readSessionSecret(cookies) : undefined;
	return {
		// The members' tab bar dots (gear due, follow requests): read with each full page load and
		// after a form is sent, not on a tab switch; null leaves them off.
		attention: secret ? await loadAttention(createRequestApi(), secret) : null,
		viewer: viewer
			? {
					accountId: viewer.accountId,
					email: viewer.email,
					displayName: viewer.displayName,
					emailVerified: viewer.emailVerified,
					sessionExpiresAt: viewer.sessionExpiresAt,
					reviewer: viewer.reviewer
				}
			: null,
		sessionUnconfirmed: locals.sessionUnconfirmed,
		// The header theme button shows the current choice (theme.ts).
		theme: parseTheme(cookies.get(THEME_COOKIE)),
		// Said once for the whole copy, not per listing (scripts/dev.sh sets it).
		demoData: DEMO_DATA
	};
};
