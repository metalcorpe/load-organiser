<script lang="ts">
	import type { Action } from 'svelte/action';
	import type { InferOutput } from 'valibot';
	import FormError from '#lib/ui/FormError.svelte';
	import type { deleteComponentForm } from '#lib/features/gear/gear-forms.ts';

	/** Archiving (kept, out of the current list) and deleting (gone, with its history). */
	let {
		fields = $bindable(),
		component: c,
		error,
		archiveError,
		enhance = () => {}
	}: {
		fields: InferOutput<typeof deleteComponentForm>;
		component: { archived: boolean; version: number };
		error: string | undefined;
		archiveError: string | undefined;
		enhance?: Action<HTMLFormElement>;
	} = $props();
</script>

<h2>{c.archived ? 'Restore' : 'Archive'}</h2>
<p class="hint">
	{c.archived
		? 'Restoring puts it back in your current gear list.'
		: 'Archived gear keeps its history; archiving takes it out of its rig today.'}
</p>
<!-- Archive and remove-entry are one-button posts with no fields: plain form actions. -->
<FormError id="archive-error" message={archiveError} />
<form method="POST" action="?/archive">
	<input type="hidden" name="version" value={c.version} />
	<input type="hidden" name="archived" value={c.archived ? 'false' : 'true'} />
	<button class="btn preset-tonal" type="submit">{c.archived ? 'Restore' : 'Archive'}</button>
</form>

<h2>Delete</h2>
<form method="POST" action="?/delete" class="form" novalidate use:enhance>
	<FormError id="delete-error" message={error} />
	<input type="hidden" name="version" value={c.version} />
	<label class="choice"><input type="checkbox" name="confirm" bind:checked={fields.confirm} aria-describedby={error ? 'delete-error' : undefined} /> Delete this item, its service entries and history</label>
	<div class="form-actions"><button class="btn preset-filled-error-500" type="submit">Delete permanently</button></div>
</form>
