/**
 * Calendar files (iCalendar, RFC 5545) for an event or a plan, made here from what the page
 * already shows: no calendar service is contacted. Client-safe, no I/O.
 *
 * Events and plans are whole days, so an entry is an all-day one (`VALUE=DATE`): the same
 * dates wherever the calendar is, with no time zone to convert. The end date is exclusive in
 * iCalendar, so it is the day after the last day.
 */
import type { OpportunityOut, PlanOut } from './contracts/index.ts';
import { countryName } from './countries.ts';

export interface CalendarEntry {
	/** Stable across downloads, so a calendar updates the entry instead of adding another. */
	uid: string;
	title: string;
	/** YYYY-MM-DD, inclusive. */
	startsOn: string;
	/** YYYY-MM-DD, inclusive. */
	endsOn: string;
	location?: string | null;
	description?: string | null;
	url?: string | null;
	status?: 'confirmed' | 'tentative' | 'cancelled';
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function day(value: string): Date {
	const match = DAY.exec(value);
	const at = match ? new Date(Date.UTC(+match[1], +match[2] - 1, +match[3])) : null;
	if (!at || at.toISOString().slice(0, 10) !== value) throw new RangeError(`not a date: ${value}`);
	return at;
}

const compact = (at: Date) => at.toISOString().slice(0, 10).replace(/-/g, '');

/** A TEXT value: backslash, semicolon, comma and line breaks escaped (section 3.3.11). */
export function escapeText(value: string): string {
	return value
		.replace(/\\/g, '\\\\')
		.replace(/;/g, '\\;')
		.replace(/,/g, '\\,')
		.replace(/\r\n|\r|\n/g, '\\n');
}

const encoder = new TextEncoder();

/**
 * One content line folded at 75 octets (section 3.1), never inside a character and never
 * between a backslash and the character it escapes, which some calendars mishandle.
 */
export function foldLine(line: string): string {
	const units: string[] = [];
	const chars = [...line];
	for (let i = 0; i < chars.length; i++) {
		units.push(chars[i] === '\\' && i + 1 < chars.length ? chars[i] + chars[++i] : chars[i]);
	}
	const parts: string[] = [];
	let current = '';
	let size = 0;
	for (const char of units) {
		const octets = encoder.encode(char).length;
		// Continuation lines start with a space, which counts toward their 75.
		if (size + octets > 75) {
			parts.push(current);
			current = ' ';
			size = 1;
		}
		current += char;
		size += octets;
	}
	parts.push(current);
	return parts.join('\r\n');
}

/** A URI value: never escaped as text, but a line break could end the property. */
const uri = (value: string) => value.replace(/[\r\n]/g, '');

/** A whole calendar with one all-day entry, CRLF line ends. */
export function calendarFile(entry: CalendarEntry, now: Date): string {
	const start = day(entry.startsOn);
	const last = day(entry.endsOn);
	if (last < start) throw new RangeError('ends before it starts');
	const end = new Date(last.getTime() + 86_400_000);
	const stamp = `${now.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//Load Organiser//Calendar//EN',
		'CALSCALE:GREGORIAN',
		'METHOD:PUBLISH',
		'BEGIN:VEVENT',
		`UID:${uri(entry.uid)}`,
		`DTSTAMP:${stamp}`,
		`DTSTART;VALUE=DATE:${compact(start)}`,
		`DTEND;VALUE=DATE:${compact(end)}`,
		`SUMMARY:${escapeText(entry.title)}`
	];
	if (entry.location) lines.push(`LOCATION:${escapeText(entry.location)}`);
	if (entry.description) lines.push(`DESCRIPTION:${escapeText(entry.description)}`);
	if (entry.url) lines.push(`URL:${uri(entry.url)}`);
	if (entry.status) lines.push(`STATUS:${entry.status.toUpperCase()}`);
	// Whole days of a trip or an event: shown, but not as busy time.
	lines.push('TRANSP:TRANSPARENT', 'END:VEVENT', 'END:VCALENDAR');
	return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

/** "spring-boogie-evora-2026.ics": letters and digits of the title only. */
export function calendarFilename(title: string): string {
	const slug = title
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 60)
		.replace(/-+$/, '');
	return `${slug || 'event'}.ics`;
}

const placeText = (name: string, country: string, extra?: string | null) =>
	[name, extra, countryName(country)].filter(Boolean).join(', ');

/** A public event's entry; null while it has no dates (postponed without new ones). */
export function eventEntry(item: OpportunityOut, origin: string): CalendarEntry | null {
	if (!item.starts_on || !item.ends_on) return null;
	const location = item.venue
		? placeText(item.venue.name, item.venue.country, item.venue.locality)
		: placeText(item.location_note ?? '', item.country);
	const notes = [
		item.status === 'postponed' ? 'Postponed: check the new dates with the organizer.' : null,
		item.summary,
		`Register with the organizer: ${item.registration_url}`,
		'Saved from Load Organiser. Check dates, places and payment with the organizer.'
	];
	return {
		uid: `event-${item.id}@load-organiser`,
		title: item.title,
		startsOn: item.starts_on,
		endsOn: item.ends_on,
		location,
		description: notes.filter(Boolean).join('\n\n'),
		url: new URL(`/events/${item.id}`, origin).href,
		status:
			item.status === 'cancelled' ? 'cancelled' : item.status === 'postponed' ? 'tentative' : 'confirmed'
	};
}

/** The owner's own plan: private, so the file holds only what they wrote and linked. */
export function planEntry(plan: PlanOut, origin: string): CalendarEntry {
	const where = plan.venue
		? placeText(plan.venue.name, plan.venue.country)
		: plan.place
			? placeText(plan.place.name, plan.place.country)
			: plan.opportunity?.venue
				? placeText(plan.opportunity.venue.name, plan.opportunity.venue.country)
				: null;
	const notes = [
		plan.note,
		plan.opportunity ? `Event: ${plan.opportunity.title}` : null,
		'A private plan from Load Organiser: not a booking or a registration.'
	];
	return {
		uid: `plan-${plan.id}@load-organiser`,
		title: plan.title,
		startsOn: plan.starts_on,
		endsOn: plan.ends_on,
		location: where,
		description: notes.filter(Boolean).join('\n\n'),
		url: plan.opportunity
			? new URL(`/events/${plan.opportunity.id}`, origin).href
			: new URL('/plans', origin).href,
		status: 'tentative'
	};
}
