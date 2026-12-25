<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		linksLabel,
		children
	}: { title: string; linksLabel: string; children: Snippet } = $props();
</script>

<!-- The page heading with a few links beside it. With very large text the links move under the
     heading, which never breaks inside its word. Each link is a 44px target. -->
<div class="flex flex-wrap items-baseline justify-between gap-x-4">
	<h1>{title}</h1>
	<nav
		class="flex flex-wrap gap-x-5 [&_a]:inline-flex [&_a]:min-h-[44px] [&_a]:items-center [&_a]:font-semibold"
		aria-label={linksLabel}
	>
		{@render children()}
	</nav>
</div>
