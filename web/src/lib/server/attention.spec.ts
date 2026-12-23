import { describe, expect, it } from 'vitest';
import type { ApiTransport } from './api/transport.ts';
import { loadAttention } from './attention.ts';

const answer = (bodies: Record<string, unknown>, delayMs = 0): ApiTransport => ({
	request: async (operation) => {
		if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
		const body = bodies[operation];
		return body === undefined
			? { kind: 'unreachable' }
			: { kind: 'response', status: 200, body };
	}
});

const DUE = [{ status: 'overdue' }, { status: 'soon' }, { status: 'later' }];

describe('loadAttention', () => {
	it('counts gear due and waiting requests from two reads', async () => {
		const api = answer({ listGearDue: DUE, getOwnProfile: { pending_requests: 2 } });
		expect(await loadAttention(api, 'secret')).toEqual({ gear: 2, requests: 2 });
	});

	it('keeps what it could read; nothing when neither answered', async () => {
		expect(await loadAttention(answer({ listGearDue: DUE }), 'secret')).toEqual({
			gear: 2,
			requests: 0
		});
		// No public profile yet: no requests can be waiting.
		expect(await loadAttention(answer({ listGearDue: [], getOwnProfile: null }), 'secret')).toEqual({
			gear: 0,
			requests: 0
		});
		expect(await loadAttention(answer({}), 'secret')).toBeNull();
	});

	it('never holds the page for a slow answer', async () => {
		const slow = answer({ listGearDue: DUE, getOwnProfile: { pending_requests: 1 } }, 200);
		expect(await loadAttention(slow, 'secret', 20)).toBeNull();
	});
});
