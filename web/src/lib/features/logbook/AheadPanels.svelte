<script lang="ts">
	import DueList from '#lib/features/gear/DueList.svelte';
	import { formatRange, statusLabel } from '#lib/features/explore/listings.ts';
	import Meta from '#lib/ui/Meta.svelte';
	import type { PageData } from '../../../routes/(private)/jumps/$types';

	/**
	 * Gear and plans, each its own section, soonest first, only when something is due or
	 * coming: no empty reminder panels. Plans and saved events are managed from Me.
	 */
	let {
		due,
		coming,
		today
	}: {
		due: PageData['due'];
		coming: PageData['coming'];
		today: string;
	} = $props();
	const SECTION = 'panel mb-5 px-[0.9rem] py-3 text-[0.95rem]';
	const HEADING = 'mb-[0.35rem] mt-0 text-[1rem]';
	const MORE = 'mb-0 mt-[0.4rem]';
</script>

{#if due.length > 0}
	<section class={SECTION} aria-labelledby="due-heading">
		<h2 id="due-heading" class={HEADING}>Due soon</h2>
		<DueList items={due} {today} label="Due soon" />
		<p class={MORE}><a href="/gear">All gear dates</a></p>
	</section>
{/if}
{#if coming.length > 0}
	<section class={SECTION} aria-labelledby="coming-heading">
		<h2 id="coming-heading" class={HEADING}>Coming up</h2>
		<ol class="m-0 grid list-none gap-[0.4rem] p-0" aria-label="Coming up">
			{#each coming as item (item.kind + item.id)}
				{@const state = item.status ? statusLabel(item.status, false) : null}
				<li class="flex flex-wrap items-baseline gap-x-2">
					<a href={item.kind === 'plan' ? `/plans#plan-${item.id}` : `/events/${item.id}`}
						>{item.title}</a
					>
					<Meta small
						>{item.kind === 'plan' ? 'Your plan' : 'Saved event'} · {formatRange(
							item.starts_on,
							item.ends_on
						)}{item.place ? ` · ${item.place}` : ''}</Meta
					>
					{#if state}
						<span class="tag"
							>{item.kind === 'plan' ? `Listing ${state.toLowerCase()}` : state}</span
						>
					{/if}
				</li>
			{/each}
		</ol>
		<p class={MORE}><a href="/plans">Plans and saved events</a></p>
	</section>
{/if}
