// postcss-prune-var ships no types; vite.config.ts uses it as a PostCSS plugin.
declare module 'postcss-prune-var' {
	import type { PluginCreator } from 'postcss';
	const pruneVar: PluginCreator<{ skip?: string[] }>;
	export default pruneVar;
}
