<!--
	One plan's "Edit or delete" section. Every plan has its own form (and its own form id), so each
	gets a component of its own; the page hands it the plan as saved, and it keeps what was typed
	when a change is refused. Deleting is a plain one-button post.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { superForm } from 'sveltekit-superforms';
	import { valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import FormError from '#lib/ui/FormError.svelte';
	import { planError, planForm } from '#lib/features/explore/plan-form.ts';
	import { listingMessage } from '#lib/features/explore/listings.ts';
	import type { PageData } from './$types';

	let {
		planId,
		initial,
		children
	}: { planId: string; initial: PageData['planForms'][string]; children?: Snippet } = $props();

	// superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const edit = superForm(initial, { validators: valibotClient(planForm), resetForm: false, onUpdated: ({ form }) => focusRefused(errorId, form) });
	const { form: values, errors, message, enhance } = edit;
	const error = $derived.by(() => {
		const key = $message && $message !== 'saved' ? $message : planError($errors);
		return listingMessage(key);
	});
	const errorId = $derived(`update-error-${planId}`);
	const describedby = $derived(error ? errorId : undefined);
</script>

<!-- Open again after a refused change, with what was typed, so it can be fixed. -->
<details open={Boolean(error)}>
	<summary>Edit or delete</summary>
	<form method="POST" action="?/update" class="form" novalidate use:enhance>
		<FormError id={errorId} message={error} />
		<input type="hidden" name="id" value={planId} />
		<div class="field">
			<label for="title-{planId}">Title</label>
			<input
				id="title-{planId}"
				name="title"
				maxlength="120"
				bind:value={$values.title}
				aria-describedby={describedby}
			/>
		</div>
		<div class="dates">
			<div class="field">
				<label for="start-{planId}">First day</label>
				<input
					id="start-{planId}"
					name="starts_on"
					type="date"
					bind:value={$values.starts_on}
					aria-describedby={describedby}
				/>
			</div>
			<div class="field">
				<label for="end-{planId}">Last day</label>
				<input
					id="end-{planId}"
					name="ends_on"
					type="date"
					bind:value={$values.ends_on}
					aria-describedby={describedby}
				/>
			</div>
		</div>
		<div class="field">
			<label for="note-{planId}">Note</label>
			<textarea
				id="note-{planId}"
				name="note"
				maxlength="500"
				rows="2"
				bind:value={$values.note}
				aria-describedby={describedby}
			></textarea>
		</div>
		<div class="form-actions">
			<button class="btn preset-filled-primary-500" type="submit">Save changes</button>
		</div>
	</form>
	{@render children?.()}
</details>

<style>
	.dates {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
		gap: 1rem;
	}

	details {
		flex-basis: 100%;
	}
</style>
