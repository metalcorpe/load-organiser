<script lang="ts">
	import { formatDay } from '#lib/features/explore/listings.ts';

	/** The screen's one brand card: the totals and the main action, logging a jump. */
	let {
		lifetime,
		recorded,
		lastJumpOn,
		recent,
		continueFrom
	}: {
		/** Everything counted, including prior jumps; the entries recorded here when unknown. */
		lifetime: number;
		recorded: number;
		lastJumpOn: string | null | undefined;
		/** The places of the newest jumps, newest first: the first is the main button's place. */
		recent: { kind: 'venue' | 'place'; id: string; name: string }[];
		/** The newest jump, when the main button continues from it. */
		continueFrom: string | null;
	} = $props();
	const n = (value: number) => value.toLocaleString('en-GB');
	const pick = (loc: { kind: 'venue' | 'place'; id: string }) => `/jumps/new?${loc.kind}=${loc.id}`;
	const first = $derived(recent[0] ?? null);
	// A pill on the brand colour, a 44px target.
	const CHIP =
		'inline-flex min-h-[44px] items-center rounded-full border border-[color:color-mix(in_srgb,var(--brand-fg)_30%,transparent)] px-[0.9rem] text-brand-fg no-underline';
</script>

<!-- Its width sizes the total (the number's font size is a share of it). -->
<section
	class="card @container mb-5 mt-1 grid gap-[0.9rem] rounded-[22px] bg-brand p-[1.1rem] text-brand-fg"
	aria-label="Totals and log a jump"
>
	<!-- With large text the dates move under the total; no number or word breaks in two. -->
	<div class="flex flex-wrap items-end justify-between gap-3">
		<p class="m-0 flex flex-wrap items-baseline gap-[0.4rem]">
			<!-- At most about a quarter of the card's width, so six characters (12,345) still fit
			     inside it with large text on a small phone; at ordinary sizes that is never reached. -->
			<span
				class="font-heading text-[length:min(3.6rem,26cqi)] font-bold leading-[0.9] text-highlight tabular-nums"
				>{n(lifetime)}</span
			>
			<!-- With large text "jumps" moves under the number. -->
			<span class="font-heading text-[1.1rem] font-semibold text-brand-muted"
				>{lifetime === 1 ? 'jump' : 'jumps'}</span
			>
		</p>
		<div class="grid justify-items-end text-right text-[0.85rem] text-brand-muted">
			<p class="m-0">
				{n(recorded)}
				{recorded === 1 ? 'jump' : 'jumps'} recorded here.
			</p>
			{#if lastJumpOn}<p class="m-0">Last: {formatDay(lastJumpOn)}</p>{/if}
		</div>
	</div>
	{#if first}
		{#if continueFrom}
			<a class="btn preset-filled-primary-500 min-h-[52px] w-full rounded-full" href="{pick(first)}&from={continueFrom}">Log the next jump at {first.name}</a>
		{:else}
			<a class="btn preset-filled-primary-500 min-h-[52px] w-full rounded-full" href={pick(first)}>Log a jump at {first.name}</a>
		{/if}
		<p class="m-0 flex flex-wrap gap-2">
			{#each recent.slice(1) as loc (loc.kind + loc.id)}
				<a class={CHIP} href={pick(loc)}>{loc.name}</a>
			{/each}
			<a class={CHIP} href="/jumps/new">Other place</a>
		</p>
	{:else}
		<a class="btn preset-filled-primary-500 min-h-[52px] w-full rounded-full" href="/jumps/new">Log your first jump</a>
	{/if}
</section>
