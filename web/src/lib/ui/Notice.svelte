<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		tone = 'info',
		children
	}: { title: string; tone?: 'info' | 'ok' | 'warn' | 'bad'; children: Snippet } = $props();
	const id = $props.id();
</script>

<section class="notice card p-4 my-4 {tone}" aria-labelledby="{id}-title">
	<h2 id="{id}-title">{title}</h2>
	{@render children()}
</section>

<style>
	/* A Skeleton card (radius, and the transparent edge forced colours draw: app.css) on the soft
	   surface, or in its tone's colours. */
	.notice {
		background: var(--surface-soft);
	}

	h2 {
		font-size: 1.05rem;
		margin: 0 0 0.35rem;
	}

	.notice :global(p) {
		margin: 0.35rem 0;
	}

	.warn {
		background: var(--warn-bg);
		border-color: var(--warn-border);
		color: var(--warn-fg);
	}

	.ok {
		background: var(--ok-bg);
		color: var(--ok-fg);
	}

	.bad {
		background: var(--bad-bg);
		color: var(--bad-fg);
	}
</style>
