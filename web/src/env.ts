import { defineEnvVars } from '@sveltejs/kit/env';
import { parseApiOrigin, parseAppOrigin } from './lib/server/api/origin.ts';
import { parseCookieMode, parseDemoData, parseProxyKey } from './lib/server/session-config.ts';
import {
	parseNeonClientId,
	parseNeonClientSecret,
	parseNeonIssuer,
	parseNeonResource
} from './lib/server/neon/config.ts';
import { parseSessionKey } from './lib/server/neon/sealed.ts';

export const variables = defineEnvVars({
	API_ORIGIN: {
		description:
			'Fixed FastAPI origin used by server-only loads (e.g. https://api.example.org). Private; never sent to browsers. Unset means API calls fail closed.',
		schema: parseApiOrigin
	},
	APP_ORIGIN: {
		description:
			'Exact public origin of this web app. Unsafe requests (POST/PUT/PATCH/DELETE) must carry it as Origin. Unset means they are refused.',
		schema: parseAppOrigin
	},
	SESSION_COOKIE_MODE: {
		description:
			"'secure' (default): __Host- Secure HttpOnly cookie. 'localhost-dev': non-Secure cookie for a loopback APP_ORIGIN only.",
		schema: parseCookieMode
	},
	DEMO_DATA: {
		description:
			"'true' on a local copy loaded with sample listings (scripts/dev.sh): every page says so once, instead of each listing carrying a development marker. Default 'false'.",
		schema: parseDemoData
	},
	NEON_AUTH_ISSUER: {
		description:
			'Issuer (base URL) of Neon Managed Better Auth, e.g. https://ep-….neonauth.….aws.neon.tech/neondb/auth. With the other NEON_AUTH_* settings it turns on sign-in through Neon; unset means off.',
		schema: parseNeonIssuer
	},
	NEON_AUTH_CLIENT_ID: {
		description: 'This web app\'s OAuth client id at Neon (confidential client).',
		schema: parseNeonClientId
	},
	NEON_AUTH_CLIENT_SECRET: {
		description: 'This web app\'s OAuth client secret at Neon. Private; set as a secret, never committed.',
		schema: parseNeonClientSecret
	},
	NEON_AUTH_RESOURCE: {
		description: 'The API the access tokens are for (OAuth resource), e.g. https://load-organiser.fastapicloud.dev.',
		schema: parseNeonResource
	},
	SESSION_ENCRYPTION_KEY: {
		description:
			'32 random bytes (base64url) sealing the sign-in session cookie (AES-256-GCM). Private; set as a secret. Needed for sign-in through Neon.',
		schema: (raw: string | undefined) => parseSessionKey(raw)
	},
	SESSION_ENCRYPTION_KEY_PREVIOUS: {
		description: 'The previous session key, still accepted while sessions sealed with it expire (key rotation). Private.',
		schema: (raw: string | undefined) => parseSessionKey(raw, 'SESSION_ENCRYPTION_KEY_PREVIOUS')
	},
	API_PROXY_KEY: {
		description:
			'Shared secret (32+ chars) that lets the API trust the client address this server forwards for throttling. Private.',
		schema: parseProxyKey
	}
});
