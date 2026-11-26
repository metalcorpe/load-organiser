/** A redirect to Neon or back to this app; SvelteKit refuses every other origin. */
import { redirect } from '@sveltejs/kit';
import type { NeonAuthConfig } from './config.ts';

export function redirectTo(config: NeonAuthConfig, location: string): never {
	redirect(303, location, { external: [new URL(config.issuer).origin, config.appOrigin] });
}
