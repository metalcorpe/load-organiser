/**
 * The Add jump form, kept on this device until it is saved (#153 follow-up 1.1).
 *
 * With JavaScript, what the jumper types on Add jump is written to localStorage under
 * their own account, so a reload, a dropped connection or "Change place" never loses it.
 * The form's retry keys are kept with it: sending a restored draft again returns the
 * jump an earlier send already saved instead of saving a second one. The draft goes when
 * the save is confirmed (SAVED_COOKIE names the key it was sent with), when the jumper
 * discards it, after DRAFT_DAYS, and on sign-out.
 *
 * Only this browser holds it; it is never sent anywhere until the form is. Without
 * JavaScript nothing is kept and the form works as before. Every storage call is guarded:
 * blocked storage just means nothing is kept.
 */

/** How long an unsent draft is kept. */
export const DRAFT_DAYS = 14;

const PREFIX = 'organiser:jump-draft:';
const DAY_MS = 86_400_000;

/** Set by the server for the form and the place, never typed: not kept. */
const NOT_KEPT = new Set(['venue_id', 'place_id', 'version', 'confirm_distinct']);

export type JumpDraft = {
	v: 1;
	/** When it was last written (ISO instant). */
	savedAt: string;
	/** The place it was typed for, to come back to it; the form's own place wins. */
	where: { venueId: string | null; placeId: string | null; name: string } | null;
	/** The form's fields in order; repeated names (ticked gear) repeat. */
	fields: [string, string][];
};

const keyFor = (owner: string) => `${PREFIX}${owner}`;

function isDraft(value: unknown): value is JumpDraft {
	if (typeof value !== 'object' || value === null) return false;
	const d = value as Record<string, unknown>;
	return (
		d.v === 1 &&
		typeof d.savedAt === 'string' &&
		(d.where === null || (typeof d.where === 'object' && d.where !== null)) &&
		Array.isArray(d.fields) &&
		d.fields.every(
			(f) => Array.isArray(f) && f.length === 2 && typeof f[0] === 'string' && typeof f[1] === 'string'
		)
	);
}

/** The kept draft of `owner`, or null (none, unreadable or too old: then it is removed). */
export function readDraft(storage: Storage, owner: string, now = Date.now()): JumpDraft | null {
	try {
		const raw = storage.getItem(keyFor(owner));
		if (raw === null) return null;
		let parsed: unknown = null;
		try {
			parsed = JSON.parse(raw);
		} catch {
			parsed = null;
		}
		const saved = isDraft(parsed) ? Date.parse(parsed.savedAt) : NaN;
		if (!isDraft(parsed) || !(now - saved <= DRAFT_DAYS * DAY_MS)) {
			storage.removeItem(keyFor(owner));
			return null;
		}
		return parsed;
	} catch {
		return null;
	}
}

export function writeDraft(storage: Storage, owner: string, draft: JumpDraft): void {
	try {
		storage.setItem(keyFor(owner), JSON.stringify(draft));
	} catch {
		// Blocked or full: nothing is kept, the form still works.
	}
}

/** The retry key the draft would send the jump with. */
export function draftKey(draft: JumpDraft): string | null {
	return draft.fields.find(([name]) => name === 'client_key')?.[1] ?? null;
}

/**
 * The cookie the server sets when it confirms a save from Add jump: the retry key of the
 * form it saved (a random id, nothing typed). Read by script, so not HttpOnly.
 */
export const SAVED_COOKIE = 'organiser_jump_saved';

/** The key in SAVED_COOKIE, from `document.cookie`. */
export function savedKey(cookie: string): string | null {
	for (const part of cookie.split(';')) {
		const [name, ...rest] = part.trim().split('=');
		if (name === SAVED_COOKIE) return decodeURIComponent(rest.join('=')) || null;
	}
	return null;
}

/**
 * The kept draft of `owner`, unless the server confirmed saving the form sent with its
 * key (`saved`): then that draft goes. A draft typed since with another key stays.
 */
export function unsavedDraft(
	storage: Storage,
	owner: string,
	saved: string | null,
	now = Date.now()
): JumpDraft | null {
	const draft = readDraft(storage, owner, now);
	if (draft && saved !== null && draftKey(draft) === saved) {
		clearDraft(storage, owner);
		return null;
	}
	return draft;
}

export function clearDraft(storage: Storage, owner: string): void {
	try {
		storage.removeItem(keyFor(owner));
	} catch {
		// Nothing to do.
	}
}

/** Sign-out: no unsent jump of any account stays on the device. */
export function clearAllDrafts(storage: Storage): void {
	try {
		const keys: string[] = [];
		for (let i = 0; i < storage.length; i++) {
			const key = storage.key(i);
			if (key?.startsWith(PREFIX)) keys.push(key);
		}
		for (const key of keys) storage.removeItem(key);
	} catch {
		// Nothing to do.
	}
}

/** What a draft keeps of the form: everything typed or chosen, and the retry keys. */
export function draftFields(data: FormData): [string, string][] {
	const out: [string, string][] = [];
	for (const [name, value] of data) {
		if (typeof value === 'string' && !NOT_KEPT.has(name)) out.push([name, value]);
	}
	return out;
}

/** Add jump at the place the draft was typed for. */
export function continueHref(draft: JumpDraft): string | null {
	if (draft.where?.venueId) return `/jumps/new?venue=${encodeURIComponent(draft.where.venueId)}`;
	if (draft.where?.placeId) return `/jumps/new?place=${encodeURIComponent(draft.where.placeId)}`;
	return null;
}

/** The browser's localStorage, or null where it cannot be reached. */
export function deviceStorage(): Storage | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}
