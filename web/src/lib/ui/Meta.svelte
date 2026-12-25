<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		small = false,
		class: extra = '',
		children
	}: { small?: boolean; class?: string; children: Snippet } = $props();
</script>

<!-- A secondary line under a title: muted, so it never competes with the name above it. -->
<span class="meta text-muted {small ? 'text-[0.9rem]' : ''} {extra}">{@render children()}</span>
