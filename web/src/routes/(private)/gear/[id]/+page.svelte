<script lang="ts">
	import { onMount } from 'svelte';
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { superForm } from 'sveltekit-superforms';
	import { valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import FormError from '#lib/ui/FormError.svelte';
	import TextArea from '#lib/ui/TextArea.svelte';
	import { page } from '$app/state';
	import DueList from '#lib/features/gear/DueList.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import ReviewHistory from '#lib/components/ReviewHistory.svelte';
	import { localToday } from '#lib/currency.ts';
	import {
		CANOPY_KINDS,
		KIND_LABEL,
		METHOD_LABEL,
		RELATION_LABEL,
		REPACK_INTERVAL_DEFAULT,
		SERVICE_LABEL,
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
	import { formatDay } from '#lib/features/explore/listings.ts';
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
	<p role="status" class="ok">Saved privately.</p>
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

<form method="POST" action="?/save" class="form" novalidate use:saveEnhance>
	<FormError id="save-error" message={saveError} />
	<input type="hidden" name="version" bind:value={$saveData.version} />
	{#if !c}<input type="hidden" name="client_key" bind:value={$saveData.client_key} />{/if}
	<div class="field">
		<label for="kind">Type</label>
		<select id="kind" name="kind" required bind:value={$saveData.kind} aria-describedby={saveError ? 'save-error' : undefined}>
			{#each Object.entries(KIND_LABEL) as [value, label] (value)}
				<option {value}>{label}</option>
			{/each}
		</select>
	</div>
	<div class="field">
		<label for="label">Label</label>
		<input id="label" name="label" maxlength="80" required bind:value={$saveData.label} aria-describedby={saveError ? 'save-error' : undefined} />
		<p class="hint">How you recognise it, e.g. "Blue Sabre 2 170".</p>
	</div>
	{#if showSize}
		<div class="field">
			<label for="canopy_size_sqft">Canopy size in square feet (optional)</label>
			<input
				id="canopy_size_sqft"
				name="canopy_size_sqft"
				inputmode="numeric"
				maxlength="10"
				aria-describedby={saveError ? 'save-error canopy-size-hint' : 'canopy-size-hint'}
				bind:value={$saveData.canopy_size_sqft}
			/>
			<p class="hint" id="canopy-size-hint">
				As on the canopy's label, e.g. 170. A main canopy's size gives the wing loading of the jumps
				it is recorded on, with your exit weight.
			</p>
		</div>
	{/if}
	<div class="pair">
		<div class="field">
			<label for="manufacturer">Manufacturer (optional)</label>
			<input id="manufacturer" name="manufacturer" maxlength="80" bind:value={$saveData.manufacturer} />
		</div>
		<div class="field">
			<label for="model">Model (optional)</label>
			<input id="model" name="model" maxlength="80" bind:value={$saveData.model} />
		</div>
	</div>
	<div class="field">
		<label for="serial">Serial number (optional, private)</label>
		<input id="serial" name="serial" maxlength="120" autocomplete="off" spellcheck="false" bind:value={$saveData.serial} />
		<p class="hint">Kept exactly as typed, including leading zeros and punctuation. Never shown to anyone else.</p>
	</div>
	<div class="field">
		<label for="manufactured">Manufactured (optional)</label>
		<input id="manufactured" name="manufactured" maxlength="10" placeholder="2019 or 2019-04" bind:value={$saveData.manufactured} />
		<p class="hint">
			Enter only what the label shows: a year, a year and month, or a full date.
			{#if c?.manufactured}Stored as {PRECISION[c.manufactured.length]}.{/if}
		</p>
	</div>
	<fieldset class="field">
		<legend>How you hold it</legend>
		{#each Object.entries(RELATION_LABEL) as [value, label] (value)}
			<label class="choice"><input type="radio" name="relation" {value} bind:group={$saveData.relation} /> {label}</label>
		{/each}
	</fieldset>
	{#if $saveData.relation === 'owned'}
		<div class="pair">
			<div class="field">
				<label for="acquisition_method">How you got it (optional)</label>
				<select id="acquisition_method" name="acquisition_method" bind:value={$saveData.acquisition_method}>
					<option value="">Not stated</option>
					{#each Object.entries(METHOD_LABEL) as [value, label] (value)}
						<option {value}>{label}</option>
					{/each}
				</select>
			</div>
			<div class="field">
				<label for="acquired">When (optional)</label>
				<input id="acquired" name="acquired" maxlength="10" placeholder="2020 or 2020-06" bind:value={$saveData.acquired} />
			</div>
		</div>
	{/if}
	{#if showInterval}
		<fieldset class="field">
			<legend>Repack interval</legend>
			<p class="hint" id="repack-interval-hint">
				The next repack is counted from your last recorded repack, unless you entered a due date with
				it. Your country's rule may differ from USPA's.
			</p>
			<label class="choice"
				><input type="radio" name="repack_interval" value="unset" bind:group={$saveData.repack_interval} />
				Not chosen yet ({REPACK_INTERVAL_DEFAULT} days is assumed, and said wherever the date appears)</label
			>
			<label class="choice"
				><input type="radio" name="repack_interval" value="uspa" bind:group={$saveData.repack_interval} />
				{REPACK_INTERVAL_DEFAULT} days (USPA / FAA 14 CFR 105.43)</label
			>
			<label class="choice"
				><input type="radio" name="repack_interval" value="own" bind:group={$saveData.repack_interval} />
				My own interval</label
			>
			<div class="field">
				<label for="repack_interval_days">Days, for your own interval</label>
				<input
					id="repack_interval_days"
					name="repack_interval_days"
					inputmode="numeric"
					maxlength="3"
					aria-describedby="repack-interval-hint"
					bind:value={$saveData.repack_interval_days}
				/>
			</div>
		</fieldset>
	{/if}
	<div class="field">
		<label for="end_of_life_on">End of life (optional)</label>
		<input
			id="end_of_life_on"
			name="end_of_life_on"
			type="date"
			aria-describedby="end-of-life-hint"
			bind:value={$saveData.end_of_life_on}
		/>
		<p class="hint" id="end-of-life-hint">
			Only a date from the label or the manufacturer's documents, for example an AAD's end of life.
			The app never estimates it.
		</p>
	</div>
	<fieldset class="field">
		<legend>Jump limit (optional)</legend>
		<p class="hint" id="jump-limit-hint">
			Your own number, for example a reline after a number of jumps. Nothing is filled in for you:
			use the manufacturer's or your rigger's figure. It counts the jumps logged with this item since
			its latest service of the kind chosen below, or all of them when there is none.
		</p>
		<div class="pair">
			<div class="field">
				<label for="jump_limit">Limit in jumps</label>
				<input
					id="jump_limit"
					name="jump_limit"
					inputmode="numeric"
					maxlength="7"
					aria-describedby="jump-limit-hint"
					bind:value={$saveData.jump_limit}
				/>
			</div>
			<div class="field">
				<label for="jump_limit_label">What is due then</label>
				<input
					id="jump_limit_label"
					name="jump_limit_label"
					maxlength="80"
					placeholder="e.g. Reline"
					bind:value={$saveData.jump_limit_label}
				/>
			</div>
		</div>
		<div class="field">
			<label for="jump_limit_service_kind">Count restarts after</label>
			<select id="jump_limit_service_kind" name="jump_limit_service_kind" bind:value={$saveData.jump_limit_service_kind}>
				{#each Object.entries(SERVICE_LABEL) as [value, label] (value)}
					<option {value}>{label}</option>
				{/each}
			</select>
		</div>
	</fieldset>
	<div class="field">
		<label for="notes">Notes (optional, private)</label>
		<TextArea id="notes" name="notes" maxlength={1000} rows={3} bind:value={$saveData.notes} />
	</div>
	<div class="form-actions"><button class="btn preset-filled-primary-500" type="submit">{c ? 'Save changes' : 'Save component'}</button></div>
</form>

{#if c && d}
	<h2>Rig</h2>
	<p>
		{#if d.rig}In <strong>{d.rig.rig_label}</strong> since {formatDay(d.rig.from_on)}.{:else}Not in a rig.{/if}
	</p>
	{#if !c.archived}
		{#if $placeMessage === 'saved'}<p role="status">Rig updated.</p>{/if}
		<form method="POST" action="?/place" class="form" novalidate use:placeEnhance>
			<FormError id="place-error" message={placeError} />
			<input type="hidden" name="version" value={c.version} />
			<div class="pair">
				<div class="field">
					<label for="rig_id">Move to</label>
					<select id="rig_id" name="rig_id" required bind:value={$placeData.rig_id} aria-describedby={placeError ? 'place-error' : undefined}>
						<option value="" disabled>Choose…</option>
						{#if d.rig}<option value="none">Out of any rig</option>{/if}
						{#each data.rigs.filter((r) => r.id !== d.rig?.rig_id) as rig (rig.id)}
							<option value={rig.id}>{rig.label}</option>
						{/each}
					</select>
				</div>
				<div class="field">
					<label for="on">From</label>
					<input id="on" name="on" type="date" required bind:value={$placeData.on} aria-describedby={placeError ? 'place-error' : undefined} />
				</div>
			</div>
			<div class="form-actions"><button class="btn preset-tonal" type="submit">Update rig</button></div>
		</form>
		{#if data.rigs.length === 0}<p class="hint">Add a rig on the <a href="/gear">Gear</a> page first.</p>{/if}
	{/if}
	{#if d.rig_history.length > 0}
		<ul aria-label="Rig history">
			{#each d.rig_history as stint (stint.rig_id + stint.from_on)}
				<li>
					{stint.rig_label}: {formatDay(stint.from_on)} – {stint.until_on ? formatDay(stint.until_on) : 'now'}
				</li>
			{/each}
		</ul>
	{/if}

	{#if data.due.length > 0}
		<section aria-labelledby="due-heading">
			<h2 id="due-heading">Due dates</h2>
			<DueList items={data.due} {today} label="Due dates" detailed />
		</section>
	{/if}

	<h2 id="service-heading">Service history</h2>
	<p class="hint">
		Repacks, inspections and repairs, for your own planning. Your rigger and the manufacturer decide
		whether the item is airworthy.
	</p>
	<FormError id="remove-service-error" message={errorFor('removeService')} />
	{#if d.service.length === 0}
		<p>No service entries.</p>
	{:else}
		<ul class="results rows" aria-label="Service entries">
			{#each d.service as entry (entry.id)}
				<li>
					<span class="title">{SERVICE_LABEL[entry.kind]} on {formatDay(entry.done_on)}</span>
					{#if entry.due_on}<span class="meta">Next due: {formatDay(entry.due_on)}</span>{/if}
					{#if entry.performed_by}<span class="meta">Done by: {entry.performed_by}</span>{/if}
					{#if entry.notes}<span class="meta notes">{entry.notes}</span>{/if}
					<form method="POST" action="?/removeService">
						<input type="hidden" name="entry" value={entry.id} />
						<button class="btn btn-sm preset-filled-error-500" type="submit">Remove</button>
					</form>
				</li>
			{/each}
		</ul>
	{/if}
	{#if page.url.searchParams.get('service')}<p role="status">Service entry saved.</p>{/if}
	<form method="POST" action="?/service" class="form" novalidate use:serviceEnhance>
		<FormError id="service-error" message={serviceError} />
		<input type="hidden" name="client_key" bind:value={$serviceData.client_key} />
		<div class="pair">
			<div class="field">
				<label for="service-kind">Service</label>
				<select id="service-kind" name="kind" bind:value={$serviceData.kind}>
					{#each Object.entries(SERVICE_LABEL) as [value, label] (value)}
						<option {value}>{label}</option>
					{/each}
				</select>
			</div>
			<div class="field">
				<label for="done_on">Done on</label>
				<input id="done_on" name="done_on" type="date" required bind:value={$serviceData.done_on} aria-describedby={serviceError ? 'service-error' : undefined} />
			</div>
			<div class="field">
				<label for="due_on">Next due (optional)</label>
				<input id="due_on" name="due_on" type="date" bind:value={$serviceData.due_on} aria-describedby={serviceError ? 'service-error' : undefined} />
			</div>
		</div>
		<div class="field">
			<label for="performed_by">Done by (optional)</label>
			<input id="performed_by" name="performed_by" maxlength="120" bind:value={$serviceData.performed_by} />
		</div>
		<div class="field">
			<label for="service-notes">Notes (optional)</label>
			<textarea id="service-notes" name="notes" maxlength="1000" rows="2" bind:value={$serviceData.notes}></textarea>
		</div>
		<div class="form-actions"><button class="btn preset-tonal" type="submit">Add service entry</button></div>
	</form>

	<h2>{c.archived ? 'Restore' : 'Archive'}</h2>
	<p class="hint">
		{c.archived
			? 'Restoring puts it back in your current gear list.'
			: 'Archived gear keeps its history; archiving takes it out of its rig today.'}
	</p>
	<!-- Archive and remove-entry are one-button posts with no fields: plain form actions. -->
	<FormError id="archive-error" message={errorFor('archive')} />
	<form method="POST" action="?/archive">
		<input type="hidden" name="version" value={c.version} />
		<input type="hidden" name="archived" value={c.archived ? 'false' : 'true'} />
		<button class="btn preset-tonal" type="submit">{c.archived ? 'Restore' : 'Archive'}</button>
	</form>

	<h2>Delete</h2>
	<form method="POST" action="?/delete" class="form" novalidate use:deleteEnhance>
		<FormError id="delete-error" message={deleteError} />
		<input type="hidden" name="version" value={c.version} />
		<label class="choice"><input type="checkbox" name="confirm" bind:checked={$deleteData.confirm} aria-describedby={deleteError ? 'delete-error' : undefined} /> Delete this item, its service entries and history</label>
		<div class="form-actions"><button class="btn preset-filled-error-500" type="submit">Delete permanently</button></div>
	</form>

	<ReviewHistory events={d.events} />
{/if}

<style>
	.ok {
		color: var(--ok-fg);
		font-weight: 600;
	}

	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
		gap: 1rem;
	}

	fieldset {
		border: 0;
		padding: 0;
		margin: 0;
	}

	legend {
		font-weight: 650;
		margin-bottom: 0.3rem;
	}


	.title {
		font-weight: 600;
		flex-basis: 100%;
	}

	.meta {
		color: var(--muted);
		flex-basis: 100%;
		overflow-wrap: anywhere;
	}

	.notes {
		white-space: pre-line;
	}

</style>
