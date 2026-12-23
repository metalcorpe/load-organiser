import { describe, expect, it } from 'vitest';
import {
	ABSOLUTE_LIFETIME,
	IDLE_LIFETIME,
	cookieExpiry,
	parseSessionKey,
	seal,
	unseal,
	type SessionTokens
} from './sealed.ts';

const KEY = 'A'.repeat(42) + 'Q'; // 32 bytes as base64url
const OTHER = 'B'.repeat(42) + 'Q';
const NOW = 1_795_690_000;
const NAME = 'lo_auth';
const tokens: SessionTokens = {
	access: 'eyJhbGciOiJFZERTQSJ9.eyJzdWIiOiJ1In0.c2ln',
	refresh: 'refresh-token-value',
	accessExpiresAt: NOW + 3600,
	signedInAt: NOW,
	lastActiveAt: NOW
};

describe('sealed session cookie', () => {
	it('round-trips and hides the tokens', async () => {
		const value = await seal(tokens, NAME, KEY);
		expect(value).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
		expect(value).not.toContain('refresh-token-value');
		expect(await unseal(value, NAME, [KEY], NOW + 10)).toEqual(tokens);
	});

	it('accepts the previous key during rotation and nothing else', async () => {
		const old = await seal(tokens, NAME, OTHER);
		expect(await unseal(old, NAME, [KEY, OTHER], NOW)).toEqual(tokens);
		expect(await unseal(old, NAME, [KEY], NOW)).toBeUndefined();
	});

	it('refuses tampering, another cookie name, other versions and garbage', async () => {
		const value = await seal(tokens, NAME, KEY);
		const parts = value.split('.');
		const flipped = parts[3].startsWith('A') ? `B${parts[3].slice(1)}` : `A${parts[3].slice(1)}`;
		expect(await unseal([...parts.slice(0, 3), flipped].join('.'), NAME, [KEY], NOW)).toBeUndefined();
		expect(await unseal(value, 'other_cookie', [KEY], NOW)).toBeUndefined();
		expect(await unseal(value.replace(/^v1/, 'v2'), NAME, [KEY], NOW)).toBeUndefined();
		expect(await unseal('not-a-cookie', NAME, [KEY], NOW)).toBeUndefined();
		expect(await unseal(undefined, NAME, [KEY], NOW)).toBeUndefined();
	});

	it('ends after 30 days without use, and 90 days after sign-in whatever the use', async () => {
		expect(IDLE_LIFETIME).toBe(30 * 24 * 3600);
		expect(ABSOLUTE_LIFETIME).toBe(90 * 24 * 3600);
		const value = await seal(tokens, NAME, KEY);
		expect(await unseal(value, NAME, [KEY], NOW + IDLE_LIFETIME)).toEqual(tokens);
		expect(await unseal(value, NAME, [KEY], NOW + IDLE_LIFETIME + 1)).toBeUndefined();
		// Used recently (a refresh re-sealed it): still ends 90 days after sign-in.
		const used = await seal({ ...tokens, lastActiveAt: NOW + ABSOLUTE_LIFETIME - 10 }, NAME, KEY);
		expect(await unseal(used, NAME, [KEY], NOW + ABSOLUTE_LIFETIME)).toBeDefined();
		expect(await unseal(used, NAME, [KEY], NOW + ABSOLUTE_LIFETIME + 1)).toBeUndefined();
	});

	it('reads a cookie sealed before the idle time existed as last used at sign-in', async () => {
		const legacy = await seal({ ...tokens, lastActiveAt: undefined as unknown as number }, NAME, KEY);
		expect(await unseal(legacy, NAME, [KEY], NOW + 10)).toEqual(tokens);
	});

	it('expires the cookie at the earlier of the idle and absolute ends', () => {
		expect(cookieExpiry(tokens)).toBe(NOW + IDLE_LIFETIME);
		expect(cookieExpiry({ ...tokens, lastActiveAt: NOW + ABSOLUTE_LIFETIME - 5 })).toBe(NOW + ABSOLUTE_LIFETIME);
	});

	it('checks the key setting', () => {
		expect(parseSessionKey(KEY)).toBe(KEY);
		expect(parseSessionKey(undefined)).toBeUndefined();
		expect(() => parseSessionKey('short')).toThrow(/32 random bytes/);
	});
});
