<script lang="ts">
	import { page } from '$app/state';
	import { superForm } from 'sveltekit-superforms';
	import FormError from '#lib/ui/FormError.svelte';
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import JumpForm from '#lib/features/logbook/JumpForm.svelte';
	import LocationPicker from '#lib/features/logbook/LocationPicker.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import { directoryMessage } from '#lib/features/explore/directory-messages.ts';
	import {
		clearDraft,
		continueHref,
		deviceStorage,
		savedKey,
		unsavedDraft,
		type JumpDraft
	} from '#lib/features/logbook/jump-draft.ts';
	import { JUMP_MESSAGES, jumpMessage } from '#lib/features/logbook/jumps.ts';
	import { jumpFormError } from '#lib/features/logbook/jump-form-error.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	// The form starts from the load (the last jump for "Log the next jump", or a proposed
	// number and aircraft); a refusal re-shows what was sent, with its retry keys. Without
	// script it is a plain post. Validation is the server's alone, with or without script.
	// superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const save = superForm(data.saveForm, {
		resetForm: false,
		onUpdated: ({ form }) => focusRefused('save-error', form)
	});
	const { form: fields, errors, message, enhance } = save;
	const errorKey = $derived($message ?? jumpFormError($errors, JUMP_MESSAGES) ?? null);
	const refused = $derived(errorKey !== null);
	const numberHint = $derived(!refused && !data.prefill ? (data.suggestion?.hint ?? null) : null);
	const aircraftHint = $derived(
		!refused && !data.prefill && data.aircraft ? 'From your last jump here.' : null
	);
	// Without jump numbers, the next load at the same place, day, type and altitude matches
	// the duplicate check exactly. Choosing "Log the next jump" already says it is another
	// jump; a resend of the same form is still recognised by its key.
	const nextWithoutNumber = $derived(
		Boolean(data.prefill) && !(refused ? $fields.jump_number : data.prefill?.values.jump_number)
	);

	// The picker: a jump kept on this device and not sent yet can be continued from here.
	// An effect, not onMount: "Change place" comes back here without a new page.
	let kept = $state<JumpDraft | null>(null);
	$effect(() => {
		const storage = deviceStorage();
		kept =
			!data.chosen && storage
				? unsavedDraft(storage, data.draftOwner, savedKey(document.cookie))
				: null;
	});
	function discardKept() {
		const storage = deviceStorage();
		if (storage) clearDraft(storage, data.draftOwner);
		kept = null;
	}
	const duplicateOf = $derived(
		errorKey === 'likely_duplicate' && form && 'duplicateOf' in form ? (form.duplicateOf ?? null) : null
	);
	// Keep the search and chosen place in the action URL so a refusal re-renders here.
	const query = $derived(
		[...page.url.searchParams].filter(([k]) => k === 'venue' || k === 'place' || k === 'from' || k === 'day').map(([k, val]) => `${k}=${encodeURIComponent(val)}`).join('&')
	);
</script>

<svelte:head>
	<title>Log a jump · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p><a href="/jumps">Logbook</a></p>
<h1>Log a jump</h1>
<p class="lede">A private entry in your own logbook. Only the date, place and type are needed.</p>
{#if !data.emailVerified}
	<p class="hint">Confirm your email address on your <a href="/profile">profile</a> to save jumps.</p>
{/if}
{#if !data.placesOk}
	<FormError id="places-error" message="Your private places could not be loaded right now." />
{/if}

{#if data.chosen}
	{#if duplicateOf}
		<Notice title="This looks like a jump you already logged" tone="warn">
			<p role="alert" id="save-error">
				Two jumps on the same day are fine. Check the earlier entry, or save this one as a distinct jump.
			</p>
			<p><a href="/jumps/{duplicateOf}">View the earlier entry</a></p>
		</Notice>
	{:else}
		<FormError id="save-error" message={jumpMessage(errorKey ?? undefined)} />
	{/if}
	<JumpForm
		action="?{query}&/save"
		bind:fields={$fields}
		location={{ ...data.chosen, changeHref: '/jumps/new' }}
		gear={data.gear.items}
		submitLabel={duplicateOf ? 'Save as a distinct jump' : 'Save private jump'}
		confirmDistinct={Boolean(duplicateOf) || nextWithoutNumber}
		{numberHint}
		{aircraftHint}
		loading={data.loading}
		error={errorKey}
		errorId="save-error"
		openFilled={false}
		draft={{ owner: data.draftOwner, restore: !refused }}
		usualRig={data.usualRig}
		{enhance}
	/>
	{#if !data.gear.ok}<p class="hint">Your gear could not be loaded; you can still save the jump.</p>{/if}
{:else}
	{#if kept}
		<Notice title="A jump not saved yet" tone="warn">
			<p>
				You were entering a jump{kept.where ? ` at ${kept.where.name}` : ''}; it is kept on this device
				and is not in your logbook. Choose a place below to carry it there, or:
			</p>
			<p class="draft-actions">
				{#if continueHref(kept)}<a class="btn preset-filled-primary-500" href={continueHref(kept)}>Continue it</a>{/if}
				<button class="btn preset-tonal" type="button" onclick={discardKept}>Discard it</button>
			</p>
		</Notice>
	{/if}
	<LocationPicker
		base="/jumps/new"
		q={data.picker?.q ?? ''}
		matches={data.picker?.matches ?? null}
		places={data.places}
		recent={data.recent}
		error={form && form.form === 'place' && 'error' in form ? directoryMessage(form.error) : undefined}
	/>
{/if}

<style>
	.draft-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		align-items: center;
	}
</style>
