<script lang="ts">
	import { onMount } from 'svelte';
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { superForm } from 'sveltekit-superforms';
	import { valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import { page } from '$app/state';
	import DueList from '#lib/features/gear/DueList.svelte';
	import ComponentForm from '#lib/features/gear/ComponentForm.svelte';
	import RigSection from '#lib/features/gear/RigSection.svelte';
	import ServiceSection from '#lib/features/gear/ServiceSection.svelte';
	import ArchiveDelete from '#lib/features/gear/ArchiveDelete.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import ReviewHistory from '#lib/features/review/ReviewHistory.svelte';
	import { localToday } from '#lib/currency.ts';
	import {
		CANOPY_KINDS,
		KIND_LABEL,
		RELATION_LABEL,
		REPACK_INTERVAL_DEFAULT,
		gearMessage
	} from '#lib/features/gear/gear.ts';
	import {
		COMPONENT_ORDER,
		SERVICE_ORDER,
		componentForm,
		deleteComponentForm,
		gearFormError,
		placeForm,
		serviceForm
	} from '#lib/features/gear/gear-forms.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const d = $derived(data.detail);
	const c = $derived(d?.component ?? null);
	const errorFor = (name: string) =>
		form && form.form === name && 'error' in form ? gearMessage(form.error) : undefined;
	// Each form: one schema for the action and the page; without script it is a plain post.
	// superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const save = superForm(data.saveForm, { validators: valibotClient(componentForm), resetForm: false, onUpdated: ({ form }) => focusRefused('save-error', form) });
	const { form: saveData, errors: saveErrors, message: saveMessage, enhance: saveEnhance } = save;
	const saveError = $derived(
		gearMessage($saveMessage && $saveMessage !== 'saved' ? $saveMessage : gearFormError($saveErrors, COMPONENT_ORDER))
	);
	// svelte-ignore state_referenced_locally
	const place = superForm(data.placeForm, { validators: valibotClient(placeForm), onUpdated: ({ form }) => focusRefused('place-error', form) });
	const { form: placeData, errors: placeErrors, message: placeMessage, enhance: placeEnhance } = place;
	const placeError = $derived(
		gearMessage($placeMessage && $placeMessage !== 'saved' ? $placeMessage : gearFormError($placeErrors, ['rig_id', 'on']))
	);
	// svelte-ignore state_referenced_locally
	const service = superForm(data.serviceForm, { validators: valibotClient(serviceForm), resetForm: false, onUpdated: ({ form }) => focusRefused('service-error', form) });
	const { form: serviceData, errors: serviceErrors, message: serviceMessage, enhance: serviceEnhance } = service;
	const serviceError = $derived(
		gearMessage($serviceMessage ?? gearFormError($serviceErrors, SERVICE_ORDER))
	);
	// A saved entry reloads the page with a new key, so adding another is not a repeat.
	$effect(() => {
		$serviceData.client_key = data.serviceForm.data.client_key;
	});
	// svelte-ignore state_referenced_locally
	const del = superForm(data.deleteForm, { validators: valibotClient(deleteComponentForm), onUpdated: ({ form }) => focusRefused('delete-error', form) });
	const { form: deleteData, errors: deleteErrors, message: deleteMessage, enhance: deleteEnhance } = del;
	const deleteError = $derived(
		gearMessage($deleteMessage ?? gearFormError($deleteErrors, ['confirm']))
	);
	// Only a reserve has a repack interval, and only a main or reserve canopy a size: the fields
	// follow the chosen type (the form holds the saved type until it is changed).
	const showInterval = $derived($saveData.kind === 'reserve');
	const showSize = $derived(CANOPY_KINDS.includes($saveData.kind));
	// The server's UTC day until the browser gives the jumper's own calendar day.
	// svelte-ignore state_referenced_locally
	let today = $state(data.today);
	onMount(() => {
		today = localToday();
	});
	const PRECISION: Record<number, string> = { 4: 'year only', 7: 'month only', 10: 'exact day' };
	const repackUnknown = $derived(data.due.some((item) => item.kind === 'reserve_repack_unknown'));
	const intervalAssumed = $derived(
		data.due.some((item) => item.kind === 'reserve_repack' && item.interval_source)
	);
</script>

<svelte:head>
	<title>{c ? c.label : 'Add a component'} · Gear · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p><a href="/gear">Gear</a></p>
<h1>{c ? c.label : 'Add a component'}</h1>
{#if c}
	<p class="lede">
		{KIND_LABEL[c.kind]}{c.canopy_size_sqft ? ` · ${c.canopy_size_sqft} sq ft` : ''} · {RELATION_LABEL[
			c.relation
		]}{c.archived ? ' · archived' : ''}
	</p>
{/if}
{#if page.url.searchParams.get('saved') || $saveMessage === 'saved'}
	<p role="status" class="font-semibold text-ok">Saved privately.</p>
{/if}
{#if d && d.same_serial.length > 0}
	<p class="hint" role="note">
		You have {d.same_serial.length === 1 ? 'another item' : `${d.same_serial.length} other items`} with
		the same serial:
		{#each d.same_serial as other, i (other)}{i ? ', ' : ''}<a href="/gear/{other}">view</a>{/each}.
		Check for a typing mistake or a duplicate entry.
	</p>
{/if}
{#if !data.emailVerified}
	<p class="hint">Confirm your email address on your <a href="/profile">profile</a> to save gear.</p>
{/if}
<!-- Said first, before the details: no reminder can come without a date to count from. -->
{#if c && !c.archived && repackUnknown}
	<Notice title="Repack date unknown" tone="warn">
		<p>
			No repack is recorded for this reserve, so the app cannot say when the next one is due. It
			may already be overdue.
		</p>
		<p><a href="#service-heading">Add its latest repack</a>, from the reserve's data card.</p>
	</Notice>
{:else if c && !c.archived && intervalAssumed}
	<Notice title="Repack interval not chosen" tone="warn">
		<p>
			The next repack date below assumes {REPACK_INTERVAL_DEFAULT} days. Choose the interval that
			applies to you under Repack interval.
		</p>
	</Notice>
{/if}

<ComponentForm bind:fields={$saveData} component={c} error={saveError} {showInterval} {showSize} enhance={saveEnhance} />

{#if c && d}
	<RigSection bind:fields={$placeData} component={c} detail={d} rigs={data.rigs} message={$placeMessage} error={placeError} enhance={placeEnhance} />

	{#if data.due.length > 0}
		<section aria-labelledby="due-heading">
			<h2 id="due-heading">Due dates</h2>
			<DueList items={data.due} {today} label="Due dates" detailed />
		</section>
	{/if}

	<ServiceSection bind:fields={$serviceData} entries={d.service} error={serviceError} removeError={errorFor('removeService')} enhance={serviceEnhance} />

	<ArchiveDelete bind:fields={$deleteData} component={c} error={deleteError} archiveError={errorFor('archive')} enhance={deleteEnhance} />

	<ReviewHistory events={d.events} />
{/if}
