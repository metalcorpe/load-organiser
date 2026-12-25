<script lang="ts">
	import FormError from '#lib/ui/FormError.svelte';

	/** "Undo this change": the latest change of many jumps, while it can still be undone. */
	let {
		batch,
		error = undefined
	}: {
		batch: { batch_id: string; changed: number; undo_until: string };
		/** Why the last undo was refused, if it was. */
		error?: string;
	} = $props();
	const undoUntil = (instant: string) =>
		new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(
			new Date(instant)
		);
</script>

<section class="panel mb-5 px-[0.9rem] py-3" aria-labelledby="undo-heading">
	<h2 id="undo-heading" class="mb-2 mt-0 text-[1rem]">Your last change of many jumps</h2>
	<p class="mb-2 mt-0">
		It changed {batch.changed}
		{batch.changed === 1 ? 'jump' : 'jumps'}. You can undo it until
		{undoUntil(batch.undo_until)}, or until your next change of many jumps. Jumps you
		edited since are left as they are.
	</p>
	<FormError id="undo-error" message={error} />
	<form method="POST" action="?/undo">
		<input type="hidden" name="batch_id" value={batch.batch_id} />
		<button class="btn preset-tonal" type="submit">Undo this change</button>
	</form>
</section>
