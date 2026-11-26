<script lang="ts">
	import Notice from '#lib/components/Notice.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const sent = $derived(Boolean((form && 'sent' in form && form.sent) || data.codeEmail));
	const email = $derived((form && 'email' in form ? form.email : data.codeEmail) ?? '');
	const error = $derived(form && 'error' in form ? form.error : undefined);
	// Neon's request stays in the address of every form, so the page that answers a form
	// (and any reload of it) still has it.
	const action = (name: string, step = '') => `?/${name}&${data.query ?? ''}${step}`;
	const message = $derived(
		error === 'email'
			? 'Enter a valid email address.'
			: error === 'code'
				? 'That code did not work. Check it, or ask for a new one.'
				: error === 'unavailable'
					? 'The sign-in service could not be reached. Try again shortly.'
					: error === 'expired'
						? 'This sign-in took too long. Start again.'
						: undefined
	);
</script>

<svelte:head>
	<title>Sign in · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<h1>Sign in</h1>

{#if data.expired || error === 'expired'}
	<Notice title="Sign-in expired" tone="warn">
		<p>This sign-in link is no longer valid. <a href="/auth/start">Start again</a>.</p>
	</Notice>
{:else}
	{#if data.googleFailed}
		<Notice title="Google sign-in did not finish" tone="warn">
			<p>Try again, or use an email code.</p>
		</Notice>
	{/if}

	{#if message}<p class="form-error" role="alert" id="neon-error">{message}</p>{/if}

	{#if !sent}
		<p><a class="button" href={`/sign-in/neon/google?q=${encodeURIComponent(data.query ?? '')}`}>Continue with Google</a></p>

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
				<button class="button" type="submit">Email me a code</button>
			</div>
		</form>
	{:else}
		<p class="lede">If {email} can sign in, a code is on its way. It expires after a few minutes.</p>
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
				<button class="button" type="submit">Sign in</button>
			</div>
		</form>
		<form method="POST" action={action('sendCode')} class="form">
			<input type="hidden" name="q" value={data.query} />
			<input type="hidden" name="email" value={email} />
			<button class="button-link" type="submit">Send a new code</button>
		</form>
	{/if}
{/if}

<p class="hint">Preview: sign-in through Neon. It does not sign you in to the app yet.</p>
