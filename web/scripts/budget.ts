/**
 * Weight budget: first-load JavaScript per page, and all CSS, gzip level 9, against budget.json.
 * Run after `npm run build`: `npm run budget`. Exits 1 when a limit is exceeded.
 * Also exits 1 when a `var(--x)` in src or the built CSS reads a variable the built CSS never
 * defines: the build prunes variables app.css does not read itself (vite.config.ts).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const CLIENT = '.svelte-kit/output/client';
const APP = '.svelte-kit/generated/build/client-optimized/app.js';

type Chunk = { file: string; imports?: string[]; css?: string[]; isEntry?: boolean };
const manifest: Record<string, Chunk> = JSON.parse(readFileSync(`${CLIENT}/.vite/manifest.json`, 'utf8'));
const budget: { css: number; routes: Record<string, number> } = JSON.parse(
	readFileSync('budget.json', 'utf8')
);

const sizes = new Map<string, number>();
function gzipped(file: string): number {
	let size = sizes.get(file);
	if (size === undefined) {
		size = gzipSync(readFileSync(`${CLIENT}/${file}`), { level: 9 }).length;
		sizes.set(file, size);
	}
	return size;
}

/** Files a chunk needs on load: itself and its static imports (JS), and the CSS they pull in. */
function collect(key: string, js: Set<string>, css: Set<string>, seen = new Set<string>()): void {
	const chunk = manifest[key];
	if (!chunk || seen.has(key)) return;
	seen.add(key);
	js.add(chunk.file);
	for (const file of chunk.css ?? []) css.add(file);
	for (const next of chunk.imports ?? []) collect(next, js, css, seen);
}

const nodeKey = (index: number) =>
	Object.keys(manifest).find((key) => key.endsWith(`/client-optimized/nodes/${index}.js`));

// SvelteKit's route table: URL pattern -> [page node, [layout nodes]]; node 0 is the root layout.
// A leading ~ marks a node with a server load; it is not part of the index.
const source = readFileSync(APP, 'utf8');
const table = /export const dictionary = (\{[\s\S]*?\n\t\});/.exec(source)?.[1];
if (!table) throw new Error(`no route table in ${APP}`);
const dictionary: Record<string, [number, number[]?]> = new Function(`return ${table.replaceAll('~', '')}`)();
const nodesByUrl = new Map<string, number[]>();
for (const [id, [page, layouts = []]] of Object.entries(dictionary)) {
	const url = id.replace(/\/\([^)]*\)/g, '') || '/';
	nodesByUrl.set(url, [0, ...layouts, page]);
}

const entries = Object.entries(manifest)
	.filter(([key, chunk]) => chunk.isEntry && !key.includes('/nodes/') && !key.endsWith('payload.js'))
	.map(([key]) => key);

const rows: { route: string; js: number; css: number; limit: number | undefined }[] = [];
const routes = Object.keys(budget.routes);
for (const route of routes.length ? routes : [...nodesByUrl.keys()]) {
	const nodes = nodesByUrl.get(route);
	if (!nodes) throw new Error(`budget.json names ${route}, which is not a route`);
	const js = new Set<string>();
	const css = new Set<string>();
	for (const key of [...entries, ...nodes.map((n) => nodeKey(n) ?? '')]) collect(key, js, css);
	const sum = (files: Set<string>) => [...files].reduce((total, file) => total + gzipped(file), 0);
	rows.push({ route, js: sum(js), css: sum(css), limit: budget.routes[route] });
}

// All CSS the app ships, each file once, compressed together as one stylesheet would be.
const allCss = [...new Set(Object.values(manifest).flatMap((chunk) => chunk.css ?? []))].sort();
const totalCss = gzipSync(Buffer.concat(allCss.map((file) => readFileSync(`${CLIENT}/${file}`))), {
	level: 9
}).length;
const cssLimit = budget.css;

const bytes = (n: number | undefined) => (n === undefined ? '-' : String(n)).padStart(8);
let failed = false;
console.log(`${'route'.padEnd(14)}${'JS gz'.padStart(8)}${'limit'.padStart(8)}${'CSS gz'.padStart(8)}`);
for (const row of rows) {
	const over = row.limit !== undefined && row.js > row.limit;
	if (over) failed = true;
	console.log(`${row.route.padEnd(14)}${bytes(row.js)}${bytes(row.limit)}${bytes(row.css)}${over ? '  OVER' : ''}`);
}
const cssOver = totalCss > cssLimit;
if (cssOver) failed = true;
console.log(`${'all CSS'.padEnd(14)}${bytes(totalCss)}${bytes(cssLimit)}${cssOver ? '  OVER' : ''}`);
// Every custom property read must be defined somewhere in the built CSS.
const ALLOWED = new Map([
	['--w', 'set by an inline style in BarTable.svelte, next to the rule that reads it'],
	['--default-transition-property', "Skeleton reads Tailwind's default; unset, transition-property falls back to all"],
	['--reference-width', "Zag's positioner sets it at runtime on the Combobox list (LocationPicker); the list is as wide as its box"],
	['--field-placeholder', "Skeleton's globals (not imported) define it; app.css ::placeholder sets the colour"]
]);
const builtCss = allCss.map((file) => readFileSync(`${CLIENT}/${file}`, 'utf8')).join('\n');
const defined = new Set([...builtCss.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
const reads = new Map<string, string>();
const readsIn = (text: string, where: string) => {
	for (const m of text.matchAll(/var\(\s*(--[\w-]+)/g)) if (!reads.has(m[1])) reads.set(m[1], where);
};
readsIn(builtCss, 'built CSS');
for (const entry of readdirSync('src', { recursive: true, withFileTypes: true })) {
	const path = `${entry.parentPath}/${entry.name}`;
	if (!entry.isFile() || !/\.(svelte|ts|css|mdx)$/.test(entry.name) || path.endsWith('skeleton-theme.css')) continue;
	readsIn(readFileSync(path, 'utf8'), path);
}
const missing = [...reads].filter(([name]) => !defined.has(name) && !ALLOWED.has(name));
if (missing.length) {
	failed = true;
	for (const [name, where] of missing) console.error(`${name} is read (${where}) but not defined in the built CSS`);
}

if (failed) {
	console.error(missing.length ? 'weight budget or variable check failed' : 'weight budget exceeded');
	process.exit(1);
}
