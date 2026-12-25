<script lang="ts">
	import type { HTMLTextareaAttributes } from 'svelte/elements';

	/**
	 * A textarea that keeps both the saved text and early typing.
	 *
	 * The server renders `initial` as the content, so forms work without JavaScript and an
	 * early submit never posts an empty field. `bind:value` lets Svelte keep text typed before
	 * hydration (it compares the field's value with its default when hydrating).
	 * A form store can own the text instead: `bind:value={$form.notes}`, with no `initial`.
	 */
	let {
		initial = '',
		value = $bindable(),
		...rest
	}: { initial?: string | null; value?: string } & HTMLTextareaAttributes = $props();
	// Without a bound value the field starts from `initial` and then owns its text.
	// svelte-ignore state_referenced_locally
	value ??= initial ?? '';
</script>

<textarea {...rest} bind:value></textarea>
