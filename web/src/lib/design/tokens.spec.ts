import { readFileSync } from 'node:fs';
import Color from 'colorjs.io';
import StyleDictionary from 'style-dictionary';
import { describe, expect, it } from 'vitest';

// The generated CSS must be what Style Dictionary builds from the token files now.
describe('generated tokens', () => {
	for (const config of ['sd.light.json', 'sd.dark.json', 'sd.skeleton.mjs']) {
		it(`${config} output is up to date (npm run tokens:build)`, async () => {
			const sd = new StyleDictionary(config, { verbosity: 'silent' });
			const files = await sd.formatPlatform('css');
			expect(files.length).toBeGreaterThan(0);
			for (const file of files) {
				expect(readFileSync(file.destination ?? '', 'utf8'), file.destination).toBe(file.output);
			}
		});
	}
});

type Tokens = Record<string, unknown>;
const load = (name: string): Tokens =>
	JSON.parse(readFileSync(`src/lib/design/tokens/${name}.json`, 'utf8')) as Tokens;

function value(tokens: Tokens, path: string): string {
	const token = path.split('.').reduce<unknown>((at, key) => (at as Tokens)[key], tokens);
	return (token as { $value: string }).$value;
}

// Text needs 4.5:1; large numbers on the brand card and non-text edges and focus rings need 3:1 (WCAG 2.1).
const PAIRS: [fg: string, bg: string, minimum: number][] = [
	['fg', 'bg', 4.5],
	['fg', 'surface', 4.5],
	['muted', 'bg', 4.5],
	['muted', 'surface', 4.5],
	['accent', 'surface', 4.5],
	['accent', 'bg', 4.5],
	['accent-fg', 'accent', 4.5],
	['brand-fg', 'brand', 4.5],
	['brand-muted', 'brand', 4.5],
	['highlight', 'brand', 3],
	['muted', 'surface-soft', 4.5],
	['muted', 'accent-soft', 4.5],
	['focus', 'bg', 3],
	['focus', 'surface', 3],
	['focus', 'brand', 3],
	['fg', 'field', 4.5],
	// Placeholders (app.css ::placeholder).
	['muted', 'field', 4.5],
	['field-border', 'field', 3],
	['field-border', 'surface', 3],
	['field-border', 'bg', 3],
	// Secondary buttons and fields on soft panels; danger buttons are outlined in bad.fg.
	['field-border', 'surface-soft', 3],
	['bad.fg', 'surface', 4.5],
	['boogie.fg', 'boogie.bg', 4.5],
	['camp.fg', 'camp.bg', 4.5],
	['course.fg', 'course.bg', 4.5],
	['event.fg', 'event.bg', 4.5],
	['boogie.fg', 'surface', 4.5],
	['camp.fg', 'surface', 4.5],
	['course.fg', 'surface', 4.5],
	['event.fg', 'surface', 4.5],
	['warn.fg', 'warn.bg', 4.5],
	['ok.fg', 'ok.bg', 4.5],
	['bad.fg', 'bad.bg', 4.5],
	// Design H tab bar: labels on the bar, the active pill as an indicator, focus on both.
	['fg', 'nav-bg', 4.5],
	['muted', 'nav-bg', 4.5],
	['nav-pill-fg', 'nav-pill', 4.5],
	['nav-pill', 'nav-bg', 3],
	['focus', 'nav-bg', 3],
	['focus', 'nav-pill', 3],
	// The current Explore view (ExploreSwitch) is the same pill on its soft track.
	['nav-pill', 'surface-soft', 3]
];

describe('token contrast', () => {
	for (const theme of ['light', 'dark']) {
		const tokens = load(theme);
		it.each(PAIRS)(`${theme}: %s on %s ≥ %d`, (fg, bg, minimum) => {
			const ratio = new Color(value(tokens, fg)).contrast(new Color(value(tokens, bg)), 'WCAG21');
			expect(ratio).toBeGreaterThanOrEqual(minimum);
		});
	}
});

// Cards lift by a shadow (light) or an inset highlight (dark) instead of an outline.
describe('elevation', () => {
	for (const theme of ['light', 'dark']) {
		it(`${theme}: --shadow-card is generated`, () => {
			expect(readFileSync(`src/lib/design/tokens-${theme}.css`, 'utf8')).toMatch(/--shadow-card: [^;]+;/);
		});
	}
});

// The phone tab bar is see-through where backdrop-filter works (AppNav.svelte): its labels must
// still pass over the worst case behind it, white (map tiles, photos) or black.
describe('tab bar over content', () => {
	const share = Number(
		/color-mix\(in srgb, var\(--nav-bg\) (\d+)%, transparent\)/.exec(
			readFileSync('src/lib/ui/AppNav.svelte', 'utf8')
		)![1]
	);
	for (const theme of ['light', 'dark']) {
		const tokens = load(theme);
		for (const behind of ['#ffffff', '#000000']) {
			for (const text of ['fg', 'muted']) {
				it(`${theme}: ${text} on nav-bg at ${share}% over ${behind} ≥ 4.5`, () => {
					const bar = new Color(behind).mix(value(tokens, 'nav-bg'), share / 100, { space: 'srgb', outputSpace: 'srgb' });
					const ratio = new Color(value(tokens, text)).contrast(bar, 'WCAG21');
					expect(ratio).toBeGreaterThanOrEqual(4.5);
				});
			}
		}
	}
});

// The Skeleton theme (graphite) is generated from the same tokens: its fills must be readable.
// Check the committed file, so the test sees what the browser gets: light values first, then
// the dark ones inside the prefers-color-scheme block, then the two forced-theme blocks. The dark
// ones are for the screen only, so a printed page keeps the light palette.
describe('skeleton theme', () => {
	const css = readFileSync('src/lib/design/skeleton-theme.css', 'utf8');
	const section = (start: string, end: string) => {
		const from = css.indexOf(start);
		expect(from, start).toBeGreaterThanOrEqual(0);
		const to = end ? css.indexOf(end, from + start.length) : css.length;
		return css.slice(from, to < 0 ? css.length : to);
	};
	const blocks: Record<string, string> = {
		light: section(':root,', '@media'),
		dark: section('@media screen and (prefers-color-scheme: dark)', ':root[data-theme="light"]'),
		'forced light': section(':root[data-theme="light"]', ':root[data-theme="dark"]'),
		'forced dark': section(':root[data-theme="dark"]', '')
	};
	const variable = (block: string, name: string): string => {
		const found = new RegExp(`--${name}:\\s*([^;]+);`).exec(block);
		expect(found, name).not.toBeNull();
		return found![1].trim();
	};

	it('keeps the dark values off paper: both dark blocks are screen-only', () => {
		expect(css).not.toContain('@media (prefers-color-scheme: dark)');
		expect(css).toMatch(/@media screen \{\s*:root\[data-theme="dark"\]/);
	});

	it('is the one theme, named graphite, and leaves ThemeToggle\'s data-theme values alone', () => {
		expect(blocks.light).toContain("[data-theme='graphite']");
		expect(css).not.toMatch(/data-theme=["']?graphite["']?\]\s*\{[^}]*color-scheme/);
	});

	// Skeleton's `primary`, `success`, `error` and `warning` fills (preset-filled-*-500) paint the
	// shade-500 variable and write the contrast-500 variable on it: text needs 4.5:1.
	for (const [name, block] of Object.entries(blocks)) {
		for (const family of ['primary', 'success', 'error', 'warning']) {
			it(`${name}: ${family} text on its fill ≥ 4.5`, () => {
				const fill = new Color(variable(block, `color-${family}-500`));
				const text = new Color(variable(block, `color-${family}-contrast-500`));
				expect(text.contrast(fill, 'WCAG21')).toBeGreaterThanOrEqual(4.5);
			});
		}
	}

	// The mapping rule: primary <- accent, success <- ok, error <- bad, warning <- warn,
	// surface 50/950 <- bg, base radius <- radius.
	for (const theme of ['light', 'dark']) {
		const tokens = load(theme);
		const block = blocks[theme];
		it(`${theme}: fills and the page surface come from the tokens`, () => {
			const hex = (token: string) => new Color(value(tokens, token)).toString({ format: 'hex' });
			expect(variable(block, 'color-primary-500')).toBe(hex('accent'));
			expect(variable(block, 'color-primary-contrast-500')).toBe(hex('accent-fg'));
			expect(variable(block, 'color-success-500')).toBe(hex('ok.fg'));
			expect(variable(block, 'color-error-500')).toBe(hex('bad.fg'));
			expect(variable(block, 'color-warning-500')).toBe(hex('warn.fg'));
			expect(variable(block, theme === 'light' ? 'color-surface-50' : 'color-surface-950')).toBe(hex('bg'));
			expect(variable(block, theme === 'light' ? 'color-surface-950' : 'color-surface-50')).toBe(hex('fg'));
		});
	}

	it('the base radius is the radius token', () => {
		const radius = (load('shared').radius as { $value: { value: number; unit: string } }).$value;
		expect(variable(blocks.light, 'radius-base')).toBe(`${radius.value}${radius.unit}`);
	});
});

// A secondary (preset-tonal) button's fill is too faint to mark it, so it draws a 1px edge in a
// token (app.css); that edge needs 3:1 against the page, in both themes (WCAG 1.4.11).
describe('tonal button edge', () => {
	const css = readFileSync('src/app.css', 'utf8');
	const rule = /\.btn\.preset-tonal\s*\{[^}]*border-color:\s*var\(--([a-z-]+)\)/.exec(css);
	it('app.css gives .btn.preset-tonal an edge in a token', () => {
		expect(rule, '.btn.preset-tonal border-color').not.toBeNull();
	});
	for (const theme of ['light', 'dark']) {
		it(`${theme}: the tonal edge against bg ≥ 3`, () => {
			const tokens = load(theme);
			const edge = new Color(value(tokens, rule?.[1] ?? 'missing'));
			expect(edge.contrast(new Color(value(tokens, 'bg')), 'WCAG21')).toBeGreaterThanOrEqual(3);
		});
	}
});
