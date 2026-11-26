<script lang="ts">
	import Notice from '#lib/components/Notice.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Sign-in check · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<h1>Sign-in check</h1>

{#if data.ok}
	<Notice title="Signed in through Neon" tone="ok">
		<p>Neon confirmed who you are. This preview does not sign you in to the app yet.</p>
	</Notice>
	<dl class="check">
		<dt>Email</dt><dd>{data.email ?? '—'} {data.emailVerified ? '(verified)' : ''}</dd>
		<dt>Name</dt><dd>{data.name ?? '—'}</dd>
		<dt>Neon user id</dt><dd><code>{data.subject}</code></dd>
		<dt>Scopes</dt><dd>{data.scope ?? '—'}</dd>
		<dt>Refresh token</dt><dd>{data.hasRefreshToken ? 'received' : 'none'}</dd>
		<dt>Access token</dt><dd>valid for {data.accessExpiresIn} s</dd>
		<dt>Introspection</dt>
		<dd>
			{data.introspection.active ? 'active' : 'inactive'}, same user: {data.introspection.sameSubject
				? 'yes'
				: 'no'}, our client: {data.introspection.clientId ? 'yes' : 'no'}, audience:
			<code>{JSON.stringify(data.introspection.audience)}</code>
		</dd>
	</dl>
{:else}
	<Notice title="Sign-in did not finish" tone="warn">
		<p>
			{data.reason === 'expired'
				? 'This sign-in took too long or was started elsewhere.'
				: 'Neon’s answer could not be confirmed.'}
			<a href="/auth/start">Start again</a>.
		</p>
	</Notice>
{/if}

<style>
	.check {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 0.25rem 1rem;
	}
	.check dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
</style>
