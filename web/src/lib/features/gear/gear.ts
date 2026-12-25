/** Labels and messages for private gear (#152). Client-safe. */

export const KIND_LABEL: Record<string, string> = {
	container: 'Container / harness',
	main: 'Main canopy',
	reserve: 'Reserve canopy',
	aad: 'AAD',
	other: 'Other'
};

export const RELATION_LABEL: Record<string, string> = {
	owned: 'Mine (owned)',
	borrowed: 'Borrowed',
	rented: 'Rented'
};

export const METHOD_LABEL: Record<string, string> = {
	purchase: 'Purchase',
	gift: 'Gift',
	inheritance: 'Inheritance',
	other: 'Other'
};

export const SERVICE_LABEL: Record<string, string> = {
	repack: 'Repack',
	inspection: 'Inspection',
	maintenance: 'Maintenance / repair',
	aad_service: 'AAD service',
	other: 'Other'
};

export const GEAR_MESSAGES: Record<string, string> = {
	missing: 'Fill in the type and a label.',
	confirm_delete: 'Tick the box to confirm deleting this item and its history.',
	not_found: 'That item no longer exists.',
	not_authenticated: 'Your session has ended. Sign in again.',
	email_unverified: 'Confirm your email address before saving gear.',
	edit_conflict:
		'This item changed since you opened it (perhaps in another tab). Nothing was saved. Reload to see the current details.',
	client_key_reused: 'This form was already sent with different details. Reload and try again.',
	component_limit_reached:
		'You have reached the limit of 50 components. Archive or delete one first.',
	rig_limit_reached: 'You have reached the limit of 20 rigs.',
	service_limit_reached: 'This item has reached the limit of 100 service entries.',
	label_required: 'Enter a label you will recognise.',
	label_too_long: 'Use at most 80 characters for the label.',
	serial_invalid: 'The serial contains characters that cannot be stored.',
	serial_too_long: 'Use at most 120 characters for the serial.',
	manufactured_invalid: 'Use YYYY, YYYY-MM or YYYY-MM-DD, not in the future.',
	acquired_invalid: 'Use YYYY, YYYY-MM or YYYY-MM-DD, not in the future.',
	acquisition_requires_owned: 'Acquisition details apply only to gear you own.',
	notes_too_long: 'Use at most 1,000 characters for notes.',
	manufacturer_too_long: 'Use at most 80 characters for the manufacturer.',
	model_too_long: 'Use at most 80 characters for the model.',
	performed_by_too_long: 'Use at most 120 characters for who did the work.',
	rig_date_in_future: 'The date cannot be in the future.',
	rig_date_before_current:
		'The date cannot be before its latest rig change (the current rig started, or the last one ended).',
	rig_unavailable: 'That rig is archived or no longer exists.',
	rig_archived: 'Restore the rig before marking it as your usual one.',
	already_in_rig: 'It is already in that rig.',
	component_in_use:
		'A jump records it as used, so it cannot be deleted. Archive it instead; past jumps keep it.',
	not_in_rig: 'It is not in a rig.',
	component_archived: 'Restore the item before changing its rig.',
	service_incomplete: 'Choose the service type and the date it was done.',
	service_date_in_future: 'The service date cannot be in the future.',
	due_before_service: 'The due date cannot be before the service date.',
	repack_interval_invalid:
		'Enter a repack interval in whole days from 1 to 730, or choose another option.',
	end_of_life_invalid: 'Check the end-of-life date.',
	jump_limit_required: 'Enter the number of jumps for the limit, or clear its label.',
	jump_limit_invalid: 'Enter a jump limit in whole jumps from 1 to 100,000.',
	jump_limit_label_required: 'Say what is due at the limit, e.g. "Reline".',
	jump_limit_label_too_long: 'Use at most 80 characters for what is due at the limit.',
	jump_limit_service_kind_invalid: 'Choose which service restarts the count.',
	canopy_size_invalid: 'Enter the canopy size in whole square feet, from 20 to 400.',
	canopy_size_not_a_canopy: 'Only a main or reserve canopy has a size. Clear the size or change the type.',
	invalid_input: 'Check the details you entered.',
	uncertain:
		'The service did not answer in time. The change may or may not have been saved; reload to check before trying again.',
	unavailable: 'The service is unavailable right now. Try again later.'
};

export function gearMessage(code: string | undefined): string | undefined {
	return code ? (GEAR_MESSAGES[code] ?? GEAR_MESSAGES.invalid_input) : undefined;
}

// -- usual rig ----------------------------------------------------------------------

/** The rig the jumper usually jumps, as a new jump entry uses it. */
export type UsualRig = { label: string; ids: string[] };

/**
 * The usual rig's current components that the jump form offers (`available`), or null
 * when no current rig is marked or none of its components can be ticked.
 */
export function usualRigOf(
	rigs: { label: string; usual: boolean; archived: boolean; components: { id: string }[] }[],
	available: string[]
): UsualRig | null {
	const rig = rigs.find((r) => r.usual && !r.archived);
	if (!rig) return null;
	const offered = new Set(available);
	const ids = rig.components.map((c) => c.id).filter((id) => offered.has(id));
	return ids.length ? { label: rig.label, ids } : null;
}

/** Exactly the usual rig's components are ticked (in any order). */
export function isUsualSelection(ticked: string[], usual: UsualRig | null): boolean {
	if (!usual) return false;
	const set = new Set(ticked);
	return set.size === usual.ids.length && usual.ids.every((id) => set.has(id));
}

/** The equipment section's "Filled in" words for the ticked gear, or null for none. */
export function equipmentFilled(ticked: string[], usual: UsualRig | null): string | null {
	if (ticked.length === 0) return null;
	if (isUsualSelection(ticked, usual)) return `usual rig (${usual?.label})`;
	return ticked.length === 1 ? '1 item of gear' : `${ticked.length} items of gear`;
}

// -- due dates ----------------------------------------------------------------------

/** The interval assumed, and said, while the owner has chosen none (backend gear/policy.py). */
export const REPACK_INTERVAL_DEFAULT = 180;
export const REPACK_INTERVAL_LABEL =
	"180 days (USPA / FAA 14 CFR 105.43; your country's rule may differ)";

/** The repack interval field: the owner's choice, never a silent default (#2.1). */
export type IntervalChoice = 'unset' | 'uspa' | 'own';

export function intervalChoice(days: number | null | undefined): IntervalChoice {
	if (days === null || days === undefined) return 'unset';
	return days === REPACK_INTERVAL_DEFAULT ? 'uspa' : 'own';
}
/** "Due soon": due within this many days, or overdue. */
export const DUE_SOON_DAYS = 30;

/** The fields of a due date the wording needs (GearDueOut). */
export interface DueIn {
	component: { id: string; kind: string; label: string };
	kind: 'reserve_repack' | 'reserve_repack_unknown' | 'service' | 'end_of_life' | 'jump_limit';
	service_kind: string | null;
	/** Null for a jump limit and an unknown repack date. */
	due_on: string | null;
	basis: 'entered' | 'interval' | 'unknown';
	interval_days: number | null;
	/** Set when no interval was chosen and 180 days is assumed. */
	interval_source: string | null;
	/** The API's own status; a jump limit's does not depend on the day. */
	status?: 'overdue' | 'soon' | 'later' | 'unknown';
	label?: string | null;
	jump_limit?: number | null;
	jumps_used?: number | null;
	jumps_left?: number | null;
	counted_since?: string | null;
}

const SERVICE_DUE: Record<string, string> = {
	repack: 'Repack',
	inspection: 'Inspection',
	maintenance: 'Maintenance',
	aad_service: 'AAD maintenance',
	other: 'Service'
};

/** What is due, as a sentence start: "Reserve repack", "AAD end of life". */
export function dueWhat(
	item: Pick<DueIn, 'component' | 'kind' | 'service_kind'> & { label?: string | null }
): string {
	if (item.kind === 'jump_limit') return item.label || 'Jump limit';
	if (item.kind === 'reserve_repack' || item.kind === 'reserve_repack_unknown')
		return 'Reserve repack';
	if (item.kind === 'end_of_life')
		return item.component.kind === 'aad' ? 'AAD end of life' : 'End of service life';
	return SERVICE_DUE[item.service_kind ?? 'other'] ?? 'Service';
}

const DAY_MS = 86_400_000;
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Whole calendar days from `today` to `day` (negative once it has passed). */
export function daysUntil(day: string, today: string): number {
	return Math.round((utc(day) - utc(today)) / DAY_MS);
}

const MONTH_DAY = new Intl.DateTimeFormat('en-GB', {
	day: 'numeric',
	month: 'long',
	timeZone: 'UTC'
});
const FULL_DAY = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

/** "3 November" in `today`'s year, "3 November 2027" otherwise. */
export function shortDay(day: string, today: string): string {
	const d = new Date(utc(day));
	return day.slice(0, 4) === today.slice(0, 4) ? MONTH_DAY.format(d) : FULL_DAY.format(d);
}

/** `unknown`: a reserve with no repack recorded; it may already be overdue. */
export type DueState = 'overdue' | 'soon' | 'later' | 'unknown';

/** Due on `dueOn` is still in time that day; overdue from the day after. */
export function dueState(dueOn: string, today: string): Exclude<DueState, 'unknown'> {
	const days = daysUntil(dueOn, today);
	if (days < 0) return 'overdue';
	return days <= DUE_SOON_DAYS ? 'soon' : 'later';
}

/** A date's state from the jumper's own day; a jump limit's from the API. */
export function itemState(item: DueIn, today: string): DueState {
	if (item.kind === 'reserve_repack_unknown') return 'unknown';
	if (item.kind === 'jump_limit' || item.due_on === null) return item.status ?? 'later';
	return dueState(item.due_on, today);
}

const jumpCount = (n: number) => `${n.toLocaleString('en-GB')} ${n === 1 ? 'jump' : 'jumps'}`;

/**
 * "Reserve repack due in 5 days (17 November)", "AAD maintenance overdue since 3 November",
 * "Reline due in 12 jumps", "Reline overdue by 3 jumps".
 */
export function dueText(item: DueIn, today: string): string {
	const what = dueWhat(item);
	if (item.kind === 'reserve_repack_unknown') return `${what} date unknown`;
	if (item.kind === 'jump_limit' || item.due_on === null) {
		const left = item.jumps_left ?? 0;
		if (left < 0) return `${what} overdue by ${jumpCount(-left)}`;
		if (left === 0) return `${what} due now`;
		return `${what} due in ${jumpCount(left)}`;
	}
	const days = daysUntil(item.due_on, today);
	if (days < 0) {
		const since = new Date(utc(item.due_on) + DAY_MS).toISOString().slice(0, 10);
		return `${what} overdue since ${shortDay(since, today)}`;
	}
	if (days === 0) return `${what} due today`;
	if (days === 1) return `${what} due tomorrow (${shortDay(item.due_on, today)})`;
	return `${what} due in ${days} days (${shortDay(item.due_on, today)})`;
}

/** Where a date or a jump count comes from, in plain words. */
export function dueBasis(item: DueIn): string {
	if (item.kind === 'jump_limit') {
		const counted = item.counted_since
			? `since your last ${(SERVICE_LABEL[item.service_kind ?? 'other'] ?? 'service').toLowerCase()} on ${FULL_DAY.format(new Date(utc(item.counted_since)))}`
			: `since you added it (no ${(SERVICE_LABEL[item.service_kind ?? 'other'] ?? 'service').toLowerCase()} recorded)`;
		return `Your limit of ${jumpCount(item.jump_limit ?? 0)}: ${jumpCount(item.jumps_used ?? 0)} logged with it ${counted}.`;
	}
	if (item.kind === 'end_of_life') return 'The end-of-life date you entered.';
	if (item.kind === 'reserve_repack_unknown')
		return 'No repack is recorded for this reserve. Add its latest repack, from the data card, to get a due date.';
	if (item.basis === 'interval') {
		return item.interval_source
			? `You have not chosen an interval for this reserve, so ${REPACK_INTERVAL_LABEL} is assumed after your last recorded repack. Choose yours on its page.`
			: `Your interval of ${item.interval_days} days after your last recorded repack.`;
	}
	return 'The due date you entered with the latest service entry of this kind.';
}

/** Said beside a date wherever it is shown, when its interval is assumed, not chosen. */
export function dueAssumption(item: DueIn): string | null {
	return item.basis === 'interval' && item.interval_source
		? `Interval not chosen: ${REPACK_INTERVAL_DEFAULT} days assumed.`
		: null;
}

/** The components whose reserve repack date is unknown. */
export function repackUnknown(items: DueIn[]): Set<string> {
	return new Set(
		items.filter((i) => i.kind === 'reserve_repack_unknown').map((i) => i.component.id)
	);
}

/** Overdue, unknown, or due within 30 days of `today`, in the given order. */
export function dueSoon<T extends DueIn>(items: T[], today: string): T[] {
	return items.filter((item) => itemState(item, today) !== 'later');
}

/** The optional jump limit: empty, or whole jumps from 1 to 100,000. */
export function parseJumpLimit(raw: string): number | null | 'invalid' {
	// Longer than any valid entry (and the regexes below must never see a long run of spaces).
	if (raw.length > 32) return 'invalid';
	const text = raw.trim().replace(/[\s,]/g, '');
	if (!text) return null;
	if (!/^\d{1,6}$/.test(text)) return 'invalid';
	const jumps = Number(text);
	return jumps >= 1 && jumps <= 100_000 ? jumps : 'invalid';
}

/** Only a main or reserve canopy has a size. */
export const CANOPY_KINDS: readonly string[] = ['main', 'reserve'];

/** The optional canopy size field: empty, or whole square feet from 20 to 400. */
export function parseCanopySize(raw: string): number | null | 'invalid' {
	// Longer than any valid entry (and the regexes below must never see a long run of spaces).
	if (raw.length > 32) return 'invalid';
	const text = raw.trim().replace(/\s*(sq\.?\s*ft|ft2|ft²)$/i, '');
	if (!text) return null;
	if (!/^\d{1,3}$/.test(text)) return 'invalid';
	const size = Number(text);
	return size >= 20 && size <= 400 ? size : 'invalid';
}

/** The optional repack interval field: empty, or whole days from 1 to 730. */
export function parseInterval(raw: string): number | null | 'invalid' {
	// Longer than any valid entry (and the regexes below must never see a long run of spaces).
	if (raw.length > 32) return 'invalid';
	const text = raw.trim();
	if (!text) return null;
	if (!/^\d{1,3}$/.test(text)) return 'invalid';
	const days = Number(text);
	return days >= 1 && days <= 730 ? days : 'invalid';
}

/**
 * The repack interval from its choice (`repack_interval`) and its days field: the USPA / FAA
 * 180 days, the owner's own number, or not chosen yet (null). Without a choice (another type
 * than a reserve, or an older form) the days field alone decides, as before.
 */
export function readInterval(choice: string, days: string): number | null | 'invalid' {
	if (choice === 'uspa') return REPACK_INTERVAL_DEFAULT;
	if (choice === 'unset') return null;
	const own = parseInterval(days);
	if (choice === 'own' && own === null) return 'invalid';
	return own;
}
