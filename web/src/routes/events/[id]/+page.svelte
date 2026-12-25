<script lang="ts">
	import ListingDetails from '#lib/features/explore/ListingDetails.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import TypeIcon from '#lib/ui/TypeIcon.svelte';
	import { countryName } from '#lib/countries.ts';
	import {
		AUDIENCE_LABEL,
		CATEGORY_LABEL,
		DISCIPLINE_LABEL,
		formatPrice,
		formatRange,
		hostOf,
		languageName,
		listingMessage,
		priceRows,
		statusLabel
	} from '#lib/features/explore/listings.ts';
	import FormError from '#lib/ui/FormError.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const item = $derived(data.item);
	const status = $derived(statusLabel(item.status, item.ended));
	const price = $derived(formatPrice(item.price_amount, item.price_currency, item.price_basis));
	// Dated tiers replace the single price: each shown with its dates and whether it still applies.
	const tiers = $derived(priceRows(item));
	const isSaved = $derived(
		form && 'saved' in form ? true : form && 'removed' in form ? false : Boolean(data.saved.savedAt)
	);
	const signedIn = $derived(Boolean(data.viewer));
	const audienceLine = $derived(
		[
			item.audience.map((a) => AUDIENCE_LABEL[a]).join(', '),
			item.disciplines.map((d) => DISCIPLINE_LABEL[d].toLowerCase()).join(', ')
		]
			.filter(Boolean)
			.join(' · ')
			.replace(/^./, (c) => c.toUpperCase())
	);
	// What the source does not say, named once instead of a row of "Not stated" each.
	const unstated = $derived(
		[
			!item.disciplines.length && 'disciplines',
			!item.audience.length && 'who can join',
			!item.prerequisites && 'prerequisites',
			!item.languages.length && 'languages',
			!price && !tiers.length && !item.price_note && 'price'
		].filter((v): v is string => Boolean(v))
	);
	// The board search this was opened from stays with the page through sign-in and saving.
	const signInToSave = $derived(data.signInToSave);
	const BACK = 'inline-flex min-h-[44px] items-center text-brand-fg';
	// Registering and saving are two separate blocks, so one is never mistaken for the other.
	const ACTION = 'my-4 grid justify-items-start gap-[0.6rem]';
	const actionHref = (name: string) =>
		data.results ? `?/${name}&results=${encodeURIComponent(data.results)}` : `?/${name}`;
</script>

<svelte:head>
	<title>{item.title} · Events · Load Organiser</title>
	<link rel="canonical" href={data.canonical} />
	<meta
		name="description"
		content="{CATEGORY_LABEL[item.category]} in {countryName(item.country)}, {formatRange(
			item.starts_on,
			item.ends_on
		)}. Registration is handled by the organizer."
	/>
</svelte:head>

<!-- What it is, when and where: said once, here. -->
<section
	class="hero type-{item.category} -mx-4 mb-4 grid grid-cols-[minmax(0,1fr)] gap-[0.4rem] rounded-b-[26px] bg-brand px-5 pb-[1.4rem] pt-3 text-brand-fg md:mx-0"
	aria-labelledby="listing-title"
>
	<!-- "Back to results" only with a search to return to; "All events" always starts afresh. -->
	<p class="m-0 flex flex-wrap gap-x-5">
		{#if data.results}
			<a class={BACK} href={data.results}>Back to results</a>
		{/if}
		<a class={BACK} href="/">All events</a>
	</p>
	<p class="m-0 flex flex-wrap gap-[0.4rem]">
		<span class="type-pill"><TypeIcon category={item.category} />{CATEGORY_LABEL[item.category]}</span>
		{#if status}<span class="badge status">{status}</span>{/if}
	</p>
	<h1 id="listing-title" class="mb-[0.1rem] mt-[0.15rem] text-[2rem] leading-[1.1]">{item.title}</h1>
	<!-- Calendar dates as the organizer gives them, in their own place: never shifted, and
	     the zone that interprets them (`time_zone`) stays in the data, not the heading. -->
	<p class="m-0 font-heading text-[1.15rem] font-semibold">{formatRange(item.starts_on, item.ends_on)}</p>
	<!-- A listed dropzone links to its page; a place the source only names stays text. -->
	<p class="m-0 text-brand-muted [&_a]:text-brand-fg">
		{#if item.venue}<a href="/dz/{item.venue.id}">{item.venue.name}</a
			>{item.venue.closed ? ' (closed)' : ''}{', '}{/if}{#if item.location_note}{item.location_note}{', '}{/if}{countryName(
			item.country
		)}
	</p>
</section>

{#if item.status === 'cancelled'}
	<Notice title="Cancelled" tone="warn">
		<p>If you registered, contact the organizer about your place and payment.</p>
	</Notice>
{:else if item.status === 'postponed'}
	<Notice title="Postponed" tone="warn">
		<p>New dates have not been announced. Check with the organizer before making plans.</p>
	</Notice>
{:else if item.ended}
	<Notice title="Ended" tone="info">
		<p>This event has ended.</p>
	</Notice>
{/if}

{#if item.summary}
	<p class="whitespace-pre-line text-[1.05rem] leading-[1.55]">{item.summary}</p>
{/if}

<!-- What a jumper needs to decide: cost, who it is for, what it asks, who runs it. -->
<dl class="my-4 [&_dd]:grid [&_dd]:justify-items-start [&_dd]:gap-[0.2rem]">
	{#if tiers.length}
		<dt>Price</dt>
		<dd>
			<ul class="m-0 grid list-none gap-[0.4rem] p-0" aria-label="Prices">
				{#each tiers as tier, i (i)}
					<li class="flex flex-wrap gap-x-2 {tier.state === 'past' ? 'text-muted' : ''}">
						<span class="font-semibold">{tier.label}{tier.optional ? ' (optional)' : ''}</span>
						<span class={tier.state === 'past' ? 'line-through' : ''}>{tier.price}</span>
						{#if tier.when || tier.state === 'past'}
							<span class="hint"
								>{[tier.when, tier.state === 'past' && 'no longer offered'].filter(Boolean).join(' · ')}</span
							>
						{/if}
					</li>
				{/each}
			</ul>
			{#if item.price_note}<span class="mt-[0.4rem]">{item.price_note}</span>{/if}
		</dd>
	{:else if price || item.price_note}
		<dt>Price</dt>
		<dd>{price ?? ''}{price && item.price_note ? '. ' : ''}{item.price_note ?? ''}</dd>
	{/if}
	{#if audienceLine}
		<dt>For</dt>
		<dd>{audienceLine}</dd>
	{/if}
	{#if item.prerequisites}
		<dt>Prerequisites</dt>
		<dd>
			<span class="whitespace-pre-line">{item.prerequisites}</span>
			<span class="hint">The organizer decides who can take part.</span>
		</dd>
	{/if}
	{#if item.languages.length}
		<dt>Languages</dt>
		<dd>{item.languages.map(languageName).join(', ')}</dd>
	{/if}
	<dt>Organizer</dt>
	<dd>
		{#if item.provider}
			<a href="/organizers/{item.provider.id}">{item.provider.name}</a>
		{:else}
			<span class="hint">No longer listed</span>
		{/if}
	</dd>
</dl>

{#if unstated.length}
	<p class="hint -mt-1 mb-4">
		Not listed: {unstated.join(', ')}. Ask the organizer.
	</p>
{/if}

<!-- Registering happens with the organizer; saving is private and registers nothing. Two
     separate blocks so one is never mistaken for the other. -->
<section class={ACTION} aria-label="Register with the organizer">
	<a class="btn preset-filled-primary-500" href={item.registration_url} rel="external noopener noreferrer nofollow">
		Register with the organizer
	</a>
	<p class="hint m-0">
		Registration is handled by the organizer on
		<span class="wrap-anywhere">{hostOf(item.registration_url)}</span>. Check places and payment
		with them.
	</p>
</section>

<section class="{ACTION} border-t border-line pt-4" aria-label="Save privately">
	{#if form && 'error' in form}
		<FormError id="save-error" message={listingMessage(form.error)} />
	{/if}
	{#if !signedIn}
		<a class="btn preset-tonal" href={signInToSave} data-sveltekit-reload>Sign in to save this privately</a>
	{:else if isSaved}
		<p role="status" class="font-semibold text-ok">Saved privately — you are not registered.</p>
		<form method="POST" action={actionHref('unsave')} class="m-0">
			<button class="btn preset-tonal" type="submit">Remove from saved</button>
		</form>
	{:else}
		{#if data.saveIntent}
			<p role="status" class="m-0">
				You signed in to save this event. Its current status is shown above; save it if you
				still want to.
			</p>
		{/if}
		<form method="POST" action={actionHref('save')} class="m-0">
			<button class="btn preset-tonal" type="submit">Save privately</button>
		</form>
	{/if}
	{#if signedIn}
		<p class="hint m-0">
			Saved items are visible only to you. <a href="/plans#saved">Your plans and saved events</a> ·
			<a href="/plans?opportunity={item.id}">Plan a visit</a>
		</p>
	{/if}
</section>

{#if item.starts_on && item.ends_on}
	<p class="calendar">
		<a href="/events/{item.id}/calendar.ics" download>Add to your calendar</a>
		<span class="hint">(an .ics file for any calendar app; the dates as listed today)</span>
	</p>
{/if}

<ListingDetails
	sourceUrl={item.source_url}
	checkedOn={item.checked_on}
	note="Summarized from public information. The organizer does not run this page."
/>
<p class="correction">
	<a
		href="/submit?kind=correction&target_kind=opportunity&target_id={item.id}&title={encodeURIComponent(
			item.title
		)}">Suggest a correction</a
	>
</p>
