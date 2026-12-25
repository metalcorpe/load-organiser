<script lang="ts">
	import type { OpportunityOut } from '#lib/contracts/index.ts';
	import TypeIcon from '#lib/ui/TypeIcon.svelte';
	import { countryName } from '#lib/countries.ts';
	import { eventHref } from '#lib/features/explore/listing-filters.ts';
	import { cardPrice, featuredLabel, formatRange } from '#lib/features/explore/listings.ts';

	/**
	 * The board's brand card: the next multi-day boogie or camp (pickFeatured), shown once above
	 * the dated list and not repeated in it. The title leads; the dates follow in full, with the
	 * year, as one line of text.
	 */
	let { item }: { item: OpportunityOut } = $props();
	const place = $derived(item.venue ? item.venue.name : (item.location_note ?? ''));
	// Today's price only: never a tier that has already ended (cardPrice).
	const price = $derived(cardPrice(item));
	const label = $derived(featuredLabel(item.category));
</script>

<section class="featured type-{item.category}" aria-labelledby="featured-heading">
	<h2 id="featured-heading" class="visually-hidden">Highlighted: {label.toLowerCase()}</h2>
	<!-- What it is, then when and where: stacked on a phone, side by side on a large screen. -->
	<div class="identity">
		<span class="type-pill"><TypeIcon category={item.category} />{label}</span>
		<a class="title" href={eventHref(item.id)}>{item.title}</a>
	</div>
	<div class="facts">
		<span class="dates">{formatRange(item.starts_on, item.ends_on)}</span>
		<span class="meta">{place ? `${place}, ` : ''}{countryName(item.country)}</span>
		{#if price}<span class="meta">{price}</span>{/if}
	</div>
</section>

<style>
	.featured {
		position: relative;
		display: grid;
		gap: 0.45rem;
		margin: 0.25rem 0 1rem;
		padding: 1rem 1.1rem 1.1rem;
		border-radius: 20px;
		background: var(--brand);
		color: var(--brand-fg);
	}

	.featured:focus-within {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}

	.identity,
	.facts {
		display: grid;
		justify-items: start;
		min-width: 0;
	}

	.identity {
		gap: 0.45rem;
	}

	.facts {
		gap: 0.15rem;
	}

	.type-pill {
		margin-bottom: 0.15rem;
	}

	.title {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 1.5rem;
		line-height: 1.15;
		color: var(--brand-fg);
		text-decoration: none;
		overflow-wrap: anywhere;
	}

	/* The whole card is one tap target. */
	.title::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: 20px;
	}

	.title:hover {
		text-decoration: underline;
		text-underline-offset: 0.15em;
	}

	.title:focus-visible {
		outline: none;
	}

	.dates {
		font-weight: 600;
	}

	.meta {
		color: var(--brand-muted);
		font-size: 0.9rem;
	}

	/* Large screens: the card takes the two columns of the event list under it. The name fills
	   the left one; when and where start behind a thin rule exactly over the right-hand cards
	   (the same 0.6rem gap as the list), so a short title does not leave a band of empty brand colour
	   between the two, and a long one wraps within its half. */
	@media (min-width: 60rem) {
		.featured {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			align-items: center;
			column-gap: 0.6rem;
			padding: 1.4rem 1.6rem;
		}

		.title {
			font-size: 1.9rem;
		}

		.facts {
			gap: 0.3rem;
			padding-left: 1.5rem;
			border-left: 1px solid color-mix(in srgb, var(--brand-fg) 30%, transparent);
		}

		.dates {
			font-size: 1.1rem;
		}
	}
</style>
