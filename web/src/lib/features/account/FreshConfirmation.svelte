<!--
	A fresh confirmation inside a form (design 3.4): a button that emails a code to the person's
	own address and a field for that code. The button submits a CodeRequestForm with the same
	`id`, placed before this form (plain posts; no script needed). Once a code was sent, the
	code field takes focus and its description says where the code went.
-->
<script lang="ts">
	let {
		id,
		codeSent,
		email,
		focusCode = false,
		code = $bindable(),
		describedBy
	}: {
		/** Prefix for element ids, unique on the page. */
		id: string;
		codeSent: boolean;
		email: string;
		/** Just sent, with nothing else to report: move focus to the code field. */
		focusCode?: boolean;
		/** The code field's value, for a parent that keeps form state (Superforms: bind to `$form.code`). */
		code?: string;
		/** More ids describing the code field, such as the form's FormError. */
		describedBy?: string;
	} = $props();

	/** After "Email me a code", the next thing to do is type the code. */
	function focusNow(input: HTMLInputElement) {
		input.focus({ preventScroll: true });
		input.scrollIntoView({ block: 'center' });
	}
</script>

<div class="field">
	<p class="hint" id="{id}-code-hint">
		{#if codeSent}
			We sent a code to <span class="wrap-anywhere">{email}</span>. It works once, for a few minutes.
		{:else}
			We email a code to <span class="wrap-anywhere">{email}</span> to confirm it is you.
		{/if}
	</p>
	<button class="btn preset-tonal" type="submit" form="{id}-send">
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
		aria-describedby={describedBy ? `${id}-code-hint ${describedBy}` : `${id}-code-hint`}
		bind:value={code}
		{@attach focusCode ? focusNow : undefined}
	/>
</div>
