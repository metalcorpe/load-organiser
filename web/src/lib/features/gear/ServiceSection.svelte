<script lang="ts">
	import type { Action } from 'svelte/action';
	import type { InferOutput } from 'valibot';
	import { page } from '$app/state';
	import FieldPair from '#lib/ui/FieldPair.svelte';
	import FormError from '#lib/ui/FormError.svelte';
	import Meta from '#lib/ui/Meta.svelte';
	import PageTitle from '#lib/ui/PageTitle.svelte';
	import { formatDay } from '#lib/features/explore/listings.ts';
	import { SERVICE_LABEL } from '#lib/features/gear/gear.ts';
	import type { serviceForm } from '#lib/features/gear/gear-forms.ts';

	/** Repacks, inspections and repairs of one component: the entries, and a form to add one. */
	let {
		fields = $bindable(),
		entries,
		error,
		removeError,
		enhance = () => {}
	}: {
		fields: InferOutput<typeof serviceForm>;
		entries: {
			id: string;
			kind: keyof typeof SERVICE_LABEL;
			done_on: string;
			due_on?: string | null;
			performed_by?: string | null;
			notes?: string | null;
		}[];
		error: string | undefined;
		removeError: string | undefined;
		enhance?: Action<HTMLFormElement>;
	} = $props();
</script>

<h2 id="service-heading">Service history</h2>
<p class="hint">
	Repacks, inspections and repairs, for your own planning. Your rigger and the manufacturer decide
	whether the item is airworthy.
</p>
<FormError id="remove-service-error" message={removeError} />
{#if entries.length === 0}
	<p>No service entries.</p>
{:else}
	<ul class="results rows" aria-label="Service entries">
		{#each entries as entry (entry.id)}
			<li>
				<PageTitle>{SERVICE_LABEL[entry.kind]} on {formatDay(entry.done_on)}</PageTitle>
				{#if entry.due_on}<Meta>Next due: {formatDay(entry.due_on)}</Meta>{/if}
				{#if entry.performed_by}<Meta>Done by: {entry.performed_by}</Meta>{/if}
				{#if entry.notes}<Meta class="whitespace-pre-line">{entry.notes}</Meta>{/if}
				<form method="POST" action="?/removeService">
					<input type="hidden" name="entry" value={entry.id} />
					<button class="btn btn-sm preset-filled-error-500" type="submit">Remove</button>
				</form>
			</li>
		{/each}
	</ul>
{/if}
{#if page.url.searchParams.get('service')}<p role="status">Service entry saved.</p>{/if}
<form method="POST" action="?/service" class="form" novalidate use:enhance>
	<FormError id="service-error" message={error} />
	<input type="hidden" name="client_key" bind:value={fields.client_key} />
	<FieldPair min="10rem">
		<div class="field">
			<label for="service-kind">Service</label>
			<select id="service-kind" name="kind" bind:value={fields.kind}>
				{#each Object.entries(SERVICE_LABEL) as [value, label] (value)}
					<option {value}>{label}</option>
				{/each}
			</select>
		</div>
		<div class="field">
			<label for="done_on">Done on</label>
			<input id="done_on" name="done_on" type="date" required bind:value={fields.done_on} aria-describedby={error ? 'service-error' : undefined} />
		</div>
		<div class="field">
			<label for="due_on">Next due (optional)</label>
			<input id="due_on" name="due_on" type="date" bind:value={fields.due_on} aria-describedby={error ? 'service-error' : undefined} />
		</div>
	</FieldPair>
	<div class="field">
		<label for="performed_by">Done by (optional)</label>
		<input id="performed_by" name="performed_by" maxlength="120" bind:value={fields.performed_by} />
	</div>
	<div class="field">
		<label for="service-notes">Notes (optional)</label>
		<textarea id="service-notes" name="notes" maxlength="1000" rows="2" bind:value={fields.notes}></textarea>
	</div>
	<div class="form-actions"><button class="btn preset-tonal" type="submit">Add service entry</button></div>
</form>
