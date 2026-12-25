<script lang="ts">
	import FormError from '#lib/ui/FormError.svelte';
	import BarTable from '#lib/ui/BarTable.svelte';
	import PrivacyLabel from '#lib/ui/PrivacyLabel.svelte';
	import { page } from '$app/state';
	import CurrencyStatus from '#lib/features/logbook/CurrencyStatus.svelte';
	import LicenceProgress from '#lib/features/logbook/LicenceProgress.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import { KIND_LABEL } from '#lib/features/gear/gear.ts';
	import { count, formatMonth, historyMessage, milestoneText } from '#lib/features/records/history.ts';
	import { formatDay } from '#lib/features/explore/listings.ts';
	import { scrollRegion } from '#lib/scroll-region.ts';
	import {
		aircraftRows,
		freefallRows,
		monthRows as statsMonthRows,
		placeRows,
		totalText,
		typeRows,
		yearRows
	} from '#lib/features/records/stats.ts';
	import { formatLoading, formatWeight, missingHelp, missingText } from '#lib/features/gear/wing-loading.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const h = $derived(data.history);
	const ms = $derived(data.milestones);
	const s = $derived(data.stats);
	const n = (value: number) => value.toLocaleString('en-GB');
	const UNIT_NAME: Record<string, string> = { ft: 'Feet', m: 'Metres' };
	// The last 12 months, newest first.
	const monthRows = $derived(
		h.ok ? [...h.months].reverse().map((m) => ({ label: formatMonth(m.month), value: m.jumps })) : []
	);
	// Wing loading: the highest per month (newest first, like the activity table).
	const wl = $derived(h.ok ? h.wing_loading : null);
	const wlMissing = $derived(wl ? wl.missing.map((m) => m.missing) : []);
	const wlHelp = $derived(missingHelp(wlMissing));
	const wlRows = $derived(
		h.ok
			? [...h.wing_loading_months].reverse().map((m) => ({
					label: formatMonth(m.month),
					value: m.highest,
					text: formatLoading(m.highest),
					extra: m.jumps.toLocaleString('en-GB')
				}))
			: []
	);
</script>

<svelte:head>
	<title>History and statistics · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p><a href="/jumps">Logbook</a></p>
<h1>History and statistics</h1>
<PrivacyLabel />
<p class="lede">
	Your totals, recent months, statistics by year, type, place and aircraft, milestones and gear
	use, from the jumps you logged.
</p>
{#if page.url.searchParams.get('saved')}<p role="status" class="ok">Prior jump count saved.</p>{/if}
{#if page.url.searchParams.get('removed')}
	<p role="status" class="ok">Prior jump count removed. Your recorded jumps are kept.</p>
{/if}

{#if !h.ok}
	<FormError id="form-error-1" message={historyMessage(h.reason)} />
{:else}
	{@const t = h.totals}
	<section class="hero" aria-labelledby="totals-heading">
	<h2 id="totals-heading" class="visually-hidden">Totals</h2>
	<p class="big" aria-hidden="true">{count(h.baseline && !t.inconsistent ? (t.lifetime ?? 0) : t.recorded).replace(/ jumps?$/, '')}</p>
	{#if !h.baseline}
		<p role="status"><strong>{count(t.recorded)}</strong> recorded here.</p>
		<p class="hint">
			This counts the entries you logged, not your lifetime total. If you jumped before keeping this
			logbook, you can <a href="/history/baseline">add a prior jump count</a>.
		</p>
	{:else}
		{#if t.inconsistent}
			<Notice title="Check your prior jump count" tone="warn">
				<p role="alert">
					You recorded {count(t.recorded_before ?? 0)} before {formatDay(h.baseline.before_on)}, but
					declared {count(h.baseline.prior_jumps)} before that date. No combined total is shown until
					you correct the count or date, or the entries.
				</p>
				<p><a href="/history/baseline">Correct your prior jump count</a> · <a href="/jumps">Logbook</a></p>
			</Notice>
		{:else}
			<p role="status">
				Reported total: <strong>{count(t.lifetime ?? 0)}</strong>
				<span class="meta"
					>({h.baseline.prior_jumps.toLocaleString('en-GB')} declared + {(
						t.recorded_since ?? 0
					).toLocaleString('en-GB')} recorded since)</span
				>
			</p>
		{/if}
		<dl class="facts">
			<dt>Declared before {formatDay(h.baseline.before_on)}</dt>
			<dd>{count(h.baseline.prior_jumps)} (self-declared, not itemised)</dd>
			<dt>Recorded on or after {formatDay(h.baseline.before_on)}</dt>
			<dd>{count(t.recorded_since ?? 0)}</dd>
			<dt>Recorded before {formatDay(h.baseline.before_on)}</dt>
			<dd>
				{count(t.recorded_before ?? 0)}
				{#if (t.recorded_before ?? 0) > 0}(already within your declared count, not added again){/if}
			</dd>
			<dt>All recorded entries</dt>
			<dd>{count(t.recorded)}</dd>
		</dl>
		<p><a href="/history/baseline">Change prior jump count</a></p>
	{/if}
	</section>

	{#if h.currency}<CurrencyStatus currency={h.currency} today={data.today} />{/if}
	{#if h.progress}
		<LicenceProgress progress={h.progress} priorInconsistent={Boolean(h.baseline && t.inconsistent)} />
	{/if}

	{#if t.recorded === 0}
		<section class="empty-state" aria-labelledby="history-empty-heading">
			<h2 id="history-empty-heading">Nothing to look back on yet</h2>
			<p>
				No jumps recorded yet. Your totals, recent months, statistics and gear use show here once
				your logbook has jumps.
			</p>
			<p class="actions">
				<a class="btn preset-filled-primary-500" href="/jumps/new">Log your first jump</a>
				<a class="btn preset-tonal" href="/records/import">Import existing logbook</a>
			</p>
		</section>
	{:else}
		<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)]" aria-labelledby="activity-heading">
		<h2 id="activity-heading">Recent activity</h2>
		<p>
			Last recorded jump: {h.last_jump_on ? formatDay(h.last_jump_on) : 'none'}. First recorded: {h.first_jump_on
				? formatDay(h.first_jump_on)
				: 'none'}.
		</p>
		<BarTable
			caption="Recorded jumps in the last 12 months"
			rowHeader="Month"
			valueHeader="Jumps"
			rows={monthRows}
		/>
		<p><a href="/records/print">Print your logbook</a> (paper or PDF, with a signature column)</p>
		</section>

		<h2 id="statistics" class="section-heading">Statistics</h2>
		<!-- novalidate: the server checks the year and explains. -->
		<form method="GET" action="/history#statistics" class="year-filter" novalidate>
			<div class="field">
				<label for="year">Year</label>
				<select id="year" name="year">
					<option value="" selected={!data.year}>All years</option>
					{#if s.ok}
						{#if data.year && !s.years.includes(Number(data.year))}
							<option value={data.year} selected>{data.year}</option>
						{/if}
						{#each s.years as year (year)}
							<option value={String(year)} selected={String(year) === data.year}>{year}</option>
						{/each}
					{/if}
				</select>
			</div>
			<button class="btn preset-tonal" type="submit">Show</button>
		</form>

		{#if !s.ok}
			<FormError id="form-error-2" message={s.reason === 'year_invalid' ? 'Choose a year from the list.' : historyMessage(s.reason)} />
		{:else}
			<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)]" aria-labelledby="total-heading">
				<h2 id="total-heading">Jumps</h2>
				<p role="status">{totalText(s)}</p>
				<p class="hint">
					Only this total includes a declared prior jump count; it has no dates, types or places,
					so everything below counts your recorded jumps only.
				</p>
				<BarTable caption="Jumps per year" rowHeader="Year" valueHeader="Jumps" rows={yearRows(s)} />
				<BarTable
					caption={s.year ? `Jumps per month in ${s.year}` : 'Jumps per month, last 24 months'}
					rowHeader="Month"
					valueHeader="Jumps"
					rows={statsMonthRows(s)}
				/>
			</section>

			{#if s.total.recorded === 0}
				<p class="hint">No jumps recorded in {s.year}. <a href="/history#statistics">All years</a></p>
			{:else}
				<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)]" aria-labelledby="kinds-heading">
					<h2 id="kinds-heading">Types, places and aircraft</h2>
					<BarTable caption="Jumps by type" rowHeader="Type" valueHeader="Jumps" rows={typeRows(s)} />
					<BarTable
						caption={s.by_place.other_places > 0 ? 'Jumps by place, top 10' : 'Jumps by place'}
						rowHeader="Place"
						valueHeader="Jumps"
						rows={placeRows(s)}
					/>
					{#if s.by_aircraft.items.length > 0}
						<BarTable
							caption={s.by_aircraft.other_aircraft > 0
								? 'Jumps by aircraft, top 10'
								: 'Jumps by aircraft'}
							rowHeader="Aircraft"
							valueHeader="Jumps"
							rows={aircraftRows(s)}
							hint={s.by_aircraft.not_recorded > 0
								? `${count(s.by_aircraft.not_recorded)} without an aircraft recorded.`
								: null}
						/>
					{:else}
						<p class="hint">No aircraft recorded on these jumps.</p>
					{/if}
				</section>

				<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)]" aria-labelledby="measures-heading">
					<h2 id="measures-heading">Freefall, altitude and wing loading</h2>
					<BarTable
						caption="Freefall time per year"
						rowHeader="Year"
						valueHeader="Freefall"
						extraHeader="Jumps without a freefall time"
						rows={freefallRows(s)}
						hint="Recorded freefall times only; jumps without one add nothing."
					/>

					{#if s.altitudes.length > 0}
						<div class="table-scroll" {@attach scrollRegion}>
							<table class="plain">
								<caption>Exit altitude</caption>
								<thead>
									<tr>
										<th scope="col">Unit</th>
										<th scope="col" class="num">Jumps</th>
										<th scope="col" class="num">Average</th>
										<th scope="col" class="num">Highest</th>
									</tr>
								</thead>
								<tbody>
									{#each s.altitudes as a (a.unit)}
										<tr>
											<th scope="row">{UNIT_NAME[a.unit] ?? a.unit}</th>
											<td class="num">{n(a.jumps)}</td>
											<td class="num">{n(a.average)} {a.unit}</td>
											<td class="num">{n(a.highest)} {a.unit}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
						<p class="hint">
							In the unit each altitude was entered in; feet and metres are not mixed or converted.
							{#if s.altitude_not_recorded > 0}{count(s.altitude_not_recorded)} without an exit altitude.{/if}
						</p>
					{:else}
						<p class="hint">No exit altitude recorded on these jumps.</p>
					{/if}

					{#if s.wing_loading.known > 0 && s.wing_loading.lowest !== null && s.wing_loading.highest !== null}
						<p>
							Wing loading from {formatLoading(s.wing_loading.lowest)} to {formatLoading(
								s.wing_loading.highest
							)} over {count(s.wing_loading.known)}{s.year ? ` in ${s.year}` : ''}.
						</p>
					{/if}
				</section>
			{/if}
		{/if}

		<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)]" aria-labelledby="loading-heading">
			<h2 id="loading-heading">Wing loading</h2>
			{#if wl && wl.known > 0 && wl.lowest !== null && wl.highest !== null}
				<p>
					From {formatLoading(wl.lowest)} to {formatLoading(wl.highest)} over {count(wl.known)} with a
					known wing loading.
				</p>
				<BarTable
					caption="Highest wing loading by month"
					rowHeader="Month"
					valueHeader="Highest"
					extraHeader="Jumps"
					rows={wlRows}
				/>
			{/if}
			{#if wl && wl.unknown > 0}
				<p class="hint">
					{wl.known > 0 ? `${count(wl.unknown)} have none` : 'No jump has a wing loading yet'}: {missingText(
						wlMissing
					)}.
					{#if wlHelp.profile}<a href="/profile/preferences#weight-heading">Set your exit weight</a>{/if}{#if wlHelp.profile && wlHelp.gear}
						·
					{/if}{#if wlHelp.gear}<a href="/gear">Add canopy sizes under Gear</a>, and tick the main
						canopy on your jumps{/if}
				</p>
			{/if}
			<details>
				<summary>How this is calculated</summary>
				<p class="hint">
					Exit weight in pounds over the size of the main canopy recorded on the jump, in square
					feet{h.exit_weight
						? `; your usual exit weight is ${formatWeight(h.exit_weight.grams, h.exit_weight.unit)}`
						: ''}. A record, not advice.
				</p>
			</details>
		</section>

		<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)]" aria-labelledby="milestones-heading">
			<h2 id="milestones-heading">Milestones</h2>
			{#if !ms.ok}
				<FormError id="form-error-3" message={historyMessage(ms.reason)} />
			{:else if ms.items.length === 0}
				<p class="hint">Milestones appear here as you log jumps.</p>
			{:else}
				<ul class="milestones" aria-label="Milestones">
					{#each ms.items as m, i (i)}
						<li>
							<span class="when">{m.on ? formatDay(m.on) : 'No date'}</span>
							<span>{milestoneText(m)}{m.on ? '' : ', before you kept this logbook'}</span>
						</li>
					{/each}
				</ul>
				<p class="hint">
					Newest first.
					{#if ms.counted === 'with_prior'}
						Jump counts continue from your declared prior jump count; firsts and freefall hours
						count only the jumps recorded here.
					{:else if ms.counted === 'unchecked'}
						Jump counts are left out until your prior jump count agrees with your entries.
					{:else}
						Jump counts number your entries in date order.
					{/if}
					Only your five most recent first jumps at a new place are listed.
				</p>
			{/if}
		</section>

		<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)]">
		<h2>Equipment used</h2>
		{#if h.by_component.length === 0}
			<p class="hint">No jump records a component yet.</p>
		{:else}
			<ul class="results rows" aria-label="Equipment used">
				{#each h.by_component as use (use.component.id)}
					<li>
						<a class="title" href="/gear/{use.component.id}">{use.component.label}</a>
						<span class="meta"
							>{KIND_LABEL[use.component.kind] ?? use.component.kind}{use.component.archived
								? ', archived'
								: ''} · {count(use.jumps)} · last {formatDay(use.last_on)}</span
						>
					</li>
				{/each}
			</ul>
		{/if}
		<p class="hint">
			Counts only jumps where you ticked the component. Jumps without recorded gear and your prior jump
			count add no use.
		</p>
		</section>
	{/if}
{/if}

<style>
	/* Totals: the screen's one brand card. Its width sizes the total (below). */
	.hero {
		container-type: inline-size;
		margin: 0.5rem 0 1rem;
		padding: 1.1rem;
		border-radius: 22px;
		background: var(--brand);
		color: var(--brand-fg);
	}

	.hero :global(a) {
		color: var(--brand-fg);
	}

	.hero :global(.hint),
	.hero :global(.meta),
	.hero :global(dt) {
		color: var(--brand-muted);
	}

	/* At most about a quarter of the card's width, so six characters (12,345) still fit inside
	   it with large text on a small phone; at ordinary sizes that limit is never reached. */
	.big {
		margin: 0 0 0.35rem;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: min(3.4rem, 26cqi);
		line-height: 0.95;
		color: var(--highlight);
		font-variant-numeric: tabular-nums;
	}

	.section-heading {
		margin: 1.5rem 0 0.5rem;
	}

	.year-filter {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 0.75rem;
		margin: 0 0 1rem;
	}

	.year-filter .field {
		margin: 0;
	}

	.plain {
		border-collapse: collapse;
		margin-block: 0.5rem;
	}

	.plain caption {
		text-align: start;
		font-weight: 600;
		padding-block-end: 0.25rem;
	}

	.plain th,
	.plain td {
		padding: 0.25rem 1rem 0.25rem 0;
		text-align: start;
		border-block-end: 1px solid var(--border);
	}

	.plain .num {
		text-align: end;
		font-variant-numeric: tabular-nums;
	}

	.milestones {
		list-style: none;
		margin: 0.25rem 0 0.5rem;
		padding: 0;
		display: grid;
		gap: 0.3rem;
	}

	.milestones li {
		display: flex;
		flex-wrap: wrap;
		column-gap: 0.75rem;
	}

	/* The dates line up in a column; with large text the column is no wider than the list. */
	.milestones .when {
		min-width: min(11rem, 100%);
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
</style>
