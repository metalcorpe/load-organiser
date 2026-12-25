<script lang="ts">
	import type { Action } from 'svelte/action';
	import type { InferOutput } from 'valibot';
	import FieldPair from '#lib/ui/FieldPair.svelte';
	import FormError from '#lib/ui/FormError.svelte';
	import TextArea from '#lib/ui/TextArea.svelte';
	import {
		KIND_LABEL,
		METHOD_LABEL,
		RELATION_LABEL,
		REPACK_INTERVAL_DEFAULT,
		SERVICE_LABEL
	} from '#lib/features/gear/gear.ts';
	import type { componentForm } from '#lib/features/gear/gear-forms.ts';

	/**
	 * The component form (add and edit). Its fields are the page's form store (`fields`, bound),
	 * so nothing typed is lost when the server refuses a send; every field is a plain named input,
	 * so it also posts without JavaScript.
	 */
	let {
		fields = $bindable(),
		component: c,
		error,
		showInterval,
		showSize,
		enhance = () => {}
	}: {
		fields: InferOutput<typeof componentForm>;
		component: { manufactured?: string | null } | null;
		error: string | undefined;
		/** Only a reserve has a repack interval. */
		showInterval: boolean;
		/** Only a main or reserve canopy has a size. */
		showSize: boolean;
		/** Sends the form without a page load when JavaScript runs (the page's form library). */
		enhance?: Action<HTMLFormElement>;
	} = $props();
	const PRECISION: Record<number, string> = { 4: 'year only', 7: 'month only', 10: 'exact day' };
</script>

<form method="POST" action="?/save" class="form" novalidate use:enhance>
	<FormError id="save-error" message={error} />
	<input type="hidden" name="version" bind:value={fields.version} />
	{#if !c}<input type="hidden" name="client_key" bind:value={fields.client_key} />{/if}
	<div class="field">
		<label for="kind">Type</label>
		<select id="kind" name="kind" required bind:value={fields.kind} aria-describedby={error ? 'save-error' : undefined}>
			{#each Object.entries(KIND_LABEL) as [value, label] (value)}
				<option {value}>{label}</option>
			{/each}
		</select>
	</div>
	<div class="field">
		<label for="label">Label</label>
		<input id="label" name="label" maxlength="80" required bind:value={fields.label} aria-describedby={error ? 'save-error' : undefined} />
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
				aria-describedby={error ? 'save-error canopy-size-hint' : 'canopy-size-hint'}
				bind:value={fields.canopy_size_sqft}
			/>
			<p class="hint" id="canopy-size-hint">
				As on the canopy's label, e.g. 170. A main canopy's size gives the wing loading of the jumps
				it is recorded on, with your exit weight.
			</p>
		</div>
	{/if}
	<FieldPair min="10rem">
		<div class="field">
			<label for="manufacturer">Manufacturer (optional)</label>
			<input id="manufacturer" name="manufacturer" maxlength="80" bind:value={fields.manufacturer} />
		</div>
		<div class="field">
			<label for="model">Model (optional)</label>
			<input id="model" name="model" maxlength="80" bind:value={fields.model} />
		</div>
	</FieldPair>
	<div class="field">
		<label for="serial">Serial number (optional, private)</label>
		<input id="serial" name="serial" maxlength="120" autocomplete="off" spellcheck="false" bind:value={fields.serial} />
		<p class="hint">Kept exactly as typed, including leading zeros and punctuation. Never shown to anyone else.</p>
	</div>
	<div class="field">
		<label for="manufactured">Manufactured (optional)</label>
		<input id="manufactured" name="manufactured" maxlength="10" placeholder="2019 or 2019-04" bind:value={fields.manufactured} />
		<p class="hint">
			Enter only what the label shows: a year, a year and month, or a full date.
			{#if c?.manufactured}Stored as {PRECISION[c.manufactured.length]}.{/if}
		</p>
	</div>
	<fieldset class="field border-0 p-0">
		<legend class="mb-[0.3rem] font-[650]">How you hold it</legend>
		{#each Object.entries(RELATION_LABEL) as [value, label] (value)}
			<label class="choice"><input type="radio" name="relation" {value} bind:group={fields.relation} /> {label}</label>
		{/each}
	</fieldset>
	{#if fields.relation === 'owned'}
		<FieldPair min="10rem">
			<div class="field">
				<label for="acquisition_method">How you got it (optional)</label>
				<select id="acquisition_method" name="acquisition_method" bind:value={fields.acquisition_method}>
					<option value="">Not stated</option>
					{#each Object.entries(METHOD_LABEL) as [value, label] (value)}
						<option {value}>{label}</option>
					{/each}
				</select>
			</div>
			<div class="field">
				<label for="acquired">When (optional)</label>
				<input id="acquired" name="acquired" maxlength="10" placeholder="2020 or 2020-06" bind:value={fields.acquired} />
			</div>
		</FieldPair>
	{/if}
	{#if showInterval}
		<fieldset class="field border-0 p-0">
			<legend class="mb-[0.3rem] font-[650]">Repack interval</legend>
			<p class="hint" id="repack-interval-hint">
				The next repack is counted from your last recorded repack, unless you entered a due date with
				it. Your country's rule may differ from USPA's.
			</p>
			<label class="choice"
				><input type="radio" name="repack_interval" value="unset" bind:group={fields.repack_interval} />
				Not chosen yet ({REPACK_INTERVAL_DEFAULT} days is assumed, and said wherever the date appears)</label
			>
			<label class="choice"
				><input type="radio" name="repack_interval" value="uspa" bind:group={fields.repack_interval} />
				{REPACK_INTERVAL_DEFAULT} days (USPA / FAA 14 CFR 105.43)</label
			>
			<label class="choice"
				><input type="radio" name="repack_interval" value="own" bind:group={fields.repack_interval} />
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
					bind:value={fields.repack_interval_days}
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
			bind:value={fields.end_of_life_on}
		/>
		<p class="hint" id="end-of-life-hint">
			Only a date from the label or the manufacturer's documents, for example an AAD's end of life.
			The app never estimates it.
		</p>
	</div>
	<fieldset class="field border-0 p-0">
		<legend class="mb-[0.3rem] font-[650]">Jump limit (optional)</legend>
		<p class="hint" id="jump-limit-hint">
			Your own number, for example a reline after a number of jumps. Nothing is filled in for you:
			use the manufacturer's or your rigger's figure. It counts the jumps logged with this item since
			its latest service of the kind chosen below, or all of them when there is none.
		</p>
		<FieldPair min="10rem">
			<div class="field">
				<label for="jump_limit">Limit in jumps</label>
				<input
					id="jump_limit"
					name="jump_limit"
					inputmode="numeric"
					maxlength="7"
					aria-describedby="jump-limit-hint"
					bind:value={fields.jump_limit}
				/>
			</div>
			<div class="field">
				<label for="jump_limit_label">What is due then</label>
				<input
					id="jump_limit_label"
					name="jump_limit_label"
					maxlength="80"
					placeholder="e.g. Reline"
					bind:value={fields.jump_limit_label}
				/>
			</div>
		</FieldPair>
		<div class="field">
			<label for="jump_limit_service_kind">Count restarts after</label>
			<select id="jump_limit_service_kind" name="jump_limit_service_kind" bind:value={fields.jump_limit_service_kind}>
				{#each Object.entries(SERVICE_LABEL) as [value, label] (value)}
					<option {value}>{label}</option>
				{/each}
			</select>
		</div>
	</fieldset>
	<div class="field">
		<label for="notes">Notes (optional, private)</label>
		<TextArea id="notes" name="notes" maxlength={1000} rows={3} bind:value={fields.notes} />
	</div>
	<div class="form-actions"><button class="btn preset-filled-primary-500" type="submit">{c ? 'Save changes' : 'Save component'}</button></div>
</form>
