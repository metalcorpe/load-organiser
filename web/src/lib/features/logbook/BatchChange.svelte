<script lang="ts">
	import FormError from '#lib/ui/FormError.svelte';
	import Meta from '#lib/ui/Meta.svelte';
	import { batchHeading } from '#lib/features/logbook/jump-batch.ts';
	import { jumpsHref, type JumpFilters } from '#lib/features/logbook/jump-filters.ts';
	import { JUMP_TYPE_LABEL, jumpTypeText } from '#lib/features/logbook/jumps.ts';
	import { KIND_LABEL } from '#lib/features/gear/gear.ts';
	import { formatDay } from '#lib/features/explore/listings.ts';
	import type { PageData, ActionData } from '../../../routes/(private)/jumps/$types';

	/**
	 * "Change many jumps": tick jumps, choose what they all get, check the change, apply it.
	 * Plain named inputs in plain forms, so it works without JavaScript; what was chosen
	 * comes back from the server (`batchForm`) so nothing is lost when a check is refused.
	 */
	let {
		items,
		gear,
		gearOk,
		placeOptions,
		filters,
		filtered,
		matched,
		batchForm,
		batchError,
		showError,
		selectHref,
		actionQuery
	}: {
		items: Extract<PageData['page'], { ok: true }>['items'];
		gear: PageData['gear'];
		gearOk: boolean;
		placeOptions: PageData['placeOptions'];
		filters: JumpFilters;
		filtered: boolean;
		matched: { jumps: number } | null;
		batchForm: Extract<NonNullable<ActionData>, { form: 'batch' }> | null;
		batchError: string | undefined;
		/** The error is about this form (not about an undo). */
		showError: boolean;
		selectHref: string;
		/** The page's query with select mode, for the form actions. */
		actionQuery: string;
	} = $props();
	const n = (value: number) => value.toLocaleString('en-GB');
	const preview = $derived(batchForm && 'preview' in batchForm ? batchForm.preview : null);
	const choice = $derived(batchForm?.choice ?? null);
	const picked = $derived(new Set(batchForm?.ids ?? []));
	const pickedGear = $derived(new Set(choice?.component_ids ?? []));
	const changing = $derived(preview ? preview.items.filter((i) => i.will_change) : []);
	const heading = $derived(
		preview && choice
			? batchHeading(preview.changing, {
					jumpType: choice.jump_type || undefined,
					place: choice.at
						? (preview.location?.name ?? 'the chosen place') +
							(preview.location?.kind === 'place' ? ' (private place)' : '')
						: undefined,
					aircraft: choice.set_aircraft ? choice.aircraft || null : undefined,
					gear: choice.set_gear ? (preview.components ?? []).map((c) => c.label) : undefined
				})
			: ''
	);
</script>

<section class="panel mb-5 px-[0.9rem] py-3" aria-labelledby="batch-heading">
	<h2 id="batch-heading" class="mb-2 mt-0 text-[1rem]">Change many jumps</h2>
	<p class="hint">
		Tick the jumps on this page, or filter the logbook and choose all matching jumps (up to
		200). Then choose what they all get. You see the change before anything is saved.
	</p>
	{#if showError}<FormError id="batch-error" message={batchError} />{/if}
	{#if preview && choice}
		<section class="panel mb-5 px-[0.9rem] py-3" aria-labelledby="confirm-heading">
			<h3 id="confirm-heading" class="mb-2 mt-0 text-[1rem]">{heading}</h3>
			{#if changing.length > 0}
				<ul class="mb-2 mt-0 max-h-64 overflow-auto pl-[1.1rem]" aria-label="Jumps to change">
					{#each changing as item (item.id)}
						<li>
							{formatDay(item.jumped_on)}{item.jump_number ? ` · #${item.jump_number}` : ''} ·
							{jumpTypeText(item.jump_type, item.tandem_role)} · {item.location.name ?? 'Dropzone no longer listed'}{item.aircraft
								? ` · ${item.aircraft}`
								: ''}
						</li>
					{/each}
				</ul>
			{/if}
			{#if preview.items.length > changing.length}
				<p class="hint mb-2">
					{preview.items.length - changing.length} of the chosen jumps already have these values.
				</p>
			{/if}
			{#if preview.missing > 0}
				<p class="hint mb-2">{preview.missing} of the chosen jumps are no longer in your logbook.</p>
			{/if}
			{#if changing.length > 0}
				<form method="POST" action="?{actionQuery}&/apply" class="form">
					{#each changing as item (item.id)}
						<input type="hidden" name="jump" value="{item.id}:{item.version}" />
					{/each}
					{#if choice.jump_type}<input type="hidden" name="jump_type" value={choice.jump_type} />{/if}
					{#if choice.at}<input type="hidden" name="at" value={choice.at} />{/if}
					{#if choice.set_aircraft}
						<input type="hidden" name="set_aircraft" value="1" />
						<input type="hidden" name="aircraft" value={choice.aircraft} />
					{/if}
					{#if choice.set_gear}
						<input type="hidden" name="set_gear" value="1" />
						{#each choice.component_ids as id (id)}<input type="hidden" name="component_ids" value={id} />{/each}
					{/if}
					<p class="hint mb-2">
						Each change is kept in that jump's private history. A jump edited after this check is
						left as it is.
					</p>
					<div class="form-actions">
						<button class="btn preset-filled-primary-500" type="submit"
							>Change {changing.length} {changing.length === 1 ? 'jump' : 'jumps'}</button
						>
						<a href={selectHref}>Choose again</a>
					</div>
				</form>
			{:else}
				<p class="mb-2 mt-0">Nothing to change. <a href={selectHref}>Choose again</a></p>
			{/if}
		</section>
	{/if}
	<form method="POST" action="?{actionQuery}&/preview" class="form">
		{#if filtered && matched && matched.jumps > 0}
			<label class="choice all"
				><input type="checkbox" name="all" value="1" defaultChecked={batchForm?.all ?? false} />
				All {n(matched.jumps)} matching {matched.jumps === 1 ? 'jump' : 'jumps'}{matched.jumps > 200
					? ' (more than 200: filter further)'
					: ''}</label
			>
		{/if}
		<fieldset class="border-0 p-0">
			<legend class="mb-[0.4rem] font-semibold">Jumps on this page</legend>
			<ul class="m-0 grid list-none gap-2 p-0" aria-label="Jumps">
				{#each items as jump (jump.id)}
					<li class="panel relative grid grid-cols-[auto_1fr] items-center gap-[0.8rem] px-3 py-[0.6rem]">
						<input
							class="m-0 size-[1.4rem]"
							type="checkbox"
							id="pick-{jump.id}"
							name="id"
							value={jump.id}
							defaultChecked={picked.has(jump.id)}
						/>
						<label class="grid min-w-0 cursor-pointer gap-[0.1rem]" for="pick-{jump.id}">
							<span class="font-semibold"
								>{formatDay(jump.jumped_on)}{jump.jump_number ? ` · #${jump.jump_number}` : ''}</span
							>
							<Meta small
								>{JUMP_TYPE_LABEL[jump.jump_type]} · {jump.location.name ??
									'Dropzone no longer listed'}{jump.location.kind === 'place'
									? ' (private place)'
									: ''}{jump.aircraft ? ` · ${jump.aircraft}` : ''}</Meta
							>
						</label>
					</li>
				{/each}
			</ul>
		</fieldset>
		<fieldset class="grid gap-3 border-0 p-0">
			<legend class="mb-[0.4rem] font-semibold">What they all get</legend>
			<div class="field">
				<label for="batch_type">Type</label>
				<select id="batch_type" name="jump_type">
					<option value="" selected={!choice?.jump_type}>Keep each jump's type</option>
					{#each Object.entries(JUMP_TYPE_LABEL) as [value, label] (value)}
						<option {value} selected={choice?.jump_type === value}>{label}</option>
					{/each}
				</select>
			</div>
			<div class="field">
				<label for="batch_at">Place</label>
				<select id="batch_at" name="at">
					<option value="" selected={!choice?.at}>Keep each jump's place</option>
					{#each placeOptions as option (option.value)}
						<option value={option.value} selected={choice?.at === option.value}>{option.label}</option>
					{/each}
				</select>
			</div>
			<div class="field">
				<label class="choice"
					><input
						type="checkbox"
						name="set_aircraft"
						value="1"
						defaultChecked={choice?.set_aircraft ?? false}
					/> Change the aircraft</label
				>
				<label for="batch_aircraft">Aircraft (leave empty to clear it)</label>
				<input
					id="batch_aircraft"
					name="aircraft"
					maxlength="60"
					autocomplete="off"
					defaultValue={choice?.aircraft ?? ''}
				/>
			</div>
			<fieldset class="field border-0 p-0">
				<legend class="mb-[0.4rem] font-semibold">Gear used</legend>
				<label class="choice"
					><input type="checkbox" name="set_gear" value="1" defaultChecked={choice?.set_gear ?? false} />
					Replace the gear used with the items ticked here (none ticked: no gear)</label
				>
				{#each gear as item (item.id)}
					<label class="choice"
						><input
							type="checkbox"
							name="component_ids"
							value={item.id}
							defaultChecked={pickedGear.has(item.id)}
						/>
						{item.label} <Meta small>({KIND_LABEL[item.kind] ?? item.kind})</Meta></label
					>
				{/each}
				{#if !gearOk}<p class="hint">Your gear could not be loaded right now.</p>{/if}
			</fieldset>
		</fieldset>
		<div class="form-actions">
			<button class="btn preset-filled-primary-500" type="submit">Check the change</button>
			<a href={jumpsHref(filters)}>Cancel</a>
		</div>
	</form>
</section>
