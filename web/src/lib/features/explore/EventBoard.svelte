<script lang="ts">
	import FeaturedListing from '#lib/features/explore/FeaturedListing.svelte';
	import ListingItem from '#lib/features/explore/ListingItem.svelte';
	import { boardHref, hasFilters } from '#lib/features/explore/listing-filters.ts';
	import { groupByMonth, pickFeatured } from '#lib/features/explore/listings.ts';
	import type { PageData } from '../../../routes/$types';

	/**
	 * The events of this page: the highlighted one, the rest under their month, and the pager.
	 * `data.result` is the loaded list (the page shows nothing here when it failed or is empty).
	 */
	let { data, result }: { data: PageData; result: Extract<PageData['result'], { ok: true }> } =
		$props();
	// This search (filters and page), carried into each event for "Back to results".
	const here = $derived(boardHref(data.filters, data.cursor || undefined));
	// On the plain first page, the next multi-day boogie or camp gets the brand card. It is taken
	// out of the dated list below rather than shown twice; the list's heading says so.
	// "Next" by UTC date: good enough for a label.
	const featured = $derived(
		!hasFilters(data.filters) && !data.paged && result.items.length > 1
			? pickFeatured(result.items, new Date().toISOString().slice(0, 10))
			: null
	);
	// Under month headings by start month, so the date order reads at a glance. A month that runs
	// on to the next page starts that page with its heading again.
	const months = $derived(groupByMonth(result.items.filter((i) => i.id !== featured?.id)));
</script>

{#if featured}
	<FeaturedListing item={featured} />
{/if}
<section class="by-month" aria-label="Events">
	<!-- Shown under the highlight; otherwise the page heading says it, so only screen readers get it. -->
	<h2 class:visually-hidden={!featured}>
		{featured ? 'Other events, by date' : 'Events by date'}
	</h2>
	<!-- Month headings: smaller than the list heading, a clear break between months. -->
	{#each months as month (month.key)}
		<h3 id="month-{month.key}">{month.label}</h3>
		<!-- Large screens: two columns. Cards fill row by row, so the reading order (left,
		     right, next row) is still the date order and the page order. -->
		<ul class="results cards" aria-labelledby="month-{month.key}">
			{#each month.items as item (item.id)}
				<li><ListingItem {item} results={here} /></li>
			{/each}
		</ul>
	{/each}
</section>
<nav class="board-pager" aria-label="More events">
	{#if data.paged}<a href={boardHref(data.filters)}>First page</a>{/if}
	{#if result.nextCursor}
		<a href={boardHref(data.filters, result.nextCursor)} rel="next">More events</a>
	{/if}
</nav>
