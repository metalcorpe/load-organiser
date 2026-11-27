import { describe, expect, it } from 'vitest';
import { attentionFrom, planChanges, tabNote, type PlanIn } from './attention.ts';

const TODAY = '2026-11-12';

describe('the tab indicators', () => {
	it('counts gear due soon or overdue, and waiting follow requests', () => {
		const due = [
			{ status: 'overdue' },
			{ status: 'soon' },
			{ status: 'later' },
			// Said on the gear pages, not as a dot that would never go away.
			{ status: 'unknown' }
		] as const;
		expect(attentionFrom([...due], 3)).toEqual({ gear: 2, requests: 3 });
		expect(attentionFrom(null, null)).toEqual({ gear: 0, requests: 0 });
	});

	it('says in words what each dot means, on its own tab', () => {
		const attention = { gear: 1, requests: 2 };
		// Gear on the Logbook tab, whose "Due soon" lists it; requests on Friends.
		expect(tabNote('logbook', attention)).toBe('1 gear item due soon or overdue');
		expect(tabNote('friends', attention)).toBe('2 follow requests waiting');
		expect(tabNote('friends', { gear: 0, requests: 1 })).toBe('1 follow request waiting');
		expect(tabNote('logbook', { gear: 3, requests: 0 })).toBe('3 gear items due soon or overdue');
		expect(tabNote('me', attention)).toBeNull();
		expect(tabNote('logbook', { gear: 0, requests: 2 })).toBeNull();
		expect(tabNote('logbook', null)).toBeNull();
	});
});

describe('changes affecting your plans', () => {
	const plan = (over: Partial<PlanIn> = {}): PlanIn => ({
		id: 'p1',
		title: 'Spring boogie',
		starts_on: '2026-12-01',
		ends_on: '2026-12-03',
		opportunity_id: 'o1',
		opportunity: { status: 'published', starts_on: '2026-12-01', ends_on: '2026-12-03' },
		...over
	});

	it('lists what changed on the linked event since you planned', () => {
		expect(planChanges([plan()], TODAY)).toEqual([]);
		expect(
			planChanges([plan({ opportunity: { status: 'cancelled', starts_on: null, ends_on: null } })], TODAY)
		).toEqual([{ planId: 'p1', title: 'Spring boogie', text: 'The event was cancelled.' }]);
		expect(planChanges([plan({ opportunity: { status: 'postponed', starts_on: null, ends_on: null } })], TODAY)[0].text).toBe(
			'The event was postponed.'
		);
		expect(planChanges([plan({ opportunity: null })], TODAY)[0].text).toBe(
			'The event is no longer published.'
		);
		expect(
			planChanges(
				[plan({ opportunity: { status: 'published', starts_on: '2026-12-02', ends_on: '2026-12-04' } })],
				TODAY
			)[0].text
		).toBe("The event's dates are now 2–4 December 2026; your plan still says 1–3 December 2026.");
	});

	it('leaves out past plans and plans without an event', () => {
		const gone = { opportunity: null };
		expect(planChanges([plan({ ...gone, ends_on: '2026-11-11', starts_on: '2026-11-10' })], TODAY)).toEqual([]);
		expect(planChanges([plan({ ...gone, ends_on: TODAY })], TODAY)).toHaveLength(1);
		expect(planChanges([plan({ opportunity_id: null, opportunity: null })], TODAY)).toEqual([]);
	});
});
