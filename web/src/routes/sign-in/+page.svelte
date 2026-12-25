<script lang="ts">
	import Notice from '#lib/ui/Notice.svelte';
	import { clearAllDrafts, deviceStorage } from '#lib/features/logbook/jump-draft.ts';
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	// Signed out (or the account is gone): no unsent jump stays on this device.
	onMount(() => {
		const storage = deviceStorage();
		if (storage && data.notice && /^(signed-out|account-deleted)/.test(data.notice)) clearAllDrafts(storage);
	});
</script>

<svelte:head>
	<title>Sign in · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<h1>Sign in</h1>

{#if data.notice === 'signed-out'}
	<Notice title="Signed out" tone="ok"><p>You are signed out on this device.</p></Notice>
{:else if data.notice === 'account-deleted'}
	<Notice title="Account deleted" tone="ok">
		<p>
			Your account and everything it held have been deleted, and every session has ended. In a few
			minutes, signing in again with the same address starts a new, empty account.
		</p>
	</Notice>
{:else if data.notice === 'signed-out-everywhere'}
	<Notice title="Signed out everywhere" tone="ok">
		<p>Every session for your account has ended, including this one.</p>
	</Notice>
{:else if data.notice === 'passwordless'}
	<Notice title="Passwords are gone" tone="ok">
		<p>
			Sign in with Google or a code we email you. Use the address your account was made with; your
			records are unchanged.
		</p>
	</Notice>
{:else if data.notice === 'signed-out-unconfirmed'}
	<Notice title="Signed out on this device" tone="warn">
		<p>
			The service could not confirm the sign-out. If this was a shared device, sign in later and
			use “Sign out everywhere”.
		</p>
	</Notice>
{/if}

{#if data.sessionUnconfirmed}
	<Notice title="Session not confirmed" tone="warn">
		<p>
			The service could not be reached to confirm your session. Try again shortly, or
			<a href="/sign-out">sign out on this device</a>.
		</p>
	</Notice>
{/if}

<p>
	<a class="btn preset-filled-primary-500" href={data.start} data-sveltekit-reload>Sign in with Google or an email code</a>
</p>
<p class="hint">
	The first sign-in creates your account. A sign-in ends after 30 days without use, and at most
	90 days after you signed in.
</p>
