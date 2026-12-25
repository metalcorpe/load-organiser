<script lang="ts">
	import PrivacyLabel from '#lib/ui/PrivacyLabel.svelte';
	import { page } from '$app/state';
	import JumpForm from '#lib/features/logbook/JumpForm.svelte';
	import LocationPicker from '#lib/features/logbook/LocationPicker.svelte';
	import { countryName } from '#lib/countries.ts';
	import { directoryMessage } from '#lib/features/explore/directory-messages.ts';
	import { altitudeText, jumpMessage, jumpTypeText } from '#lib/features/logbook/jumps.ts';
	import {
		formLoading,
		formatLoading,
		formatWeight,
		inUnit,
		missingHelp,
		missingText
	} from '#lib/features/gear/wing-loading.ts';
	import { formatDay } from '#lib/features/explore/listings.ts';
	import { AUDIENCE_LABEL, postEventText } from '#lib/features/social/posts.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const jump = $derived(data.detail.jump);
	const base = $derived(`/jumps/${jump.id}`);
	const echoed = $derived(
		form && form.form === 'save' && 'values' in form && form.values ? form.values : null
	);
	// The form's unit, also when the context could not be read: the jump's own unit.
	const context = $derived(formLoading(data.loading, jump.wing_loading.unit));
	const shownWeight = $derived(
		jump.exit_weight_grams === null ? '' : String(inUnit(jump.exit_weight_grams, context.unit))
	);
	const saved = $derived<Record<string, string>>({
		jumped_on: jump.jumped_on,
		jump_type: jump.jump_type,
		tandem_role: jump.tandem_role ?? '',
		jump_number: jump.jump_number?.toString() ?? '',
		exit_time: jump.exit_time?.slice(0, 5) ?? '',
		time_zone: jump.time_zone ?? '',
		exit_altitude: jump.exit_altitude?.toString() ?? '',
		deployment_altitude: jump.deployment_altitude?.toString() ?? '',
		altitude_unit: jump.altitude_unit ?? '',
		altitude_datum: jump.altitude_datum,
		freefall_seconds: jump.freefall_seconds?.toString() ?? '',
		other_gear: jump.other_gear ?? '',
		aircraft: jump.aircraft ?? '',
		exit_weight: shownWeight,
		exit_weight_unit: context.unit,
		exit_weight_saved: jump.exit_weight_grams?.toString() ?? '',
		exit_weight_shown: shownWeight,
		notes: jump.notes ?? '',
		links: jump.links.join('\n')
	});
	const values = $derived(echoed ?? saved);
	const selected = $derived(
		echoed
			? (echoed.component_ids ?? '').split(',').filter(Boolean)
			: jump.components.map((c) => c.id)
	);
	const current = $derived({
		name: jump.location.name ?? 'Dropzone no longer listed',
		detail:
			(jump.location.country ? countryName(jump.location.country) : '') +
			(jump.location.kind === 'place' ? ' · private place' : jump.location.closed ? ' · closed' : ''),
		venueId: jump.location.kind === 'venue' ? jump.location.id : null,
		placeId: jump.location.kind === 'place' ? jump.location.id : null
	});
	const location = $derived({ ...(data.override ?? current), changeHref: `${base}?change=1` });
	const query = $derived(
		[...page.url.searchParams]
			.filter(([k]) => k === 'venue' || k === 'place')
			.map(([k, val]) => `${k}=${encodeURIComponent(val)}`)
			.join('&')
	);
	const errorFor = (name: string) =>
		form && form.form === name && 'error' in form ? jumpMessage(form.error) : undefined;
	const wl = $derived(jump.wing_loading);
	const help = $derived(missingHelp(wl.missing));
	const heights = $derived(
		altitudeText(jump.exit_altitude, jump.deployment_altitude, jump.altitude_unit, jump.altitude_datum)
	);
	const FIELD: Record<string, string> = {
		jumped_on: 'Date',
		venue_id: 'Dropzone',
		place_id: 'Private place',
		jump_type: 'Type',
		jump_number: 'Jump number',
		exit_time: 'Exit time',
		time_zone: 'Time zone',
		exit_altitude: 'Exit altitude',
		deployment_altitude: 'Deployment altitude',
		altitude_unit: 'Altitude unit',
		altitude_datum: 'Altitude measured from',
		freefall_seconds: 'Freefall',
		other_gear: 'Other equipment',
		aircraft: 'Aircraft',
		exit_weight_grams: 'Exit weight (grams)',
		notes: 'Notes',
		links: 'Links',
		equipment: 'Equipment used'
	};
</script>

<svelte:head>
	<title>Jump on {formatDay(jump.jumped_on)} · Logbook · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p><a href="/jumps">Logbook</a></p>
{#if page.url.searchParams.get('saved')}
	<!-- The moment to share: offered on the confirmation, private until a preview is published. -->
	<p role="status" class="ok saved">
		<span>Saved privately.</span>{#if !data.post}
			<a class="share" href="{base}/share">Share</a>{/if}
	</p>
{/if}
{#if data.detail.same_number.length > 0}
	<p class="hint" role="note">
		Another entry has jump number {jump.jump_number}:
		{#each data.detail.same_number as other, i (other)}{i ? ', ' : ''}<a href="/jumps/{other}">view</a>{/each}.
		Check for a typing mistake or a duplicate.
	</p>
{/if}

<section class="hero" aria-labelledby="jump-title">
<h1 id="jump-title">Jump on {formatDay(jump.jumped_on)}</h1>
<PrivacyLabel
	text={data.post
		? `Private entry — a summary is shared with ${data.post.audience === 'public' ? 'anyone (public)' : 'approved followers'}`
		: 'Private entry — only you can see it'}
/>
{#if jump.jump_number}<p class="number" aria-hidden="true">#{jump.jump_number}</p>{/if}
<p class="lede">
	<!-- Where a jump came from, when not typed in here: it helps when checking imported rows. -->
	{jumpTypeText(jump.jump_type, jump.tandem_role)} · {current.name}{jump.source === 'restored'
		? ' · Restored from your export'
		: jump.source === 'imported'
			? ' · Imported'
			: ''}
</p>
<dl class="facts">
	<dt>Where</dt>
	<dd>{current.name}{current.detail ? ` (${current.detail.replace(/^ · /, '')})` : ''}</dd>
	{#if jump.jump_number}<dt>Jump number</dt><dd>{jump.jump_number}</dd>{/if}
	{#if jump.exit_time}<dt>Exit time</dt><dd>{jump.exit_time.slice(0, 5)} ({jump.time_zone})</dd>{/if}
	{#if heights}<dt>Altitudes</dt><dd>{heights}{jump.altitude_datum === 'unspecified' ? ' (reference not stated)' : ''}</dd>{/if}
	{#if jump.freefall_seconds !== null}<dt>Freefall</dt><dd>{jump.freefall_seconds} s</dd>{/if}
	{#if jump.aircraft}<dt>Aircraft</dt><dd>{jump.aircraft}</dd>{/if}
	<dt>Wing loading</dt>
	<dd data-testid="wing-loading">
		{#if wl.value !== null}
			{formatLoading(wl.value)}
			<span class="meta"
				>({wl.exit_weight_grams ? formatWeight(wl.exit_weight_grams, wl.unit) : ''}{wl.exit_weight_from_jump
					? ' on this jump'
					: ', your usual exit weight'}, over {wl.canopy_size_sqft} sq ft)</span
			>
		{:else}
			Unknown: {missingText(wl.missing)}.
			{#if help.profile}<a href="/profile/preferences#weight-heading">Set your exit weight</a>{/if}{#if help.profile && help.gear}
				·
			{/if}{#if help.gear}<a href="/gear">Gear</a>{/if}
		{/if}
	</dd>
	<dt>Equipment</dt>
	<dd>
		{#if jump.components.length === 0 && !jump.other_gear}Not recorded{/if}
		{#each jump.components as c, i (c.id)}{i ? ', ' : ''}<a href="/gear/{c.id}">{c.label}</a>{c.archived ? ' (archived)' : ''}{/each}{#if jump.other_gear}{jump.components.length ? '; ' : ''}{jump.other_gear}{/if}
	</dd>
	{#if jump.links.length > 0}
		<dt>Links</dt>
		<dd>
			{#each jump.links as link (link)}<a href={link} rel="noopener noreferrer nofollow" target="_blank">{link}</a><br />{/each}
		</dd>
	{/if}
</dl>
<!-- The next load of the same day: same place, type, gear, aircraft and altitudes, next number. -->
<a class="btn preset-filled-primary-500 next" href="/jumps/new?{jump.location.kind}={jump.location.id}&from={jump.id}&day=same">Log the next jump</a>
</section>

<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)]" aria-labelledby="sharing-heading">
<h2 id="sharing-heading">Sharing</h2>
{#if data.post}
	<p>
		Published to {AUDIENCE_LABEL[data.post.audience].toLowerCase()}:
		<a href="/posts/{data.post.id}">view post</a> · <a href="{base}/share">change or unpublish</a>
	</p>
	<p class="hint">Editing a value the post shares withdraws it first.</p>
{:else}
	<p>
		{data.sharingOk ? 'Private: not shared with anyone.' : ''}
		<a href="{base}/share">Share a summary of this jump</a>
	</p>
{/if}

</section>

<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)]" aria-labelledby="edit-heading">
<h2 id="edit-heading">Edit</h2>
{#if !data.emailVerified}
	<p class="hint">Confirm your email address on your <a href="/profile">profile</a> to edit jumps.</p>
{/if}
{#if data.changing}
	<LocationPicker
		base={base}
		q={data.picker?.q ?? ''}
		matches={data.picker?.matches ?? null}
		places={data.places}
		keep={{ change: '1' }}
		error={form && form.form === 'place' && 'error' in form ? directoryMessage(form.error) : undefined}
	/>
	<p><a href={base}>Keep the current place</a></p>
{:else}
	{#if data.override}<p class="hint" role="status">New place chosen; save to apply it.</p>{/if}
	{#if errorFor('save')}<p class="form-error" role="alert">{errorFor('save')}</p>{/if}
	<!-- Keyed by jump: moving to another jump starts its form afresh (open sections,
	     typed state), as a full page load would. -->
	{#key jump.id}
		<JumpForm
			action="?{query}&/save"
			{values}
			{location}
			gear={data.gear.items}
			{selected}
			keys={{ component: echoed?.new_component_key || data.componentKey }}
			version={(echoed && form && 'based' in form && form.based) || jump.version}
			submitLabel="Save changes"
			loading={context}
			error={form && form.form === 'save' && 'error' in form ? form.error : null}
		/>
	{/key}
{/if}

</section>

{#if data.detail.events.length > 0}
	<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)]" aria-labelledby="history-heading">
	<h2 id="history-heading">History</h2>
	<p class="hint">Your private record of changes. Earlier notes and links are not kept.</p>
	<ul class="results rows" aria-label="History">
		{#each data.detail.events as event, i (i)}
			<li>
				<span class="title"
						>{postEventText(event.kind, event.detail) ??
							(event.kind === 'created'
								? 'Logged'
								: event.kind === 'from_export'
									? 'Restored from your export'
									: 'batch' in event.detail
										? 'Changed together with other jumps'
										: 'undo_of' in event.detail
											? 'A change of many jumps undone'
											: 'Corrected')} on {formatDay(event.created_at.slice(0, 10))}</span
					>
				{#if event.kind === 'corrected'}
					{#each Object.entries(event.detail).filter(([name]) => name !== 'batch' && name !== 'undo_of') as [name, change] (name)}
						<span class="meta"
							>{FIELD[name] ?? name}: {typeof change === 'object' && change !== null && !name.endsWith('_id')
								? `${(change as { from: unknown }).from ?? 'none'} → ${(change as { to: unknown }).to ?? 'none'}`
								: 'changed'}</span
						>
					{/each}
				{/if}
			</li>
		{/each}
	</ul>
	</section>
{/if}

<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)] danger" aria-labelledby="delete-heading">
<h2 id="delete-heading">Delete</h2>
<form method="POST" action="?/delete" class="form">
	{#if errorFor('delete')}<p class="form-error" role="alert">{errorFor('delete')}</p>{/if}
	<input type="hidden" name="version" value={jump.version} />
	<label class="choice"><input type="checkbox" name="confirm" /> Delete this jump and its history</label>
	<p class="hint">This cannot be undone. Your gear and places are kept.</p>
	<div class="form-actions"><button class="btn preset-filled-error-500" type="submit">Delete jump</button></div>
</form>
</section>


<style>
	.saved .share {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		margin-inline-start: 0.5rem;
		font-weight: 600;
	}

	/* The jump itself: the screen's one brand card. */
	.hero {
		position: relative;
		margin: 0.5rem 0 1rem;
		padding: 1.1rem;
		border-radius: 22px;
		background: var(--brand);
		color: var(--brand-fg);
	}

	.hero h1 {
		margin: 0 4.5rem 0.35rem 0;
	}

	.hero .lede,
	.hero :global(dt) {
		color: var(--brand-muted);
	}

	.hero :global(a) {
		color: var(--brand-fg);
	}

	.hero .next {
		width: 100%;
		margin-top: 0.75rem;
		border-radius: 999px;
		min-height: 52px;
		color: var(--accent-fg);
		text-decoration: none;
	}

	.number {
		position: absolute;
		top: 1rem;
		right: 1.1rem;
		margin: 0;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 2rem;
		line-height: 1;
		color: var(--highlight);
	}

	.card.danger {
		border-color: var(--bad-fg);
	}
</style>
