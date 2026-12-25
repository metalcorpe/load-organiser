import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

// Shared UI has no domain knowledge: it must not reach into features or server code,
// by alias (#lib/...) or by relative path (../features/...).
const SPECIFIER = /(?:from\s+|import\s*\(\s*|import\s+|vi\.mock\(\s*)['"]([^'"]+)['"]/g;

const ui = import.meta.dirname;
const lib = resolve(ui, '..');
const FORBIDDEN_DIRS = [join(lib, 'features'), join(lib, 'server')];

function filesUnder(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
		e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)]
	);
}

const inside = (path: string, dir: string) => path === dir || path.startsWith(dir + sep);

function violates(file: string, specifier: string): boolean {
	if (/^(#lib|\$lib)\/(features|server)(\/|$)/.test(specifier)) return true;
	if (specifier.startsWith('.')) {
		const target = resolve(dirname(file), specifier);
		return FORBIDDEN_DIRS.some((d) => inside(target, d));
	}
	return false;
}

const files = filesUnder(ui).filter(
	(f) => /\.(svelte|ts)$/.test(f) && !f.endsWith('boundary.spec.ts')
);

describe('lib/ui boundary', () => {
	it('has files to check', () => {
		expect(files.length).toBeGreaterThan(0);
	});

	it('flags relative and alias imports of features and server', () => {
		const f = join(ui, 'X.svelte');
		expect(violates(f, '../features/gear/gear.ts')).toBe(true);
		expect(violates(f, '../server/session.ts')).toBe(true);
		expect(violates(f, '#lib/features/gear/gear.ts')).toBe(true);
		expect(violates(f, '#lib/server/session.ts')).toBe(true);
		expect(violates(f, '#lib/theme.ts')).toBe(false);
		expect(violates(f, './Notice.svelte')).toBe(false);
	});

	for (const file of files) {
		it(`${relative(ui, file)} imports nothing from features or server`, () => {
			const source = readFileSync(file, 'utf8');
			const specifiers = [...source.matchAll(SPECIFIER)].map((m) => m[1]);
			expect(specifiers.filter((s) => violates(file, s))).toEqual([]);
		});
	}
});
