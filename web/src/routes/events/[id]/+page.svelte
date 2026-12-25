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
<section class="hero type-{item.category}" aria-labelledby="listing-title">
	<!-- "Back to results" only with a search to return to; "All events" always starts afresh. -->
	<p class="back-links">
		{#if data.results}
			<a class="back" href={data.results}>Back to results</a>
		{/if}
		<a class="back" href="/">All events</a>
	</p>
	<p class="pills">
		<span class="type-pill"><TypeIcon category={item.category} />{CATEGORY_LABEL[item.category]}</span>
		{#if status}<span class="badge status">{status}</span>{/if}
	</p>
	<h1 id="listing-title">{item.title}</h1>
	<!-- Calendar dates as the organizer gives them, in their own place: never shifted, and
	     the zone that interprets them (`time_zone`) stays in the data, not the heading. -->
	<p class="when">{formatRange(item.starts_on, item.ends_on)}</p>
	<!-- A listed dropzone links to its page; a place the source only names stays text. -->
	<p class="where">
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
	<p class="summary">{item.summary}</p>
{/if}

<!-- What a jumper needs to decide: cost, who it is for, what it asks, who runs it. -->
<dl class="facts">
	{#if tiers.length}
		<dt>Price</dt>
		<dd>
			<ul class="tiers" aria-label="Prices">
				{#each tiers as tier, i (i)}
					<li class:past={tier.state === 'past'}>
						<span class="tier-name">{tier.label}{tier.optional ? ' (optional)' : ''}</span>
						<span class="amount">{tier.price}</span>
						{#if tier.when || tier.state === 'past'}
							<span class="hint"
								>{[tier.when, tier.state === 'past' && 'no longer offered'].filter(Boolean).join(' · ')}</span
							>
						{/if}
					</li>
				{/each}
			</ul>
			{#if item.price_note}<span class="price-note">{item.price_note}</span>{/if}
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
			<span class="quote">{item.prerequisites}</span>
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
	<p class="hint unstated">
		Not listed: {unstated.join(', ')}. Ask the organizer.
	</p>
{/if}

<!-- Registering happens with the organizer; saving is private and registers nothing. Two
     separate blocks so one is never mistaken for the other. -->
<section class="action register" aria-label="Register with the organizer">
	<a class="btn preset-filled-primary-500" href={item.registration_url} rel="external noopener noreferrer nofollow">
		Register with the organizer
	</a>
	<p class="hint">
		Registration is handled by the organizer on
		<span class="wrap-anywhere">{hostOf(item.registration_url)}</span>. Check places and payment
		with them.
	</p>
</section>

<section class="action save" aria-label="Save privately">
	{#if form && 'error' in form}
		<FormError id="save-error" message={listingMessage(form.error)} />
	{/if}
	{#if !signedIn}
		<a class="btn preset-tonal" href={signInToSave} data-sveltekit-reload>Sign in to save this privately</a>
	{:else if isSaved}
		<p role="status" class="ok">Saved privately — you are not registered.</p>
		<form method="POST" action={actionHref('unsave')}>
			<button class="btn preset-tonal" type="submit">Remove from saved</button>
		</form>
	{:else}
		{#if data.saveIntent}
			<p role="status">
				You signed in to save this event. Its current status is shown above; save it if you
				still want to.
			</p>
		{/if}
		<form method="POST" action={actionHref('save')}>
			<button class="btn preset-tonal" type="submit">Save privately</button>
		</form>
	{/if}
	{#if signedIn}
		<p class="hint">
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

<style>
	/* The brand header: the one brand block on this page. */
	.hero {
		display: grid;
		/* One column no wider than the card: a title word too long for it breaks instead of
		   widening the page. */
		grid-template-columns: minmax(0, 1fr);
		gap: 0.4rem;
		margin: 0 -1rem 1rem;
		padding: 0.75rem 1.25rem 1.4rem;
		border-radius: 0 0 26px 26px;
		background: var(--brand);
		color: var(--brand-fg);
	}

	/* Edge to edge on a phone; on a larger screen it starts at the content edge, like the
	   header and tabs above it. */
	@media (min-width: 48rem) {
		.hero {
			margin-inline: 0;
		}
	}

	.hero p {
		margin: 0;
	}

	.back-links {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1.25rem;
	}

	.back {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		color: var(--brand-fg);
	}

	.pills {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	/* The title is the strongest type on the page; the dates come second. */
	.hero h1 {
		margin: 0.15rem 0 0.1rem;
		font-size: 2rem;
		line-height: 1.1;
	}

	.when {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 1.15rem;
	}

	.where {
		color: var(--brand-muted);
	}

	.where a {
		color: var(--brand-fg);
	}

	.summary {
		font-size: 1.05rem;
		line-height: 1.55;
	}

	.facts {
		margin: 1rem 0;
	}

	.facts dd {
		display: grid;
		gap: 0.2rem;
		justify-items: start;
	}

	.tiers {
		display: grid;
		gap: 0.4rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.tiers li {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.5rem;
	}

	/* The organizer's note follows the list, set apart so it does not read as the last tier. */
	.price-note {
		margin-top: 0.4rem;
	}

	.tier-name {
		font-weight: 600;
	}

	/* An ended tier stays readable, so the change is explained, but is struck through and
	   said in words ("no longer offered"), never shown as the price. */
	.tiers .past {
		color: var(--muted);
	}

	.tiers .past .amount {
		text-decoration: line-through;
	}

	.unstated {
		margin: -0.25rem 0 1rem;
	}

	.action {
		display: grid;
		gap: 0.6rem;
		justify-items: start;
		margin: 1rem 0;
	}

	.action p,
	.action form {
		margin: 0;
	}

	/* Saving sits apart from registering, under a rule. */
	.save {
		padding-top: 1rem;
		border-top: 1px solid var(--border);
	}

	.ok {
		color: var(--ok-fg);
		font-weight: 600;
	}

	.quote,
	.summary {
		white-space: pre-line;
	}
</style>
