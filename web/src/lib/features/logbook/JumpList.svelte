<script lang="ts">
	import Meta from '#lib/ui/Meta.svelte';
	import PageTitle from '#lib/ui/PageTitle.svelte';
	import { formatDay } from '#lib/features/explore/listings.ts';
	import { formatLoading } from '#lib/features/gear/wing-loading.ts';
	import { JUMP_TYPE_LABEL } from '#lib/features/logbook/jumps.ts';
	import type { PageData } from '../../../routes/(private)/jumps/$types';

	/** The jumps of this page, newest first, each row one tap target; wing loading where there is one. */
	let {
		heading,
		items,
		selectHref,
		loadingNote,
		loadingHelp
	}: {
		heading: string;
		items: Extract<PageData['page'], { ok: true }>['items'];
		/** Where "Select jumps to change" goes: the same filters, in select mode. */
		selectHref: string;
		/** What the rows without a wing loading lack, said once under the list. */
		loadingNote: { count: number; text: string } | null;
		loadingHelp: { profile: boolean; gear: boolean };
	} = $props();
</script>

<div class="flex flex-wrap items-baseline justify-between gap-x-4">
	<h2 class="mb-2 mt-0 text-[1.15rem]">{heading}</h2>
	<a href={selectHref}>Select jumps to change</a>
</div>
<ul class="m-0 grid list-none gap-2 p-0" aria-label="Jumps">
	{#each items as jump (jump.id)}
		<!-- The number tile grows with large text instead of breaking "214" in two. -->
		<li
			class="panel relative grid grid-cols-[minmax(3rem,max-content)_minmax(0,1fr)] items-center gap-[0.8rem] px-3 py-[0.6rem]"
		>
			<span
				class="grid min-h-[2.8rem] place-items-center rounded-xl bg-surface-soft px-[0.35rem] font-heading font-bold wrap-normal"
				aria-hidden="true">{jump.jump_number ?? '–'}</span
			>
			<span class="grid min-w-0 gap-[0.1rem]">
				<!-- The whole row is one tap target. -->
				<PageTitle
					href="/jumps/{jump.id}"
					class="after:absolute after:inset-0 after:rounded-card after:content-['']"
					>{formatDay(jump.jumped_on)}{jump.jump_number ? ` · #${jump.jump_number}` : ''}</PageTitle
				>
				<Meta small
					>{JUMP_TYPE_LABEL[jump.jump_type]} · {jump.location.name ?? 'Dropzone no longer listed'}{jump
						.location.kind === 'place'
						? ' (private place)'
						: ''}{jump.aircraft ? ` · ${jump.aircraft}` : ''}{jump.wing_loading.value !== null
						? ` · wing loading ${formatLoading(jump.wing_loading.value)}`
						: ''}</Meta
				>
				{#if jump.components.length > 0}
					<Meta small>Gear: {jump.components.map((c) => c.label).join(', ')}</Meta>
				{/if}
			</span>
		</li>
	{/each}
</ul>
{#if loadingNote}
	<p class="hint">
		No wing loading for {loadingNote.count}
		{loadingNote.count === 1 ? 'jump' : 'jumps'} here: {loadingNote.text}.
		{#if loadingHelp.profile}<a href="/profile/preferences#weight-heading">Set your exit weight</a>{/if}{#if loadingHelp.profile && loadingHelp.gear}
			·
		{/if}{#if loadingHelp.gear}<a href="/gear">Add canopy sizes under Gear</a>{/if}
	</p>
{/if}
