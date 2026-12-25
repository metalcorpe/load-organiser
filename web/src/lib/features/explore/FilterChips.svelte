<script lang="ts">
	import { filterChips } from '#lib/features/explore/filter-chips.ts';
	import type { BoardFilters } from '#lib/features/explore/listing-filters.ts';

	/** Each active filter as a pill that removes just that filter, and one link that clears all. */
	let { filters }: { filters: BoardFilters } = $props();
	const chips = $derived(filterChips(filters));
</script>

{#if chips.length}
<ul class="chip-list" aria-label="Active filters">
	{#each chips as chip (chip.key)}
		<li>
			<!-- Compact pill with a 44px tap target: the target reaches 4px above and below. -->
			<a
				class="chip-pill"
				href={chip.href}
				aria-label="Remove {chip.label}"
				>{chip.label}<span aria-hidden="true">×</span></a
			>
		</li>
	{/each}
	<li><a href="/">Clear filters</a></li>
</ul>
{/if}
