<script lang="ts">
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { superForm } from 'sveltekit-superforms';
	import { valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import Disclosure from '#lib/ui/Disclosure.svelte';
	import FormError from '#lib/ui/FormError.svelte';
	import PlanEditor from './PlanEditor.svelte';
	import { planError, planForm } from '#lib/features/explore/plan-form.ts';
	import PrivacyLabel from '#lib/ui/PrivacyLabel.svelte';
	import { page } from '$app/state';
	import { CATEGORY_LABEL, formatRange, listingMessage, statusLabel } from '#lib/features/explore/listings.ts';
	import { safeReturnPath } from '#lib/safe-return.ts';
	import type { PageProps } from './$types';
	import FieldPair from '#lib/ui/FieldPair.svelte';
	import Meta from '#lib/ui/Meta.svelte';
	import PageTitle from '#lib/ui/PageTitle.svelte';

	let { data, form }: PageProps = $props();

	const errorFor = (name: string, id?: string) =>
		form && form.form === name && 'error' in form && (!id || ('id' in form && form.id === id))
			? listingMessage(form.error)
			: undefined;
	// New plan: one schema for the action and the page; without script it is a plain post.
	// superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const create = superForm(data.createForm, { validators: valibotClient(planForm), resetForm: false, onUpdated: ({ form }) => focusRefused('create-error', form) });
	const { form: createData, errors: createErrors, message: createMessage, enhance: createEnhance } = create;
	const createError = $derived(listingMessage($createMessage ?? planError($createErrors)));
	const createDescribedBy = $derived(createError ? 'create-error' : undefined);
	const created = $derived(page.url.searchParams.get('created') === '1');
	// Where the new plan was started from: an event or a dropzone page on this site.
	const back = $derived.by(() => {
		const path = safeReturnPath(page.url.searchParams.get('back'));
		if (path?.startsWith('/events/')) return { href: path, label: 'Back to the event' };
		if (path?.startsWith('/dz/')) return { href: path, label: 'Back to the dropzone' };
		return null;
	});
	// The new-plan form is open when a page sent you here to plan, or it has something to say.
	const planning = $derived(Boolean(data.start) || Boolean(createError));
</script>

<svelte:head>
	<title>Plans and saved events · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p><a href="/profile">Me</a></p>
<h1>Plans and saved events</h1>
<PrivacyLabel />
<p class="lede">
	A plan is dates you mean to be somewhere; a saved event is a bookmark. Neither registers you,
	is shared, or becomes a logged jump.
</p>

{#if created}
	<p role="status" class="ok">
		Plan saved privately.{#if back}
			<a href={back.href}>{back.label}</a>{/if}
	</p>
{/if}

{#snippet newPlan()}
	{#if !data.emailVerified}
		<p class="hint">Confirm your email address (see Me) to save plans.</p>
	{/if}
	<form method="POST" action="?/create" class="form" novalidate use:createEnhance>
		<FormError id="create-error" message={createError} />
		{#if data.start?.kind === 'opportunity'}
			<input type="hidden" name="opportunity_id" value={data.start.id} />
			<p class="hint">
				Dates below start from the listing's dates; change them to your own. Registering is still
				done with the organizer.
			</p>
		{:else if data.start?.kind === 'venue'}
			<input type="hidden" name="venue_id" value={data.start.id} />
		{/if}
		<div class="field">
			<label for="new-title">Title</label>
			<input
				id="new-title"
				name="title"
				required
				maxlength="120"
				bind:value={$createData.title}
				aria-describedby={createDescribedBy}
				autocomplete="off"
			/>
		</div>
		<FieldPair min="10rem">
			<div class="field">
				<label for="new-start">First day</label>
				<input id="new-start" name="starts_on" type="date" required bind:value={$createData.starts_on} aria-describedby={createDescribedBy} />
			</div>
			<div class="field">
				<label for="new-end">Last day</label>
				<input id="new-end" name="ends_on" type="date" required bind:value={$createData.ends_on} aria-describedby={createDescribedBy} />
			</div>
		</FieldPair>
		{#if !data.start && data.places.length > 0}
			<div class="field">
				<label for="new-place">Private place (optional)</label>
				<select id="new-place" name="place_id" bind:value={$createData.place_id} aria-describedby={createDescribedBy}>
					<option value="">None</option>
					{#each data.places as place (place.id)}
						<option value={place.id}>{place.name}</option>
					{/each}
				</select>
			</div>
		{/if}
		<div class="field">
			<label for="new-note">Note (optional, private)</label>
			<textarea id="new-note" name="note" maxlength="500" rows="2" bind:value={$createData.note} aria-describedby={createDescribedBy}></textarea>
		</div>
		<div class="form-actions"><button class="btn preset-filled-primary-500" type="submit">Save plan</button></div>
	</form>
{/snippet}

<!-- Sent here from an event or a dropzone to plan: the form comes first. -->
{#if data.start}
	<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)]" aria-labelledby="new-heading">
		<h2 id="new-heading">Plan a visit: {data.start.title}</h2>
		{@render newPlan()}
		<p class="hint">
			<a href={data.start.kind === 'opportunity' ? `/events/${data.start.id}` : `/dz/${data.start.id}`}
				>{data.start.kind === 'opportunity' ? 'Back to the event' : 'Back to the dropzone'}</a
			> without planning.
		</p>
	</section>
{/if}

<section class="my-6" aria-labelledby="plans-heading">
<h2 id="plans-heading" class="mb-2 mt-0">Visit plans</h2>
<FormError id="remove-error" message={errorFor('remove')} />
{#if !data.plans.ok}
	<FormError id="plans-error" message={listingMessage(data.plans.reason)} />
{:else if data.plans.items.length === 0}
	<p class="hint">
		No plans yet. Plan a visit from an event or a dropzone page, or add one here.
	</p>
{:else}
	<ul class="results rows" aria-label="Your plans">
		{#each data.plans.items as plan (plan.id)}
			{@const item = plan.opportunity}
			<!-- The Logbook's "Coming up" links here. -->
			<li id="plan-{plan.id}">
				<PageTitle>{plan.title}</PageTitle>
				<Meta>Your dates: {formatRange(plan.starts_on, plan.ends_on)}</Meta>
				{#if item}
					<Meta>
						Listing: <a href="/events/{item.id}">{item.title}</a>
						{#if statusLabel(item.status, item.ended)}
							<span class="tag justify-self-start">{statusLabel(item.status, item.ended)}</span>
						{/if}
					</Meta>
					{#if item.starts_on !== plan.starts_on || item.ends_on !== plan.ends_on}
						<span class="meta text-warn"
							>The listing's dates are {formatRange(item.starts_on, item.ends_on)}. Your plan is
							unchanged.</span
						>
					{/if}
				{:else if plan.opportunity_id}
					<Meta>The linked listing is no longer published.</Meta>
				{:else if plan.venue}
					<Meta>Dropzone: <a href="/dz/{plan.venue.id}">{plan.venue.name}</a></Meta>
				{:else if plan.place}
					<Meta>Private place: {plan.place.name}</Meta>
				{/if}
				{#if plan.note}<Meta class="whitespace-pre-line">{plan.note}</Meta>{/if}
				<Meta
					><a href="/plans/{plan.id}/calendar.ics" download
						>Add to your calendar<span class="visually-hidden">: {plan.title}</span></a
					> (.ics file)</Meta
				>
				<PlanEditor planId={plan.id} initial={data.planForms[plan.id]}>
					<!-- A plain one-button post: no fields to validate. -->
					<form method="POST" action="?/remove">
						<input type="hidden" name="id" value={plan.id} />
						<button class="btn preset-filled-error-500" type="submit">Delete plan</button>
					</form>
				</PlanEditor>
			</li>
		{/each}
	</ul>
{/if}

{#if !data.start}
	<Disclosure
		class="mt-4"
		summaryClass="inline-flex min-h-[44px] cursor-pointer items-center font-[650] text-accent"
		open={planning}
	>
		{#snippet summary()}Plan a visit{/snippet}
		{@render newPlan()}
	</Disclosure>
{/if}
</section>

<section class="my-6" id="saved" aria-labelledby="saved-heading">
	<h2 id="saved-heading" class="mb-2 mt-0">Saved events</h2>
	<FormError id="unsave-error" message={errorFor('unsave')} />
	{#if form && form.form === 'unsave' && 'done' in form}<p role="status">Removed from saved.</p>{/if}
	{#if !data.saved.ok}
		<FormError id="saved-error" message={listingMessage(data.saved.reason)} />
	{:else if data.saved.items.length === 0}
		<p class="hint">
			Nothing saved. Save an event from its page to keep it here; saving does not register you.
			<a href="/">Browse events</a>
		</p>
	{:else}
		<ul class="results rows" aria-label="Saved events">
			{#each data.saved.items as entry (entry.opportunity_id)}
				{@const item = entry.opportunity}
				<li>
					{#if item}
						<PageTitle href="/events/{item.id}">{item.title}</PageTitle>
						<Meta
							>{CATEGORY_LABEL[item.category]} · {formatRange(item.starts_on, item.ends_on)}</Meta
						>
						{#if statusLabel(item.status, item.ended)}
							<span class="tag justify-self-start">{statusLabel(item.status, item.ended)}</span>
						{/if}
					{:else}
						<PageTitle>{entry.title}</PageTitle>
						<Meta>No longer published. The organizer's own page may still have details.</Meta>
					{/if}
					<span class="flex flex-wrap items-center gap-x-4 gap-y-2">
						{#if item}<a href="/plans?opportunity={item.id}">Plan a visit</a>{/if}
						{#if item && item.starts_on && item.ends_on}
							<a href="/events/{item.id}/calendar.ics" download
								>Add to calendar<span class="visually-hidden">: {item.title}</span></a
							>
						{/if}
						<form method="POST" action="?/unsave" class="m-0">
							<input type="hidden" name="id" value={entry.opportunity_id} />
							<button class="btn btn-sm preset-tonal" type="submit">Remove</button>
						</form>
					</span>
				</li>
			{/each}
		</ul>
	{/if}
</section>
