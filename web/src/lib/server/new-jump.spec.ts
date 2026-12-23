import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiTransport, OperationId, TransportResult } from './api/transport.ts';
import { loadNewJump, SUGGESTION_WAIT_MS } from './new-jump.ts';

const PLACE = '0190a000-0000-7000-8000-000000000001';
const MAIN = '0190a000-0000-7000-8000-0000000000a1';
const AAD = '0190a000-0000-7000-8000-0000000000a2';

const ok = (body: unknown): TransportResult => ({ kind: 'response', status: 200, body });

const ANSWERS: Partial<Record<OperationId, unknown>> = {
	listPlaces: [
		{ id: PLACE, name: 'Back field', country: 'ES', venue: null, updated_at: '2026-11-01T00:00:00Z' }
	],
	getJumpNumbering: { highest: 41, gap_count: 0, gaps: [] },
	getRecentAircraft: { aircraft: 'Caravan' },
	getWingLoadingContext: { exit_weight: null, unit: 'kg', highest: null },
	listComponents: [
		{ component: { id: MAIN, label: 'Sabre', kind: 'main', canopy_size_sqft: 170 } },
		{ component: { id: AAD, label: 'Cypres', kind: 'aad', canopy_size_sqft: null } }
	],
	listRigs: [
		{
			id: 'r1',
			label: 'Main rig',
			archived: false,
			usual: true,
			version: 2,
			components: [{ id: MAIN, kind: 'main', label: 'Sabre', from_on: '2026-01-01' }]
		}
	]
};

/** A fake API: each operation answers after `delays[op]` ms (default 0), or never. */
function fakeApi(delays: Partial<Record<OperationId, number | 'never' | 'fail'>> = {}) {
	const started: OperationId[] = [];
	const api: ApiTransport = {
		request(operation) {
			started.push(operation);
			const delay = delays[operation] ?? 0;
			if (delay === 'never') return new Promise(() => {});
			if (delay === 'fail') return Promise.resolve({ kind: 'unreachable' });
			return new Promise((resolve) =>
				setTimeout(() => resolve(ok(ANSWERS[operation] ?? {})), delay)
			);
		}
	};
	return { api, started };
}

const url = (query: string) => new URL(`https://example.test/jumps/new?${query}`);

afterEach(() => {
	vi.useRealTimers();
});

describe('loading the Add jump form', () => {
	it('starts every read at once and fills in the suggestions that answer', async () => {
		const { api, started } = fakeApi();
		const data = await loadNewJump(api, 'secret', url(`place=${PLACE}`));
		expect(new Set(started)).toEqual(
			new Set([
				'listPlaces',
				'getJumpNumbering',
				'getRecentAircraft',
				'getWingLoadingContext',
				'listComponents',
				'listRigs'
			])
		);
		expect(data.chosen?.name).toBe('Back field');
		expect(data.suggestion).toEqual({ number: '42', hint: 'Your last numbered jump is #41.' });
		expect(data.aircraft).toBe('Caravan');
		expect(data.gear.ok).toBe(true);
		expect(data.usualRig).toEqual({ label: 'Main rig', ids: [MAIN] });
	});

	it('does not hold the form for a suggestion that is slow to answer', async () => {
		vi.useFakeTimers();
		const { api } = fakeApi({ getRecentAircraft: 'never', listRigs: 'never', getJumpNumbering: 30_000 });
		const loading = loadNewJump(api, 'secret', url(`place=${PLACE}`));
		await vi.advanceTimersByTimeAsync(SUGGESTION_WAIT_MS);
		const data = await loading;
		expect(data.chosen?.name).toBe('Back field');
		expect(data.aircraft).toBeNull();
		expect(data.suggestion).toBeNull();
		expect(data.usualRig).toBeNull();
		// Gear answered in time: its boxes are there, just nothing preselected.
		expect(data.gear.items.map((g) => g.id)).toEqual([MAIN, AAD]);
	});

	it('still offers the form when every suggestion fails', async () => {
		const { api } = fakeApi({
			getJumpNumbering: 'fail',
			getRecentAircraft: 'fail',
			getWingLoadingContext: 'fail',
			listComponents: 'fail',
			listRigs: 'fail'
		});
		const data = await loadNewJump(api, 'secret', url(`place=${PLACE}`));
		expect(data.chosen?.name).toBe('Back field');
		expect(data).toMatchObject({ suggestion: null, aircraft: null, loading: null, usualRig: null });
		expect(data.gear).toEqual({ ok: false, items: [] });
	});

	it('reads only the picker without a chosen place', async () => {
		const { api, started } = fakeApi();
		const data = await loadNewJump(api, 'secret', url(''));
		expect(data.chosen).toBeNull();
		expect(started).not.toContain('listComponents');
		expect(started).not.toContain('getJumpNumbering');
		expect(data.picker).toEqual({ q: '', matches: null });
	});
});
