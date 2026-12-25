<script lang="ts">
	import Disclosure from '#lib/ui/Disclosure.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import TextArea from '#lib/ui/TextArea.svelte';
	import { onMount, tick } from 'svelte';
	import type { Action } from 'svelte/action';
	import { fieldsFor } from '#lib/field-errors.ts';
	import { KIND_LABEL, equipmentFilled, isUsualSelection, type UsualRig } from '#lib/features/gear/gear.ts';
	import {
		clearDraft,
		deviceStorage,
		draftFields,
		savedKey,
		unsavedDraft,
		writeDraft,
		type JumpDraft
	} from '#lib/features/logbook/jump-draft.ts';
	import type { JumpFields } from '#lib/features/logbook/jump-form.ts';
	import { DATUM_LABEL, JUMP_TYPE_LABEL, TANDEM_ROLE_LABEL } from '#lib/features/logbook/jumps.ts';
	import {
		UNIT_LABEL,
		formatWeight,
		highestNote,
		isNotable,
		parseWeight,
		wingLoading,
		type LoadingContext,
		type WeightUnit
	} from '#lib/features/gear/wing-loading.ts';

	type Gear = {
		id: string;
		label: string;
		kind: string;
		archived: boolean;
		canopySize?: number | null;
	};

	/**
	 * The private jump form (#153), for both a new entry and an edit. Its fields are the page's
	 * form store (`fields`, bound): the saved jump, or the refused submission as sent, so nothing
	 * typed is lost on a refusal. Every field is a plain named input, so the form also posts
	 * without JavaScript. Gear is optional: nothing is preselected, and an unknown answer is
	 * simply no selection.
	 */
	let {
		action,
		fields = $bindable(),
		location,
		gear,
		submitLabel,
		confirmDistinct = false,
		disabled = false,
		numberHint = null,
		aircraftHint = null,
		loading = null,
		error = null,
		errorId = undefined,
		openFilled = true,
		draft = null,
		usualRig = null,
		enhance = () => {}
	}: {
		action: string;
		fields: JumpFields;
		location: { name: string; detail: string; venueId: string | null; placeId: string | null; changeHref: string };
		gear: Gear[];
		submitLabel: string;
		confirmDistinct?: boolean;
		disabled?: boolean;
		/** Why the jump number is filled in, e.g. "Your last numbered jump is #120." */
		numberHint?: string | null;
		/** Why the aircraft is filled in, e.g. "From your last jump at this place." */
		aircraftHint?: string | null;
		/** For the wing loading note: the usual exit weight and the highest of the other jumps. */
		loading?: LoadingContext | null;
		/** The refusal shown for this form, if any: its section opens so the field can take focus. */
		error?: string | null;
		/** The id of the page's message for this form: the field it is about is described by it. */
		errorId?: string;
		/**
		 * Open the optional sections that hold values (an edit). A new jump passes false: its
		 * proposed number, aircraft or copied details stay folded, named in each summary.
		 */
		openFilled?: boolean;
		/**
		 * Keep what is typed on this device for `owner` (jump-draft.ts), and bring it back when
		 * the form is shown again. `restore` is false when the server re-shows a refused send:
		 * then the form as shown (with its retry keys) becomes the kept draft instead.
		 */
		draft?: { owner: string; restore: boolean } | null;
		/** The jumper's usual rig: named in the equipment summary while exactly it is ticked. */
		usualRig?: UsualRig | null;
		/** Sends the form without a page load when JavaScript runs (the page's form library). */
		enhance?: Action<HTMLFormElement>;
	} = $props();

	// While the page first becomes interactive (the root layout marks <html> once it has), a
	// choice made in a select before then wins over the store, as typed text and radios do
	// (Svelte keeps those itself; a bound select would be reset to the store's value).
	if (typeof document !== 'undefined' && document.documentElement.dataset.hydrated !== 'ready') {
		for (const name of ['jump_type', 'altitude_datum', 'new_component_kind'] as const) {
			const select = document.querySelector(`form select[name="${name}"]`);
			if (select instanceof HTMLSelectElement && select.value && select.value !== fields[name]) {
				fields[name] = select.value;
			}
		}
	}

	const pad = (n: number) => String(n).padStart(2, '0');

	onMount(() => {
		// The jumper's own local day; set in the browser, never from the server clock.
		if (!fields.jumped_on) {
			const now = new Date();
			fields.jumped_on = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
		}
		if (!fields.time_zone) fields.time_zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
		if (!draft) return;
		const storage = deviceStorage();
		const kept = storage ? unsavedDraft(storage, draft.owner, savedKey(document.cookie)) : null;
		if (draft.restore && kept) {
			void restore(kept);
			restoredAt = kept.savedAt;
		} else if (!draft.restore) {
			void tick().then(keep);
		}
	});

	// -- the draft kept on this device (Add jump only) --
	let restoredAt = $state<string | null>(null);

	function keep() {
		const storage = deviceStorage();
		if (!draft || !storage || !formElement) return;
		writeDraft(storage, draft.owner, {
			v: 1,
			savedAt: new Date().toISOString(),
			where: { venueId: location.venueId, placeId: location.placeId, name: location.name },
			fields: draftFields(new FormData(formElement))
		});
	}

	/** Fields a draft fills only when it names a value: absent there means none chosen. */
	const CHOICES = new Set(['tandem_role', 'altitude_unit']);

	/**
	 * Put a kept draft back into the form store; the place stays the one this form is for.
	 * Only fields the form has are filled (the draft never holds the place or the version).
	 */
	async function restore(kept: JumpDraft) {
		const byName = new Map<string, string[]>();
		for (const [name, value] of kept.fields) byName.set(name, [...(byName.get(name) ?? []), value]);
		// Fields shown only for a type (the tandem role) must exist before they are filled, and
		// ticked gear the list does not show is carried along unseen (one hidden field each).
		const type = byName.get('jump_type')?.[0];
		if (type !== undefined) fields.jump_type = type;
		fields.component_ids = byName.get('component_ids') ?? [];
		await tick();
		const next: Record<string, unknown> = { ...fields };
		for (const name of Object.keys(next)) {
			// The gear ids (ticked and carried) are already in place.
			if (name === 'component_ids' || name === 'version') continue;
			const saved = byName.get(name);
			if (saved !== undefined) next[name] = saved[0];
			else if (CHOICES.has(name)) next[name] = '';
		}
		fields = next as JumpFields;
	}

	function discard() {
		const storage = deviceStorage();
		if (draft && storage) clearDraft(storage, draft.owner);
		// A fresh load shows the form as it starts, with new retry keys.
		window.location.replace(window.location.href);
	}

	const keptSince = (iso: string) => {
		const at = new Date(iso);
		const sameDay = at.toDateString() === new Date().toDateString();
		return new Intl.DateTimeFormat(undefined, sameDay ? { timeStyle: 'short' } : { dateStyle: 'medium', timeStyle: 'short' }).format(at);
	};

	/** Any change by the jumper keeps the draft (a restore fills the store, not the fields). */
	function edited() {
		keep();
	}

	// A tandem asks whether you were the instructor or the passenger (a passenger tandem adds no
	// currency). Shown for a saved or echoed tandem without JS, and follows the select with it.
	const tandem = $derived(fields.jump_type === 'tandem');
	// Gear ticked before (a refused save's echo, or a kept draft) that the list does not show
	// now because it was slow to load: carried along unseen, so saving or keeping the draft
	// does not drop it.
	const listed = (id: string) => gear.some((item) => item.id === id);
	const carried = $derived(fields.component_ids.filter((id) => !listed(id)));
	function tick_(id: string, on: boolean) {
		const rest = fields.component_ids.filter((other) => other !== id);
		fields.component_ids = on ? [...rest, id] : rest;
	}
	// A refused form keeps the unit its number was typed in.
	const unit = $derived<WeightUnit>(
		fields.exit_weight_unit === 'lb' || fields.exit_weight_unit === 'kg'
			? fields.exit_weight_unit
			: (loading?.unit ?? 'kg')
	);

	let formElement: HTMLFormElement | undefined = $state();
	// The wing loading note follows the ticked gear and the weight typed.
	const candidate = $derived.by(() => {
		if (!loading) return null;
		const mains = gear.filter((g) => g.kind === 'main' && fields.component_ids.includes(g.id));
		const size = mains.length === 1 ? (mains[0].canopySize ?? null) : null;
		const typed = parseWeight(fields.exit_weight, unit);
		const grams = typed === 'invalid' ? null : (typed ?? loading.usualGrams);
		return wingLoading(grams, size);
	});
	const note = $derived(
		loading && candidate !== null && loading.highest !== null && isNotable(candidate, loading.highest)
			? highestNote(candidate, loading.highest)
			: ''
	);
	// Quick entry: the date, place and type, then a save button. Everything else is in three
	// named sections that stay folded unless they hold something to see. A folded section is
	// still part of the form, so its values (typed, proposed or saved) are always sent.
	const SECTIONS = {
		details: {
			fields: ['jump_number', 'freefall_seconds', 'exit_time', 'time_zone', 'exit_altitude',
				'deployment_altitude', 'altitude_unit', 'altitude_datum', 'aircraft'],
			// What counts as filled in (a time zone, unit or datum alone says nothing).
			named: { jump_number: 'number', exit_time: 'exit time', exit_altitude: 'altitudes',
				deployment_altitude: 'altitudes', freefall_seconds: 'freefall', aircraft: 'aircraft' }
		},
		equipment: {
			fields: ['component_ids', 'other_gear', 'new_component_kind', 'new_component_label',
				'exit_weight'],
			named: { other_gear: 'other equipment', new_component_label: 'new component',
				exit_weight: 'exit weight' }
		},
		notes: { fields: ['notes', 'links'], named: { notes: 'notes', links: 'links' } }
	} as const;
	type Section = keyof typeof SECTIONS;

	// What a section holds now.
	const filled = (section: Section): string[] => {
		const names: string[] = Object.entries(SECTIONS[section].named)
			.filter(([field]) => String(fields[field as keyof JumpFields] ?? '').trim() !== '')
			.map(([, name]) => name);
		const gearNamed = section === 'equipment' ? equipmentFilled(fields.component_ids, usualRig) : null;
		if (gearNamed) names.unshift(gearNamed);
		return [...new Set(names)];
	};
	const errorFields = $derived(fieldsFor(error));
	const hasError = (section: Section) =>
		errorFields.some((name) => (SECTIONS[section].fields as readonly string[]).includes(name));
	const isOpen = (section: Section) =>
		hasError(section) || (openFilled && filled(section).length > 0);
	// Decided once, when the form is made; Disclosure applies it only then (see there), so
	// a section the jumper opens stays open whatever else on the form updates.
	// svelte-ignore state_referenced_locally
	const opened = {
		details: isOpen('details'),
		equipment: isOpen('equipment'),
		notes: isOpen('notes'),
		// Open when re-shown with a label, so nothing hidden is sent again.
		component: fields.new_component_label !== '' || fieldsFor(error).includes('new_component_label')
	};
	// The field a refusal is about is marked invalid and described by the form's message, also
	// when the page was rendered by the server (no JavaScript).
	const invalid = (name: string) => (errorId && errorFields[0] === name ? true : undefined);
	const describedBy = (name: string, ...hints: (string | false | null | undefined)[]) =>
		[...hints, invalid(name) && errorId].filter(Boolean).join(' ') || undefined;
</script>

{#if restoredAt}
	<Notice title="Not saved yet" tone="warn">
		<p role="status">
			This is the jump you were entering, kept on this device since {keptSince(restoredAt)}. It is
			not in your logbook until you save it.
		</p>
		<button class="btn preset-tonal" type="button" onclick={discard}>Discard this draft</button>
	</Notice>
{/if}
<form
	method="POST"
	{action}
	class="form"
	novalidate
	bind:this={formElement}
	onchange={edited}
	oninput={edited}
	onsubmit={keep}
	use:enhance
>
	{#if fields.client_key}<input type="hidden" name="client_key" value={fields.client_key} />{/if}
	{#if fields.version}<input type="hidden" name="version" value={fields.version} />{/if}
	{#if confirmDistinct}<input type="hidden" name="confirm_distinct" value="1" />{/if}
	{#if location.venueId}<input type="hidden" name="venue_id" value={location.venueId} />{/if}
	{#if location.placeId}<input type="hidden" name="place_id" value={location.placeId} />{/if}

	<div class="field">
		<span class="label">Where</span>
		<p><strong>{location.name}</strong> <span class="meta">{location.detail}</span></p>
		<p><a href={location.changeHref}>Change place</a></p>
	</div>
	<div class="pair">
		<div class="field">
			<label for="jumped_on">Date</label>
			<input
				id="jumped_on"
				name="jumped_on"
				type="date"
				required
				bind:value={fields.jumped_on}
				aria-invalid={invalid('jumped_on')}
				aria-describedby={describedBy('jumped_on')}
			/>
		</div>
		<div class="field">
			<label for="jump_type">Type</label>
			<select
				id="jump_type"
				name="jump_type"
				required
				bind:value={fields.jump_type}
				aria-invalid={invalid('jump_type')}
				aria-describedby={describedBy('jump_type')}
			>
				{#each Object.entries(JUMP_TYPE_LABEL) as [value, label] (value)}
					<option {value}>{label}</option>
				{/each}
			</select>
		</div>
	</div>
	{#if tandem}
		<fieldset class="field">
			<legend>On this tandem you were</legend>
			{#each Object.entries(TANDEM_ROLE_LABEL) as [value, label] (value)}
				<label class="choice"
					><input type="radio" name="tandem_role" {value} bind:group={fields.tandem_role} />
					{label}</label
				>
			{/each}
			<p class="hint">A tandem as the passenger does not count toward your jump currency.</p>
		</fieldset>
	{/if}

	<!-- The essentials are enough to save: this button sends the whole form, folded
	     sections included, exactly like the one at the end. -->
	<div class="form-actions">
		<button class="btn preset-filled-primary-500" type="submit" {disabled}>{submitLabel}</button>
	</div>

	<Disclosure class="section" open={opened.details}>
		{#snippet summary()}
			Number, time, altitudes and aircraft (optional){#if filled('details').length}<span
					class="filled"><span class="visually-hidden">. </span>Filled in: {filled('details').join(', ')}</span
				>{/if}
		{/snippet}
		<div class="section-body">
			<div class="pair">
				<div class="field">
					<label for="jump_number">Your jump number</label>
					<input
						id="jump_number"
						name="jump_number"
						inputmode="numeric"
						maxlength="8"
						bind:value={fields.jump_number}
						aria-invalid={invalid('jump_number')}
						aria-describedby={describedBy('jump_number', numberHint && 'jump_number_hint')}
					/>
					{#if numberHint}<p class="hint" id="jump_number_hint">{numberHint} Change it if needed.</p>{/if}
				</div>
				<div class="field">
					<label for="freefall_seconds">Freefall (seconds)</label>
					<input
						id="freefall_seconds"
						name="freefall_seconds"
						inputmode="numeric"
						maxlength="4"
						bind:value={fields.freefall_seconds}
						aria-invalid={invalid('freefall_seconds')}
						aria-describedby={describedBy('freefall_seconds')}
					/>
				</div>
			</div>
			<div class="pair">
				<div class="field">
					<label for="exit_time">Exit time (local)</label>
					<input
						id="exit_time"
						name="exit_time"
						type="time"
						bind:value={fields.exit_time}
						aria-invalid={invalid('exit_time')}
						aria-describedby={describedBy('exit_time')}
					/>
				</div>
				<div class="field">
					<label for="time_zone">Time zone</label>
					<input
						id="time_zone"
						name="time_zone"
						maxlength="64"
						placeholder="Europe/Madrid"
						autocomplete="off"
						bind:value={fields.time_zone}
						aria-invalid={invalid('time_zone')}
						aria-describedby={describedBy('time_zone')}
					/>
				</div>
			</div>
			<p class="hint">Leave the time empty if you don't know it; it is never filled in for you.</p>
			<div class="pair">
				<div class="field">
					<label for="exit_altitude">Exit altitude</label>
					<input
						id="exit_altitude"
						name="exit_altitude"
						inputmode="numeric"
						maxlength="7"
						bind:value={fields.exit_altitude}
						aria-invalid={invalid('exit_altitude')}
						aria-describedby={describedBy('exit_altitude')}
					/>
				</div>
				<div class="field">
					<label for="deployment_altitude">Deployment altitude</label>
					<input
						id="deployment_altitude"
						name="deployment_altitude"
						inputmode="numeric"
						maxlength="7"
						bind:value={fields.deployment_altitude}
						aria-invalid={invalid('deployment_altitude')}
						aria-describedby={describedBy('deployment_altitude')}
					/>
				</div>
			</div>
			<fieldset class="field">
				<legend>Altitude unit</legend>
				<label class="choice"><input type="radio" name="altitude_unit" value="ft" bind:group={fields.altitude_unit} /> Feet</label>
				<label class="choice"><input type="radio" name="altitude_unit" value="m" bind:group={fields.altitude_unit} /> Metres</label>
			</fieldset>
			<div class="field">
				<label for="altitude_datum">Measured from</label>
				<select id="altitude_datum" name="altitude_datum" bind:value={fields.altitude_datum}>
					{#each Object.entries(DATUM_LABEL) as [value, label] (value)}
						<option {value}>{label}</option>
					{/each}
				</select>
			</div>

			<div class="field">
				<label for="aircraft">Aircraft (optional)</label>
				<input
					id="aircraft"
					name="aircraft"
					maxlength="60"
					autocomplete="off"
					placeholder="e.g. Cessna 208 SX-ABC"
					bind:value={fields.aircraft}
					aria-invalid={invalid('aircraft')}
					aria-describedby={describedBy('aircraft', aircraftHint && 'aircraft_hint')}
				/>
				{#if aircraftHint}<p class="hint" id="aircraft_hint">{aircraftHint} Change it if needed.</p>{/if}
			</div>
		</div>
	</Disclosure>

	<Disclosure class="section" open={opened.equipment}>
		{#snippet summary()}
			Equipment and exit weight (optional){#if filled('equipment').length}<span class="filled"
					><span class="visually-hidden">. </span>Filled in: {filled('equipment').join(', ')}</span
				>{/if}
		{/snippet}
		<div class="section-body">
			<fieldset class="field">
				<legend>Equipment used (optional)</legend>
				<p class="hint">
					{#if usualRig && isUsualSelection(fields.component_ids, usualRig)}
						Your usual rig, {usualRig.label}, is ticked. Untick anything you did not jump; leave everything
						empty if you don't know.
					{:else}
						Tick only what you actually jumped. Leave everything empty if you don't know.
					{/if}
				</p>
				{#if carried.length}
					<p class="hint">
						{carried.length === 1 ? 'One item' : `${carried.length} items`} you ticked earlier
						{carried.length === 1 ? 'stays' : 'stay'} with this jump, though your gear list could not be shown.
					</p>
					{#each carried as id (id)}<input type="hidden" name="component_ids" value={id} />{/each}
				{/if}
				{#each gear as item (item.id)}
					<label class="choice">
						<input
							type="checkbox"
							name="component_ids"
							value={item.id}
							checked={fields.component_ids.includes(item.id)}
							onchange={(event) => tick_(item.id, event.currentTarget.checked)}
						/>
						<!-- One flex item, so the name and its detail wrap as one line of text. -->
						<span
							>{item.label}
							<span class="meta"
								>({KIND_LABEL[item.kind] ?? item.kind}{item.canopySize ? `, ${item.canopySize} sq ft` : ''}{item.archived
									? ', archived'
									: ''})</span
							></span
						>
					</label>
				{/each}
				<div class="field">
					<label for="other_gear">Borrowed, rented or other equipment</label>
					<input
						id="other_gear"
						name="other_gear"
						maxlength="200"
						placeholder="e.g. rented student rig"
						bind:value={fields.other_gear}
						aria-invalid={invalid('other_gear')}
						aria-describedby={describedBy('other_gear')}
					/>
				</div>
				<Disclosure open={opened.component}>
					{#snippet summary()}Add a new component used on this jump{/snippet}
					<input type="hidden" name="new_component_key" value={fields.new_component_key} />
					<div class="pair">
						<div class="field">
							<label for="new_component_kind">Component type</label>
							<select id="new_component_kind" name="new_component_kind" bind:value={fields.new_component_kind}>
								{#each Object.entries(KIND_LABEL) as [value, label] (value)}
									<option {value}>{label}</option>
								{/each}
							</select>
						</div>
						<div class="field">
							<label for="new_component_label">Component label</label>
							<input
								id="new_component_label"
								name="new_component_label"
								maxlength="80"
								bind:value={fields.new_component_label}
								aria-invalid={invalid('new_component_label')}
								aria-describedby={describedBy('new_component_label')}
							/>
						</div>
					</div>
					<p class="hint">
						Saved to your private gear together with this jump. Leave the label empty to skip it; you can add
						serials and dates later under Gear.
					</p>
				</Disclosure>
			</fieldset>

			<div class="field">
				<label for="exit_weight">Exit weight on this jump in {UNIT_LABEL[unit]} (optional)</label>
				<input type="hidden" name="exit_weight_unit" value={unit} />
				{#if fields.exit_weight_saved}
					<!-- The saved weight and how it was shown: an untouched field is not sent again,
					     so a conversion to and from the unit never changes it. -->
					<input type="hidden" name="exit_weight_saved" value={fields.exit_weight_saved} />
					<input type="hidden" name="exit_weight_shown" value={fields.exit_weight_shown} />
				{/if}
				<input
					id="exit_weight"
					name="exit_weight"
					inputmode="decimal"
					maxlength="6"
					autocomplete="off"
					bind:value={fields.exit_weight}
					aria-invalid={invalid('exit_weight')}
					aria-describedby={describedBy('exit_weight', 'exit_weight_hint')}
				/>
				<p class="hint" id="exit_weight_hint">
					Your weight with your gear on, for the wing loading.
					{#if loading?.usualGrams}Empty: your usual exit weight, {formatWeight(loading.usualGrams, unit)}.
					{:else}Set your usual exit weight in your <a href="/profile/preferences#weight-heading">jump preferences</a>.{/if}
				</p>
				<p class="hint" role="status">{note}</p>
			</div>
		</div>
	</Disclosure>

	<Disclosure class="section" open={opened.notes}>
		{#snippet summary()}
			Notes and links (optional, private){#if filled('notes').length}<span class="filled"
					><span class="visually-hidden">. </span>Filled in: {filled('notes').join(', ')}</span
				>{/if}
		{/snippet}
		<div class="section-body">
			<div class="field">
				<label for="notes">Notes (optional, private)</label>
				<TextArea
					id="notes"
					name="notes"
					maxlength={2000}
					rows={3}
					bind:value={fields.notes}
					aria-invalid={invalid('notes')}
					aria-describedby={describedBy('notes')}
				/>
			</div>
			<div class="field">
				<label for="links">Links (optional, private; one per line, at most five)</label>
				<TextArea
					id="links"
					name="links"
					rows={2}
					spellcheck="false"
					bind:value={fields.links}
					aria-invalid={invalid('links')}
					aria-describedby={describedBy('links')}
				/>
			</div>
		</div>
	</Disclosure>
	<div class="form-actions">
		<button class="btn preset-filled-primary-500" type="submit" {disabled}>{submitLabel}</button>
	</div>
</form>

<style>
	/* Two fields side by side when there is room, each with the form's own spacing. */
	.pair {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
	}

	/* A folded group of optional fields: a full-width row with its summary, then the fields with
	   the form's own spacing. */
	/* The <details> and <summary> are rendered by Disclosure, hence :global. */
	.form :global(details.section) {
		border-top: 1px solid var(--border);
		padding-top: 0.25rem;
	}

	.form :global(details.section > summary) {
		display: flex;
		flex-wrap: wrap;
		gap: 0.1rem 0.4rem;
	}

	.form :global(details.section > summary::after) {
		order: 1;
	}

	.filled {
		order: 2;
		flex-basis: 100%;
		color: var(--muted);
		font-size: 0.9rem;
		font-weight: 400;
	}

	.section-body {
		display: grid;
		gap: 1rem;
		padding: 0.5rem 0 0.25rem;
	}
</style>
