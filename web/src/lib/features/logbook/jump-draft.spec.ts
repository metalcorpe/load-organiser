import { describe, expect, it } from 'vitest';
import {
	DRAFT_DAYS,
	clearAllDrafts,
	clearDraft,
	continueHref,
	draftFields,
	savedKey,
	unsavedDraft,
	readDraft,
	writeDraft,
	type JumpDraft
} from './jump-draft.ts';

/** An in-memory Storage. */
function memory(): Storage {
	const items = new Map<string, string>();
	return {
		get length() {
			return items.size;
		},
		clear: () => items.clear(),
		getItem: (k) => items.get(k) ?? null,
		key: (i) => [...items.keys()][i] ?? null,
		removeItem: (k) => void items.delete(k),
		setItem: (k, v) => void items.set(k, String(v))
	};
}

const NOW = Date.parse('2026-11-26T10:00:00Z');
const DAY = 86_400_000;

const draft = (over: Partial<JumpDraft> = {}): JumpDraft => ({
	v: 1,
	savedAt: new Date(NOW).toISOString(),
	where: { venueId: 'v1', placeId: null, name: 'Skydive Empuriabrava' },
	fields: [
		['client_key', 'k1'],
		['jumped_on', '2026-11-26'],
		['component_ids', 'a'],
		['component_ids', 'b']
	],
	...over
});

describe('jump draft kept on the device', () => {
	it('is kept per account: another account on the same browser never reads it', () => {
		const storage = memory();
		writeDraft(storage, 'person-1', draft());
		expect(readDraft(storage, 'person-1', NOW)).toEqual(draft());
		expect(readDraft(storage, 'person-2', NOW)).toBeNull();
		clearDraft(storage, 'person-2');
		expect(readDraft(storage, 'person-1', NOW)).not.toBeNull();
	});

	it('is dropped once older than the keeping period, or when unreadable', () => {
		const storage = memory();
		writeDraft(storage, 'p', draft({ savedAt: new Date(NOW - DRAFT_DAYS * DAY - 1).toISOString() }));
		expect(readDraft(storage, 'p', NOW)).toBeNull();
		expect(storage.length).toBe(0);
		storage.setItem('organiser:jump-draft:p', '{not json');
		expect(readDraft(storage, 'p', NOW)).toBeNull();
		storage.setItem('organiser:jump-draft:p', JSON.stringify({ v: 2 }));
		expect(readDraft(storage, 'p', NOW)).toBeNull();
	});

	it('goes once the server confirmed saving the form sent with its key, not another one', () => {
		const storage = memory();
		writeDraft(storage, 'p', draft());
		expect(unsavedDraft(storage, 'p', null, NOW)).toEqual(draft());
		expect(unsavedDraft(storage, 'p', 'other-key', NOW)).toEqual(draft());
		expect(unsavedDraft(storage, 'p', 'k1', NOW)).toBeNull();
		expect(readDraft(storage, 'p', NOW)).toBeNull();
	});

	it('reads the confirmed key from the cookie', () => {
		expect(savedKey('theme=dark; organiser_jump_saved=k1; other=x')).toBe('k1');
		expect(savedKey('theme=dark')).toBeNull();
		expect(savedKey('')).toBeNull();
	});

	it('works (as nothing kept) when storage is blocked', () => {
		const blocked = {
			getItem: () => {
				throw new Error('blocked');
			},
			setItem: () => {
				throw new Error('blocked');
			},
			removeItem: () => {
				throw new Error('blocked');
			}
		} as unknown as Storage;
		expect(() => writeDraft(blocked, 'p', draft())).not.toThrow();
		expect(readDraft(blocked, 'p', NOW)).toBeNull();
		expect(() => clearDraft(blocked, 'p')).not.toThrow();
	});

	it('keeps what was typed and the retry keys, not the place or server-only fields', () => {
		const data = new FormData();
		for (const [k, v] of [
			['client_key', 'k1'],
			['venue_id', 'v1'],
			['confirm_distinct', '1'],
			['version', '3'],
			['jumped_on', '2026-11-26'],
			['component_ids', 'a'],
			['component_ids', 'b'],
			['new_component_key', 'k2']
		]) {
			data.append(k, v);
		}
		expect(draftFields(data)).toEqual([
			['client_key', 'k1'],
			['jumped_on', '2026-11-26'],
			['component_ids', 'a'],
			['component_ids', 'b'],
			['new_component_key', 'k2']
		]);
	});

	it('links back to the place it was typed for', () => {
		expect(continueHref(draft())).toBe('/jumps/new?venue=v1');
		expect(continueHref(draft({ where: { venueId: null, placeId: 'p1', name: 'Field' } }))).toBe(
			'/jumps/new?place=p1'
		);
		expect(continueHref(draft({ where: null }))).toBeNull();
	});

	it('is removed for every account on sign-out', () => {
		const storage = memory();
		writeDraft(storage, 'p1', draft());
		writeDraft(storage, 'p2', draft());
		storage.setItem('theme', 'dark');
		clearAllDrafts(storage);
		expect(storage.length).toBe(1);
		expect(storage.getItem('theme')).toBe('dark');
	});
});
