<script lang="ts">
	import TextArea from '#lib/ui/TextArea.svelte';
	import { page } from '$app/state';
	import type { Writable } from 'svelte/store';
	import { superForm } from 'sveltekit-superforms';
	import { valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import FormError from '#lib/ui/FormError.svelte';
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { LISTING_ORDER, duplicateForm, listingForm, reviewFormError } from '#lib/features/review/review-forms.ts';
	import ReviewHistory from '#lib/features/review/ReviewHistory.svelte';
	import { COUNTRY_OPTIONS } from '#lib/countries.ts';
	import {
		AUDIENCE_VALUES,
		CATEGORY_VALUES,
		DISCIPLINE_VALUES
	} from '#lib/features/explore/listing-filters.ts';
	import {
		AUDIENCE_LABEL,
		CATEGORY_LABEL,
		DISCIPLINE_LABEL,
		PRICE_BASIS_LABEL,
		PRICE_TIER_ROWS
	} from '#lib/features/explore/listings.ts';
	import { reviewMessage } from '#lib/review-messages.ts';
	import type { PageProps } from './$types';
	import FieldPair from '#lib/ui/FieldPair.svelte';

	let { data, form }: PageProps = $props();
	const l = $derived(data.listing);
	// Save and duplicate: one schema each for the action and the page; without script they are
	// plain posts. superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const save = superForm(data.saveForm, { validators: valibotClient(listingForm), resetForm: false, onUpdated: ({ form }) => focusRefused('save-error', form) });
	const { form: saveStore, errors: saveErrors, message: saveMessage, enhance: saveEnhance } = save;
	// The price rows are named by row (`tier_label_0` …), so the store is read by name here.
	const saveData = saveStore as unknown as Writable<Record<string, any>>;
	const saveError = $derived(
		reviewMessage($saveMessage && $saveMessage !== 'saved' ? $saveMessage : reviewFormError($saveErrors, LISTING_ORDER))
	);
	// svelte-ignore state_referenced_locally
	const duplicate = superForm(data.duplicateForm, { validators: valibotClient(duplicateForm), onUpdated: ({ form }) => focusRefused('duplicate-error', form) });
	const { form: duplicateData, errors: duplicateErrors, message: duplicateMessage, enhance: duplicateEnhance } = duplicate;
	const duplicateError = $derived(reviewMessage($duplicateMessage ?? reviewFormError($duplicateErrors, ['of'])));
	// The status buttons are one-button posts with no fields: a plain form action.
	const errorFor = (name: string) =>
		form && form.form === name && 'error' in form ? reviewMessage(form.error) : undefined;
	const NEXT: Record<string, string[]> = {
		draft: ['review', 'archived'],
		review: ['draft', 'published', 'archived'],
		published: ['postponed', 'cancelled', 'archived'],
		postponed: ['published', 'cancelled', 'archived'],
		cancelled: ['archived'],
		archived: ['draft'],
		duplicate: []
	};
	const PUBLIC = ['published', 'postponed', 'cancelled'];
	// The saved price list plus two empty rows (all six after a refused save, so nothing typed
	// is lost), never more than the API accepts.
	// The saved price list plus two empty rows, and every row that has something typed in it
	// (so nothing typed is lost), never more than the API accepts.
	const tierRows = $derived.by(() => {
		let used = 0;
		for (let i = 0; i < PRICE_TIER_ROWS; i++) {
			if ($saveData[`tier_label_${i}`] || $saveData[`tier_amount_${i}`]) used = i + 1;
		}
		return Math.min(PRICE_TIER_ROWS, Math.max(used, (l?.price_tiers.length ?? 0) + 2));
	});
	const providerKnown = $derived(!l || data.providers.some((p) => p.id === l.provider_id));
	const venueKnown = $derived(!l?.venue_id || data.venues.some((x) => x.id === l.venue_id));
</script>

<svelte:head>
	<title>{l ? l.title : 'New listing'} · Reviewer tools · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p><a href="/review">Reviewer tools</a></p>
<h1>{l ? l.title : 'New listing'}</h1>
{#if l}
	<p class="lede">
		{l.status} · version {l.version}
		{#if PUBLIC.includes(l.status)} · <a href="/events/{l.id}">public page</a>{/if}
	</p>
{/if}
{#if page.url.searchParams.get('saved') || $saveMessage === 'saved'}
	<p role="status">Saved.</p>
{/if}
{#if page.url.searchParams.get('absorbed')}<p role="status">The duplicate now points here.</p>{/if}

{#if l?.status === 'duplicate'}
	<p>Consolidated into <a href="/review/listings/{l.duplicate_of_id}">the kept listing</a>.</p>
	<ReviewHistory events={l.events} />
{:else}
	<form method="GET" class="form grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-4" role="search">
		<div class="field">
			<label for="org_q">Find organizer</label>
			<input id="org_q" name="org_q" type="search" maxlength="80" defaultValue={data.orgQ} />
		</div>
		<div class="field">
			<label for="dz_q">Find dropzone</label>
			<input id="dz_q" name="dz_q" type="search" maxlength="80" defaultValue={data.dzQ} />
		</div>
		<div class="form-actions"><button class="btn preset-tonal" type="submit">Update choices</button></div>
	</form>

	<form method="POST" action="?/save" class="form" novalidate use:saveEnhance>
		<FormError id="save-error" message={saveError} />
		<input type="hidden" name="version" bind:value={$saveData.version} />

		<fieldset class="grid min-w-0 gap-4 rounded-card border border-line p-4">
			<legend class="px-[0.3rem] font-bold">What</legend>
			<div class="field">
				<label for="title">Title</label>
				<input id="title" name="title" maxlength="160" required bind:value={$saveData.title} />
			</div>
			<div class="field">
				<label for="category">Type</label>
				<select id="category" name="category" bind:value={$saveData.category}>
					{#each CATEGORY_VALUES as value (value)}
						<option {value}>{CATEGORY_LABEL[value]}</option>
					{/each}
				</select>
			</div>
			<div class="field">
				<label for="provider_id">Organizer</label>
				<select id="provider_id" name="provider_id" bind:value={$saveData.provider_id} required>
					<option value="">Choose…</option>
					{#if l && !providerKnown}<option value={l.provider_id} selected>Current organizer</option>{/if}
					{#each data.providers as provider (provider.id)}
						<option value={provider.id}
							>{provider.name}{provider.status === 'published' ? '' : ` (${provider.status})`}</option
						>
					{/each}
				</select>
				<p class="hint">Shows up to 50; search above to narrow. <a href="/review/organizers/new">New organizer</a></p>
			</div>
			<div class="field">
				<label for="summary">Summary (optional)</label>
				<TextArea id="summary" name="summary" maxlength={500} rows={3} bind:value={$saveData.summary} />
			</div>
		</fieldset>

		<fieldset class="grid min-w-0 gap-4 rounded-card border border-line p-4">
			<legend class="px-[0.3rem] font-bold">Where and when</legend>
			<div class="field">
				<label for="venue_id">Dropzone (optional)</label>
				<select id="venue_id" name="venue_id" bind:value={$saveData.venue_id}>
					<option value="">None — describe the location below</option>
					{#if l?.venue_id && !venueKnown}<option value={l.venue_id} selected>Current dropzone</option>{/if}
					{#each data.venues as venue (venue.id)}
						<option value={venue.id}>{venue.name} ({venue.country})</option>
					{/each}
				</select>
			</div>
			<div class="field">
				<label for="location_note">Location note</label>
				<input id="location_note" name="location_note" maxlength="200" bind:value={$saveData.location_note} />
			</div>
			<div class="field">
				<label for="country">Country</label>
				<select id="country" name="country" bind:value={$saveData.country} required>
					<option value="">Choose a country</option>
					{#each COUNTRY_OPTIONS as option (option.code)}
						<option value={option.code}>{option.name}</option>
					{/each}
				</select>
			</div>
			<FieldPair min="10rem">
				<div class="field">
					<label for="starts_on">First day</label>
					<input id="starts_on" name="starts_on" type="date" bind:value={$saveData.starts_on} />
				</div>
				<div class="field">
					<label for="ends_on">Last day</label>
					<input id="ends_on" name="ends_on" type="date" bind:value={$saveData.ends_on} />
				</div>
			</FieldPair>
			<div class="field">
				<label for="time_zone">Time zone of the dates</label>
				<input id="time_zone" name="time_zone" list="zones" maxlength="64" placeholder="Europe/Madrid" bind:value={$saveData.time_zone} />
				<datalist id="zones">
					{#each data.zones as zone (zone)}<option value={zone}></option>{/each}
				</datalist>
			</div>
		</fieldset>

		<fieldset class="grid min-w-0 gap-4 rounded-card border border-line p-4">
			<legend class="px-[0.3rem] font-bold">Who it is for</legend>
			<div class="flex flex-wrap gap-x-4" role="group" aria-label="Disciplines">
				{#each DISCIPLINE_VALUES as value (value)}
					<label class="choice"><input type="checkbox" name="disciplines" {value} bind:group={$saveData.disciplines} /> {DISCIPLINE_LABEL[value]}</label>
				{/each}
			</div>
			<div class="flex flex-wrap gap-x-4" role="group" aria-label="Intended for">
				{#each AUDIENCE_VALUES as value (value)}
					<label class="choice"><input type="checkbox" name="audience" {value} bind:group={$saveData.audience} /> {AUDIENCE_LABEL[value]}</label>
				{/each}
			</div>
			<div class="field">
				<label for="languages">Languages (ISO codes, e.g. "en, es")</label>
				<input id="languages" name="languages" maxlength="60" bind:value={$saveData.languages} />
			</div>
			<div class="field">
				<label for="prerequisites">Prerequisites, as the source states them</label>
				<TextArea id="prerequisites" name="prerequisites" maxlength={1000} rows={3} bind:value={$saveData.prerequisites} />
			</div>
		</fieldset>

		<fieldset class="grid min-w-0 gap-4 rounded-card border border-line p-4">
			<legend class="px-[0.3rem] font-bold">Price (optional)</legend>
			<FieldPair min="10rem">
				<div class="field">
					<label for="price_amount">Amount</label>
					<input id="price_amount" name="price_amount" inputmode="decimal" bind:value={$saveData.price_amount} />
				</div>
				<div class="field">
					<label for="price_currency">Currency</label>
					<input id="price_currency" name="price_currency" maxlength="3" placeholder="EUR" bind:value={$saveData.price_currency} />
				</div>
			</FieldPair>
			<div class="field">
				<label for="price_basis">Basis</label>
				<select id="price_basis" name="price_basis" bind:value={$saveData.price_basis}>
					<option value="">Not stated</option>
					{#each Object.entries(PRICE_BASIS_LABEL) as [value, label] (value)}
						<option {value}>{label}</option>
					{/each}
				</select>
			</div>
			<fieldset class="grid min-w-0 gap-4 rounded-card border border-line p-4 tiers">
				<legend class="px-[0.3rem] font-bold">Or a price list</legend>
				<p class="hint">
					Use instead of the single price when the price changes by date or has separate parts
					(registration, jump tickets, extras). Dates are inclusive, in the listing's time zone. Leave a
					row's name and amount empty to remove it.
				</p>
				{#each { length: tierRows } as _, i (i)}
					<fieldset class="grid min-w-0 gap-4 rounded-card border border-line p-4 tier">
						<legend class="px-[0.3rem] font-bold">Price {i + 1}</legend>
						<FieldPair min="10rem">
							<div class="field">
								<label for="tier_label_{i}">Pays for</label>
								<input id="tier_label_{i}" name="tier_label_{i}" maxlength="60" placeholder="Registration" bind:value={$saveData[`tier_label_${i}`]} />
							</div>
							<div class="field">
								<label for="tier_amount_{i}">Amount</label>
								<input id="tier_amount_{i}" name="tier_amount_{i}" inputmode="decimal" bind:value={$saveData[`tier_amount_${i}`]} />
							</div>
						</FieldPair>
						<FieldPair min="10rem">
							<div class="field">
								<label for="tier_currency_{i}">Currency</label>
								<input id="tier_currency_{i}" name="tier_currency_{i}" maxlength="3" placeholder="EUR" bind:value={$saveData[`tier_currency_${i}`]} />
							</div>
							<div class="field">
								<label for="tier_basis_{i}">Basis</label>
								<select id="tier_basis_{i}" name="tier_basis_{i}" bind:value={$saveData[`tier_basis_${i}`]}>
									<option value="">Not stated</option>
									{#each Object.entries(PRICE_BASIS_LABEL) as [value, label] (value)}
										<option {value}>{label}</option>
									{/each}
								</select>
							</div>
						</FieldPair>
						<FieldPair min="10rem">
							<div class="field">
								<label for="tier_from_{i}">From (optional)</label>
								<input id="tier_from_{i}" name="tier_from_{i}" type="date" bind:value={$saveData[`tier_from_${i}`]} />
							</div>
							<div class="field">
								<label for="tier_until_{i}">Until (optional)</label>
								<input id="tier_until_{i}" name="tier_until_{i}" type="date" bind:value={$saveData[`tier_until_${i}`]} />
							</div>
						</FieldPair>
						<label class="choice">
							<input type="checkbox" name="tier_optional_{i}" bind:checked={$saveData[`tier_optional_${i}`]} />
							An optional extra
						</label>
					</fieldset>
				{/each}
			</fieldset>
			<div class="field">
				<label for="price_note">Price note</label>
				<input id="price_note" name="price_note" maxlength="280" bind:value={$saveData.price_note} />
			</div>
		</fieldset>

		<fieldset class="grid min-w-0 gap-4 rounded-card border border-line p-4">
			<legend class="px-[0.3rem] font-bold">Links and source</legend>
			<div class="field">
				<label for="registration_url">Registration or contact link</label>
				<input id="registration_url" name="registration_url" type="url" bind:value={$saveData.registration_url} />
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
		</fieldset>

		<div class="form-actions">
			<button class="btn preset-filled-primary-500" type="submit">{l ? 'Save changes' : 'Create draft'}</button>
		</div>
	</form>

	{#if l}
		<h2>Status</h2>
		<FormError id="status-error" message={errorFor('status')} />
		<form method="POST" action="?/status" class="form-actions">
			<input type="hidden" name="version" value={l.version} />
			{#each NEXT[l.status] ?? [] as status (status)}
				<button class="btn preset-tonal" type="submit" name="status" value={status}>Make {status}</button>
			{/each}
		</form>
		<p class="hint">Postponing clears the announced dates (they stay in the history).</p>

		<h2>Mark as a duplicate</h2>
		<form method="POST" action="?/duplicate" class="form" novalidate use:duplicateEnhance>
			<FormError id="duplicate-error" message={duplicateError} />
			<input type="hidden" name="version" value={l.version} />
			<div class="field">
				<label for="of">ID of the listing to keep</label>
				<input id="of" name="of" maxlength="36" autocomplete="off" bind:value={$duplicateData.of} aria-describedby={duplicateError ? 'duplicate-error' : undefined} />
				<p class="hint">Final: this listing's address will point to the kept one, and its source is kept in that listing's history.</p>
			</div>
			<div class="form-actions"><button class="btn preset-tonal" type="submit">Consolidate</button></div>
		</form>

		<ReviewHistory events={l.events} />
	{/if}
{/if}
