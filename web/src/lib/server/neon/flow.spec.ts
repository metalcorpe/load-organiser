import { describe, expect, it } from 'vitest';
import { allowedNext, authenticatedAt, decodePending, encodePending, signedAuthorizationQuery } from './flow.ts';

const NOW = 1_795_690_000;

function neonQuery(extra = ''): URL {
	const signed =
		'response_type=code&client_id=abc12345&state=s1&exp=' +
		(NOW + 300) +
		'&ba_param=client_id&ba_param=exp&ba_param=response_type&ba_param=state&sig=SIG';
	return new URL(`http://localhost:5181/sign-in?${signed}${extra}`);
}

describe('signedAuthorizationQuery', () => {
	it('returns only the signed parameters', () => {
		const query = signedAuthorizationQuery(neonQuery('&step=code&notice=x'), NOW);
		expect(query).toBeDefined();
		const params = new URLSearchParams(query);
		expect(params.get('client_id')).toBe('abc12345');
		expect(params.get('sig')).toBe('SIG');
		expect(params.getAll('ba_param')).toHaveLength(4);
		expect(params.has('step')).toBe(false);
		expect(params.has('notice')).toBe(false);
	});

	it('ignores ordinary sign-in pages and expired requests', () => {
		expect(signedAuthorizationQuery(new URL('http://localhost:5181/sign-in?returnTo=/jumps'), NOW)).toBeUndefined();
		expect(signedAuthorizationQuery(neonQuery(), NOW + 301)).toBeUndefined();
	});
});

describe('pending sign-in cookie', () => {
	const pending = {
		state: 'state-1234567890abcdef',
		nonce: 'nonce-1234567890abcdef',
		verifier: 'v'.repeat(43),
		returnTo: '/jumps',
		startedAt: NOW
	};

	it('round-trips', () => {
		expect(decodePending(encodePending(pending), NOW + 10)).toEqual(pending);
	});

	it('refuses tampered, foreign and stale values', () => {
		expect(decodePending(undefined, NOW)).toBeUndefined();
		expect(decodePending('not-base64!', NOW)).toBeUndefined();
		expect(decodePending(encodePending({ ...pending, returnTo: 'https://evil.example' }), NOW)).toBeUndefined();
		expect(decodePending(encodePending({ ...pending, returnTo: '//evil.example' }), NOW)).toBeUndefined();
		expect(decodePending(encodePending({ ...pending, returnTo: '/\\evil.example' }), NOW)).toBeUndefined();
		expect(decodePending(encodePending({ ...pending, verifier: 'short' }), NOW)).toBeUndefined();
		expect(decodePending(encodePending(pending), NOW + 601)).toBeUndefined();
	});
});

describe('allowedNext', () => {
	const allowed = {
		callback: 'http://localhost:5181/auth/callback',
		issuer: 'https://ep-x.neonauth.aws.neon.tech/neondb/auth'
	};

	it('allows our callback and Neon itself', () => {
		expect(allowedNext('http://localhost:5181/auth/callback?code=c&state=s', allowed)).toBe(
			'http://localhost:5181/auth/callback?code=c&state=s'
		);
		expect(allowedNext('https://ep-x.neonauth.aws.neon.tech/neondb/auth/sign-in/social/init?token=t', allowed)).toMatch(
			/^https:\/\/ep-x/
		);
	});

	it('refuses anything else', () => {
		expect(allowedNext('https://evil.example/auth/callback', allowed)).toBeUndefined();
		expect(allowedNext('http://localhost:5181/jumps', allowed)).toBeUndefined();
		expect(allowedNext('javascript:alert(1)', allowed)).toBeUndefined();
	});
});

describe('authenticatedAt', () => {
	it('is the ID token auth_time, when the person actually authenticated', () => {
		expect(authenticatedAt({ auth_time: NOW - 30 }, NOW)).toBe(NOW - 30);
	});

	it('refuses a missing, malformed or future auth_time', () => {
		expect(() => authenticatedAt({}, NOW)).toThrow(/auth_time/);
		expect(() => authenticatedAt({ auth_time: '1' }, NOW)).toThrow(/auth_time/);
		expect(() => authenticatedAt({ auth_time: NOW + 120 }, NOW)).toThrow(/auth_time/);
	});
});
