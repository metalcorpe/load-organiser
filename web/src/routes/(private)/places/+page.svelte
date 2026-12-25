<script lang="ts">
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { superForm } from 'sveltekit-superforms';
	import { valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import PrivacyLabel from '#lib/ui/PrivacyLabel.svelte';
	import FormError from '#lib/ui/FormError.svelte';
	import PlaceEditor from './PlaceEditor.svelte';
	import { placeError, placeForm } from '#lib/features/explore/place-form.ts';
	import Notice from '#lib/ui/Notice.svelte';
	import { COUNTRY_OPTIONS, countryName } from '#lib/countries.ts';
	import { directoryMessage } from '#lib/features/explore/directory-messages.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const errorFor = (name: string, id?: string) =>
		form && form.form === name && 'error' in form && (!id || ('id' in form && form.id === id))
			? directoryMessage(form.error)
			: undefined;
	// Add a place: one schema for the action and the page; without script it is a plain post.
	// superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const add = superForm(data.addForm, { validators: valibotClient(placeForm), onUpdated: ({ form }) => focusRefused('add-error', form) });
	const { form: addData, errors: addErrors, message: addMessage, enhance: addEnhance } = add;
	const addError = $derived(directoryMessage($addMessage && $addMessage !== 'saved' ? $addMessage : placeError($addErrors)));
	const addDescribedBy = $derived(addError ? 'add-error' : undefined);
</script>

<svelte:head>
	<title>Private places · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<h1>Private places</h1>
<PrivacyLabel />
<p class="lede">
	Add a field that is not in the dropzone list, so you can log jumps there right away. Adding a
	place does not publish it or notify anyone.
</p>

<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)]" aria-labelledby="add-heading">
	<h2 id="add-heading">Add a place</h2>
	{#if !data.emailVerified}
		<p class="hint">Confirm your email address on your <a href="/profile">profile</a> to save places.</p>
	{/if}
	<form method="POST" action="?/create" class="form" novalidate use:addEnhance>
		<FormError id="add-error" message={addError} />
		{#if $addMessage === 'saved'}<p role="status">Place saved.</p>{/if}
		<div class="field">
			<label for="new-name">Name</label>
			<input id="new-name" name="name" required maxlength="120" autocomplete="off" bind:value={$addData.name} aria-describedby={addDescribedBy} />
		</div>
		<div class="field">
			<label for="new-country">Country</label>
			<select id="new-country" name="country" required bind:value={$addData.country} aria-describedby={addDescribedBy}>
				<option value="">Choose a country</option>
				{#each COUNTRY_OPTIONS as option (option.code)}
					<option value={option.code}>{option.name}</option>
				{/each}
			</select>
		</div>
		<div class="form-actions"><button class="btn preset-filled-primary-500" type="submit">Save place</button></div>
	</form>
</section>

{#if !data.places.ok}
	<FormError id="places-error" message={directoryMessage(data.places.reason)} />
{:else if data.places.items.length === 0}
	<p>You have no private places yet.</p>
{:else}
	<ul class="places" aria-label="Your private places">
		{#each data.places.items as place (place.id)}
			<li class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)]" data-testid="place">
				<h2>{place.name}</h2>
				<p class="meta">
					{countryName(place.country)}
					{#if place.venue}
						· linked to <a href="/dz/{place.venue.id}">{place.venue.name}</a>
						{#if place.venue.status === 'closed'}(closed){/if}
					{:else}
						· not linked to a listed dropzone
					{/if}
				</p>

				<PlaceEditor placeId={place.id} initial={data.placeForms[place.id]} />

				<div class="actions">
					{#if place.venue}
						<form method="POST" action="?/unlink">
							<input type="hidden" name="id" value={place.id} />
							<button class="btn preset-tonal" type="submit">Unlink</button>
						</form>
					{:else}
						<a class="btn preset-tonal" href="/places?link={place.id}&q={encodeURIComponent(place.name)}">Link to a listed dropzone</a>
					{/if}
					<form method="POST" action="?/remove">
						<input type="hidden" name="id" value={place.id} />
						<button class="btn preset-filled-error-500" type="submit">Remove</button>
					</form>
				</div>
				<FormError
					id="place-error-{place.id}"
					message={errorFor('link', place.id) ?? errorFor('unlink', place.id) ?? errorFor('remove', place.id)}
				/>

				{#if data.linking === place.id}
					<section aria-label="Find a listed dropzone">
						<form method="GET" class="form" role="search">
							<input type="hidden" name="link" value={place.id} />
							<div class="field">
								<label for="link-q">Search listed dropzones</label>
								<input id="link-q" name="q" type="search" maxlength="80" defaultValue={data.q} />
							</div>
							<div class="form-actions"><button class="btn preset-tonal" type="submit">Search</button></div>
						</form>
						{#if data.matches && !data.matches.ok}
							<FormError id="matches-error" message={directoryMessage(data.matches.reason)} />
						{:else if data.matches && data.matches.items.length === 0}
							<p>No listed dropzone matches. Your place stays private and usable as it is.</p>
						{:else if data.matches}
							<ul class="matches">
								{#each data.matches.items as venue (venue.id)}
									<li>
										<form method="POST" action="?/link">
											<input type="hidden" name="id" value={place.id} />
											<input type="hidden" name="venue_id" value={venue.id} />
											<button class="btn preset-tonal" type="submit">
												Link to {venue.name}, {countryName(venue.country)}
											</button>
										</form>
									</li>
								{/each}
							</ul>
						{/if}
					</section>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

<p class="hint">Linking only affects your own records. It does not tell the dropzone or anyone else.</p>

<style>
	.card {
		border: 1px solid transparent;
		box-shadow: var(--shadow-card);
		border-radius: var(--radius);
		background: var(--surface);
		padding: 1rem;
		margin: 1rem 0;
	}

	h2 {
		font-size: 1.1rem;
		margin: 0 0 0.25rem;
	}

	.places,
	.matches {
		list-style: none;
		padding: 0;
		margin: 0;
	}

	.meta {
		color: var(--muted);
		margin: 0 0 0.5rem;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.75rem;
	}

	.matches li {
		margin: 0.5rem 0;
	}
</style>
