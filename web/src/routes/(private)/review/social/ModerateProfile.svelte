<!--
	Change one reported profile's restrictions. Every report has its own form (and its own form
	id), so each gets a component of its own.
-->
<script lang="ts">
	import { defaults, superForm } from 'sveltekit-superforms';
	import { valibot, valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import FormError from '#lib/ui/FormError.svelte';
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { firstFieldError } from '#lib/forms/first-error.ts';
	import { moderateForm } from '#lib/features/review/review-forms.ts';
	import { socialMessage } from '#lib/features/social/social.ts';

	let {
		reportId,
		handle,
		hidden,
		restricted
	}: { reportId: string; handle: string; hidden: boolean; restricted: boolean } = $props();

	// superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const moderate = superForm(defaults({ handle, hidden, restricted }, valibot(moderateForm)), {
		id: `moderate-${reportId}`,
		validators: valibotClient(moderateForm),
		resetForm: false,
		onUpdated: ({ form }) => focusRefused(errorId, form)
	});
	const { form: values, errors, message, enhance } = moderate;
	const error = $derived(
		socialMessage($message && $message !== 'updated' ? $message : firstFieldError($errors, ['reason']))
	);
	const errorId = $derived(`moderate-error-${reportId}`);
</script>

<form method="POST" action="?/moderate" class="form" novalidate use:enhance>
	<FormError id={errorId} message={error} />
	{#if $message === 'updated'}<p role="status" class="ok">Updated.</p>{/if}
	<input type="hidden" name="report" value={reportId} />
	<input type="hidden" name="handle" value={handle} />
	<label class="choice"><input type="checkbox" name="hidden" bind:checked={$values.hidden} /> Keep hidden</label>
	<label class="choice"><input type="checkbox" name="restricted" bind:checked={$values.restricted} /> Keep publishing restricted</label>
	<div class="field">
		<label for="mod-{reportId}">Reason for the change</label>
		<input id="mod-{reportId}" name="reason" maxlength="1000" bind:value={$values.reason} aria-describedby={error ? errorId : undefined} />
	</div>
	<div class="form-actions"><button class="btn preset-tonal" type="submit">Update restrictions</button></div>
</form>
