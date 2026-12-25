<script lang="ts">
	import { onMount } from 'svelte';
	import { focusRefused } from '#lib/forms/focus-error.ts';
	import { superForm } from 'sveltekit-superforms';
	import { valibotClient } from 'sveltekit-superforms/adapters/valibot';
	import FormError from '#lib/ui/FormError.svelte';
	import { gearFormError, rigForm } from '#lib/features/gear/gear-forms.ts';
	import DueList from '#lib/features/gear/DueList.svelte';
	import PrivacyLabel from '#lib/ui/PrivacyLabel.svelte';
	import { page } from '$app/state';
	import { localToday } from '#lib/currency.ts';
	import { formatDay } from '#lib/features/explore/listings.ts';
	import { KIND_LABEL, RELATION_LABEL, gearMessage, repackUnknown } from '#lib/features/gear/gear.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	// The server's UTC day until the browser gives the jumper's own calendar day.
	// svelte-ignore state_referenced_locally
	let today = $state(data.today);
	onMount(() => {
		today = localToday();
	});
	const errorFor = (name: string) =>
		form && form.form === name && 'error' in form ? gearMessage(form.error) : undefined;
	// New rig: one schema for the action and the page; without script it is a plain post.
	// superForm reads its initial data once, by design; it tracks later updates itself.
	// svelte-ignore state_referenced_locally
	const rig = superForm(data.rigForm, { validators: valibotClient(rigForm), resetForm: false, onUpdated: ({ form }) => focusRefused('rig-error', form) });
	const { form: rigData, errors: rigErrors, message: rigMessage, enhance: rigEnhance } = rig;
	const rigError = $derived(gearMessage($rigMessage ?? gearFormError($rigErrors, ['label'])));
	// Reserves with no repack recorded: said on their row too, not only in the due list.
	const unknown = $derived(repackUnknown(data.due));
</script>

<svelte:head>
	<title>Gear · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p><a href="/profile">Me</a></p>
<h1>Gear</h1>
<PrivacyLabel />
<p class="lede">Your containers, canopies and AADs, with the service dates and limits you track.</p>

{#if !data.emailVerified}
	<p class="hint">Confirm your email address on your <a href="/profile">profile</a> to save gear.</p>
{/if}

<p class="actions">
	<a class="btn preset-filled-primary-500" href="/gear/new">Add a component</a>
	{#if data.archived}
		<a href="/gear">Show current gear</a>
	{:else}
		<a href="/gear?archived=1">Show archived gear</a>
	{/if}
</p>

{#if !data.archived && (data.due.length > 0 || data.dueFailed)}
	<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)]" aria-labelledby="due-heading">
		<h2 id="due-heading">Due dates</h2>
		{#if data.dueFailed}
			<FormError id="due-error" message="Due dates could not be loaded. Reload to try again." />
		{:else}
			<DueList items={data.due} {today} label="Due dates" detailed />
		{/if}
		<p class="hint">
			From the dates you entered and, for a reserve, your last recorded repack and the interval you
			chose. Your rigger and the manufacturer decide whether gear is airworthy.
		</p>
	</section>
{/if}

<h2>{data.archived ? 'Archived components' : 'Components'}</h2>
{#if !data.components.ok}
	<FormError id="components-error" message={gearMessage(data.components.reason)} />
{:else if data.components.items.length === 0}
	<p>{data.archived ? 'No archived components.' : 'No components yet. Gear is optional; logging a jump never requires it.'}</p>
{:else}
	<ul class="results rows" aria-label="Components">
		{#each data.components.items as item (item.component.id)}
			<li>
				<a class="title" href="/gear/{item.component.id}">{item.component.label}</a>
				<span class="meta">
					{KIND_LABEL[item.component.kind]}{item.component.model ? ` · ${item.component.model}` : ''}
					· {RELATION_LABEL[item.component.relation]}
				</span>
				{#if item.rig}<span class="meta">In {item.rig.rig_label} since {formatDay(item.rig.from_on)}</span>{/if}
				{#if item.next_due}<span class="meta">Next due: {formatDay(item.next_due)}</span>{/if}
				{#if unknown.has(item.component.id)}<span class="meta"
						><strong>Repack date unknown:</strong> no repack recorded.</span
					>{/if}
			</li>
		{/each}
	</ul>
{/if}

{#if !data.archived}
	<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)]" aria-labelledby="rigs-heading">
	<h2 id="rigs-heading">Rigs</h2>
	<p class="hint">
		A rig is a dated assembly. Moving a component keeps where it was before. Mark the rig you
		usually jump: its components are ticked on each new jump, and you can untick them there.
	</p>
	<!-- The usual-rig and archive toggles are one-button posts with no fields: plain form actions. -->
	<FormError id="archive-rig-error" message={errorFor('archiveRig')} />
	<FormError id="usual-rig-error" message={errorFor('usualRig')} />
	{#if form && form.form === 'usualRig' && 'done' in form}
		<p role="status">{form.usual ? 'Usual rig set. New jumps start with its gear ticked.' : 'No usual rig: new jumps start with no gear ticked.'}</p>
	{/if}
	{#if !data.rigs.ok}
		<FormError id="rigs-error" message={gearMessage(data.rigs.reason)} />
	{:else}
		<ul class="results rows" aria-label="Rigs">
			{#each data.rigs.items as rig (rig.id)}
				<li>
					<span class="title"
						>{rig.label}{rig.archived ? ' (archived)' : ''}{#if rig.usual}<span class="usual">{' · Usual rig'}</span>{/if}</span
					>
					<span class="meta">
						{rig.components.length
							? rig.components.map((c) => c.label).join(', ')
							: 'No components'}
					</span>
					<div class="rig-actions">
					{#if !rig.archived}
						<form method="POST" action="?/usualRig">
							<input type="hidden" name="id" value={rig.id} />
							<input type="hidden" name="version" value={rig.version} />
							<input type="hidden" name="usual" value={rig.usual ? 'false' : 'true'} />
							<button
								class="btn btn-sm preset-tonal"
								type="submit"
								aria-label="{rig.usual ? 'Not my usual rig' : 'Mark as usual'}: {rig.label}"
								>{rig.usual ? 'Not my usual rig' : 'Mark as usual'}</button
							>
						</form>
					{/if}
					<form method="POST" action="?/archiveRig">
						<input type="hidden" name="id" value={rig.id} />
						<input type="hidden" name="version" value={rig.version} />
						<input type="hidden" name="archived" value={rig.archived ? 'false' : 'true'} />
						<button class="btn btn-sm preset-tonal" type="submit"
							>{rig.archived ? 'Restore' : 'Archive'}</button
						>
					</form>
					</div>
				</li>
			{:else}
				<li><span class="meta">No rigs yet.</span></li>
			{/each}
		</ul>
	{/if}
	<form method="POST" action="?/rig" class="form inline" novalidate use:rigEnhance>
		<FormError id="rig-error" message={rigError} />
		{#if page.url.searchParams.get('rig')}<p role="status">Rig added.</p>{/if}
		<input type="hidden" name="client_key" bind:value={$rigData.client_key} />
		<div class="field">
			<label for="rig-label">New rig name</label>
			<input id="rig-label" name="label" maxlength="80" bind:value={$rigData.label} aria-describedby={rigError ? 'rig-error' : undefined} />
		</div>
		<div class="form-actions"><button class="btn preset-tonal" type="submit">Add rig</button></div>
	</form>
	</section>
{/if}

<style>
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		align-items: center;
	}

	.title {
		font-weight: 600;
		flex-basis: 100%;
	}

	.meta {
		color: var(--muted);
		flex-basis: 100%;
	}

	.usual {
		font-weight: 400;
		color: var(--muted);
	}

	.rig-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

</style>
