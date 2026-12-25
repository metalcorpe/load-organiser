<script lang="ts">
	import { superForm } from 'sveltekit-superforms';
	import { valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import Notice from '#lib/ui/Notice.svelte';
	import FormError from '#lib/ui/FormError.svelte';
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { revokeAllForm } from '#lib/features/account/revoke-all.ts';
	import { deleteAccountError, deleteAccountForm } from '#lib/features/account/delete-account.ts';
	import CodeRequestForm from '#lib/components/CodeRequestForm.svelte';
	import FreshConfirmation from '#lib/components/FreshConfirmation.svelte';
	import { authMessage } from '#lib/auth-messages.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const account = $derived(data.account);
	const errorFor = (name: string) =>
		form && form.form === name && 'error' in form ? authMessage(form.error) : undefined;
	const codeSentFor = (name: string) =>
		Boolean(form && form.form === name && 'codeSent' in form && form.codeSent);
	// Delete account: one schema for the action and the page; without script it is a plain post.
	// superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const del = superForm(data.deleteForm, { validators: valibotClient(deleteAccountForm) });
	const { form: deleteData, errors: deleteErrors, message: deleteMessage, enhance: deleteEnhance } = del;
	// A code typed while the form is refused for another reason (the box) was sent: say so.
	const typedCodeRefused = $derived(Boolean($deleteErrors.confirm?.length && $deleteData.code?.trim()));
	const deleteError = $derived.by(() => {
		const key = $deleteMessage ?? deleteAccountError($deleteErrors);
		return key ? authMessage(key) : undefined;
	});
	// Sign out everywhere: the same, with only the code. A failed "Email me a code" (a plain post)
	// reports through this form too, as its error always did.
	// svelte-ignore state_referenced_locally
	const revoke = superForm(data.revokeForm, { validators: valibotClient(revokeAllForm), onUpdated: ({ form }) => focusRefused('revoke-error', form) });
	const { form: revokeData, errors: revokeErrors, message: revokeMessage, enhance: revokeEnhance } = revoke;
	const revokeError = $derived.by(() => {
		const key = $revokeMessage ?? $revokeErrors.code?.[0] ?? (form && form.form === 'revokeAll' && 'error' in form ? form.error : undefined);
		return key ? authMessage(key) : undefined;
	});
	const expires = $derived(
		new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(
			new Date(account.sessionExpiresAt)
		)
	);
</script>

<svelte:head>
	<title>Account and security · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p><a href="/profile">Me</a></p>
<h1>Account and security</h1>
<p class="lede">
	How you sign in, and the account itself. Each change here asks for a code we email you.
</p>

<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)]" aria-labelledby="account-heading">
	<h2 id="account-heading">Account</h2>
	<dl>
		<dt>Signed in as</dt>
		<dd data-testid="account-email">{account.email}</dd>
		{#if account.displayName}
			<dt>Name</dt>
			<dd>{account.displayName}</dd>
		{/if}
		<dt>Signs in with</dt>
		<dd>Google or a code emailed to this address</dd>
		<dt>Session ends</dt>
		<dd>
			{expires} UTC
			<span class="hint">(after 30 days without use, and at most 90 days after you signed in)</span>
		</dd>
	</dl>
</section>


<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)]" aria-labelledby="everywhere-heading">
	<h2 id="everywhere-heading">Sign out everywhere</h2>
	<p>
		Ends every session for this account, including this one. Confirm with a code we email you.
	</p>
	<CodeRequestForm id="revoke" form="revokeAll" />
	<form method="POST" action="?/revokeAll" class="form" novalidate use:revokeEnhance>
		<FormError id="revoke-error" message={revokeError} />
		<FreshConfirmation
			id="revoke"
			codeSent={codeSentFor('revokeAll') || Boolean($revokeMessage)}
			focusCode={codeSentFor('revokeAll') && !revokeError}
			email={account.email}
			bind:code={$revokeData.code}
			describedBy={revokeError ? 'revoke-error' : undefined}
		/>
		<div class="form-actions">
			<button class="btn preset-tonal" type="submit">Sign out everywhere</button>
		</div>
	</form>
</section>

<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)]" aria-labelledby="delete-heading">
	<h2 id="delete-heading">Delete account</h2>
	<p>
		Deletes this account now, with your logbook, gear, places, history, saved listings, plans,
		public profile, follows, blocks, shared jumps and reports you made about profiles or posts.
		Every session ends. This cannot be undone; <a href="/profile/data">export your records</a> first
		if you want a copy.
	</p>
	<p class="hint">
		Suggestions, corrections, problem reports and feedback you sent are kept without your name, including what you
		wrote. People who already saw or copied something you shared publicly keep their copy.
		<a href="/privacy#deletion">More about what deletion removes and keeps</a>.
	</p>
	<CodeRequestForm id="delete" form="deleteAccount" />
	<form method="POST" action="?/deleteAccount" class="form" novalidate use:deleteEnhance>
		<FormError id="delete-error" message={deleteError} />
		<FreshConfirmation
			id="delete"
			codeSent={codeSentFor('deleteAccount') || Boolean($deleteMessage) || typedCodeRefused}
			focusCode={codeSentFor('deleteAccount') && !deleteError}
			email={account.email}
			bind:code={$deleteData.code}
			describedBy={deleteError ? 'delete-error' : undefined}
		/>
		<label class="choice"
			><input
				type="checkbox"
				name="confirm"
				bind:checked={$deleteData.confirm}
				aria-describedby={deleteError ? 'delete-error' : undefined}
			/> Delete my account and records</label
		>
		<div class="form-actions">
			<button class="btn preset-filled-error-500" type="submit">Delete account</button>
		</div>
	</form>
</section>

<style>
	.card {
		border: 1px solid transparent;
		box-shadow: var(--shadow-card);
		border-radius: var(--radius);
		background: var(--surface);
		padding: 1rem;
		margin: 1rem 0;
	}

	h2 {
		font-size: 1.1rem;
		margin: 0 0 0.5rem;
	}

	dl {
		display: grid;
		gap: 0.1rem;
		margin: 0 0 1rem;
	}

	/* Two columns only where there is room; narrow screens stack, as everywhere (app.css). */
	@media (min-width: 30.0625rem) {
		dl {
			grid-template-columns: max-content 1fr;
			gap: 0.35rem 1rem;
		}
	}

	dt {
		color: var(--muted);
	}

	dd {
		margin: 0;
	}
</style>
