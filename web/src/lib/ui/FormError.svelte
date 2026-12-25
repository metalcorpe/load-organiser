<!--
	A form's error message: the one slot every form shows its problem in (field errors from the
	schema, or what the server said). Renders nothing without a message; `role="alert"` so a
	screen reader announces it when it appears.
-->
<script lang="ts">
	let { message, id }: { message?: string; id: string } = $props();
</script>

{#if message}
	<p class="form-error" role="alert" {id}>{message}</p>
{/if}
