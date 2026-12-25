import { defineConfig } from '@hey-api/openapi-ts';

// Types plus Valibot request schemas (forms validate with these); the transport is our own server-only native fetch adapter.
// Input is the beta-only contract exported by backend `app.skydiver.openapi`.
export default defineConfig({
	input: './contracts/skydiver-v1.openapi.json',
	// tsConfigPath null: the generator cannot follow SvelteKit 3's `"extends": "$app/tsconfig"`.
	output: { path: './src/lib/contracts/generated', tsConfigPath: null },
	plugins: ['@hey-api/typescript', 'valibot']
});
