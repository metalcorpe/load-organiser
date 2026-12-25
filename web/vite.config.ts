import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter(),
			csp: {
				mode: 'auto',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self'],
					// SvelteKit emits inline style *attributes* (body wrapper, route announcer).
					// Only attributes are allowed inline; stylesheets and scripts stay 'self'/hashed.
					'style-src-attr': ['unsafe-inline'],
					// OpenStreetMap tiles for /dz?view=map, requested only after the visitor chooses
					// "Show map". Images from that one host; scripts and styles stay 'self'.
					'img-src': ['self', 'data:', 'https://tile.openstreetmap.org'],
					'connect-src': ['self'],
					'object-src': ['none'],
					'base-uri': ['self'],
					'form-action': ['self'],
					'frame-ancestors': ['none']
				}
			}
		})
	],
	test: {
		expect: { requireAssertions: true },
		include: ['src/**/*.{test,spec}.ts'],
		environment: 'node'
	}
});
