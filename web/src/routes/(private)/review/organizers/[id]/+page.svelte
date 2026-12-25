<script lang="ts">
	import FormError from '#lib/ui/FormError.svelte';
	import { page } from '$app/state';
	import { superForm } from 'sveltekit-superforms';
	import { valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { ORGANIZER_ORDER, mergeProviderForm, organizerForm, reviewFormError } from '#lib/features/review/review-forms.ts';
	import ReviewHistory from '#lib/features/review/ReviewHistory.svelte';
	import { COUNTRY_OPTIONS } from '#lib/countries.ts';
	import { reviewMessage } from '#lib/review-messages.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const p = $derived(data.provider);
	// Save and merge: one schema each for the action and the page; without script they are plain
	// posts. superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const save = superForm(data.saveForm, { validators: valibotClient(organizerForm), resetForm: false, onUpdated: ({ form }) => focusRefused('save-error', form) });
	const { form: saveData, errors: saveErrors, message: saveMessage, enhance: saveEnhance } = save;
	const saveError = $derived(
		reviewMessage($saveMessage && $saveMessage !== 'saved' ? $saveMessage : reviewFormError($saveErrors, ORGANIZER_ORDER))
	);
	// svelte-ignore state_referenced_locally
	const merge = superForm(data.mergeForm, { validators: valibotClient(mergeProviderForm), onUpdated: ({ form }) => focusRefused('merge-error', form) });
	const { form: mergeData, errors: mergeErrors, message: mergeMessage, enhance: mergeEnhance } = merge;
	const mergeError = $derived(reviewMessage($mergeMessage ?? reviewFormError($mergeErrors, ['into'])));
	// The status buttons are one-button posts with no fields: a plain form action.
	const errorFor = (name: string) =>
		form && form.form === name && 'error' in form ? reviewMessage(form.error) : undefined;
	const NEXT: Record<string, string[]> = {
		draft: ['published', 'archived'],
		published: ['archived'],
		archived: ['draft', 'published'],
		merged: []
	};
</script>

<svelte:head>
	<title>{p ? p.name : 'New organizer'} · Reviewer tools · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p><a href="/review">Reviewer tools</a></p>
<h1>{p ? p.name : 'New organizer'}</h1>
{#if p}
	<p class="lede">
		{p.status} · version {p.version}
		{#if p.status === 'published'} · <a href="/organizers/{p.id}">public page</a>{/if}
	</p>
{/if}
{#if page.url.searchParams.get('saved') || $saveMessage === 'saved'}
	<p role="status">Saved.</p>
{/if}
{#if page.url.searchParams.get('merged')}<p role="status">Merged into this organizer.</p>{/if}

{#if p?.status === 'merged'}
	<p>Merged into <a href="/review/organizers/{p.merged_into_id}">another organizer</a>.</p>
{:else}
	<form method="POST" action="?/save" class="form" novalidate use:saveEnhance>
		<FormError id="save-error" message={saveError} />
		<input type="hidden" name="version" bind:value={$saveData.version} />
		<div class="field">
			<label for="name">Name</label>
			<input id="name" name="name" maxlength="120" required bind:value={$saveData.name} aria-describedby={saveError ? 'save-error' : undefined} />
		</div>
		<div class="field">
			<label for="kind">Kind</label>
			<select id="kind" name="kind" bind:value={$saveData.kind}>
				{#each [['organization', 'Organization'], ['person', 'Person (coach or individual)']] as [value, label] (value)}
					<option {value}>{label}</option>
				{/each}
			</select>
		</div>
		<div class="field">
			<label for="country">Based in (optional)</label>
			<select id="country" name="country" bind:value={$saveData.country}>
				<option value="">Not stated</option>
				{#each COUNTRY_OPTIONS as option (option.code)}
					<option value={option.code}>{option.name}</option>
				{/each}
			</select>
		</div>
		<div class="field">
			<label for="website_url">Website (optional)</label>
			<input id="website_url" name="website_url" type="url" bind:value={$saveData.website_url} />
		</div>
		<div class="field">
			<label for="source_url">Source link</label>
			<input id="source_url" name="source_url" type="url" bind:value={$saveData.source_url} />
		</div>
		<div class="field">
			<label for="internal_note">Internal note (optional, reviewers only)</label>
			<input id="internal_note" name="internal_note" maxlength="280" bind:value={$saveData.internal_note} />
		</div>
		<div class="field">
			<label for="checked_on">Source last checked</label>
			<input id="checked_on" name="checked_on" type="date" bind:value={$saveData.checked_on} />
		</div>
		{#if !p}
			<label class="choice"><input type="checkbox" name="publish" bind:checked={$saveData.publish} /> Publish now (needs source and check date)</label>
		{/if}
		<div class="form-actions"><button class="btn preset-filled-primary-500" type="submit">Save</button></div>
	</form>

	{#if p}
		<h2>Status</h2>
		{#if errorFor('status')}<FormError id="form-error-2" message={errorFor('status')} />{/if}
		<form method="POST" action="?/status" class="form-actions">
			<input type="hidden" name="version" value={p.version} />
			{#each NEXT[p.status] ?? [] as status (status)}
				<button class="btn preset-tonal" type="submit" name="status" value={status}>Make {status}</button>
			{/each}
		</form>

		<h2>Merge a duplicate</h2>
		<p class="hint">Moves this organizer's listings to the one you choose; this address keeps working.</p>
		<form method="POST" action="?/merge" class="form" novalidate use:mergeEnhance>
			<FormError id="merge-error" message={mergeError} />
			<input type="hidden" name="version" value={p.version} />
			<div class="field">
				<label for="into">Keep this organizer instead</label>
				<select id="into" name="into" bind:value={$mergeData.into} aria-describedby={mergeError ? 'merge-error' : undefined}>
					<option value="">Choose…</option>
					{#each data.mergeTargets as target (target.id)}
						<option value={target.id}>{target.name}</option>
					{/each}
				</select>
			</div>
			<div class="form-actions"><button class="btn preset-tonal" type="submit">Merge into it</button></div>
		</form>

		<ReviewHistory events={p.events} />
	{/if}
{/if}

