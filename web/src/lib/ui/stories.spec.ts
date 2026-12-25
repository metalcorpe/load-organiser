import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Components without a story, on purpose: page chrome that depends on navigation state, and
// FormGuard, which renders nothing and is deleted when the forms move to Superforms.
const EXEMPT = ['NavigationStatus', 'TabSkeleton', 'AppNav', 'FormGuard'];

const dir = import.meta.dirname;
const components = readdirSync(dir)
	.filter((f) => f.endsWith('.svelte'))
	.map((f) => f.replace(/\.svelte$/, ''));

describe('lib/ui stories', () => {
	it('has components to check', () => {
		expect(components.length).toBeGreaterThan(0);
	});

	it('exempts only components that exist', () => {
		expect(EXEMPT.filter((name) => !components.includes(name))).toEqual([]);
	});

	for (const name of components.filter((c) => !EXEMPT.includes(c))) {
		it(`${name} has a story`, () => {
			expect(existsSync(join(dir, `${name}.stories.ts`))).toBe(true);
		});
	}
});
