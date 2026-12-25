<script lang="ts">
	import FormError from '#lib/ui/FormError.svelte';
	import ResolveSubmission from './ResolveSubmission.svelte';
	import { formatDay } from '#lib/features/explore/listings.ts';
	import { reviewMessage } from '#lib/review-messages.ts';
	import type { PageProps } from './$types';
	import Meta from '#lib/ui/Meta.svelte';
	import PageTitle from '#lib/ui/PageTitle.svelte';

	let { data, form }: PageProps = $props();

	const KIND_LABEL: Record<string, string> = {
		suggest_venue: 'Dropzone suggestion',
		suggest_listing: 'Listing suggestion',
		correction: 'Correction',
		report: 'Report',
		feedback: 'Beta feedback'
	};
	const PUBLIC_PATH: Record<string, string> = {
		venue: '/dz',
		provider: '/organizers',
		opportunity: '/events'
	};
	const REVIEW_PATH: Record<string, string> = {
		venue: '/review/dropzones',
		provider: '/review/organizers',
		opportunity: '/review/listings'
	};
</script>

<svelte:head>
	<title>Submissions · Reviewer tools · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p><a href="/review">Reviewer tools</a></p>
<h1>Submissions</h1>
<p class="lede">
	Suggestions, corrections and reports from signed-in members. Who sent them is not shown. Check the
	source, edit the record with these tools, then resolve; the note is shown to the sender.
</p>

<nav class="my-4 flex flex-wrap gap-x-4" aria-label="Status">
	{#each ['open', 'accepted', 'declined'] as status (status)}
		<a class="aria-[current=page]:font-bold" href="?status={status}" aria-current={status === data.status ? 'page' : undefined}>{status}</a>
	{/each}
</nav>

{#if form && 'done' in form}<p role="status">Resolved as {form.done}.</p>{/if}

{#if !data.page.ok}
	<FormError id="form-error-1" message={reviewMessage(data.page.reason)} />
{:else if data.page.items.length === 0}
	<p>No {data.status} submissions.</p>
{:else}
	<ul class="results rows" aria-label="Submissions">
		{#each data.page.items as item (item.id)}
			<li>
				<PageTitle>{KIND_LABEL[item.kind]}</PageTitle>
				<Meta>Received {formatDay(item.created_at.slice(0, 10))}</Meta>
				{#if item.target_kind && item.target_id}
					<Meta>
						About: <a href="{PUBLIC_PATH[item.target_kind]}/{item.target_id}">public page</a> ·
						<a href="{REVIEW_PATH[item.target_kind]}/{item.target_id}">edit</a>
					</Meta>
				{/if}
				<span class="whitespace-pre-line [overflow-wrap:anywhere]">{item.message}</span>
				{#if item.source_url}
					<Meta
						>Source: <a href={item.source_url} rel="external noopener noreferrer nofollow"
							>{item.source_url}</a
						></Meta
					>
				{/if}
				{#if item.status === 'open'}
					<ResolveSubmission id={item.id} version={item.version} />
				{:else}
					<Meta>{item.status}{item.resolution_note ? `: ${item.resolution_note}` : ''}</Meta>
				{/if}
			</li>
		{/each}
	</ul>
	{#if data.page.nextCursor}
		<p><a href="?status={data.status}&cursor={encodeURIComponent(data.page.nextCursor)}">More</a></p>
	{/if}
{/if}
