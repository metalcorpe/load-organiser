<script lang="ts">
	import BoardSearch from '#lib/features/explore/BoardSearch.svelte';
	import EventBoard from '#lib/features/explore/EventBoard.svelte';
	import FilterChips from '#lib/features/explore/FilterChips.svelte';
	import ExploreSwitch from '#lib/features/explore/ExploreSwitch.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import { coverageText } from '#lib/countries.ts';
	import { boardHref, hasFilters } from '#lib/features/explore/listing-filters.ts';
	import { listingMessage } from '#lib/features/explore/listings.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	// Where the events are, from the countries with upcoming events (not a fixed region).
	const where = $derived(coverageText(data.countries));
	const filtered = $derived(hasFilters(data.filters));
</script>

<svelte:head>
	<title>Events · Load Organiser</title>
	<meta
		name="description"
		content="Dated skydiving events, boogies, camps and courses{where}, linked to their organizers' own pages."
	/>
</svelte:head>

<ExploreSwitch />
<!-- The heading and introduction sit close together so the first events show early on a phone. -->
<h1 class="board-title">Events</h1>
<!-- One short introduction. For guests it ends with what an account adds; Join and Sign in
     are in the header. -->
<p class="lede board-intro">
	Boogies, camps, courses and other events{where}. You register with the organizer{#if !data.viewer}<span
			class="text-[0.95em]"
			>; an account lets you save events and keep a private logbook</span
		>{/if}.
</p>

<BoardSearch {data} />

<FilterChips filters={data.filters} />

{#if !data.result.ok && data.result.kind === 'invalid'}
	<!-- Not an alert: the field itself carries the error and has focus. A pointer for anyone
	     who scrolls here, also without JavaScript. -->
	<p class="board-note">
		No events shown until the dates are corrected. <a href="#to">Correct the “To” date</a>
	</p>
{:else if !data.result.ok && data.result.kind === 'stale'}
	<!-- A page link that no longer works: start this search again from its first page. -->
	<p class="board-note">
		This page link is out of date. <a href={boardHref(data.filters)}>Show the first page</a>
	</p>
{:else if !data.result.ok}
	<Notice title="Events could not be loaded" tone="bad">
		<p role="alert">{listingMessage(data.result.reason)}</p>
		<p>Your search is kept.</p>
		<!-- A button on the surface colour: an accent link on the error tint is under 4.5:1. -->
		<p><a class="btn preset-tonal" href={boardHref(data.filters, data.cursor || undefined)} data-sveltekit-reload>Try again</a></p>
	</Notice>
{:else if data.result.items.length === 0 && filtered}
	<!-- A result, not a page: the quiet empty state, with the way out first. -->
	<section class="empty-state quiet" aria-labelledby="empty-heading">
		<h2 id="empty-heading">No events match</h2>
		<p>
			Nothing upcoming matches these filters. Try fewer filters, or suggest an event that is
			missing.
		</p>
		<p class="actions">
			<a class="btn preset-tonal" href="/">Clear filters</a>
			<a class="btn preset-tonal" href="/submit?kind=suggest_listing">Suggest an event</a>
		</p>
	</section>
{:else if data.result.items.length === 0}
	<section class="empty-state" aria-labelledby="empty-heading">
		<h2 id="empty-heading">No events listed yet</h2>
		<p>Events appear here once they have been checked. Know of one? Suggest it.</p>
		<p class="actions">
			<a class="btn preset-tonal" href="/submit?kind=suggest_listing">Suggest an event</a>
		</p>
	</section>
{:else}
	<EventBoard {data} result={data.result} />
{/if}

<p class="text-muted">Looking for a dropzone? <a href="/dz">Browse dropzones</a>.</p>
