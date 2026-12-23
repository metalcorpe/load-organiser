import { describe, expect, it } from 'vitest';
import { calendarFile, calendarFilename, escapeText, eventEntry, foldLine, planEntry } from './calendar.ts';
import type { OpportunityOut, PlanOut } from './contracts/index.ts';

const NOW = new Date('2026-11-26T09:05:07.123Z');
const utf8 = (text: string) => new TextEncoder().encode(text).length;

describe('calendar files (RFC 5545)', () => {
	it('writes an all-day entry with an exclusive end date and CRLF line ends', () => {
		const file = calendarFile(
			{
				uid: 'event-0190@load-organiser',
				title: 'Spring boogie',
				startsOn: '2026-12-30',
				endsOn: '2027-01-01',
				location: 'Skydive Example, Portugal',
				description: 'Bring your own rig.',
				url: 'https://example.org/events/0190'
			},
			NOW
		);
		expect(file.endsWith('\r\n')).toBe(true);
		expect(file.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
		const lines = file.split('\r\n');
		expect(lines.slice(0, 4)).toEqual([
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			'PRODID:-//Load Organiser//Calendar//EN',
			'CALSCALE:GREGORIAN'
		]);
		expect(lines).toContain('UID:event-0190@load-organiser');
		expect(lines).toContain('DTSTAMP:20261126T090507Z');
		// A date, not a time: the same days wherever the calendar is, so no time zone applies.
		expect(lines).toContain('DTSTART;VALUE=DATE:20261230');
		// The last day is included, so the end is the day after (across a year end).
		expect(lines).toContain('DTEND;VALUE=DATE:20270102');
		expect(lines).toContain('SUMMARY:Spring boogie');
		expect(lines).toContain('LOCATION:Skydive Example\\, Portugal');
		expect(lines).toContain('URL:https://example.org/events/0190');
		expect(lines).toContain('TRANSP:TRANSPARENT');
		expect(lines.at(-2)).toBe('END:VCALENDAR');
	});

	it('marks a cancelled event and handles a one-day entry and a leap day', () => {
		const file = calendarFile(
			{ uid: 'x@y', title: 'Leap', startsOn: '2028-02-29', endsOn: '2028-02-29', status: 'cancelled' },
			NOW
		);
		expect(file).toContain('DTSTART;VALUE=DATE:20280229\r\nDTEND;VALUE=DATE:20280301\r\n');
		expect(file).toContain('STATUS:CANCELLED\r\n');
		expect(file).not.toContain('LOCATION');
		expect(file).not.toContain('DESCRIPTION');
	});

	it('escapes text values', () => {
		expect(escapeText('a\\b;c,d\ne\r\nf')).toBe('a\\\\b\\;c\\,d\\ne\\nf');
	});

	it('folds lines longer than 75 octets without splitting a character', () => {
		const long = `DESCRIPTION:${'Ωmega '.repeat(40)}`;
		const folded = foldLine(long);
		const parts = folded.split('\r\n');
		expect(parts.length).toBeGreaterThan(1);
		for (const part of parts) expect(utf8(part)).toBeLessThanOrEqual(75);
		for (const part of parts.slice(1)) expect(part.startsWith(' ')).toBe(true);
		expect(parts.map((p, i) => (i ? p.slice(1) : p)).join('')).toBe(long);
		expect(foldLine('SUMMARY:short')).toBe('SUMMARY:short');
		// Never between a backslash and the character it escapes.
		for (let pad = 60; pad < 80; pad++) {
			const escaped = foldLine(`DESCRIPTION:${'x'.repeat(pad)}\\n\\;\\,\\\\end`);
			for (const part of escaped.split('\r\n')) {
				expect(part.replace(/\\\\/g, '')).not.toMatch(/\\$/);
			}
		}
	});

	it('refuses dates that are not calendar dates, or an end before the start', () => {
		expect(() => calendarFile({ uid: 'u', title: 't', startsOn: '2026-02-30', endsOn: '2026-03-01' }, NOW)).toThrow();
		expect(() => calendarFile({ uid: 'u', title: 't', startsOn: '2026-03-02', endsOn: '2026-03-01' }, NOW)).toThrow();
	});

	it('names the file after the title, safely', () => {
		expect(calendarFilename('Spring boogie: Évora 2026!')).toBe('spring-boogie-evora-2026.ics');
		expect(calendarFilename('***')).toBe('event.ics');
	});
});

describe('entries for an event and a plan', () => {
	const event = {
		id: '01900000-0000-7000-8000-000000000001',
		title: 'Spring boogie',
		status: 'published',
		venue: { id: 'v', name: 'Skydive Example', country: 'PT', locality: 'Évora', closed: false },
		country: 'PT',
		location_note: null,
		starts_on: '2027-04-10',
		ends_on: '2027-04-12',
		summary: 'Big-way camp.',
		registration_url: 'https://organizer.example/register'
	} as unknown as OpportunityOut;

	it('describes an event with where it is, how to register and its page', () => {
		const entry = eventEntry(event, 'https://web.example')!;
		expect(entry.uid).toBe('event-01900000-0000-7000-8000-000000000001@load-organiser');
		expect(entry.location).toBe('Skydive Example, Évora, Portugal');
		expect(entry.description).toContain('Register with the organizer: https://organizer.example/register');
		expect(entry.url).toBe('https://web.example/events/01900000-0000-7000-8000-000000000001');
		expect(entry.status).toBe('confirmed');
		expect(eventEntry({ ...event, status: 'cancelled' }, 'https://web.example')!.status).toBe('cancelled');
		expect(eventEntry({ ...event, starts_on: null, ends_on: null }, 'https://web.example')).toBeNull();
	});

	it('describes a plan with its note and linked event, never as a booking', () => {
		const plan = {
			id: 'p1',
			title: 'Trip; with friends',
			starts_on: '2027-04-09',
			ends_on: '2027-04-13',
			note: 'Drive down, share a room',
			opportunity_id: event.id,
			opportunity: event,
			venue_id: null,
			venue: null,
			place_id: 'pl',
			place: { id: 'pl', name: 'Farm strip', country: 'ES' },
			updated_at: '2026-11-01T00:00:00Z'
		} as unknown as PlanOut;
		const entry = planEntry(plan, 'https://web.example');
		expect(entry.location).toBe('Farm strip, Spain');
		expect(entry.description).toBe(
			'Drive down, share a room\n\nEvent: Spring boogie\n\nA private plan from Load Organiser: not a booking or a registration.'
		);
		expect(entry.url).toBe(`https://web.example/events/${event.id}`);
		const file = calendarFile(entry, NOW);
		expect(file).toContain('SUMMARY:Trip\\; with friends\r\n');
		expect(file).toContain('DTEND;VALUE=DATE:20270414\r\n');
	});
});
