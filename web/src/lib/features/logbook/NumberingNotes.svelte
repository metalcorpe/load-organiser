<script lang="ts">
	import { formatDay } from '#lib/features/explore/listings.ts';
	import type { PageData } from '../../../routes/(private)/jumps/$types';

	/** Gaps and repeats in the jumper's own numbering, said once above the list. */
	let { numbering }: { numbering: PageData['numbering'] } = $props();
</script>

<section
	class="mb-5 rounded-card bg-surface-soft px-[0.9rem] py-3 text-[0.95rem]"
	aria-labelledby="numbering-heading"
>
	<h2 id="numbering-heading" class="mb-1 mt-0 text-[1rem]">Jump numbers to check</h2>
	<ul class="m-0 pl-[1.1rem]">
		{#each numbering.notes as note (note.text)}
			<li>
				{#if note.kind === 'gap'}
					{note.text}, between <a href="/jumps/{note.before.id}">#{note.before.number}</a> and
					<a href="/jumps/{note.after.id}">#{note.after.number}</a>.
				{:else}
					{note.text}:
					{#each note.jumps as jump, i (jump.id)}{i > 0 ? ', ' : ''}<a href="/jumps/{jump.id}"
							>{formatDay(jump.jumped_on)}</a
						>{/each}.
				{/if}
			</li>
		{/each}
	</ul>
	{#if numbering.more}<p class="mb-0 mt-1">{numbering.more}</p>{/if}
</section>
