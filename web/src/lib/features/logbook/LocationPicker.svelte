<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { Combobox, useListCollection, type ComboboxRootProps } from '@skeletonlabs/skeleton-svelte';
	import { COUNTRY_OPTIONS, countryName } from '#lib/countries.ts';
	import type { PlaceOut, VenueOut } from '#lib/contracts/index.ts';

	/**
	 * Choose where a jump happened: a recent location, a listed dropzone or one of the
	 * viewer's private places, or add a private place on the spot (#153). Choosing
	 * navigates to `{base}?venue=…` / `{base}?place=…`; nothing typed in a jump form is
	 * lost because the form is shown only after this step.
	 */
	let {
		base,
		q,
		matches,
		places,
		recent = [],
		error,
		keep = {}
	}: {
		base: string;
		q: string;
		matches: { ok: true; items: VenueOut[] } | { ok: false } | null;
		places: PlaceOut[];
		recent?: { kind: 'venue' | 'place'; id: string; name: string; country: string | null }[];
		error?: string;
		keep?: Record<string, string>;
	} = $props();

	function href(kind: 'venue' | 'place', id: string): string {
		const params = new URLSearchParams(keep);
		params.set(kind, id);
		return `${base}?${params}`;
	}

	// A first-time user has nothing to pick from yet, so the private-place form starts open.
	const newcomer = $derived(recent.length === 0 && places.length === 0);
	const recentIds = $derived(new Set(recent.map((r) => r.id)));
	const otherPlaces = $derived(places.filter((p) => !recentIds.has(p.id)));

	// Search as you type: the server finds the matches, the combobox shows them as options. The
	// Search button and Enter submit the same GET form, which SvelteKit handles as navigation.
	let timer: ReturnType<typeof setTimeout> | undefined;
	// A pending search must never fire after a choice or a submit: it would navigate back.
	const cancel = () => clearTimeout(timer);
	$effect(() => cancel);
	function search(raw: string) {
		const value = raw.trim();
		clearTimeout(timer);
		if (value.length === 1) return;
		timer = setTimeout(() => {
			const params = new URLSearchParams(keep);
			if (value) params.set('q', value);
			goto(`${base}?${params}`, { replace: true, reset: false });
		}, 300);
	}
	const onInputValueChange: ComboboxRootProps['onInputValueChange'] = (event) => {
		// Only typing searches; picking an option writes its name into the box and must not.
		if (event.reason === 'input-change' || event.reason === 'clear-trigger') search(event.inputValue);
	};
	// Text typed before the app loaded is in the server-rendered box; the combobox would start
	// from the rendered `q` and wipe it, so it starts from what is there and searches for it.
	const typedEarly =
		typeof document === 'undefined'
			? null
			: ((document.getElementById('q') as HTMLInputElement | null)?.value ?? null);
	const startValue = untrack(() => (typedEarly !== null && typedEarly !== q ? typedEarly : q));
	onMount(() => {
		if (startValue !== untrack(() => q)) search(startValue);
		// A box that had focus before hydration never told the combobox: it would not open its list
		// for the next keystroke. Focus it again so the combobox sees it.
		const box = document.getElementById('q') as HTMLInputElement | null;
		if (box && document.activeElement === box) {
			box.blur();
			box.focus();
		}
	});
	const onValueChange: ComboboxRootProps['onValueChange'] = (event) => {
		cancel();
		const id = event.value[0];
		if (id) goto(href('venue', id));
	};

	const options = $derived(matches?.ok ? matches.items : []);
	const collection = $derived(
		useListCollection({
			items: options,
			itemToString: (venue: VenueOut) => venue.name,
			itemToValue: (venue: VenueOut) => venue.id
		})
	);
	// While the options are floating over the page, the same matches are not listed again below.
	let open = $state(false);
	const venueMeta = (venue: VenueOut) =>
		`${venue.locality ? `${venue.locality}, ` : ''}${countryName(venue.country)}${
			venue.status === 'closed' ? ' · closed' : ''
		}`;
</script>

<section aria-labelledby="pick-dz">
	<h2 id="pick-dz">Where did you jump?</h2>

	{#if recent.length > 0}
		<h3 class="sub">Recent</h3>
		<ul class="picks" aria-label="Recent places">
			{#each recent as loc (loc.kind + loc.id)}
				<li>
					<a class="pick" href={href(loc.kind, loc.id)} onclick={cancel}>
						<span class="pick-name">{loc.name}</span>
						<span class="pick-meta"
							>{loc.country ? countryName(loc.country) : ''}{loc.kind === 'place'
								? ' · private'
								: ''}</span
						>
					</a>
				</li>
			{/each}
		</ul>
	{/if}

	<!-- One column no wider than the page, and the button wraps under the box when the box would
	     be narrower than 8rem: with large text the box narrows instead of pushing the button off. -->
	<form method="GET" action={base} class="my-3 grid grid-cols-[minmax(0,1fr)] gap-[0.3rem]" role="search" onsubmit={cancel}>
		{#each Object.entries(keep) as [name, value] (name)}
			<input type="hidden" {name} {value} />
		{/each}
		<Combobox
			name="q"
			ids={{ input: 'q' }}
			{collection}
			defaultInputValue={startValue}
			placeholder="Dropzone or town"
			allowCustomValue
			openOnClick={false}
			{onInputValueChange}
			{onValueChange}
			onOpenChange={(event) => (open = event.open)}
			class="grid gap-[0.3rem]"
		>
			<Combobox.Label class="font-[650]">Search listed dropzones</Combobox.Label>
			<div class="flex flex-wrap gap-2">
				<Combobox.Control class="min-w-0 flex-[1_1_8rem]">
					<Combobox.Input
						type="search"
						maxlength={80}
						autocomplete="off"
						class="min-h-11 w-full rounded-[9px] border border-field-line bg-field px-3 py-2 text-fg"
					/>
				</Combobox.Control>
				<button class="btn preset-tonal" type="submit">Search</button>
			</div>
			<span id="dz-options-name" class="visually-hidden">Dropzone options</span>
			<Combobox.Positioner class="z-10">
				<!-- Named apart from the search box, so the label finds the box alone. -->
				<Combobox.Content
					aria-labelledby="dz-options-name"
					class="grid data-[state=closed]:hidden w-(--reference-width) max-w-[calc(100vw-2rem)] gap-1 rounded-card border border-line bg-surface p-1 shadow-lg"
				>
					<!-- Rendered only while open, so a closed box leaves no second copy of each name in the page. -->
					{#each open ? options : [] as venue (venue.id)}
						<Combobox.Item
							item={venue}
							class="grid min-h-11 cursor-pointer gap-[0.1rem] rounded-card px-3 py-2 outline-2 -outline-offset-2 outline-transparent data-highlighted:bg-accent-soft data-highlighted:outline-accent forced-colors:data-highlighted:bg-[Highlight] forced-colors:data-highlighted:text-[HighlightText]"
						>
							<Combobox.ItemText class="font-[650] [overflow-wrap:anywhere]">{venue.name}</Combobox.ItemText>
							<span class="text-[0.9rem] text-muted forced-colors:text-[inherit]">{venueMeta(venue)}</span>
						</Combobox.Item>
					{/each}
				</Combobox.Content>
			</Combobox.Positioner>
		</Combobox>
	</form>

	<div aria-live="polite">
		{#if matches}
			{#if !matches.ok}
				<p class="form-error" role="alert">Search is unavailable right now. Use a private place instead.</p>
			{:else if matches.items.length === 0}
				<p class="hint">No listed dropzone matches “{q}”. Add it as a private place below.</p>
			{:else if !(open && options.length > 0)}
				<ul class="picks" aria-label="Matching dropzones">
					{#each matches.items as venue (venue.id)}
						<li>
							<a class="pick" href={href('venue', venue.id)} onclick={cancel}>
								<span class="pick-name">{venue.name}</span>
								<span class="pick-meta"
									>{venue.locality ? `${venue.locality}, ` : ''}{countryName(venue.country)}{venue.status ===
									'closed'
										? ' · closed'
										: ''}</span
								>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	</div>

	{#if otherPlaces.length > 0}
		<h3>Your private places</h3>
		<ul class="picks" aria-label="Your private places">
			{#each otherPlaces as place (place.id)}
				<li>
					<a class="pick" href={href('place', place.id)} onclick={cancel}>
						<span class="pick-name">{place.name}</span>
						<span class="pick-meta">{countryName(place.country)} · private</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}

	<details class="new-place" open={newcomer || Boolean(error)}>
		<summary class="disclosure">Not listed? Add a private place</summary>
		<p class="hint">Only you see it, and you can log the jump straight away.</p>
		<form method="POST" action="?/place" class="form">
			{#if error}<p class="form-error" role="alert">{error}</p>{/if}
			<div class="pair">
				<div class="field">
					<label for="place-name">Place name</label>
					<input id="place-name" name="name" maxlength="120" required />
				</div>
				<div class="field">
					<label for="place-country">Country</label>
					<select id="place-country" name="country" required>
						<option value="">Choose a country</option>
						{#each COUNTRY_OPTIONS as option (option.code)}
							<option value={option.code}>{option.name}</option>
						{/each}
					</select>
				</div>
			</div>
			<div class="form-actions"><button class="btn preset-tonal" type="submit">Use this place</button></div>
		</form>
	</details>
</section>

<style>
	.picks {
		display: grid;
		gap: 0.5rem;
		list-style: none;
		padding: 0;
		margin: 0.5rem 0 1rem;
	}

	/* Each choice is one tap target. */
	.pick {
		display: grid;
		gap: 0.1rem;
		min-height: 44px;
		padding: 0.65rem 0.85rem;
		border: 1px solid transparent;
		box-shadow: var(--shadow-card);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--fg);
		text-decoration: none;
	}

	/* Inside a card (the jump page's Edit section) a surface-coloured choice would vanish. */
	:global(.card) .pick {
		background: var(--surface-soft);
	}

	.pick:hover {
		border-color: var(--accent);
	}

	.pick-name {
		font-weight: 650;
		overflow-wrap: anywhere;
	}

	.pick-meta {
		color: var(--muted);
		font-size: 0.9rem;
	}

	.new-place {
		margin-top: 1rem;
	}

	.sub {
		margin: 0.75rem 0 0;
		font-size: 1rem;
		color: var(--muted);
	}

	.pair {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
	}
</style>
