<script lang="ts">
	import { formatRange } from '#lib/features/explore/listings.ts';

	/** The count and span of the matching jumps. */
	let {
		matched,
		freefall,
		clearable
	}: {
		matched: { jumps: number; first_on?: string | null; last_on?: string | null };
		freefall: string | null;
		/** Show "Clear filters" here (there are jumps listed to go back from). */
		clearable: boolean;
	} = $props();
	const n = (value: number) => value.toLocaleString('en-GB');
</script>

<!-- The plain surface: accent links on --surface-soft fail WCAG contrast. -->
<section class="panel mb-4 px-[0.9rem] py-3" aria-label="Matching jumps">
	<p class="m-0">
		<strong>{n(matched.jumps)} {matched.jumps === 1 ? 'jump matches' : 'jumps match'}</strong>
		{#if matched.first_on && matched.last_on}
			· {formatRange(matched.first_on, matched.last_on)}{/if}
		{#if freefall}· {freefall}{/if}
	</p>
	{#if clearable}<p class="mx-0 mb-0 mt-1"><a href="/jumps">Clear filters</a></p>{/if}
</section>
