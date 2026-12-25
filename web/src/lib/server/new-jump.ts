/**
 * What the Add jump page needs (#153), read in parallel. The form itself needs only the
 * chosen place (and, for "Log the next jump", the jump it starts from); everything else
 * is a suggestion: the next number, the aircraft, the wing loading note, the gear and the
 * usual rig. Suggestions start with the essentials and get at most SUGGESTION_WAIT_MS
 * more once those are in; one that fails or is slower is simply left out, so a poor
 * connection between the server and the API never holds the form back.
 */
import type {
	JumpDetailOut,
	JumpNumberingOut,
	RecentAircraftOut,
	RigOut
} from '#lib/contracts/index.ts';
import { usualRigOf, type UsualRig } from '#lib/features/gear/gear.ts';
import { nextJumpValues, numberHint, proposedNumber } from '#lib/features/logbook/jumps.ts';
import type { ApiTransport } from './api/transport.ts';
import { isUuid } from './api/transport.ts';
import {
	chosenLocation,
	gearFor,
	loadingFor,
	pickerData,
	placesFor,
	recentLocations
} from './jump-page.ts';
import { call, isList } from './maintenance.ts';

/** How long the form waits for suggestions once the essentials have answered. */
export const SUGGESTION_WAIT_MS = 1_000;

/** `work`'s answer, or `fallback` if it has not answered when `deadline` settles. */
function by<T>(work: Promise<T>, deadline: Promise<void>, fallback: T): Promise<T> {
	return Promise.race([work, deadline.then(() => fallback)]);
}

export async function loadNewJump(api: ApiTransport, secret: string, url: URL) {
	const venue = url.searchParams.get('venue');
	const place = url.searchParams.get('place');
	const from = url.searchParams.get('from');
	// A place is named: the form will most likely show, so its suggestions start now.
	const named = isUuid(venue) || isUuid(place);

	const placesRead = placesFor(api, secret);
	const chosenRead = placesRead.then((places) => chosenLocation(api, secret, url, places ?? []));
	// "Log the next jump": start from one of the caller's own jumps. Another person's id
	// answers not found, exactly like a missing one, and then the form starts empty.
	const sourceRead = named && isUuid(from)
		? call<JumpDetailOut>(api, 'getJump', { bearer: secret, id: from })
		: null;
	const numberingRead = named
		? call<JumpNumberingOut>(api, 'getJumpNumbering', { bearer: secret })
		: null;
	const aircraftRead = named
		? call<RecentAircraftOut>(api, 'getRecentAircraft', {
				bearer: secret,
				query: { venue_id: isUuid(venue) ? venue : undefined, place_id: isUuid(venue) ? undefined : (place ?? undefined) }
			})
		: null;
	const loadingRead = named ? loadingFor(api, secret) : null;
	const gearRead = named ? gearFor(api, secret) : null;
	const rigsRead = named ? call<RigOut[]>(api, 'listRigs', { bearer: secret }, isList) : null;

	const [places, chosen, source] = await Promise.all([placesRead, chosenRead, sourceRead]);
	if (!chosen) {
		const [picker, recent] = await Promise.all([
			pickerData(api, url),
			recentLocations(api, secret)
		]);
		return {
			placesOk: places !== null,
			places: places ?? [],
			chosen,
			picker,
			recent,
			gear: { ok: true, items: [] as Awaited<ReturnType<typeof gearFor>>['items'] },
			usualRig: null as UsualRig | null,
			prefill: null,
			suggestion: null,
			aircraft: null as string | null,
			loading: null as Awaited<ReturnType<typeof loadingFor>>
		};
	}

	let timer: ReturnType<typeof setTimeout> | undefined;
	const deadline = new Promise<void>((resolve) => {
		timer = setTimeout(resolve, SUGGESTION_WAIT_MS);
	});
	const [numbering, recentAircraft, loading, gear, rigs] = await Promise.all([
		by(numberingRead ?? Promise.resolve(null), deadline, null),
		by(aircraftRead ?? Promise.resolve(null), deadline, null),
		by(loadingRead ?? Promise.resolve(null), deadline, null),
		by(gearRead ?? Promise.resolve(null), deadline, null),
		by(rigsRead ?? Promise.resolve(null), deadline, null)
	]);
	clearTimeout(timer);

	const prefill = source?.ok ? nextJumpValues(source.value.jump, { sameDay: url.searchParams.get('day') === 'same' }) : null;
	// Without "Log the next jump", propose one after the highest number recorded (editable)
	// and the aircraft of the newest jump at this place that recorded one.
	const highest = !prefill && numbering?.ok ? numbering.value.highest : null;
	const next = proposedNumber(highest);
	const items = gear?.items ?? [];
	return {
		placesOk: places !== null,
		places: places ?? [],
		chosen,
		picker: null,
		recent: [],
		gear: gear ?? { ok: false, items },
		usualRig: rigs?.ok ? usualRigOf(rigs.value, items.map((g) => g.id)) : null,
		prefill,
		suggestion: next === null ? null : { number: String(next), hint: numberHint(highest) },
		aircraft: !prefill && recentAircraft?.ok ? recentAircraft.value.aircraft : null,
		loading
	};
}
