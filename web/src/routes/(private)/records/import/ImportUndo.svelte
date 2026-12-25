<!--
	One import's "undo" box. Every import has its own form (and its own form id), so each gets a
	component of its own; the page hands it the import's id and the dates the label needs.
-->
<script lang="ts">
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { superForm } from 'sveltekit-superforms';
	import { valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import FormError from '#lib/ui/FormError.svelte';
	import { importMessage } from '#lib/features/records/imports.ts';
	import { undoImportForm } from '#lib/features/records/record-forms.ts';
	import type { PageData } from './$types';

	let {
		importId,
		initial,
		deleting,
		when,
		verified
	}: {
		importId: string;
		initial: PageData['undoForms'][string];
		deleting: string;
		when: string;
		verified: boolean;
	} = $props();

	// superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const undo = superForm(initial, { validators: valibotClient(undoImportForm), resetForm: false, onUpdated: ({ form }) => focusRefused(errorId, form) });
	const { form: values, errors, message, enhance } = undo;
	const error = $derived(importMessage($message ?? $errors.confirm?.[0]));
	const errorId = $derived(`undo-error-${importId}`);
</script>

<form method="POST" action="?/undo" class="form undo" novalidate use:enhance>
	<FormError id={errorId} message={error} />
	<input type="hidden" name="id" value={importId} />
	<label class="choice"
		><input
			type="checkbox"
			name="confirm"
			bind:checked={$values.confirm}
			aria-describedby={error ? `${errorId} undo_hint_${importId}` : `undo_hint_${importId}`}
		/>
		Delete the {deleting} from the import of {when}</label
	>
	<p class="hint" id="undo_hint_{importId}">
		Every jump this import added is deleted, even if you edited it since, with the new private
		places nothing else uses. This cannot be reversed.
	</p>
	<div class="form-actions">
		<button class="btn preset-filled-error-500" type="submit" disabled={!verified}
			>Undo the import of {when}</button
		>
	</div>
</form>

<style>
	.undo {
		margin: 0.5rem 0 0;
		gap: 0.5rem;
	}
</style>
