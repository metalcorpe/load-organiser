<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		href,
		class: extra = '',
		children
	}: { href?: string; class?: string; children: Snippet } = $props();
</script>

<!-- The name of a row or card: a link when it opens something, plain text otherwise. Keeps the
     `title` class, which the row lists in app.css use to stretch the link over the whole row. -->
{#if href}
	<a class="title font-semibold text-fg no-underline {extra}" {href}>{@render children()}</a>
{:else}
	<span class="title font-semibold {extra}">{@render children()}</span>
{/if}
