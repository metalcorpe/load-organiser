<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import Disclosure from '#lib/ui/Disclosure.svelte';
	import { formatDay } from '#lib/features/explore/listings.ts';
	import { coverageOptions } from '#lib/countries.ts';
	import { filterChips } from '#lib/features/explore/filter-chips.ts';
	import {
		AUDIENCE_VALUES,
		CATEGORY_VALUES,
		DISCIPLINE_VALUES
	} from '#lib/features/explore/listing-filters.ts';
	import type { PageData } from '../../../routes/$types';
	import {
		AUDIENCE_LABEL,
		CATEGORY_LABEL,
		DISCIPLINE_LABEL
	} from '#lib/features/explore/listings.ts';

	/**
	 * Search and filters of the events board: a GET form, so they live in the URL and work
	 * without JavaScript. `defaultValue` keeps text typed before hydration; the key resets the
	 * fields when the URL's filters change (Clear filters, back/forward).
	 */
	let { data }: { data: PageData } = $props();
	const filters = $derived(data.filters);
	const countryOptions = $derived(coverageOptions(data.countries, filters.country));
	// "To" before "From": the visitor's own mistake, answered here (field marked, panel open,
	// every value kept), unlike a service failure, which is about the results.
	const dateError = $derived(!data.result.ok && data.result.kind === 'invalid');
	// How many filters are in use (the search text aside), named on the Filters summary.
	const activeCount = $derived(filterChips(filters).length);
	// Type, discipline and audience fold away unless one of them is in use.
	const moreActive = $derived(
		[filters.category, filters.discipline, filters.audience].filter(Boolean).length
	);

	// With JavaScript, the date to correct takes focus after each search (a GET form navigates
	// client-side) and is scrolled near the top of the screen, so the field and the error
	// under it stay clear of the sticky "Show listings" button and the tab bar, even with
	// large text. Without it, `autofocus` focuses it on load.
	afterNavigate(() => {
		if (!dateError) return;
		const field = document.getElementById('to');
		if (!field) return;
		field.focus({ preventScroll: true });
		// The label, field and error together when they fit above the sticky parts; else
		// the field itself at the top, the error right under it.
		const wrapper = field.closest('.field') ?? field;
		const error = document.getElementById('dates-error') ?? field;
		const apply = document.querySelector('.board-search .apply');
		const nav = document.querySelector('nav[aria-label="Primary"]');
		const covered =
			(apply?.getBoundingClientRect().height ?? 0) +
			(nav && getComputedStyle(nav).position === 'fixed' ? nav.getBoundingClientRect().height : 0);
		const span = error.getBoundingClientRect().bottom - wrapper.getBoundingClientRect().top;
		(span + 24 <= innerHeight - covered ? wrapper : field).scrollIntoView({ block: 'start' });
	});
</script>

<!-- defaultValue keeps text typed before hydration; the key resets the fields when
     the URL's filters change (Clear filters, back/forward). -->
{#key page.url.search}
<form method="GET" class="board-search" role="search">
	<!-- A visible name: the placeholder is cut short on a small phone. -->
	<label class="search-label" for="q">Title or organizer</label>
	<div class="search-row">
		<input
			id="q"
			name="q"
			type="search"
			maxlength="80"
			placeholder="Search titles or organizers"
			defaultValue={filters.q}
			autocomplete="off"
		/>
		<button class="btn preset-tonal" type="submit">Search</button>
	</div>
	<!-- Disclosure: its open state is the server's, then the visitor's; nothing on the page
	     closes a panel the visitor opened. -->
	<Disclosure class="more" summaryClass="disclosure" open={dateError}>
		{#snippet summary()}Filters{activeCount ? ` (${activeCount})` : ''}{/snippet}
		<div class="form filter-panel">
			<div class="field">
				<label for="country">Country</label>
				<select id="country" name="country">
					<option value="" selected={!filters.country}>Any country</option>
					{#each countryOptions as option (option.code)}
						<option value={option.code} selected={option.code === filters.country}
							>{option.name}</option
						>
					{/each}
				</select>
			</div>
			<!-- Overlap, unchanged: "from" keeps events ending on or after it, "to" those starting
			     on or before it. -->
			<fieldset class="filter-when">
				<legend>When are you available?</legend>
				<div class="dates filter-dates">
					<div class="field">
						<label for="from">From</label>
						<input
							id="from"
							name="from"
							type="date"
							defaultValue={filters.from}
							aria-describedby="dates-hint"
						/>
					</div>
					<div class="field">
						<label for="to">To</label>
						<!-- svelte-ignore a11y_autofocus -->
						<input
							id="to"
							name="to"
							type="date"
							defaultValue={filters.to}
							aria-invalid={dateError ? 'true' : undefined}
							aria-describedby={dateError ? 'dates-error dates-hint' : 'dates-hint'}
							autofocus={dateError}
						/>
					</div>
				</div>
				<!-- Under both dates, full width: either date can be the one to change. -->
				{#if dateError}
					<p class="field-error" id="dates-error">
						“To” is before “From”. Choose a “To” date on or after
						{formatDay(filters.from)}, or an earlier “From” date.
					</p>
				{/if}
				<p class="hint" id="dates-hint">
					Shows every event that overlaps these dates, including ones that start earlier or end
					later.
				</p>
			</fieldset>
			<Disclosure class="secondary" open={moreActive > 0}>
				{#snippet summary()}Type, discipline and audience{moreActive ? ` (${moreActive})` : ''}{/snippet}
				<div class="filter-more">
					<div class="field">
						<label for="category">Type</label>
						<select id="category" name="category">
							<option value="" selected={!filters.category}>Any type</option>
							{#each CATEGORY_VALUES as value (value)}
								<option {value} selected={value === filters.category}
									>{CATEGORY_LABEL[value]}</option
								>
							{/each}
						</select>
					</div>
					<div class="field">
						<label for="discipline">Discipline</label>
						<select id="discipline" name="discipline">
							<option value="" selected={!filters.discipline}>Any discipline</option>
							{#each DISCIPLINE_VALUES as value (value)}
								<option {value} selected={value === filters.discipline}
									>{DISCIPLINE_LABEL[value]}</option
								>
							{/each}
						</select>
					</div>
					<div class="field">
						<label for="audience">Intended for</label>
						<select id="audience" name="audience">
							<option value="" selected={!filters.audience}>Anyone</option>
							{#each AUDIENCE_VALUES as value (value)}
								<option {value} selected={value === filters.audience}
									>{AUDIENCE_LABEL[value]}</option
								>
							{/each}
						</select>
					</div>
				</div>
			</Disclosure>
			<!-- Stays in reach at the bottom of the screen while the panel is taller than it. -->
			<div class="form-actions apply filter-apply" class:with-nav={Boolean(data.viewer)}>
				<button class="btn preset-filled-primary-500" type="submit">Show events</button>
			</div>
		</div>
	</Disclosure>
</form>
{/key}
