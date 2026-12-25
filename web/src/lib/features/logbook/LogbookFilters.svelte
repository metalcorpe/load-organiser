<script lang="ts">
	import { page } from '$app/state';
	import Disclosure from '#lib/ui/Disclosure.svelte';
	import { JUMP_TYPE_LABEL } from '#lib/features/logbook/jumps.ts';
	import type { JumpFilters } from '#lib/features/logbook/jump-filters.ts';

	/**
	 * Search and filters of the logbook: a GET form, so they live in the URL and work without
	 * JavaScript. `defaultValue` keeps text typed before the page became interactive; the key
	 * resets the fields when the URL's filters change (Clear filters, back/forward).
	 */
	let {
		filters: f,
		places,
		invalid,
		refused,
		filtered
	}: {
		filters: JumpFilters;
		places: { value: string; label: string }[];
		/** The fields the server refused, so each is marked and points at the message. */
		invalid: Set<string>;
		/** The filters were refused (dates out of order, say): the panel opens. */
		refused: boolean;
		filtered: boolean;
	} = $props();
	const moreFilters = $derived(
		Boolean(f.type || f.at || f.from || f.to || f.from_number || f.to_number)
	);
	const atKnown = $derived(!f.at || places.some((p) => p.value === f.at));
	const described = (name: string) =>
		invalid.has(name) ? { 'aria-invalid': 'true' as const, 'aria-describedby': 'filter-error' } : {};
</script>

{#key page.url.search}
	<!-- novalidate: the server checks the dates and explains; WebKit otherwise blocks the
     submit silently on a date field it considers half-filled. -->
<form method="GET" action="/jumps" class="mb-4" role="search" novalidate>
		<!-- A visible name: the placeholder is cut short on a small phone. -->
		<label class="search-label" for="q">Place, aircraft or notes</label>
		<div class="search-row">
			<input
				id="q"
				name="q"
				type="search"
				maxlength="100"
				placeholder="Search places, aircraft and notes"
				defaultValue={f.q}
				autocomplete="off"
			/>
			<button class="btn preset-tonal" type="submit">Search</button>
		</div>
		<!-- Disclosure keeps a Filters tap made before the page became interactive (a slow
		     phone); the key opens or folds it again when applied filters change. -->
		{#key moreFilters || refused}
		<Disclosure class="more mt-1" summaryClass="disclosure" open={moreFilters || refused}>
			{#snippet summary()}Filters{/snippet}
			<div class="form panel mb-0 mt-1 grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] p-[0.85rem]">
				<div class="field">
					<label for="type">Type</label>
					<select id="type" name="type">
						<option value="" selected={!f.type}>Any type</option>
						{#each Object.entries(JUMP_TYPE_LABEL) as [value, label] (value)}
							<option {value} selected={value === f.type}>{label}</option>
						{/each}
					</select>
				</div>
				<div class="field">
					<label for="at">Place</label>
					<select id="at" name="at">
						<option value="" selected={!f.at}>Any place</option>
						{#if !atKnown}<option value={f.at} selected>The chosen place</option>{/if}
						{#each places as option (option.value)}
							<option value={option.value} selected={option.value === f.at}>{option.label}</option>
						{/each}
					</select>
				</div>
				<div class="field">
					<label for="from">From date</label>
					<input id="from" name="from" type="date" defaultValue={f.from} {...described('from')} />
				</div>
				<div class="field">
					<label for="to">To date</label>
					<input id="to" name="to" type="date" defaultValue={f.to} {...described('to')} />
				</div>
				<div class="field">
					<label for="from_number">From jump number</label>
					<input
						id="from_number"
						name="from_number"
						inputmode="numeric"
						maxlength="7"
						defaultValue={f.from_number}
						{...described('from_number')}
					/>
				</div>
				<div class="field">
					<label for="to_number">To jump number</label>
					<input
						id="to_number"
						name="to_number"
						inputmode="numeric"
						maxlength="7"
						defaultValue={f.to_number}
						{...described('to_number')}
					/>
				</div>
				<div class="form-actions col-span-full items-center">
					<button class="btn preset-filled-primary-500" type="submit">Show jumps</button>
					{#if filtered}<a href="/jumps">Clear filters</a>{/if}
				</div>
			</div>
		</Disclosure>
		{/key}
	</form>
{/key}
