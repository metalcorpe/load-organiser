<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import AheadPanels from '#lib/features/logbook/AheadPanels.svelte';
	import BatchChange from '#lib/features/logbook/BatchChange.svelte';
	import CurrencyStatus from '#lib/features/logbook/CurrencyStatus.svelte';
	import JumpList from '#lib/features/logbook/JumpList.svelte';
	import LogbookFilters from '#lib/features/logbook/LogbookFilters.svelte';
	import MatchedPanel from '#lib/features/logbook/MatchedPanel.svelte';
	import NumberingNotes from '#lib/features/logbook/NumberingNotes.svelte';
	import TotalsCard from '#lib/features/logbook/TotalsCard.svelte';
	import UndoBanner from '#lib/features/logbook/UndoBanner.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import PageHead from '#lib/ui/PageHead.svelte';
	import PrivacyLabel from '#lib/ui/PrivacyLabel.svelte';
	import { localToday } from '#lib/currency.ts';
	import { fieldsFor } from '#lib/forms/field-errors.ts';
	import { dueSoon } from '#lib/features/gear/gear.ts';
	import { appliedText, batchMessage, undoneText } from '#lib/features/logbook/jump-batch.ts';
	import { freefallText, jumpsHref } from '#lib/features/logbook/jump-filters.ts';
	import { jumpMessage, loadFailure } from '#lib/features/logbook/jumps.ts';
	import { formatDay } from '#lib/features/explore/listings.ts';
	import { listNote, missingHelp } from '#lib/features/gear/wing-loading.ts';
	import FormError from '#lib/ui/FormError.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const n = (value: number) => value.toLocaleString('en-GB');
	const f = $derived(data.filters);
	// A refused filter (e.g. dates out of order) keeps the form and marks its field.
	const filterError = $derived(
		!data.page.ok && fieldsFor(data.page.reason).length > 0 ? data.page.reason : null
	);
	const invalid = $derived(new Set(fieldsFor(filterError)));
	const matched = $derived(data.page.ok ? data.page.matched : null);
	const freefall = $derived(
		matched ? freefallText(matched.freefall_seconds, matched.freefall_recorded, matched.jumps) : null
	);
	// The server's UTC day until the browser gives the jumper's own calendar day.
	// svelte-ignore state_referenced_locally
	let today = $state(data.today);
	onMount(() => {
		today = localToday();
	});
	const due = $derived(dueSoon(data.due, today));
	// "Select" mode keeps the filters; leaving it keeps them too.
	const selectHref = (cursor?: string) => {
		const href = jumpsHref(data.filters, cursor);
		return `${href}${href.includes('?') ? '&' : '?'}select=1`;
	};
	const actionQuery = $derived(selectHref().replace(/^\/jumps\?/, ''));
	const batchForm = $derived(form && form.form === 'batch' ? form : null);
	const batchError = $derived(
		form && 'error' in form && (form.form === 'batch' || form.form === 'apply' || form.form === 'undo')
			? batchMessage(form.error)
			: undefined
	);
	const params = $derived(page.url.searchParams);
	const count = (name: string) => Number(params.get(name) ?? '0') || 0;
	const applied = $derived(
		params.has('changed') ? appliedText(count('changed'), count('skipped'), count('unchanged')) : null
	);
	const undone = $derived(
		params.has('restored') ? undoneText(count('restored'), count('not_restored')) : null
	);
	// Wing loading shows on the rows that have one; what the others lack is said once.
	const loadingNote = $derived(data.page.ok ? listNote(data.page.items) : null);
	const loadingHelp = $derived(missingHelp(loadingNote?.missing ?? []));
	// No entry at all (whatever the filters): the page leads with logging and importing, and
	// leaves out search, filters and the currency box until there is something to show.
	const firstUse = $derived(
		data.page.ok && data.page.recorded_total === 0 && !data.filtered && !data.older && !data.select
	);
	// Currency, gear and plans: on the plain logbook (any page) beside the jumps. A phone shows
	// them on the first page only, and a filtered one only the count of matches.
	// Nothing beside a failed or stale load.
	const home = $derived(data.page.ok && !data.filtered && !data.select);
	// Only what there is to say: currency, gear coming due, plans or saved events coming up.
	const homeSide = $derived(
		home &&
			((Boolean(data.summary?.currency) && !firstUse) || due.length > 0 || data.coming.length > 0)
	);
	const matchedSide = $derived(
		data.page.ok && data.filtered && matched !== null && matched.jumps > 0
	);
	// Without anything for the side column (nothing due or coming, selecting jumps, no matches,
	// a failed load), there are no columns: the main column alone, as wide as it is beside one.
	const hasSide = $derived(homeSide || matchedSide);
	const sideOnPhones = $derived(matchedSide || (homeSide && !data.older));
	const declared = $derived(
		data.summary?.priorJumps ? { count: data.summary.priorJumps, before: data.summary.priorBefore } : null
	);
</script>

<svelte:head>
	<title>Logbook · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<!-- Reading your jumps back: secondary to logging them, so links, not buttons. -->
<PageHead title="Logbook" linksLabel="Your totals">
	<a href="/history">History and statistics</a>
</PageHead>
<PrivacyLabel text="Private logbook — only you can see your jumps" />

<!-- Large screens: the jumps (or the way to start) in the main column; currency, gear due
     soon and what is coming up beside them. One column on a phone, in this order. -->
<div class={hasSide ? 'columns' : 'solo'}>
<div class="col-main">
{#if filterError}
	<FormError id="filter-error" message={jumpMessage(filterError)} />
{/if}
{#if applied}<p class="ok" role="status">{applied}</p>{/if}
{#if undone}<p class="ok" role="status">{undone}</p>{/if}
{#if data.latestBatch}
	<UndoBanner batch={data.latestBatch} error={form && form.form === 'undo' ? batchError : undefined} />
{/if}
{#if !firstUse}
	<LogbookFilters
		filters={f}
		places={data.places}
		{invalid}
		refused={Boolean(filterError)}
		filtered={data.filtered}
	/>
{/if}

{#if !data.page.ok}
	{#if !filterError && loadFailure(data.page.reason) === 'retry'}
		<!-- A failed load is not an empty logbook: the error tone, and the same page again. -->
		<Notice title="Your jumps could not be loaded" tone="bad">
			<p role="alert">
				{data.page.reason === 'uncertain'
					? 'The service did not answer in time.'
					: 'The service is unavailable right now.'} Nothing in your logbook was changed.
			</p>
			<p>
				<a class="btn preset-tonal" href={page.url.pathname + page.url.search} data-sveltekit-reload
					>Try again</a
				>
			</p>
		</Notice>
	{:else if !filterError && loadFailure(data.page.reason) === 'stale'}
		<!-- An old or altered page link: trying it again would not help. -->
		<Notice title="This page of your logbook could not be shown" tone="warn">
			<p role="alert">The link to this page is out of date. Your logbook itself is unchanged.</p>
			<p>
				<a href={jumpsHref(data.filters)}
					>{data.filtered ? 'Go to the first page of this search' : 'Go to your newest jumps'}</a
				>
			</p>
		</Notice>
	{:else if !filterError}
		<!-- Any other refusal keeps its own wording (session ended, not allowed, bad input). -->
		<FormError id="page-error" message={jumpMessage(data.page.reason)} />
	{/if}
{:else if firstUse}
	<!-- First use: the shared empty state, with the two ways to start. -->
	<section class="empty-state" aria-labelledby="first-use-heading">
		<h2 id="first-use-heading">Start your logbook</h2>
		{#if declared}
			<p>
				You declared {n(declared.count)} prior {declared.count === 1 ? 'jump' : 'jumps'}{declared.before
					? ` before ${formatDay(declared.before)}`
					: ''}; they count in your total. No jumps are logged here yet: add them one by one or
				from a spreadsheet.
			</p>
		{:else}
			<p>No jumps yet. Log one with only the date, place and type, or bring in the logbook you already keep.</p>
		{/if}
		<p class="actions">
			<a class="btn preset-filled-primary-500" href="/jumps/new">Log your first jump</a>
			<a class="btn preset-tonal" href="/records/import">Import existing logbook</a>
		</p>
		<p class="hint">Import reads a spreadsheet (CSV) and checks it before anything is saved.</p>
	</section>
{:else if !data.older && !data.filtered && !data.select}
	<TotalsCard
		lifetime={data.summary?.lifetime ?? data.page.recorded_total}
		recorded={data.page.recorded_total}
		lastJumpOn={data.summary?.lastJumpOn}
		recent={data.recent}
		continueFrom={data.continueFrom}
	/>
{/if}
</div>
{#if hasSide}
<div class="col-side" class:wide-only={!sideOnPhones}>
	<!-- The count and span of the matches; with none, the quiet empty state says it. -->
	{#if matchedSide && matched && data.page.ok}
		<MatchedPanel {matched} {freefall} clearable={data.page.items.length > 0} />
	{/if}
	{#if home}
		{#if data.summary?.currency && !firstUse}<CurrencyStatus
				currency={data.summary.currency}
				today={data.today}
				progress={data.summary.progress}
			/>{/if}
		<AheadPanels {due} coming={data.coming} {today} />
	{/if}
</div>
{/if}

<div class="col-main-end">
{#if data.page.ok}
	{#if data.numbering.notes.length > 0}
		<NumberingNotes numbering={data.numbering} />
	{/if}

	{#if data.page.items.length === 0 && data.filtered}
		<!-- A result, not a page: the quiet empty state, with the way out. -->
		<section class="empty-state quiet" aria-labelledby="empty-heading">
			<h2 id="empty-heading">{data.older ? 'No more matching jumps' : 'No jumps match'}</h2>
			<p>
				{data.older
					? 'The earlier pages hold every jump that matches these filters.'
					: 'No jumps match these filters. Change them, or clear them to see your whole logbook.'}
			</p>
			<p class="actions">
				{#if data.older}<a class="btn preset-tonal" href={jumpsHref(data.filters)}
						>Back to the first matching page</a
					>{/if}
				<a class="btn preset-tonal" href="/jumps">Clear filters</a>
			</p>
		</section>
	{:else if data.page.items.length === 0 && data.older}
		<section class="empty-state quiet" aria-labelledby="empty-heading">
			<h2 id="empty-heading">No older jumps</h2>
			<p>You have reached the end of your logbook.</p>
			<p class="actions"><a class="btn preset-tonal" href="/jumps">Back to your newest jumps</a></p>
		</section>
	{:else if data.page.items.length === 0}
		<!-- An empty first page with entries elsewhere (rare: changed meanwhile); firstUse covers none. -->
		{#if !firstUse}<p class="hint">No jumps on this page. <a href="/jumps">Reload your logbook</a></p>{/if}
	{:else if data.select}
		<BatchChange
			items={data.page.items}
			gear={data.gear}
			gearOk={data.gearOk}
			placeOptions={data.placeOptions}
			filters={data.filters}
			filtered={data.filtered}
			{matched}
			{batchForm}
			{batchError}
			showError={form?.form !== 'undo'}
			selectHref={selectHref()}
			{actionQuery}
		/>
	{:else}
		<JumpList
			heading={data.filtered ? 'Matching jumps' : data.older ? 'Older jumps' : 'Recent jumps'}
			items={data.page.items}
			selectHref={selectHref()}
			{loadingNote}
			{loadingHelp}
		/>
	{/if}
	<p class="flex gap-4">
		{#if data.older}<a href={data.select ? selectHref() : jumpsHref(data.filters)}>Newest</a>{/if}
		{#if data.page.next_cursor}
			<a
				href={data.select
					? selectHref(data.page.next_cursor)
					: jumpsHref(data.filters, data.page.next_cursor)}
				rel="next">Older jumps</a
			>
		{/if}
	</p>
{/if}
</div>
</div>
