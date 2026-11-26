<!--
	A fresh confirmation inside a form (design 3.4). Signed in through the provider: a button
	that emails a code to the person's own address (it submits the same form to `?/sendCode`)
	and a field for that code. Legacy sessions: the password, as before.
-->
<script lang="ts">
	let {
		id,
		form,
		provider,
		codeSent,
		email
	}: {
		/** Prefix for element ids, unique on the page. */
		id: string;
		/** The form's name, sent to `?/sendCode` so the answer lands on the right form. */
		form: string;
		provider: boolean;
		codeSent: boolean;
		email: string;
	} = $props();
</script>

{#if provider}
	<div class="field">
		<p class="hint" id="{id}-code-hint">
			{#if codeSent}
				We sent a code to {email}. It works once, for a few minutes.
			{:else}
				We email a code to {email} to confirm it is you.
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
{:else}
	<div class="field">
		<label for="{id}-password">Password</label>
		<input
			id="{id}-password"
			name="password"
			type="password"
			autocomplete="current-password"
			required
			maxlength="1024"
		/>
	</div>
{/if}
