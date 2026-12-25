<script lang="ts">
	import { page } from '$app/state';
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { superForm } from 'sveltekit-superforms';
	import { valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import FormError from '#lib/ui/FormError.svelte';
	import { REPORT_ORDER, reportForm } from '#lib/features/social/social-forms.ts';
	import { firstFieldError } from '#lib/forms/first-error.ts';
	import JumpCard from '#lib/features/logbook/JumpCard.svelte';
	import { formatDay } from '#lib/features/explore/listings.ts';
	import { postMessage } from '#lib/features/social/posts.ts';
	import { REPORT_REASONS } from '#lib/features/social/social.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const post = $derived(data.post);
	// Report: one schema for the action and the page; without script it is a plain post.
	// superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const report = superForm(data.reportForm, { validators: valibotClient(reportForm), onUpdated: ({ form }) => focusRefused('report-error', form) });
	const { form: reportData, errors: reportErrors, message: reportMessage, enhance: reportEnhance } = report;
	const reportError = $derived(
		postMessage($reportMessage && $reportMessage !== 'reported' ? $reportMessage : firstFieldError($reportErrors, REPORT_ORDER))
	);
	const signIn = $derived(`/sign-in?returnTo=${encodeURIComponent(page.url.pathname)}`);
</script>

<svelte:head>
	<title>Jump on {formatDay(post.jumped_on)} by @{post.author.handle} · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<h1>Jump on {formatDay(post.jumped_on)}</h1>
<JumpCard {post} link={false} />
<p class="hint">Logged and shared by the jumper. Their logbook and gear stay private.</p>

{#if post.is_owner}
	<p>
		This is your post. <a href="/jumps/{post.jump_id}/share">Change who can see it or unpublish</a>
	</p>
{:else if !data.signedIn}
	<p><a href={signIn}>Sign in</a> to report this post.</p>
{:else}
	<form method="POST" action="?/report" class="form" novalidate use:reportEnhance>
		{#if $reportMessage === 'reported'}
			<p role="status" class="ok">
				Report received. A reviewer will look at it. The person is not told who reported them.
			</p>
		{/if}
		<FormError id="report-error" message={reportError} />
		<div class="field">
			<label for="reason">Report this post</label>
			<select id="reason" name="reason" bind:value={$reportData.reason} aria-describedby={reportError ? 'report-error' : undefined}>
				<option value="">Choose a reason…</option>
				{#each Object.entries(REPORT_REASONS) as [value, label] (value)}
					<option {value}>{label}</option>
				{/each}
			</select>
		</div>
		<div class="field">
			<label for="note">What is wrong (optional)</label>
			<textarea id="note" name="note" rows="2" maxlength="1000" bind:value={$reportData.note}></textarea>
		</div>
		<div class="form-actions">
			<button class="btn preset-tonal" type="submit" disabled={!data.emailVerified}>Send report</button>
		</div>
	</form>
{/if}
