<!--
	Decide one social report. Every report has its own form (and its own form id), so each gets a
	component of its own.
-->
<script lang="ts">
	import { defaults, superForm } from 'sveltekit-superforms';
	import { valibot, valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import FormError from '#lib/ui/FormError.svelte';
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { firstFieldError } from '#lib/forms/first-error.ts';
	import { decideForm } from '#lib/features/review/review-forms.ts';
	import { socialMessage } from '#lib/features/social/social.ts';

	let { reportId, decisions }: { reportId: string; decisions: [string, string][] } = $props();

	// superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const decide = superForm(defaults({ id: reportId, decision: (decisions[0]?.[0] ?? 'no_action') as 'no_action' }, valibot(decideForm)), {
		id: `decide-${reportId}`,
		validators: valibotClient(decideForm),
		onUpdated: ({ form }) => focusRefused(errorId, form)
	});
	const { form: values, errors, message, enhance } = decide;
	const error = $derived(socialMessage($message ?? firstFieldError($errors, ['decision', 'reason'])));
	const errorId = $derived(`decide-error-${reportId}`);
</script>

<form method="POST" action="?/decide" class="form" novalidate use:enhance>
	<FormError id={errorId} message={error} />
	<input type="hidden" name="id" value={reportId} />
	<div class="field">
		<label for="decision-{reportId}">Decision</label>
		<select id="decision-{reportId}" name="decision" bind:value={$values.decision}>
			{#each decisions as [value, label] (value)}
				<option {value}>{label}</option>
			{/each}
		</select>
	</div>
	<div class="field">
		<label for="reason-{reportId}">Reason (shown to the profile owner; required unless no action)</label>
		<input id="reason-{reportId}" name="reason" maxlength="1000" bind:value={$values.reason} aria-describedby={error ? errorId : undefined} />
	</div>
	<div class="form-actions"><button class="btn preset-filled-primary-500" type="submit">Record decision</button></div>
</form>
