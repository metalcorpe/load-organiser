<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		gap = 'md',
		class: extra = '',
		children
	}: { gap?: 'sm' | 'md' | 'lg' | 'loose'; class?: string; children: Snippet } = $props();
	const GAP = { sm: 'gap-2', md: 'gap-3', lg: 'gap-4', loose: 'gap-x-4 gap-y-2' };
</script>

<!-- The buttons and links that finish a section, wrapping onto the next line when they do not fit. -->
<p class="actions flex flex-wrap items-center {GAP[gap]} {extra}">{@render children()}</p>
