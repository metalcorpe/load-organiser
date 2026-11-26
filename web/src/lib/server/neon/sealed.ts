/**
 * The session cookie's envelope (design section 3.2): the provider's tokens encrypted
 * with AES-256-GCM under a server secret, so no server-side store is needed and the
 * browser can neither read nor alter them.
 *
 * Envelope: `v1.<key id>.<iv>.<ciphertext>` (base64url parts). The cookie name and the
 * version are authenticated as associated data. Two keys may be configured: new
 * cookies use the current one, the previous one is still accepted during rotation.
 */

export interface SessionTokens {
	/** Access token for the API. */
	access: string;
	refresh: string | undefined;
	/** Access token expiry, seconds since the epoch. */
	accessExpiresAt: number;
	/** When the person signed in, seconds since the epoch (absolute lifetime). */
	signedInAt: number;
	/** When the session was last refreshed while in use, seconds since the epoch (idle lifetime). */
	lastActiveAt: number;
}

/**
 * A session ends after 30 days without use and, whatever the use, 90 days after sign-in.
 * Owner decision 2026-11-26 (product review): a weekly sign-in at the dropzone was too often;
 * sign out everywhere, deletion and restore still ask for a fresh emailed code. Replaces the
 * spec's seven-day absolute lifetime (section 6).
 */
export const IDLE_LIFETIME = 30 * 24 * 3600;
export const ABSOLUTE_LIFETIME = 90 * 24 * 3600;

/** When the cookie (and so the session) ends: the earlier of the idle and absolute ends. */
export function cookieExpiry(tokens: SessionTokens): number {
	return Math.min(tokens.lastActiveAt + IDLE_LIFETIME, tokens.signedInAt + ABSOLUTE_LIFETIME);
}
const VERSION = 'v1';

function b64url(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(text: string): Uint8Array<ArrayBuffer> | undefined {
	if (!/^[A-Za-z0-9_-]*$/.test(text)) return undefined;
	try {
		const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
		const bytes = new Uint8Array(binary.length);
		for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
		return bytes;
	} catch {
		return undefined;
	}
}

/** A 32-byte key as base64url (43 characters), e.g. `openssl rand 32 | base64 | tr '+/' '-_' | tr -d '='`. */
export function parseSessionKey(raw: string | undefined, name = 'SESSION_ENCRYPTION_KEY'): string | undefined {
	if (raw === undefined || raw.trim() === '') return undefined;
	const bytes = fromB64url(raw.trim());
	if (!bytes || bytes.length !== 32) throw new Error(`${name} must be 32 random bytes as base64url`);
	return raw.trim();
}

interface Key {
	id: string;
	key: CryptoKey;
}

const imported = new Map<string, Promise<Key>>();

function importKey(raw: string): Promise<Key> {
	let key = imported.get(raw);
	if (!key) {
		key = (async () => {
			const bytes = fromB64url(raw);
			if (!bytes || bytes.length !== 32) throw new Error('invalid session key');
			const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
			return {
				id: b64url(digest.slice(0, 6)),
				key: await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
			};
		})();
		imported.set(raw, key);
	}
	return key;
}

function associated(cookieName: string): Uint8Array<ArrayBuffer> {
	return new TextEncoder().encode(`${cookieName}:${VERSION}`);
}

export async function seal(tokens: SessionTokens, cookieName: string, currentKey: string): Promise<string> {
	const { id, key } = await importKey(currentKey);
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const plain = new TextEncoder().encode(
		JSON.stringify({
			a: tokens.access,
			r: tokens.refresh ?? null,
			e: tokens.accessExpiresAt,
			s: tokens.signedInAt,
			l: tokens.lastActiveAt
		})
	);
	const cipher = new Uint8Array(
		await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: associated(cookieName) }, key, plain)
	);
	return `${VERSION}.${id}.${b64url(iv)}.${b64url(cipher)}`;
}

/**
 * The tokens, or `undefined` for anything not sealed by one of our keys for this
 * cookie, or past the absolute lifetime.
 */
export async function unseal(
	value: string | undefined,
	cookieName: string,
	keys: string[],
	nowSeconds: number
): Promise<SessionTokens | undefined> {
	if (!value || value.length > 4096) return undefined;
	const parts = value.split('.');
	if (parts.length !== 4 || parts[0] !== VERSION) return undefined;
	const [, id, ivText, cipherText] = parts;
	const iv = fromB64url(ivText);
	const cipher = fromB64url(cipherText);
	if (!iv || iv.length !== 12 || !cipher) return undefined;
	for (const raw of keys) {
		const candidate = await importKey(raw);
		if (candidate.id !== id) continue;
		let plain: ArrayBuffer;
		try {
			plain = await crypto.subtle.decrypt(
				{ name: 'AES-GCM', iv, additionalData: associated(cookieName) },
				candidate.key,
				cipher
			);
		} catch {
			return undefined;
		}
		let parsed: unknown;
		try {
			parsed = JSON.parse(new TextDecoder().decode(plain));
		} catch {
			return undefined;
		}
		const { a, r, e, s, l } = (parsed ?? {}) as Record<string, unknown>;
		if (typeof a !== 'string' || !a || typeof e !== 'number' || typeof s !== 'number') return undefined;
		if (r !== null && typeof r !== 'string') return undefined;
		// Sealed before the idle time existed: last used at sign-in.
		const lastActiveAt = typeof l === 'number' ? l : s;
		const tokens = { access: a, refresh: r ?? undefined, accessExpiresAt: e, signedInAt: s, lastActiveAt };
		if (s > nowSeconds + 60 || nowSeconds > cookieExpiry(tokens)) return undefined;
		return tokens;
	}
	return undefined;
}
