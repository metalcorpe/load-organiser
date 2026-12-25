<script lang="ts">
	import { superForm } from 'sveltekit-superforms';
	import { valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import FormError from '#lib/ui/FormError.svelte';
	import { focusRefused, focusSaved } from '#lib/forms/focus-error.ts';
	import { firstFieldError } from '#lib/forms/first-error.ts';
	import { exitWeightForm, licenceForm } from '#lib/features/gear/preference-forms.ts';
	import { LICENCES, LICENCE_LABEL, licenceMessage } from '#lib/currency.ts';
	import { UNIT_NAME, weightMessage } from '#lib/features/gear/wing-loading.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	// Licence and exit weight: one schema each for the action and the page; without script they
	// are plain posts. superForm reads its initial data once, by design; it tracks updates itself.
	// svelte-ignore state_referenced_locally
	const licence = superForm(data.licenceForm, { validators: valibotClient(licenceForm), resetForm: false, onUpdated: ({ form }) => (form.message === 'saved' ? focusSaved('licence-saved') : focusRefused('licence-error', form)) });
	const { form: licenceData, errors: licenceErrors, message: licenceMsg, enhance: licenceEnhance } = licence;
	const licenceError = $derived(
		licenceMessage($licenceMsg && $licenceMsg !== 'saved' ? $licenceMsg : firstFieldError($licenceErrors, ['licence']))
	);
	// svelte-ignore state_referenced_locally
	const weight = superForm(data.exitWeightForm, { validators: valibotClient(exitWeightForm), resetForm: false, onUpdated: ({ form }) => (form.message === 'saved' || form.message === 'cleared' ? focusSaved('exit-weight-saved') : focusRefused('exit-weight-error', form)) });
	const { form: weightData, errors: weightErrors, message: weightMsg, enhance: weightEnhance } = weight;
	const weightError = $derived(
		weightMessage(
			$weightMsg && $weightMsg !== 'saved' && $weightMsg !== 'cleared'
				? $weightMsg
				: firstFieldError($weightErrors, ['exit_weight', 'exit_weight_unit'])
		)
	);
</script>

<svelte:head>
	<title>Jump preferences · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p><a href="/profile">Me</a></p>
<h1>Jump preferences</h1>
<p class="lede">Only you can see these. They only change what your own pages show.</p>

<section class="setting" aria-labelledby="licence-heading">
	<h2 id="licence-heading">Licence</h2>
	<p>Set it to see your jump currency and progress toward your next licence.</p>
	<details class="about">
		<summary>How it is used</summary>
		<p>
			Currency uses the number of days USPA recommends for your licence (USPA SIM 5-2), counted from
			your most recent logged jump. Progress uses the jump and freefall time requirements for the
			next licence (USPA SIM 3-1).
		</p>
	</details>
	<form method="POST" action="?/licence" class="form" novalidate use:licenceEnhance>
		{#if $licenceMsg === 'saved'}
			<p role="status" class="ok" id="licence-saved">Licence saved.</p>
		{:else}
			<FormError id="licence-error" message={licenceError} />
		{/if}
		{#if data.licence === null}
			<p class="hint">Your current licence could not be loaded. Saving sets it again.</p>
		{/if}
		<div class="field">
			<label for="licence">Licence</label>
			<select id="licence" name="licence" bind:value={$licenceData.licence} aria-describedby={licenceError ? 'licence-error' : undefined}>
				{#each LICENCES as value (value)}
					<option {value}>{LICENCE_LABEL[value]}</option>
				{/each}
			</select>
		</div>
		<div class="form-actions">
			<button class="btn preset-filled-primary-500" type="submit">Save licence</button>
		</div>
	</form>
</section>

<section class="setting" aria-labelledby="weight-heading">
	<h2 id="weight-heading">Exit weight</h2>
	<p>Your weight with your gear on, for the wing loading of your jumps.</p>
	<details class="about">
		<summary>How it is used</summary>
		<p>
			Wing loading is your exit weight in pounds divided by your main canopy size in square feet.
			A jump can have its own exit weight; this one is used for all your other jumps.
		</p>
	</details>
	<form method="POST" action="?/exitWeight" class="form" novalidate use:weightEnhance>
		{#if $weightMsg === 'saved' || $weightMsg === 'cleared'}
			<p role="status" class="ok" id="exit-weight-saved">
				{$weightMsg === 'cleared' ? 'Exit weight removed.' : 'Exit weight saved.'}
			</p>
		{:else}
			<FormError id="exit-weight-error" message={weightError} />
		{/if}
		{#if data.exitWeight === null}
			<p class="hint">Your current exit weight could not be loaded. Saving sets it again.</p>
		{/if}
		<div class="pair">
			<div class="field">
				<label for="exit_weight">Exit weight (optional)</label>
				<input
					id="exit_weight"
					name="exit_weight"
					inputmode="decimal"
					maxlength="6"
					autocomplete="off"
					bind:value={$weightData.exit_weight}
					aria-describedby={weightError ? 'exit-weight-error exit-weight-hint' : 'exit-weight-hint'}
					aria-invalid={weightError ? 'true' : undefined}
				/>
				<p class="hint" id="exit-weight-hint">30 to 250 kg (67 to 551 lb). Leave empty to remove it.</p>
			</div>
			<fieldset class="field">
				<legend>Unit</legend>
				{#each Object.entries(UNIT_NAME) as [value, name] (value)}
					<label class="choice"
						><input type="radio" name="exit_weight_unit" {value} bind:group={$weightData.exit_weight_unit} />
						{name}</label
					>
				{/each}
			</fieldset>
		</div>
		<div class="form-actions">
			<button class="btn preset-filled-primary-500" type="submit">Save exit weight</button>
		</div>
	</form>
</section>

<style>
	/* Two settings, each a heading, one line on what it does, the detail folded, then its form.
	   Separated by a rule rather than two cards of equal weight. */
	.setting {
		max-width: var(--measure);
		padding: 1rem 0 1.25rem;
	}

	.setting + .setting {
		border-top: 1px solid var(--border);
	}

	h2 {
		margin: 0 0 0.35rem;
		font-size: 1.15rem;
	}

	.setting > p {
		margin: 0 0 0.25rem;
	}

	.about {
		margin: 0 0 0.75rem;
		color: var(--muted);
	}

	.about summary {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		color: var(--accent);
		font-weight: 600;
		cursor: pointer;
	}

	.about p {
		margin: 0 0 0.5rem;
	}

	.pair {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
	}
</style>
