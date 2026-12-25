<script lang="ts">
	import Notice from '#lib/ui/Notice.svelte';
	import FormError from '#lib/ui/FormError.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const sent = $derived(Boolean((form && 'sent' in form && form.sent) || data.codeEmail));
	const email = $derived((form && 'email' in form ? form.email : data.codeEmail) ?? '');
	const error = $derived(form && 'error' in form ? form.error : undefined);
	// Neon's request stays in the address of every form, so the page that answers a form
	// (and any reload of it) still has it.
	const action = (name: string, step = '') => `?/${name}&${data.query ?? ''}${step}`;
	const MESSAGES: Record<string, string> = {
		email: 'Enter a valid email address.',
		code: 'That code did not work. Check it, or ask for a new one.',
		code_expired: 'That code has expired. Ask for a new one.',
		attempts: 'Too many wrong codes. Ask for a new one.',
		limited: 'Too many codes were asked for just now. Wait a few minutes, then try again.',
		unavailable: 'The sign-in service could not be reached. Try again shortly.',
		expired: 'This sign-in took too long. Start again.'
	};
	const message = $derived(error ? MESSAGES[error] : undefined);
	const google = $derived(`/sign-in/neon/google?q=${encodeURIComponent(data.query ?? '')}`);
</script>

<svelte:head>
	<title>Sign in · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<h1>Sign in or join</h1>

{#if data.expired || error === 'expired'}
	<Notice title="Sign-in expired" tone="warn">
		<p>This sign-in link is no longer valid. <a href="/auth/start" data-sveltekit-reload>Start again</a>.</p>
	</Notice>
{:else}
	{#if data.googleFailed}
		<Notice title="Google sign-in did not finish" tone="warn">
			<p>Try again, or use an email code.</p>
		</Notice>
	{/if}

	<FormError id="neon-error" {message} />

	{#if !sent}
		<p class="lede">Use Google or your email address. The first sign-in creates your account; if you already
			have one, use the address it was made with.</p>
		<p><a class="btn preset-filled-primary-500" href={google}>Continue with Google</a></p>

		<form method="POST" action={action('sendCode')} class="form" novalidate>
			<input type="hidden" name="q" value={data.query} />
			<div class="field">
				<label for="email">Email</label>
				<input
					id="email"
					name="email"
					type="email"
					autocomplete="email"
					required
					maxlength="254"
					defaultValue={email}
					aria-invalid={error === 'email' ? 'true' : undefined}
					aria-describedby={error === 'email' ? 'neon-error' : undefined}
				/>
			</div>
			<div class="form-actions">
				<button class="btn preset-filled-primary-500" type="submit">Email me a code</button>
			</div>
		</form>
	{:else}
		<p class="lede">
			Check <span class="wrap-anywhere">{email}</span> for a sign-in code (also the spam folder). It works for
			about 5 minutes.
		</p>
		{#if data.resent}<p role="status">We sent a new code. Use the newest one.</p>{/if}
		<form method="POST" action={action('verifyCode', '&step=code')} class="form" novalidate>
			<input type="hidden" name="q" value={data.query} />
			<input type="hidden" name="email" value={email} />
			<div class="field">
				<label for="code">Code</label>
				<input
					id="code"
					name="code"
					inputmode="numeric"
					autocomplete="one-time-code"
					required
					maxlength="12"
					aria-invalid={error === 'code' ? 'true' : undefined}
					aria-describedby={error === 'code' ? 'neon-error' : undefined}
				/>
			</div>
			<div class="form-actions">
				<button class="btn preset-filled-primary-500" type="submit">Sign in</button>
			</div>
		</form>
		<form method="POST" action={action('sendCode')} class="form">
			<input type="hidden" name="q" value={data.query} />
			<input type="hidden" name="email" value={email} />
			<input type="hidden" name="resend" value="1" />
			<button class="button-link" type="submit">Email me a new code</button>
		</form>
		<p>
			<a href={`/sign-in/neon?${data.query ?? ''}`}>Use a different address</a> or
			<a href={google}>continue with Google</a>.
		</p>
	{/if}
{/if}
