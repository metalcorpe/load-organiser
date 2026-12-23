import type { Cookies } from '@sveltejs/kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { refreshTokens } from './oidc.ts';
import { seal, type SessionTokens } from './sealed.ts';
import { openSession, openedSessionStale, openedAccessToken, sessionCookieName } from './session.ts';

const KEY = 'A'.repeat(42) + 'Q'; // 32 bytes as base64url

vi.mock('$app/env/private', () => ({ SESSION_ENCRYPTION_KEY: 'A'.repeat(42) + 'Q', SESSION_ENCRYPTION_KEY_PREVIOUS: '' }));
vi.mock('../session.ts', () => ({ cookieSecure: () => false }));
vi.mock('./oidc.ts', () => ({ refreshTokens: vi.fn(), revokeToken: vi.fn() }));

const CONFIG = { baseUrl: 'https://auth.example/neondb/auth' } as never;
const now = () => Math.floor(Date.now() / 1000);

function jar(values: Record<string, string>): Cookies & { deleted: string[] } {
	const deleted: string[] = [];
	return {
		deleted,
		get: (name: string) => values[name],
		set: (name: string, value: string) => {
			values[name] = value;
		},
		delete: (name: string) => {
			deleted.push(name);
			delete values[name];
		}
	} as never;
}

async function cookieWith(accessExpiresAt: number) {
	const tokens: SessionTokens = {
		access: 'eyJ.old-access',
		refresh: 'refresh-token',
		accessExpiresAt,
		signedInAt: now() - 3 * 86400,
		lastActiveAt: now() - 3600
	};
	return jar({ [sessionCookieName()]: await seal(tokens, sessionCookieName(), KEY) });
}

afterEach(() => vi.mocked(refreshTokens).mockReset());

describe('openSession with an expired access token', () => {
	it('keeps the cookie and marks the session unconfirmed when the provider does not answer', async () => {
		vi.mocked(refreshTokens).mockResolvedValue({ ok: false, reason: 'unavailable' });
		const cookies = await cookieWith(now() - 60);
		await openSession(cookies, CONFIG);
		expect(cookies.deleted).toEqual([]);
		expect(openedSessionStale(cookies)).toBe(true);
	});

	it('signs out when the provider refuses the refresh', async () => {
		vi.mocked(refreshTokens).mockResolvedValue({ ok: false, reason: 'refused' });
		const cookies = await cookieWith(now() - 60);
		await openSession(cookies, CONFIG);
		expect(cookies.deleted).toEqual([sessionCookieName()]);
		expect(openedAccessToken(cookies)).toBeUndefined();
	});

	it('carries on with a still-valid token when a refresh is unavailable', async () => {
		vi.mocked(refreshTokens).mockResolvedValue({ ok: false, reason: 'unavailable' });
		const cookies = await cookieWith(now() + 120);
		await openSession(cookies, CONFIG);
		expect(openedSessionStale(cookies)).toBe(false);
		expect(openedAccessToken(cookies)).toBe('eyJ.old-access');
	});
});
