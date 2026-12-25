import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Shared UI has no domain knowledge: it must not reach into features or server code.
const FORBIDDEN = ['lib/features', 'lib/server', '#lib/features', '#lib/server'];
const SPECIFIER = /(?:from\s+|import\s*\(\s*|import\s+|vi\.mock\(\s*)['"]([^'"]+)['"]/g;

const dir = import.meta.dirname;
const files = readdirSync(dir).filter((f) => /\.(svelte|ts)$/.test(f) && f !== 'boundary.spec.ts');

describe('lib/ui boundary', () => {
	it('has files to check', () => {
		expect(files.length).toBeGreaterThan(0);
	});

	for (const file of files) {
		it(`${file} imports nothing from features or server`, () => {
			const source = readFileSync(join(dir, file), 'utf8');
			const specifiers = [...source.matchAll(SPECIFIER)].map((m) => m[1]);
			const bad = specifiers.filter((s) => FORBIDDEN.some((f) => s.includes(f)));
			expect(bad).toEqual([]);
		});
	}
});
