<script lang="ts">
	import DropzoneMap from '#lib/features/explore/DropzoneMap.svelte';
	import ExploreSwitch from '#lib/features/explore/ExploreSwitch.svelte';
	import { COUNTRY_OPTIONS, countryName } from '#lib/countries.ts';
	import { directoryMessage } from '#lib/features/explore/directory-messages.ts';
	import { dzHref } from '#lib/features/explore/dz-map.ts';
	import FormError from '#lib/ui/FormError.svelte';
	import type { PageProps } from './$types';
	import Meta from '#lib/ui/Meta.svelte';
	import PageTitle from '#lib/ui/PageTitle.svelte';

	let { data }: PageProps = $props();
	const filtered = $derived(Boolean(data.q || data.country));
	const listHref = $derived(dzHref({ q: data.q, country: data.country }));
	const mapHref = $derived(dzHref({ q: data.q, country: data.country, view: 'map' }));
	const href = (cursor?: string) => dzHref({ q: data.q, country: data.country, cursor });

	// List or Map: two plain links styled as a small segmented control. With very large text Map
	// wraps under List instead of running off the screen.
	const VIEWS =
		'mb-4 inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-transparent bg-surface-soft p-1';
	const VIEW_LINK =
		'inline-flex min-h-[44px] min-w-[5.5rem] items-center justify-center rounded-[9px] px-4 font-semibold text-muted no-underline hover:text-fg [&:not([aria-current=page]):hover]:underline focus-visible:outline-offset-1 aria-[current=page]:bg-surface aria-[current=page]:text-fg aria-[current=page]:shadow-[0_0_0_1px_var(--field-border)]';
	// One grouped list: a single outline and quiet rules between rows instead of a card per
	// dropzone. The name link still covers its row; hover tints the row, focus rings it inside
	// its own edges. A chevron marks each row as one to open (on touch there is no hover).
	const ROW =
		'group pr-10 rounded-none bg-transparent shadow-none not-first:border-t-line first:rounded-t-card last:rounded-b-card only:rounded-card hover:bg-surface-soft has-[>a.title:focus-visible]:outline-offset-[-3px] md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5rem] md:items-baseline md:gap-4';
	const CHEVRON =
		'absolute right-[1.1rem] top-1/2 size-2 -translate-y-1/2 -rotate-45 border-b-2 border-r-2 border-muted group-hover:border-accent';
</script>

<svelte:head>
	<title>Dropzones · Load Organiser</title>
	<meta
		name="description"
		content="Find skydiving dropzones in Europe by name or country: who runs them, their season and upcoming events."
	/>
</svelte:head>

<ExploreSwitch />
<h1 class="mb-1 mt-0">Dropzones</h1>
<p class="lede mb-3">Search by name or country, or browse the map.</p>

<form method="GET" class="form search mb-4 mt-0 md:max-w-3xl md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] md:items-end" role="search" data-sveltekit-keepfocus>
	<div class="field">
		<label for="q">Name, alias or former name</label>
		<input id="q" name="q" type="search" maxlength="80" defaultValue={data.q} autocomplete="off" />
	</div>
	<div class="field">
		<label for="country">Country</label>
		<select id="country" name="country">
			<option value="" selected={!data.country}>Any country</option>
			{#each COUNTRY_OPTIONS as option (option.code)}
				<option value={option.code} selected={option.code === data.country}>{option.name}</option>
			{/each}
		</select>
	</div>
	{#if data.view === 'map'}<input type="hidden" name="view" value="map" />{/if}
	<div class="form-actions">
		<button class="btn preset-filled-primary-500" type="submit">Search</button>
	</div>
</form>

<!-- Two addresses, not a client-side toggle: each view can be shared and works without JS. -->
<nav class={VIEWS} aria-label="Show dropzones as">
	<a class={VIEW_LINK} href={listHref} aria-current={data.view === 'list' ? 'page' : undefined}
		>List</a
	>
	<a class={VIEW_LINK} href={mapHref} aria-current={data.view === 'map' ? 'page' : undefined}
		>Map</a
	>
</nav>

{#if data.view === 'map'}
	<DropzoneMap q={data.q} country={data.country} {listHref} />
{:else if data.result && !data.result.ok}
	<FormError id="directory-error" message={directoryMessage(data.result.reason)} />
{:else if data.result && data.result.items.length === 0}
	<!-- No match is a quiet result under the search; an empty directory is the empty state. -->
	<section class={filtered ? 'empty-state quiet' : 'empty-state'} aria-labelledby="empty-heading">
		<h2 id="empty-heading">{filtered ? 'No listed dropzones match' : 'No dropzones are listed yet'}</h2>
		<p>
			{#if filtered}
				Try another spelling, a former name or another country.
			{:else}
				Dropzones appear here once they have been checked.
			{/if}
			Signed-in jumpers can keep a <a href="/places">private place</a> for any dropzone that is missing,
			or <a href="/submit?kind=suggest_venue">suggest it</a>.
		</p>
		{#if filtered}<p class="actions"><a class="btn preset-tonal" href="/dz">Clear search</a></p>{/if}
	</section>
{:else if data.result}
	<ul
		class="results rows grouped mb-4 mt-2 gap-0 rounded-card border border-transparent bg-surface shadow-[var(--shadow-card)]"
		aria-label="Dropzones"
	>
		{#each data.result.items as venue (venue.id)}
			<li class={ROW}>
				<PageTitle href="/dz/{venue.id}" class="group-hover:underline">{venue.name}</PageTitle>
				<Meta>
					{venue.locality ? `${venue.locality}, ` : ''}{countryName(venue.country)}
				</Meta>
				{#if venue.status === 'closed'}<span class="tag justify-self-start md:justify-self-end">Closed</span>{/if}
				<span class={CHEVRON} aria-hidden="true"></span>
			</li>
		{/each}
	</ul>
	<nav class="my-4 flex gap-4" aria-label="More results">
		{#if data.paged}
			<a href={href()}>First page</a>
		{/if}
		{#if data.result.nextCursor}
			<a href={href(data.result.nextCursor)} rel="next">More results</a>
		{/if}
	</nav>
{/if}
