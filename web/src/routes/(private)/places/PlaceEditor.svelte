<!--
	One place's "Edit" section. Every place has its own form (and its own form id), so each gets a
	component of its own; the page hands it the place as saved, and it keeps what was typed when a
	change is refused.
-->
<script lang="ts">
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { superForm } from 'sveltekit-superforms';
	import { valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import FormError from '#lib/ui/FormError.svelte';
	import { COUNTRY_OPTIONS } from '#lib/countries.ts';
	import { directoryMessage } from '#lib/features/explore/directory-messages.ts';
	import { placeError, placeForm } from '#lib/features/explore/place-form.ts';
	import type { PageData } from './$types';

	let { placeId, initial }: { placeId: string; initial: PageData['placeForms'][string] } = $props();

	// superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const edit = superForm(initial, { validators: valibotClient(placeForm), resetForm: false, onUpdated: ({ form }) => focusRefused(errorId, form) });
	const { form: values, errors, message, enhance } = edit;
	const error = $derived(
		directoryMessage($message && $message !== 'saved' ? $message : placeError($errors))
	);
	const errorId = $derived(`rename-error-${placeId}`);
	const describedby = $derived(error ? errorId : undefined);
</script>

<!-- Open again after a refused change, with what was typed, so it can be fixed. -->
<details open={Boolean(error)}>
	<summary>Edit</summary>
	<form method="POST" action="?/rename" class="form" novalidate use:enhance>
		<FormError id={errorId} message={error} />
		<input type="hidden" name="id" value={placeId} />
		<div class="field">
			<label for="name-{placeId}">Name</label>
			<input id="name-{placeId}" name="name" maxlength="120" bind:value={$values.name} aria-describedby={describedby} />
		</div>
		<div class="field">
			<label for="country-{placeId}">Country</label>
			<select id="country-{placeId}" name="country" bind:value={$values.country} aria-describedby={describedby}>
				{#each COUNTRY_OPTIONS as option (option.code)}
					<option value={option.code}>{option.name}</option>
				{/each}
			</select>
		</div>
		<div class="form-actions"><button class="btn preset-tonal" type="submit">Save changes</button></div>
	</form>
</details>
