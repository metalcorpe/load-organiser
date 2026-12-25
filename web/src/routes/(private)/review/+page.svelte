<script lang="ts">
	import FormError from '#lib/ui/FormError.svelte';
	import { formatDay, formatRange } from '#lib/features/explore/listings.ts';
	import { reviewMessage } from '#lib/review-messages.ts';
	import type { PageProps } from './$types';
	import Actions from '#lib/ui/Actions.svelte';
	import Meta from '#lib/ui/Meta.svelte';
	import PageTitle from '#lib/ui/PageTitle.svelte';

	let { data }: PageProps = $props();
	const checked = (value: string | null) => (value ? `checked ${formatDay(value)}` : 'never checked');
	const QUEUE = 'inline-flex min-h-[44px] items-center font-semibold';
</script>

<svelte:head>
	<title>Reviewer tools · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<h1>Reviewer tools</h1>
<p class="lede">
	Every change is recorded with your account. Due checks follow the operating cadence: listings
	starting within 30 days weekly, postponed listings weekly, dropzones and organizers every 60 days.
</p>

<Actions>
	<a class="btn preset-filled-primary-500" href="/review/listings/new">New listing</a>
	<a class="btn preset-tonal" href="/review/organizers/new">New organizer</a>
	<a class="btn preset-tonal" href="/review/dropzones/new">New dropzone</a>
</Actions>
<nav class="mb-4 mt-3 flex flex-wrap gap-x-5 gap-y-2" aria-label="Review queues">
	<a class={QUEUE} href="/review/submissions">Submissions</a>
	<a class={QUEUE} href="/review/social"
		>Reports{data.openReports === null ? '' : ` (${data.openReports} open)`}</a
	>
</nav>

<form method="GET" class="form search" role="search">
	<div class="field">
		<label for="q">Filter by name or title</label>
		<input id="q" name="q" type="search" maxlength="80" defaultValue={data.q} />
	</div>
	<div class="form-actions"><button class="btn preset-tonal" type="submit">Filter</button></div>
</form>

{#snippet failed(reason: string)}
	<FormError id="form-error-1" message={reviewMessage(reason)} />
{/snippet}

{#if data.matches}
	<h2>Matching “{data.q}”</h2>
	{#each [['listings', data.matches.listings], ['organizers', data.matches.organizers], ['dropzones', data.matches.dropzones]] as const as [kind, group] (kind)}
		{#if !group.ok}
			{@render failed(group.reason)}
		{:else}
			<ul class="results rows" aria-label="Matching {kind}">
				{#each group.items as item (item.id)}
					<li>
						<PageTitle href="/review/{kind}/{item.id}">{'title' in item ? item.title : item.name}</PageTitle>
						<Meta>{kind.slice(0, -1)} · {item.status}</Meta>
					</li>
				{:else}
					<li><Meta>No {kind}.</Meta></li>
				{/each}
			</ul>
		{/if}
	{/each}
{/if}

<h2>Open reports</h2>
{#if data.openReports === null}
	{@render failed('unavailable')}
{:else if data.openReports === 0}
	<p>None waiting.</p>
{:else}
	<p><a href="/review/social">{data.openReports} waiting</a> (profiles and shared jumps, oldest first)</p>
{/if}

<h2>Open submissions</h2>
{#if !data.submissions.ok}
	{@render failed(data.submissions.reason)}
{:else if data.submissions.items.length === 0}
	<p>None waiting.</p>
{:else}
	<p>
		<a href="/review/submissions">{data.submissions.items.length}{data.submissions.more ? '+' : ''} waiting</a>
	</p>
{/if}

<h2>Listings due a check</h2>
{#if !data.dueListings.ok}
	{@render failed(data.dueListings.reason)}
{:else if data.dueListings.items.length === 0}
	<p>Nothing due.</p>
{:else}
	<ul class="results rows" aria-label="Listings due a check">
		{#each data.dueListings.items as item (item.id)}
			<li>
				<PageTitle href="/review/listings/{item.id}">{item.title}</PageTitle>
				<Meta>{item.status} · {formatRange(item.starts_on, item.ends_on)} · {checked(item.checked_on)}</Meta>
			</li>
		{/each}
	</ul>
{/if}

<h2>Listings in draft or review</h2>
{#each [data.inReview, data.drafts] as group, index (index)}
	{#if !group.ok}
		{@render failed(group.reason)}
	{:else if group.items.length > 0}
		<ul class="results rows" aria-label={index === 0 ? 'In review' : 'Drafts'}>
			{#each group.items as item (item.id)}
				<li>
					<PageTitle href="/review/listings/{item.id}">{item.title}</PageTitle>
					<Meta>{item.status} · {formatRange(item.starts_on, item.ends_on)}</Meta>
				</li>
			{/each}
		</ul>
	{/if}
{/each}

<h2>Organizers due a check</h2>
{#if !data.dueOrganizers.ok}
	{@render failed(data.dueOrganizers.reason)}
{:else if data.dueOrganizers.items.length === 0}
	<p>Nothing due.</p>
{:else}
	<ul class="results rows" aria-label="Organizers due a check">
		{#each data.dueOrganizers.items as item (item.id)}
			<li>
				<PageTitle href="/review/organizers/{item.id}">{item.name}</PageTitle>
				<Meta>{checked(item.checked_on)}</Meta>
			</li>
		{/each}
	</ul>
{/if}

<h2>Dropzones due a check</h2>
{#if !data.dueDropzones.ok}
	{@render failed(data.dueDropzones.reason)}
{:else if data.dueDropzones.items.length === 0}
	<p>Nothing due.</p>
{:else}
	<ul class="results rows" aria-label="Dropzones due a check">
		{#each data.dueDropzones.items as item (item.id)}
			<li>
				<PageTitle href="/review/dropzones/{item.id}">{item.name}</PageTitle>
				<Meta>{checked(item.checked_on)}</Meta>
			</li>
		{/each}
	</ul>
{/if}
