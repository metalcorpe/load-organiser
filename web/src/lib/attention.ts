/**
 * What is waiting for the member (#2.3, #4.5): the dots on the tab bar and the "Changes and
 * requests" section on Friends. Client-safe, no I/O. Nothing here is a notification system:
 * every count is read from the member's own records when a page loads.
 */
import { formatRange } from './features/explore/listings.ts';

export interface Attention {
	/** Gear dates and jump limits due soon or overdue (Logbook tab, where "Due soon" lists them). */
	gear: number;
	/** Follow requests waiting for an answer (Friends tab). */
	requests: number;
}

/**
 * The counts behind the dots. A reserve's unknown repack date is said on the gear pages, not as
 * a dot: it would stay until a repack is recorded, and a dot that never goes away says nothing.
 */
export function attentionFrom(
	due: readonly { status: string }[] | null,
	requests: number | null
): Attention {
	return {
		gear: (due ?? []).filter((d) => d.status === 'overdue' || d.status === 'soon').length,
		requests: requests ?? 0
	};
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The words for a tab's dot (read by screen readers with the tab name); null: no dot. */
export function tabNote(icon: string, attention: Attention | null | undefined): string | null {
	if (!attention) return null;
	if (icon === 'logbook' && attention.gear > 0)
		return `${plural(attention.gear, 'gear item', 'gear items')} due soon or overdue`;
	if (icon === 'friends' && attention.requests > 0)
		return `${plural(attention.requests, 'follow request', 'follow requests')} waiting`;
	return null;
}

/** The fields of a plan the change list needs (PlanOut). */
export interface PlanIn {
	id: string;
	title: string;
	starts_on: string;
	ends_on: string;
	opportunity_id: string | null;
	opportunity: { status: string; starts_on: string | null; ends_on: string | null } | null;
}

export interface PlanChange {
	planId: string;
	title: string;
	text: string;
}

/**
 * Changes on the events your coming plans are linked to, as they stand now (no read state): the
 * event cancelled, postponed, no longer published, or on other dates than your plan. One line
 * per plan, the weightiest; plans that have ended are left out.
 */
export function planChanges(plans: readonly PlanIn[], today: string): PlanChange[] {
	const changes: PlanChange[] = [];
	for (const plan of plans) {
		if (plan.ends_on < today || !plan.opportunity_id) continue;
		const event = plan.opportunity;
		let text: string | null = null;
		if (!event) text = 'The event is no longer published.';
		else if (event.status === 'cancelled') text = 'The event was cancelled.';
		else if (event.status === 'postponed') text = 'The event was postponed.';
		else if (
			event.starts_on &&
			event.ends_on &&
			(event.starts_on !== plan.starts_on || event.ends_on !== plan.ends_on)
		)
			text = `The event's dates are now ${formatRange(event.starts_on, event.ends_on)}; your plan still says ${formatRange(plan.starts_on, plan.ends_on)}.`;
		if (text) changes.push({ planId: plan.id, title: plan.title, text });
	}
	return changes;
}
