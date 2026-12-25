<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		min = '12rem',
		children
	}: { min?: '10rem' | '12rem'; children: Snippet } = $props();
</script>

<!-- Fields side by side while each keeps at least `min`, one under the other on a narrow screen. -->
<div
	class="grid gap-4 {min === '10rem'
		? 'grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))]'
		: 'grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))]'}"
>
	{@render children()}
</div>
