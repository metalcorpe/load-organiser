// Style Dictionary config for the Skeleton theme "graphite": src/lib/design/skeleton-theme.css.
// Same token sources as sd.light.json and sd.dark.json; the format below derives Skeleton's
// 50-950 shade ramps from them. Run with `npm run tokens:build`.
//
// Mapping rule (the tokens stay the single source):
//   primary <- accent (text: accent-fg)   success <- ok.fg (text: ok.bg)
//   error   <- bad.fg (text: bad.bg)      warning <- warn.fg (text: warn.bg)
//   surface <- bg, surface, surface-soft, border, muted, fg (see surfaceSlots)
//   radius-base and radius-container <- radius
// Shade 500 of a colour is the token itself; the other shades are mixed towards white (50-400)
// or black (600-950) in OKLCH.
import { readFileSync } from 'node:fs';
import Color from 'colorjs.io';

const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const TOWARDS_WHITE = { 50: 0.92, 100: 0.82, 200: 0.65, 300: 0.45, 400: 0.22 };
const TOWARDS_BLACK = { 600: 0.15, 700: 0.3, 800: 0.45, 900: 0.62, 950: 0.75 };

const load = (name) => JSON.parse(readFileSync(`src/lib/design/tokens/${name}.json`, 'utf8'));
const token = (tokens, path) => path.split('.').reduce((at, key) => at[key], tokens).$value;

const hex = (color) => color.to('srgb').toGamut({ method: 'css' }).toString({ format: 'hex' });
const mix = (from, to, share) => new Color(from).mix(new Color(to), share, { space: 'oklch' });

/** Skeleton picks readable text per shade from the ramp's own ends; the better of the two wins. */
const contrast = (shade, dark, light) =>
	new Color(shade).contrast(new Color(dark), 'WCAG21') >= new Color(shade).contrast(new Color(light), 'WCAG21')
		? 'dark'
		: 'light';

/** Lines for one colour family: shade 50-950 and the text colour on each. */
function family(name, base, text) {
	const shades = {};
	for (const step of STEPS) {
		shades[step] =
			step === 500
				? hex(new Color(base))
				: hex(step < 500 ? mix(base, '#ffffff', TOWARDS_WHITE[step]) : mix(base, '#000000', TOWARDS_BLACK[step]));
	}
	return ramp(name, shades, text);
}

function ramp(name, shades, fixedText = {}) {
	const lines = STEPS.map((step) => `--color-${name}-${step}: ${shades[step]};`);
	lines.push(`--color-${name}-contrast-dark: var(--color-${name}-950);`);
	lines.push(`--color-${name}-contrast-light: var(--color-${name}-50);`);
	for (const step of STEPS) {
		lines.push(
			fixedText[step]
				? `--color-${name}-contrast-${step}: ${hex(new Color(fixedText[step]))};`
				: `--color-${name}-contrast-${step}: var(--color-${name}-contrast-${contrast(shades[step], shades[950], shades[50])});`
		);
	}
	return lines;
}

/**
 * Skeleton reads a surface ramp as light-dark pairs (surface-100-900: card in light, card in
 * dark), so both themes keep one direction: 50 is the lightest slot and 950 the darkest. The
 * light theme puts the page at 50 and the text at 950; the dark theme the reverse. Slots between
 * the pinned tokens are mixed.
 */
function surface(tokens, dark) {
	const pin = (name) => hex(new Color(token(tokens, name)));
	const between = (a, b, share) => hex(mix(a, b, share));
	const shades = {};
	if (!dark) {
		Object.assign(shades, { 50: pin('bg'), 100: pin('surface'), 200: pin('surface-soft'), 300: pin('border'), 700: pin('muted'), 950: pin('fg') });
		shades[400] = between(shades[300], shades[700], 0.25);
		shades[500] = between(shades[300], shades[700], 0.5);
		shades[600] = between(shades[300], shades[700], 0.75);
		shades[800] = between(shades[700], shades[950], 1 / 3);
		shades[900] = between(shades[700], shades[950], 2 / 3);
	} else {
		Object.assign(shades, { 950: pin('bg'), 900: pin('surface'), 800: pin('surface-soft'), 700: pin('border'), 300: pin('muted'), 50: pin('fg') });
		shades[600] = between(shades[700], shades[300], 0.25);
		shades[500] = between(shades[700], shades[300], 0.5);
		shades[400] = between(shades[700], shades[300], 0.75);
		shades[200] = between(shades[300], shades[50], 1 / 3);
		shades[100] = between(shades[300], shades[50], 2 / 3);
	}
	return ramp('surface', shades);
}

/** The colour variables of one theme. */
function colors(tokens, dark) {
	const text = (name) => ({ 500: token(tokens, name) });
	return [
		...family('primary', token(tokens, 'accent'), text('accent-fg')),
		...family('success', token(tokens, 'ok.fg'), text('ok.bg')),
		...family('warning', token(tokens, 'warn.fg'), text('warn.bg')),
		...family('error', token(tokens, 'bad.fg'), text('bad.bg')),
		...surface(tokens, dark)
	];
}

const indent = (lines, tabs) => lines.map((line) => `${'\t'.repeat(tabs)}${line}`).join('\n');

function theme({ dictionary }) {
	const light = load('light');
	const dark = load('dark');
	const radius = dictionary.allTokens.find((t) => t.name === 'radius').$value;
	const lightColors = colors(light, false);
	const darkColors = colors(dark, true);
	// Light values on :root (and on [data-theme='graphite'], Skeleton's own selector, for a
	// subtree that wants the theme by attribute). Dark values under the selectors tokens-dark.css
	// and tokens-dark-forced.css use: the system setting, then the data-theme override that the
	// header's theme button (theme.ts) sets to "light" or "dark". The theme is never selected by
	// data-theme="graphite" on <html>: that attribute belongs to the theme button.
	// The dark values are for the screen only: a printed page is black on white (app.css, @media
	// print), and the buttons and cards on it take the light palette whatever the theme.
	const shared = [
		`--radius-base: ${radius};`,
		`--radius-container: ${radius};`,
		'--typo-base--font-family: var(--font-body);',
		'--typo-base--color-light: var(--color-surface-950);',
		'--typo-base--color-dark: var(--color-surface-50);',
		'--typo-heading--font-family: var(--font-display);',
		'--typo-anchor--color-light: var(--color-primary-500);',
		'--typo-anchor--color-dark: var(--color-primary-500);',
		'--color-brand-light: var(--color-primary-500);',
		'--color-brand-contrast-light: var(--color-primary-contrast-500);',
		'--color-brand-dark: var(--color-primary-500);',
		'--color-brand-contrast-dark: var(--color-primary-contrast-500);',
		'--color-root-bg-light: var(--color-surface-50);',
		'--color-root-bg-dark: var(--color-surface-950);'
	];
	return [
		'/* Generated by Style Dictionary (sd.skeleton.mjs) from src/lib/design/tokens/*.json: npm run tokens:build. */',
		`:root,\n[data-theme='graphite'] {\n${indent([...shared, ...lightColors], 1)}\n}`,
		`@media screen and (prefers-color-scheme: dark) {\n\t:root {\n${indent(darkColors, 2)}\n\t}\n}`,
		`:root[data-theme="light"] {\n${indent(lightColors, 1)}\n}`,
		`@media screen {\n\t:root[data-theme="dark"] {\n${indent(darkColors, 2)}\n\t}\n}`,
		''
	].join('\n\n');
}

export default {
	source: ['src/lib/design/tokens/shared.json'],
	usesDtcg: true,
	hooks: { formats: { 'skeleton/theme': theme } },
	platforms: {
		css: {
			transformGroup: 'css',
			buildPath: 'src/lib/design/',
			files: [{ destination: 'skeleton-theme.css', format: 'skeleton/theme' }]
		}
	}
};
