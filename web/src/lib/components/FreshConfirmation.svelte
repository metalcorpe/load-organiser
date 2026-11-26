<!--
	A fresh confirmation inside a form (design 3.4): a button that emails a code to the person's
	own address (it submits the same form to `?/sendCode`, so it works without script) and a
	field for that code.
-->
<script lang="ts">
	let {
		id,
		form,
		codeSent,
		email
	}: {
		/** Prefix for element ids, unique on the page. */
		id: string;
		/** The form's name, sent to `?/sendCode` so the answer lands on the right form. */
		form: string;
		codeSent: boolean;
		email: string;
	} = $props();
</script>

<div class="field">
	<p class="hint" id="{id}-code-hint">
		{#if codeSent}
			We sent a code to <span class="wrap-anywhere">{email}</span>. It works once, for a few minutes.
		{:else}
			We email a code to <span class="wrap-anywhere">{email}</span> to confirm it is you.
		{/if}
	</p>
	<button class="button secondary" type="submit" formaction="?/sendCode" name="for" value={form}>
		{codeSent ? 'Email me a new code' : 'Email me a code'}
	</button>
</div>
<div class="field">
	<label for="{id}-code">Code from the email</label>
	<input
		id="{id}-code"
		name="code"
		type="text"
		inputmode="numeric"
		autocomplete="one-time-code"
		maxlength="16"
		aria-describedby="{id}-code-hint"
	/>
</div>
