<!--
	Resolve one submission: a note to the sender and an Accept / Decline button (the button
	pressed is the outcome). Every submission has its own form (and its own form id), so each
	gets a component of its own.
-->
<script lang="ts">
	import { defaults, superForm } from 'sveltekit-superforms';
	import { valibot, valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import FormError from '#lib/ui/FormError.svelte';
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { resolveForm, reviewFormError } from '#lib/features/review/review-forms.ts';
	import { reviewMessage } from '#lib/review-messages.ts';

	let { id, version }: { id: string; version: number } = $props();

	// superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const resolve = superForm(defaults({ id }, valibot(resolveForm)), {
		id: `resolve-${id}`,
		validators: valibotClient(resolveForm),
		onUpdated: ({ form }) => focusRefused(errorId, form)
	});
	const { form: values, errors, message, enhance } = resolve;
	const error = $derived(reviewMessage($message && $message !== 'done' ? $message : reviewFormError($errors, ['note'])));
	const errorId = $derived(`resolve-error-${id}`);
</script>

<form method="POST" action="?/resolve" class="form resolve" novalidate use:enhance>
	<FormError id={errorId} message={error} />
	<input type="hidden" name="id" value={id} />
	<input type="hidden" name="version" value={version} />
	<div class="field">
		<label for="note-{id}">Note to the sender (optional)</label>
		<input id="note-{id}" name="note" maxlength="280" bind:value={$values.note} aria-describedby={error ? errorId : undefined} />
	</div>
	<div class="form-actions">
		<button class="btn preset-filled-primary-500" type="submit" name="outcome" value="accepted">Accept</button>
		<button class="btn preset-tonal" type="submit" name="outcome" value="declined">Decline</button>
	</div>
</form>

<style>
	.resolve {
		flex-basis: 100%;
	}
</style>
