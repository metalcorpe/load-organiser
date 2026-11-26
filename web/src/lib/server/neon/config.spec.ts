import { describe, expect, it } from 'vitest';
import {
	neonAuthConfig,
	parseNeonClientId,
	parseNeonClientSecret,
	parseNeonIssuer,
	parseNeonResource
} from './config.ts';

const ISSUER = 'https://ep-x.neonauth.c-7.eu-central-1.aws.neon.tech/neondb/auth';

describe('Neon sign-in settings', () => {
	it('accepts the issuer and drops a trailing slash', () => {
		expect(parseNeonIssuer(ISSUER)).toBe(ISSUER);
		expect(parseNeonIssuer(`${ISSUER}/`)).toBe(ISSUER);
		expect(parseNeonIssuer(undefined)).toBeUndefined();
		expect(parseNeonIssuer('  ')).toBeUndefined();
	});

	it('refuses an issuer that is not plain https', () => {
		expect(() => parseNeonIssuer('http://ep-x.neon.tech/auth')).toThrow(/https/);
		expect(() => parseNeonIssuer(`${ISSUER}?x=1`)).toThrow(/plain URL/);
		expect(() => parseNeonIssuer('not a url')).toThrow(/absolute/);
	});

	it('allows http only for a loopback issuer (the local test provider)', () => {
		expect(parseNeonIssuer('http://127.0.0.1:8244')).toBe('http://127.0.0.1:8244');
		expect(() => parseNeonIssuer('http://10.0.0.5:8244')).toThrow(/https/);
	});

	it('checks the client id and secret shapes', () => {
		expect(parseNeonClientId('rqNlIQDsDPMNWfeGICVEapNPqVUpRxSO')).toBe('rqNlIQDsDPMNWfeGICVEapNPqVUpRxSO');
		expect(() => parseNeonClientId('a b')).toThrow(/format/);
		expect(parseNeonClientSecret(undefined)).toBeUndefined();
		expect(() => parseNeonClientSecret('short')).toThrow(/short/);
	});

	it('reduces the resource to an origin and allows http only on loopback', () => {
		expect(parseNeonResource('https://load-organiser.fastapicloud.dev/')).toBe(
			'https://load-organiser.fastapicloud.dev'
		);
		expect(parseNeonResource('http://localhost:8151')).toBe('http://localhost:8151');
		expect(() => parseNeonResource('http://api.example.org')).toThrow(/https/);
	});

	it('is off until every setting is present', () => {
		const all = {
			issuer: ISSUER,
			clientId: 'client-123',
			clientSecret: 'x'.repeat(32),
			resource: 'http://localhost:8151',
			appOrigin: 'http://localhost:5181'
		};
		expect(neonAuthConfig(all)).toEqual(all);
		expect(neonAuthConfig({ ...all, clientSecret: undefined })).toBeUndefined();
		expect(neonAuthConfig({ ...all, appOrigin: undefined })).toBeUndefined();
	});
});
