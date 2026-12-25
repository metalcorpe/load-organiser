<!--
	Block one person from a list row. Every row has its own form (and its own form id), so each
	gets a component of its own.
-->
<script lang="ts">
	import { defaults, superForm } from 'sveltekit-superforms';
	import { valibot, valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import FormError from '#lib/ui/FormError.svelte';
	import { blockForm } from '#lib/features/social/social-forms.ts';
	import { socialMessage } from '#lib/features/social/social.ts';

	let { handle, verified }: { handle: string; verified: boolean } = $props();

	// superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const block = superForm(defaults({ handle }, valibot(blockForm)), {
		id: `block-${handle}`,
		validators: valibotClient(blockForm),
		onUpdated: ({ form }) => focusRefused(errorId, form)
	});
	const { form: values, errors, message, enhance } = block;
	const error = $derived(socialMessage($message ?? $errors.confirm?.[0]));
	const errorId = $derived(`block-error-${handle}`);
</script>

<details>
	<summary>Block @{handle}</summary>
	<form method="POST" action="?/block" class="form" novalidate use:enhance>
		<FormError id={errorId} message={error} />
		<input type="hidden" name="handle" value={handle} />
		<label class="choice"
			><input type="checkbox" name="confirm" bind:checked={$values.confirm} aria-describedby={error ? errorId : undefined} /> Block @{handle}</label
		>
		<p class="hint">
			Removes follows both ways; while signed in, neither of you can see or find the other.
			Anything shared publicly stays visible to people who are not signed in. They are not told.
		</p>
		<button class="btn preset-filled-error-500" disabled={!verified}>Block</button>
	</form>
</details>
