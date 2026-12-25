<script lang="ts">
	import DropzoneLocation from '#lib/features/explore/DropzoneLocation.svelte';
	import JumpCard from '#lib/features/logbook/JumpCard.svelte';
	import ListingDetails from '#lib/features/explore/ListingDetails.svelte';
	import ListingItem from '#lib/features/explore/ListingItem.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import PrivacyLabel from '#lib/ui/PrivacyLabel.svelte';
	import { formatDay, listingMessage } from '#lib/features/explore/listings.ts';
	import { countryName } from '#lib/countries.ts';
	import FormError from '#lib/ui/FormError.svelte';
	import type { PageProps } from './$types';
	import Actions from '#lib/ui/Actions.svelte';

	let { data }: PageProps = $props();
	const venue = $derived(data.venue);

	const KIND_LABEL = { former: 'Former name', alternate: 'Also known as', merged: 'Merged duplicate' };

	// One website action: with exactly one operator link it is "Visit website" and the name
	// above stays plain text; with several, each name links to its own site instead.
	const websites = $derived(venue.operators.filter((o) => o.url));
	const website = $derived(
		venue.status !== 'closed' && websites.length === 1 ? websites[0].url : null
	);
	const place = $derived([venue.locality, countryName(venue.country)].filter(Boolean).join(', '));
	// A guest with nothing public to see gets no section at all; an empty list is still said
	// to signed-in readers (and on an older page someone asked for), since it answers them.
	const showPosts = $derived(
		Boolean(data.viewer) || data.olderPosts || data.posts === null || data.posts.items.length > 0
	);
	const correctionHref = $derived(
		`/submit?kind=correction&target_kind=venue&target_id=${venue.id}&title=${encodeURIComponent(venue.name)}`
	);
</script>

<svelte:head>
	<title>{venue.name} · Dropzones · Load Organiser</title>
	<meta name="description" content="{venue.name}: skydiving dropzone in {place}." />
</svelte:head>

<p><a href="/dz">All dropzones</a></p>
<h1>{venue.name}</h1>
<DropzoneLocation {place} latitude={venue.latitude} longitude={venue.longitude} />

{#if venue.status === 'closed'}
	<Notice title="Closed" tone="warn">
		<p>This dropzone is listed as closed. Jumps logged here stay in logbooks.</p>
	</Notice>
{/if}

{#if data.mine}
	<!-- The signed-in reader's own logbook; never computed for guests. -->
	<section class="panel mb-4 mt-3 px-4 py-[0.9rem]" aria-label="Your jumps here">
		<PrivacyLabel text="Only you can see this" />
		<p class="mb-3 mt-2">
			{#if data.mine.count > 0}
				You logged <a href="/jumps?at=venue:{venue.id}"
					>{data.mine.count.toLocaleString('en-GB')} {data.mine.count === 1 ? 'jump' : 'jumps'}</a
				>
				here{#if data.mine.lastOn}, last on {formatDay(data.mine.lastOn)}{/if}.
			{:else}
				You have not logged a jump here yet.
			{/if}
		</p>
		<a class="btn preset-filled-primary-500" href="/jumps/new?venue={venue.id}">Log a jump here</a>
	</section>
{/if}

<dl class="my-4 grid-cols-[max-content_1fr] gap-x-4 gap-y-[0.35rem] [&_dd]:m-0">
	{#if venue.operators.length}
		<dt>Run by</dt>
		<dd>
			{#each venue.operators as operator, i (operator.name)}{#if i}{', '}{/if}{#if operator.url && !website}<a
						href={operator.url}
						rel="external noopener noreferrer nofollow">{operator.name}</a
					>{:else}{operator.name}{/if}{/each}
		</dd>
	{/if}
	{#if venue.season}
		<dt>Season</dt>
		<dd>{venue.season}</dd>
	{/if}
	{#if venue.aircraft}
		<dt>Aircraft</dt>
		<dd>{venue.aircraft}</dd>
	{/if}
	{#each venue.aliases as alias (alias.kind + alias.name)}
		<dt>{KIND_LABEL[alias.kind]}</dt>
		<dd>{alias.name}</dd>
	{/each}
</dl>

{#if venue.status !== 'closed'}
	<section class="panel my-5 px-4 py-[0.9rem]" aria-labelledby="visit-heading">
		<h2 id="visit-heading" class="mb-1 mt-0 text-[1.1rem]">Planning a visit?</h2>
		<p class="mb-2 mt-0">Check opening dates and availability before travelling.</p>
		<Actions gap="loose" class="mb-2 mt-0">
			{#if website}
				<a class="btn preset-filled-primary-500" href={website} rel="external noopener noreferrer nofollow">Visit website</a>
			{/if}
			{#if data.viewer}
				<a class="btn preset-tonal" href="/plans?venue={venue.id}">Plan a visit</a>
			{/if}
			<a href={correctionHref}>Suggest a correction</a>
		</Actions>
	</section>
{/if}

<h2>Upcoming events here</h2>
{#if !data.listings.ok}
	<FormError id="listings-error" message={listingMessage(data.listings.reason)} />
{:else if data.listings.items.length === 0}
	<p>No upcoming events listed here.</p>
{:else}
	<ul class="results cards" aria-label="Upcoming events here">
		{#each data.listings.items as item (item.id)}
			<li><ListingItem {item} /></li>
		{/each}
	</ul>
	{#if data.listings.more}<p class="hint">Showing the first 20.</p>{/if}
{/if}
{#if showPosts}
	<h2 id="shared-jumps">Shared jumps here</h2>
	{#if data.posts === null}
		<!-- A failure, not an empty list: nothing is claimed about what exists. -->
		<p class="hint">Shared jumps could not be loaded. Try again later.</p>
	{:else if data.posts.items.length === 0}
		<!-- Empty for this reader: audiences and blocks may hide jumps others can see. -->
		<p>{data.olderPosts ? 'No older shared jumps here.' : 'No shared jumps here that you can see.'}</p>
	{:else}
		<p class="hint">
			{data.viewer
				? 'Jumps shared with you or in public that name this dropzone, newest first.'
				: 'Public jumps that name this dropzone, newest first. Sign in to see jumps shared with you.'}
		</p>
		<ul class="results" aria-label="Shared jumps here">
			{#each data.posts.items as post (post.id)}
				<li><JumpCard {post} /></li>
			{/each}
		</ul>
	{/if}
	{#if data.posts?.next_before}
		<p><a href="/dz/{venue.id}?before={data.posts.next_before}#shared-jumps">Older shared jumps</a></p>
	{/if}
{/if}

<ListingDetails
	sourceUrl={venue.source_url}
	checkedOn={venue.checked_on}
	note="Listed from public information. The dropzone does not run this page."
/>
{#if venue.status === 'closed'}
	<p class="correction"><a href={correctionHref}>Suggest a correction</a></p>
{/if}
