import { existsSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Components without a story, on purpose: page chrome that depends on navigation state, and
// FormGuard, which renders nothing and is deleted when the forms move to Superforms.
const EXEMPT = ['NavigationStatus', 'TabSkeleton', 'AppNav', 'FormGuard'];

const dir = import.meta.dirname;
// Paths relative to lib/ui without the extension, so nested folders are walked too.
const components = readdirSync(dir, { recursive: true, withFileTypes: true })
	.filter((e) => e.isFile() && e.name.endsWith('.svelte'))
	.map((e) => relative(dir, join(e.parentPath, e.name)).replace(/\.svelte$/, ''));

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
