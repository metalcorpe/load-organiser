<script lang="ts">
	import Notice from '#lib/components/Notice.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const message = $derived(
		data.reason === 'closed'
			? 'New accounts are not open yet. If you already have an account, sign in with its email address.'
			: data.reason === 'unverified'
				? 'Your sign-in did not include a confirmed email address. Use an email code instead.'
				: data.reason === 'deleted'
					? 'This account was deleted and is still being removed from the sign-in service. Try again in a few minutes; signing in then starts a new, empty account.'
					: data.reason === 'expired'
					? 'This sign-in took too long or was started in another tab.'
					: data.reason === 'unavailable'
						? 'The service could not be reached. Try again shortly.'
						: 'The sign-in could not be confirmed.'
	);
</script>

<svelte:head>
	<title>Sign in · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<h1>Sign in</h1>

<Notice title="Sign-in did not finish" tone="warn">
	<p>{message} <a href={data.start} data-sveltekit-reload>Start again</a>.</p>
</Notice>
