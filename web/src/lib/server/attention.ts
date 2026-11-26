/**
 * The counts behind the tab bar's dots (#2.3), read once per full page load and after a form
 * is sent (the root layout's load), never on a tab switch. Two owner-scoped reads in
 * parallel; a slow or failed one leaves the dots off rather than holding the page.
 */
import type { GearDueOut, OwnProfileOut } from '#lib/contracts/index.ts';
import { attentionFrom, type Attention } from '#lib/attention.ts';
import type { ApiTransport } from './api/transport.ts';
import { call, isList } from './maintenance.ts';

/** Under the usual upstream timeout: the dots never decide how long a page takes. */
export const ATTENTION_TIMEOUT_MS = 1_500;

export async function loadAttention(
	api: ApiTransport,
	secret: string,
	timeoutMs = ATTENTION_TIMEOUT_MS
): Promise<Attention | null> {
	const read = Promise.all([
		call<GearDueOut[]>(api, 'listGearDue', { bearer: secret }, isList),
		call<OwnProfileOut | null>(api, 'getOwnProfile', { bearer: secret }, () => true)
	]).then(([due, own]) =>
		due.ok || own.ok
			? attentionFrom(due.ok ? due.value : null, own.ok && own.value ? own.value.pending_requests : null)
			: null
	);
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<null>((resolve) => {
		timer = setTimeout(() => resolve(null), timeoutMs);
	});
	try {
		return await Promise.race([read, late]);
	} finally {
		clearTimeout(timer);
	}
}
