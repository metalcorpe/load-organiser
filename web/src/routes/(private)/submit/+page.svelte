<script lang="ts">
	import { page } from '$app/state';
	import { superForm } from 'sveltekit-superforms';
	import { valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import FormError from '#lib/ui/FormError.svelte';
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { SUBMISSION_ORDER, reviewFormError, submissionForm } from '#lib/features/review/review-forms.ts';
	import Notice from '#lib/ui/Notice.svelte';
	import { formatDay } from '#lib/features/explore/listings.ts';
	import { reviewMessage } from '#lib/review-messages.ts';
	import type { PageProps } from './$types';
	import Meta from '#lib/ui/Meta.svelte';
	import PageTitle from '#lib/ui/PageTitle.svelte';

	let { data }: PageProps = $props();
	// One schema for the action and the page; without script it is a plain post.
	// superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const submit = superForm(data.submitForm, { validators: valibotClient(submissionForm), resetForm: false, onUpdated: ({ form }) => focusRefused('submit-error', form) });
	const { form: values, errors, message, enhance } = submit;
	const error = $derived(reviewMessage($message ?? reviewFormError($errors, SUBMISSION_ORDER)));

	const KIND_LABEL: Record<string, string> = {
		suggest_venue: 'Suggest a dropzone',
		suggest_listing: 'Suggest an event, camp or course',
		correction: 'Correct information',
		report: 'Report a problem',
		feedback: 'Feedback about the beta'
	};
	const STATUS_LABEL: Record<string, string> = {
		open: 'Waiting for review',
		accepted: 'Accepted',
		declined: 'Not taken up'
	};
	const sent = $derived(page.url.searchParams.get('sent') === '1');
</script>

<svelte:head>
	<title>Suggest or report · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<h1>Suggest or report</h1>
<p class="lede">
	Tell us about a missing listing, outdated details or a problem, or send feedback about the beta.
	We check each one before changing a listing. The people who check it don't see your name or email.
</p>

{#if sent}<p role="status" class="font-semibold text-ok">Received. We'll review it. You can follow it below.</p>{/if}

<section aria-labelledby="form-heading">
	<h2 id="form-heading">{data.target && data.title ? `About: ${data.title}` : 'New submission'}</h2>
	{#if data.paused}
		<Notice title="Sending is paused" tone="warn">
			<p>You can't send anything right now. Try again later. What you sent before is below.</p>
		</Notice>
	{:else}
	{#if !data.emailVerified}
		<p class="hint">Confirm your email address on your <a href="/profile">profile</a> to send.</p>
	{/if}
	<form method="POST" class="form" novalidate use:enhance>
		<FormError id="submit-error" message={error} />
		<input type="hidden" name="client_key" bind:value={$values.client_key} />
		{#if data.target}
			<input type="hidden" name="target_kind" value={data.target.kind} />
			<input type="hidden" name="target_id" value={data.target.id} />
		{/if}
		<fieldset class="field border-0 p-0">
			<legend class="mb-[0.3rem] font-[650]">What is this?</legend>
			{#each data.kinds as kind (kind)}
				<label class="choice">
					<input type="radio" name="kind" value={kind} bind:group={$values.kind} />
					{KIND_LABEL[kind]}
				</label>
			{/each}
		</fieldset>
		<div class="field">
			<label for="message">Details</label>
			<textarea id="message" name="message" maxlength="1000" rows="5" required bind:value={$values.message} aria-describedby={error ? 'submit-error' : undefined}></textarea>
			<p class="hint">Up to 1,000 characters. Do not include anyone's private details.</p>
		</div>
		<div class="field">
			<label for="source_url">Source link (optional)</label>
			<input
				id="source_url"
				name="source_url"
				type="url"
				maxlength="2048"
				bind:value={$values.source_url}
			/>
			<p class="hint">A link to the organizer's or dropzone's own page helps us check it.</p>
		</div>
		<div class="form-actions"><button class="btn preset-filled-primary-500" type="submit">Send</button></div>
	</form>
	{/if}
</section>

<h2>Your submissions</h2>
{#if !data.mine.ok}
	<FormError id="form-error-1" message={reviewMessage(data.mine.reason)} />
{:else if data.mine.items.length === 0}
	<p>You have not sent anything yet.</p>
{:else}
	<ul class="results rows" aria-label="Your submissions">
		{#each data.mine.items as item (item.id)}
			<li>
				<PageTitle>{KIND_LABEL[item.kind]}</PageTitle>
				<span class="tag justify-self-start">{STATUS_LABEL[item.status]}</span>
				<Meta>Sent {formatDay(item.created_at.slice(0, 10))}</Meta>
				<Meta class="whitespace-pre-line">{item.message}</Meta>
				{#if item.resolution_note}<Meta>Reply: {item.resolution_note}</Meta>{/if}
			</li>
		{/each}
	</ul>
{/if}
