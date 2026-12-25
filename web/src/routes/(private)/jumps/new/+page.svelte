<script lang="ts">
	import { page } from '$app/state';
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
	import { jumpMessage } from '#lib/features/logbook/jumps.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const saveForm = $derived(form && form.form === 'save' ? form : null);
	const echoed = $derived(saveForm && 'values' in saveForm ? saveForm.values : null);
	// A refusal re-shows what was sent; otherwise "Log the next jump" starts from the last one.
	// With neither, the next number after the highest recorded is proposed, with a hint.
	// The aircraft of the last jump at this place starts the field too (editable).
	const values = $derived(
		echoed ??
			data.prefill?.values ?? {
				...(data.suggestion ? { jump_number: data.suggestion.number } : {}),
				...(data.aircraft ? { aircraft: data.aircraft } : {})
			}
	);
	const numberHint = $derived(!echoed && !data.prefill ? (data.suggestion?.hint ?? null) : null);
	const aircraftHint = $derived(
		!echoed && !data.prefill && data.aircraft ? 'From your last jump here.' : null
	);
	// Without jump numbers, the next load at the same place, day, type and altitude matches
	// the duplicate check exactly. Choosing "Log the next jump" already says it is another
	// jump; a resend of the same form is still recognised by its key.
	const nextWithoutNumber = $derived(Boolean(data.prefill) && !values.jump_number);
	// Gear: what was sent, else the previous jump's ("Log the next jump"), else the usual rig.
	const selected = $derived(
		echoed
			? (echoed.component_ids ?? '').split(',').filter(Boolean)
			: (data.prefill?.selected ?? data.usualRig?.ids ?? [])
	);
	// A key already used for other details cannot be sent again: this form gets a new one.
	const freshKey = $derived(saveForm && 'error' in saveForm && saveForm.error === 'client_key_reused');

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
	const duplicateOf = $derived(saveForm && 'duplicateOf' in saveForm ? saveForm.duplicateOf : null);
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
	<p class="form-error" role="alert">Your private places could not be loaded right now.</p>
{/if}

{#if data.chosen}
	{#if saveForm && 'error' in saveForm}
		{#if saveForm.error === 'likely_duplicate' && duplicateOf}
			<Notice title="This looks like a jump you already logged" tone="warn">
				<p role="alert">
					Two jumps on the same day are fine. Check the earlier entry, or save this one as a distinct jump.
				</p>
				<p><a href="/jumps/{duplicateOf}">View the earlier entry</a></p>
			</Notice>
		{:else}
			<p class="form-error" role="alert">{jumpMessage(saveForm.error)}</p>
		{/if}
	{/if}
	<JumpForm
		action="?{query}&/save"
		{values}
		location={{ ...data.chosen, changeHref: '/jumps/new' }}
		gear={data.gear.items}
		{selected}
		keys={{
			jump: (!freshKey && values.client_key) || data.keys.jump,
			component: values.new_component_key || data.keys.component
		}}
		submitLabel={duplicateOf ? 'Save as a distinct jump' : 'Save private jump'}
		confirmDistinct={Boolean(duplicateOf) || nextWithoutNumber}
		{numberHint}
		{aircraftHint}
		loading={data.loading}
		error={saveForm && 'error' in saveForm ? saveForm.error : null}
		openFilled={false}
		draft={{ owner: data.draftOwner, restore: !saveForm }}
		usualRig={data.usualRig}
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
