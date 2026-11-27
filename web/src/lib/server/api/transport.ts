/**
 * Server-only transport to the fixed FastAPI origin.
 *
 * - Constructed per request (no module-level client, token or user state).
 * - Only allowlisted operations: a fixed method + path, never a caller-supplied URL.
 *   A path may contain `{id}`, filled only with a validated UUID; query keys are
 *   allowlisted per operation.
 * - Never forwards browser headers/cookies and never follows redirects.
 * - Failures are reduced to sanitized kinds; upstream bodies/URLs are not exposed.
 */

import { API_TIMEOUT_MS } from '#lib/api-timeouts.ts';

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

const BETA = '/api/skydiver/v1';
const AUTH = `${BETA}/auth`;

interface Operation {
	readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
	readonly path: string;
	readonly query?: readonly string[];
	/** Larger response cap for list operations whose bounded size exceeds the default. */
	readonly maxBodyBytes?: number;
	/** Longer upstream timeout for bounded bulk operations (restore). */
	readonly timeoutMs?: number;
	/** Return the JSON response as text, unparsed (export files are passed through). */
	readonly raw?: boolean;
	/**
	 * With `raw`: a successful body as a byte stream, never held whole, that errors once it
	 * passes `maxBodyBytes` (an export of a long logbook is tens of MB).
	 */
	readonly stream?: boolean;
	/** A successful response of this media type instead of JSON (with `raw`); errors stay JSON. */
	readonly accept?: 'text/csv';
	/** Media type of a raw body other than JSON (a spreadsheet import sends CSV). */
	readonly contentType?: 'text/csv';
}

// Import options and column choices travel in the query; the body is the exact file.
const IMPORT_QUERY = [
	'date_order',
	'unit',
	'country',
	'col_date',
	'col_number',
	'col_place',
	'col_type',
	'col_altitude',
	'col_freefall',
	'col_notes',
	'col_aircraft',
	'col_country',
	'col_unit',
	'col_deployment',
	'col_gear',
	// The rows chosen to import from a long file, by date.
	'from_on',
	'until_on'
] as const;

export const OPERATIONS = {
	getHealth: { method: 'GET', path: '/api/skydiver/v1/health' },
	getSession: { method: 'GET', path: `${AUTH}/session` },
	linkProviderSession: { method: 'POST', path: `${AUTH}/provider-session` },
	revokeAllSessions: { method: 'POST', path: `${AUTH}/sessions/revoke-all` },
	sendConfirmationCode: { method: 'POST', path: `${AUTH}/confirmation-code` },
	deleteAccount: { method: 'POST', path: `${AUTH}/account/deletion` },
	searchVenues: {
		method: 'GET',
		path: `${BETA}/venues`,
		query: ['q', 'country', 'cursor', 'limit']
	},
	// Map points of the venues searchVenues finds: up to 1,000 small records per page
	// (at most about 1.1 KB each with 120-character names and localities in 4-byte UTF-8).
	listVenuePoints: {
		method: 'GET',
		path: `${BETA}/venue-points`,
		query: ['q', 'country', 'cursor', 'limit'],
		maxBodyBytes: 2 * 1024 * 1024
	},
	getVenue: { method: 'GET', path: `${BETA}/venues/{id}` },
	listPlaces: { method: 'GET', path: `${BETA}/places` },
	createPlace: { method: 'POST', path: `${BETA}/places` },
	updatePlace: { method: 'PATCH', path: `${BETA}/places/{id}` },
	deletePlace: { method: 'DELETE', path: `${BETA}/places/{id}` },
	listOpportunityCountries: { method: 'GET', path: `${BETA}/opportunities/countries` },
	searchOpportunities: {
		method: 'GET',
		path: `${BETA}/opportunities`,
		query: [
			'q',
			'category',
			'country',
			'discipline',
			'audience',
			'provider',
			'venue',
			'from',
			'to',
			'cursor',
			'limit'
		],
		// At most 50 listings with bounded text fields.
		maxBodyBytes: 1024 * 1024
	},
	getOpportunity: { method: 'GET', path: `${BETA}/opportunities/{id}` },
	getProvider: { method: 'GET', path: `${BETA}/providers/{id}` },
	// Bounded by the per-person caps (200 saves, 100 plans) and field limits.
	listSaved: {
		method: 'GET',
		path: `${BETA}/saved`,
		maxBodyBytes: 4 * 1024 * 1024
	},
	getSaved: { method: 'GET', path: `${BETA}/saved/{id}` },
	saveOpportunity: { method: 'PUT', path: `${BETA}/saved/{id}` },
	unsaveOpportunity: { method: 'DELETE', path: `${BETA}/saved/{id}` },
	listPlans: {
		method: 'GET',
		path: `${BETA}/plans`,
		maxBodyBytes: 4 * 1024 * 1024
	},
	createPlan: { method: 'POST', path: `${BETA}/plans` },
	// Saved listings and plans of the next 60 days, at most five: one call for the Logbook.
	getComingUp: { method: 'GET', path: `${BETA}/me/coming-up` },
	updatePlan: { method: 'PATCH', path: `${BETA}/plans/{id}` },
	deletePlan: { method: 'DELETE', path: `${BETA}/plans/{id}` },
	// Reviewer maintenance (#151); the API enforces the reviewer role.
	listReviewVenues: {
		method: 'GET',
		path: `${BETA}/directory/venues`,
		query: ['q', 'status', 'due', 'cursor', 'limit']
	},
	listReviewProviders: {
		method: 'GET',
		path: `${BETA}/directory/providers`,
		query: ['q', 'status', 'due', 'cursor', 'limit']
	},
	listReviewOpportunities: {
		method: 'GET',
		path: `${BETA}/directory/opportunities`,
		query: ['q', 'status', 'due', 'cursor', 'limit']
	},
	reviewVenue: { method: 'GET', path: `${BETA}/directory/venues/{id}`, maxBodyBytes: 1024 * 1024 },
	createVenue: { method: 'POST', path: `${BETA}/directory/venues` },
	updateVenue: { method: 'PATCH', path: `${BETA}/directory/venues/{id}` },
	addVenueAlias: { method: 'POST', path: `${BETA}/directory/venues/{id}/aliases` },
	setVenueStatus: { method: 'POST', path: `${BETA}/directory/venues/{id}/status` },
	mergeVenue: { method: 'POST', path: `${BETA}/directory/venues/{id}/merge` },
	reviewProvider: {
		method: 'GET',
		path: `${BETA}/directory/providers/{id}`,
		maxBodyBytes: 1024 * 1024
	},
	createProvider: { method: 'POST', path: `${BETA}/directory/providers` },
	updateProvider: { method: 'PATCH', path: `${BETA}/directory/providers/{id}` },
	setProviderStatus: { method: 'POST', path: `${BETA}/directory/providers/{id}/status` },
	mergeProvider: { method: 'POST', path: `${BETA}/directory/providers/{id}/merge` },
	reviewOpportunity: {
		method: 'GET',
		path: `${BETA}/directory/opportunities/{id}`,
		maxBodyBytes: 1024 * 1024
	},
	createOpportunity: { method: 'POST', path: `${BETA}/directory/opportunities` },
	updateOpportunity: { method: 'PATCH', path: `${BETA}/directory/opportunities/{id}` },
	setOpportunityStatus: { method: 'POST', path: `${BETA}/directory/opportunities/{id}/status` },
	markOpportunityDuplicate: {
		method: 'POST',
		path: `${BETA}/directory/opportunities/{id}/duplicate`
	},
	listReviewSubmissions: {
		method: 'GET',
		path: `${BETA}/directory/submissions`,
		query: ['status', 'cursor', 'limit'],
		// Up to 50 cases with 1,000-character messages and source links.
		maxBodyBytes: 1024 * 1024
	},
	resolveSubmission: { method: 'POST', path: `${BETA}/directory/submissions/{id}/resolve` },
	// Suggestions, corrections and reports (#151).
	createSubmission: { method: 'POST', path: `${BETA}/submissions` },
	getSubmissionIntake: { method: 'GET', path: `${BETA}/submissions/intake` },
	listOwnSubmissions: {
		method: 'GET',
		path: `${BETA}/submissions`,
		maxBodyBytes: 1024 * 1024
	},
	// Private gear (#152). Lists are bounded by 50 components and 20 rigs.
	listComponents: {
		method: 'GET',
		path: `${BETA}/gear/components`,
		query: ['archived'],
		maxBodyBytes: 1024 * 1024
	},
	// At most 50 components, each with a few dates: one call for all of them. `unknown`: also
	// reserves with no repack recorded.
	listGearDue: {
		method: 'GET',
		path: `${BETA}/gear/due`,
		query: ['unknown'],
		maxBodyBytes: 1024 * 1024
	},
	createComponent: { method: 'POST', path: `${BETA}/gear/components` },
	getComponent: {
		method: 'GET',
		path: `${BETA}/gear/components/{id}`,
		maxBodyBytes: 1024 * 1024
	},
	updateComponent: { method: 'PATCH', path: `${BETA}/gear/components/{id}` },
	archiveComponent: { method: 'POST', path: `${BETA}/gear/components/{id}/archive` },
	deleteComponent: {
		method: 'DELETE',
		path: `${BETA}/gear/components/{id}`,
		query: ['version']
	},
	placeComponent: { method: 'POST', path: `${BETA}/gear/components/{id}/rig` },
	addServiceEntry: { method: 'POST', path: `${BETA}/gear/components/{id}/service` },
	listRigs: { method: 'GET', path: `${BETA}/gear/rigs`, maxBodyBytes: 1024 * 1024 },
	createRig: { method: 'POST', path: `${BETA}/gear/rigs` },
	deleteServiceEntry: {
		method: 'DELETE',
		path: `${BETA}/gear/components/{id}/service/{sub}`
	},
	updateRig: { method: 'PATCH', path: `${BETA}/gear/rigs/{id}` },
	listJumps: {
		method: 'GET',
		path: `${BETA}/jumps`,
		query: [
			'cursor',
			'limit',
			'q',
			'jump_type',
			'venue_id',
			'place_id',
			'from_date',
			'to_date',
			'number_from',
			'number_to'
		],
		maxBodyBytes: 1024 * 1024
	},
	// Full entries for printing, at most 200 a page (notes and links make a page large).
	listJumpsInOrder: {
		method: 'GET',
		path: `${BETA}/jumps/in-order`,
		query: ['from_on', 'until_on', 'cursor', 'limit'],
		maxBodyBytes: 8 * 1024 * 1024
	},
	createJump: { method: 'POST', path: `${BETA}/jumps` },
	// Many jumps at once: one call for up to 200, never one per jump.
	previewJumpBatch: {
		method: 'POST',
		path: `${BETA}/jumps/batch/preview`,
		maxBodyBytes: 1024 * 1024
	},
	applyJumpBatch: { method: 'POST', path: `${BETA}/jumps/batch`, timeoutMs: 30_000 },
	getLatestJumpBatch: { method: 'GET', path: `${BETA}/jumps/batch/latest` },
	undoJumpBatch: { method: 'POST', path: `${BETA}/jumps/batch/undo`, timeoutMs: 30_000 },
	getJumpNumbering: { method: 'GET', path: `${BETA}/jumps/numbering` },
	// The aircraft of the newest jump at one place: a starting value for a new entry.
	getRecentAircraft: {
		method: 'GET',
		path: `${BETA}/jumps/recent-aircraft`,
		query: ['venue_id', 'place_id']
	},
	// The usual exit weight and the highest wing loading of the other jumps, for the jump form.
	getWingLoadingContext: {
		method: 'GET',
		path: `${BETA}/jumps/wing-loading`,
		query: ['exclude']
	},
	getJump: { method: 'GET', path: `${BETA}/jumps/{id}`, maxBodyBytes: 1024 * 1024 },
	updateJump: { method: 'PATCH', path: `${BETA}/jumps/{id}` },
	deleteJump: { method: 'DELETE', path: `${BETA}/jumps/{id}`, query: ['version'] },
	getHistory: { method: 'GET', path: `${BETA}/history`, maxBodyBytes: 1024 * 1024 },
	// Statistics from all entries in one call; bounded lists (top 10, at most a century of years).
	getStats: {
		method: 'GET',
		path: `${BETA}/history/stats`,
		query: ['year'],
		maxBodyBytes: 256 * 1024
	},
	// Computed on read from all entries; a few dozen lines at most.
	getMilestones: { method: 'GET', path: `${BETA}/history/milestones`, maxBodyBytes: 256 * 1024 },
	previewBaseline: {
		method: 'GET',
		path: `${BETA}/history/baseline/preview`,
		query: ['prior_jumps', 'before_on']
	},
	setBaseline: { method: 'PUT', path: `${BETA}/history/baseline` },
	removeBaseline: { method: 'DELETE', path: `${BETA}/history/baseline`, query: ['version'] },
	getLicence: { method: 'GET', path: `${BETA}/me/licence` },
	setLicence: { method: 'PUT', path: `${BETA}/me/licence` },
	getExitWeight: { method: 'GET', path: `${BETA}/me/exit-weight` },
	setExitWeight: { method: 'PUT', path: `${BETA}/me/exit-weight` },
	getRecords: { method: 'GET', path: `${BETA}/records` },
	exportRecords: {
		method: 'GET',
		path: `${BETA}/records/export`,
		raw: true,
		stream: true,
		// The API's restore limit: a logbook at the 20,000-jump cap exports at about 15 MiB.
		maxBodyBytes: 40 * 1024 * 1024,
		timeoutMs: 30_000
	},
	checkRestore: { method: 'POST', path: `${BETA}/records/restore/check`, timeoutMs: 30_000 },
	// A logbook at the jump cap restores in seconds on an idle API, longer under load.
	restoreRecords: { method: 'POST', path: `${BETA}/records/restore`, timeoutMs: 120_000 },
	// Logbook import from a spreadsheet: up to 50 problems and 10 sample rows.
	checkJumpImport: {
		method: 'POST',
		path: `${BETA}/jumps/import/check`,
		query: IMPORT_QUERY,
		contentType: 'text/csv',
		maxBodyBytes: 256 * 1024,
		timeoutMs: 30_000
	},
	importJumps: {
		method: 'POST',
		path: `${BETA}/jumps/import`,
		query: [...IMPORT_QUERY, 'expected'],
		contentType: 'text/csv',
		timeoutMs: 60_000
	},
	listJumpImports: { method: 'GET', path: `${BETA}/jumps/imports` },
	// The logbook as CSV in one call (20,000 jumps at most: about 2 MiB, more with long notes).
	exportSpreadsheet: {
		method: 'GET',
		path: `${BETA}/records/spreadsheet`,
		query: ['from_on', 'until_on'],
		raw: true,
		accept: 'text/csv',
		maxBodyBytes: 16 * 1024 * 1024,
		timeoutMs: 30_000
	},
	undoJumpImport: { method: 'POST', path: `${BETA}/jumps/imports/{id}/undo`, timeoutMs: 30_000 },
	getOwnProfile: { method: 'GET', path: `${BETA}/me/profile` },
	saveOwnProfile: { method: 'PUT', path: `${BETA}/me/profile` },
	renewInviteLink: { method: 'POST', path: `${BETA}/me/profile/invite` },
	listFollowRequests: { method: 'GET', path: `${BETA}/me/people/requests`, maxBodyBytes: 512 * 1024 },
	listFollowers: { method: 'GET', path: `${BETA}/me/people/followers`, maxBodyBytes: 512 * 1024 },
	listFollowing: { method: 'GET', path: `${BETA}/me/people/following`, maxBodyBytes: 512 * 1024 },
	// The viewer's own follow requests that are not approved yet.
	listRequested: { method: 'GET', path: `${BETA}/me/people/requested`, maxBodyBytes: 512 * 1024 },
	listBlocked: { method: 'GET', path: `${BETA}/me/people/blocked`, maxBodyBytes: 512 * 1024 },
	searchPeople: { method: 'GET', path: `${BETA}/people`, query: ['q'] },
	// `invite`: the code of an invite link, for a profile open to people with the link.
	getPerson: { method: 'GET', path: `${BETA}/people/{handle}`, query: ['invite'] },
	followPerson: { method: 'PUT', path: `${BETA}/people/{handle}/follow`, query: ['invite'] },
	unfollowPerson: { method: 'DELETE', path: `${BETA}/people/{handle}/follow` },
	approveFollower: { method: 'POST', path: `${BETA}/me/people/requests/{handle}/approve` },
	rejectFollower: { method: 'DELETE', path: `${BETA}/me/people/requests/{handle}` },
	removeFollower: { method: 'DELETE', path: `${BETA}/me/people/followers/{handle}` },
	blockPerson: { method: 'PUT', path: `${BETA}/people/{handle}/block`, query: ['invite'] },
	unblockPerson: { method: 'DELETE', path: `${BETA}/people/{handle}/block` },
	reportPerson: { method: 'POST', path: `${BETA}/people/{handle}/reports`, query: ['invite'] },
	listSocialReports: {
		method: 'GET',
		path: `${BETA}/social/reports`,
		query: ['status', 'cursor', 'limit'],
		maxBodyBytes: 1024 * 1024
	},
	decideSocialReport: { method: 'POST', path: `${BETA}/social/reports/{id}/decision` },
	moderateProfile: { method: 'PUT', path: `${BETA}/social/profiles/{handle}/moderation` },
	// Published jump summaries (#157).
	getJumpSharing: { method: 'GET', path: `${BETA}/me/jumps/{id}/sharing` },
	publishJump: { method: 'POST', path: `${BETA}/me/jumps/{id}/post` },
	changePostAudience: { method: 'PUT', path: `${BETA}/me/posts/{id}/audience` },
	unpublishPost: { method: 'DELETE', path: `${BETA}/me/posts/{id}`, query: ['version'] },
	getPost: { method: 'GET', path: `${BETA}/posts/{id}` },
	// 20 cards with 280-character captions and 2,048-character links.
	listPersonPosts: {
		method: 'GET',
		path: `${BETA}/people/{handle}/posts`,
		query: ['before', 'invite'],
		maxBodyBytes: 512 * 1024
	},
	reportPost: { method: 'POST', path: `${BETA}/posts/{id}/reports` },
	// Following feed and dropzone activity (#158); 20 cards a page.
	getFeed: { method: 'GET', path: `${BETA}/me/feed`, query: ['before'], maxBodyBytes: 512 * 1024 },
	listVenuePosts: {
		method: 'GET',
		path: `${BETA}/venues/{id}/posts`,
		query: ['before'],
		maxBodyBytes: 512 * 1024
	}
} as const satisfies Record<string, Operation>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HANDLE = /^[a-z][a-z0-9_]{2,29}$/;

/** True for a profile handle in its stored (lowercase) form. */
export function isHandle(value: unknown): value is string {
	return typeof value === 'string' && HANDLE.test(value);
}

/** True for a canonical UUID string, the only value a path parameter accepts. */
export function isUuid(value: unknown): value is string {
	return typeof value === 'string' && UUID.test(value);
}

/** Per-call inputs. Only values SvelteKit sets explicitly; never browser headers. */
export interface RequestOptions {
	/** JSON body for POST operations. */
	body?: unknown;
	/**
	 * Exact bytes to send instead of `body` (a restore or import file, fingerprinted
	 * upstream). An uploaded file is sent as it is, without another copy in memory.
	 */
	rawBody?: Uint8Array<ArrayBuffer> | Blob;
	/** Fresh emailed code for an operation that requires it (provider sign-ins). */
	confirmCode?: string;
	/**
	 * When the provider sign-in behind `bearer` happened (Unix seconds, from the sealed
	 * cookie). The API refuses a provider token without it, or from before the account's
	 * last sign out everywhere; `createRequestApi` fills it in for this request's token.
	 */
	signedInAt?: number;
	/** Opaque session secret from the HttpOnly cookie. */
	bearer?: string;
	/** Client address from the platform (`getClientAddress`), for API throttling. */
	clientIp?: string;
	/** Path parameter for `{id}` operations; must be a UUID. */
	id?: string;
	/** Second path parameter for `{sub}` operations; must be a UUID. */
	sub?: string;
	/** Path parameter for `{handle}` operations; must be a lowercase profile handle. */
	handle?: string;
	/** Query values; only the operation's allowlisted keys are accepted. */
	query?: Record<string, string | undefined>;
}

export type OperationId = keyof typeof OPERATIONS;

export type TransportFailure =
	| { kind: 'not_configured' }
	/** The call itself was invalid (bad path id or query key); nothing was sent. */
	| { kind: 'invalid_request' }
	| { kind: 'unreachable' }
	| { kind: 'timeout' }
	| { kind: 'upstream_error'; status: number }
	| { kind: 'invalid_response' };

export type TransportResult =
	| { kind: 'response'; status: number; body: unknown; retryAfter?: number }
	| TransportFailure;

export interface TransportOptions {
	fetch: FetchLike;
	/** Validated origin from `parseApiOrigin`; `undefined` fails closed. */
	origin: string | undefined;
	timeoutMs?: number;
	/** Upper bound on a JSON body read from upstream. */
	maxBodyBytes?: number;
	/** Shared key that lets the API trust the forwarded client address. */
	proxyKey?: string;
	/** Told how long each call took, answered or not (Server-Timing, server-timing.ts). */
	onTiming?: (operation: OperationId, ms: number) => void;
}

const DEFAULT_MAX_BODY_BYTES = 64 * 1024;

export interface ApiTransport {
	request(operation: OperationId, options?: RequestOptions): Promise<TransportResult>;
}

export function createApiTransport(options: TransportOptions): ApiTransport {
	const timeoutMs = options.timeoutMs ?? API_TIMEOUT_MS;
	const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;

	return {
		async request(operation, call = {}) {
			if (!options.origin) return { kind: 'not_configured' };
			const url = buildPath(OPERATIONS[operation], call);
			if (url === null) return { kind: 'invalid_request' };
			const spec: Operation = OPERATIONS[operation];
			const { method } = spec;
			const bodyLimit = spec.maxBodyBytes ?? maxBodyBytes;
			const payload =
				call.rawBody ?? (call.body === undefined ? undefined : JSON.stringify(call.body));

			const headers: Record<string, string> = {
				accept: spec.accept ? `${spec.accept}, application/json` : 'application/json'
			};
			if (payload !== undefined) headers['content-type'] = spec.contentType ?? 'application/json';
			if (call.confirmCode) headers['x-organiser-confirm-code'] = call.confirmCode;
			if (call.bearer) {
				headers.authorization = `Bearer ${call.bearer}`;
				if (call.signedInAt !== undefined && Number.isSafeInteger(call.signedInAt) && call.signedInAt > 0) {
					headers['x-organiser-signed-in-at'] = String(call.signedInAt);
				}
			}
			// Every call carries the key when one is configured: a hosted API can then
			// refuse anything that did not come through this server (#161). The client
			// address is forwarded only alongside it, so the API never trusts it alone.
			if (options.proxyKey) {
				headers['x-organiser-proxy-key'] = options.proxyKey;
				if (call.clientIp) headers['x-organiser-client-ip'] = call.clientIp;
			}

			let response: Response;
			const started = performance.now();
			try {
				response = await options.fetch(`${options.origin}${url}`, {
					method,
					headers,
					body: payload,
					redirect: 'manual',
					signal: AbortSignal.timeout(spec.timeoutMs ?? timeoutMs)
				});
			} catch (error) {
				options.onTiming?.(operation, performance.now() - started);
				return isTimeout(error) ? { kind: 'timeout' } : { kind: 'unreachable' };
			}
			// Until the response headers: the API's own time plus the trip, not the body read.
			options.onTiming?.(operation, performance.now() - started);

			if (response.status >= 300 && response.status < 400) {
				return { kind: 'upstream_error', status: response.status };
			}

			if (response.status === 204) {
				await response.body?.cancel();
				return { kind: 'response', status: 204, body: null };
			}

			const retryAfter = parseRetryAfter(response.headers.get('retry-after'));
			const contentType = response.headers.get('content-type') ?? '';
			const expected =
				contentType.includes('application/json') ||
				(spec.accept !== undefined && response.ok && contentType.includes(spec.accept));
			if (!expected) {
				return response.ok
					? { kind: 'invalid_response' }
					: { kind: 'upstream_error', status: response.status };
			}

			if (spec.raw && spec.stream && response.ok) {
				const body = streamBounded(response, bodyLimit);
				return body === null
					? { kind: 'invalid_response' }
					: { kind: 'response', status: response.status, body };
			}

			try {
				const text = await readBounded(response, bodyLimit);
				if (text === null) return { kind: 'invalid_response' };
				const result: TransportResult = {
					kind: 'response',
					status: response.status,
					body: spec.raw && response.ok ? text : JSON.parse(text)
				};
				if (retryAfter !== undefined) result.retryAfter = retryAfter;
				return result;
			} catch (error) {
				if (isTimeout(error)) return { kind: 'timeout' };
				return { kind: 'invalid_response' };
			}
		}
	};
}

function buildPath(operation: Operation, call: RequestOptions): string | null {
	let path = operation.path;
	if (path.includes('{id}')) {
		if (!isUuid(call.id)) return null;
		path = path.replace('{id}', call.id.toLowerCase());
	} else if (call.id !== undefined) {
		return null;
	}
	if (path.includes('{handle}')) {
		if (!isHandle(call.handle)) return null;
		path = path.replace('{handle}', call.handle);
	} else if (call.handle !== undefined) {
		return null;
	}
	if (path.includes('{sub}')) {
		if (!isUuid(call.sub)) return null;
		path = path.replace('{sub}', call.sub.toLowerCase());
	} else if (call.sub !== undefined) {
		return null;
	}
	const allowed = new Set(operation.query ?? []);
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(call.query ?? {})) {
		if (!allowed.has(key)) return null;
		if (value !== undefined && value !== '') params.set(key, value);
	}
	const search = params.toString();
	return search ? `${path}?${search}` : path;
}

function parseRetryAfter(raw: string | null): number | undefined {
	if (!raw || !/^\d{1,6}$/.test(raw)) return undefined;
	return Number(raw);
}

/**
 * The body as a stream that errors (and cancels upstream) once it passes `maxBytes`;
 * `null` when it declares more.
 */
function streamBounded(response: Response, maxBytes: number): ReadableStream<Uint8Array> | null {
	const declared = Number(response.headers.get('content-length'));
	if (Number.isFinite(declared) && declared > maxBytes) {
		void response.body?.cancel();
		return null;
	}
	if (!response.body) return new Response('').body;
	let total = 0;
	return response.body.pipeThrough(
		new TransformStream<Uint8Array, Uint8Array>({
			transform(chunk, controller) {
				total += chunk.byteLength;
				if (total > maxBytes) controller.error(new Error('response_too_large'));
				else controller.enqueue(chunk);
			}
		})
	);
}

/** Reads at most `maxBytes` of the body; returns `null` (and cancels) when it is larger. */
async function readBounded(response: Response, maxBytes: number): Promise<string | null> {
	const declared = Number(response.headers.get('content-length'));
	if (Number.isFinite(declared) && declared > maxBytes) {
		await response.body?.cancel();
		return null;
	}
	if (!response.body) return '';

	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.byteLength;
		if (total > maxBytes) {
			await reader.cancel();
			return null;
		}
		chunks.push(value);
	}

	const bytes = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return new TextDecoder().decode(bytes);
}

function isTimeout(error: unknown): boolean {
	return (
		typeof error === 'object' &&
		error !== null &&
		'name' in error &&
		(error.name === 'TimeoutError' || error.name === 'AbortError')
	);
}
