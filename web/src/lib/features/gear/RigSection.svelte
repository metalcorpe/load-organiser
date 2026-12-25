<script lang="ts">
	import type { Action } from 'svelte/action';
	import type { InferOutput } from 'valibot';
	import FieldPair from '#lib/ui/FieldPair.svelte';
	import FormError from '#lib/ui/FormError.svelte';
	import { formatDay } from '#lib/features/explore/listings.ts';
	import type { placeForm } from '#lib/features/gear/gear-forms.ts';

	/** Where a component sits now, moving it to another rig, and the rigs it has been in. */
	let {
		fields = $bindable(),
		component: c,
		detail: d,
		rigs,
		message,
		error,
		enhance = () => {}
	}: {
		fields: InferOutput<typeof placeForm>;
		component: { archived: boolean; version: number };
		detail: {
			rig: { rig_id: string; rig_label: string; from_on: string } | null;
			rig_history: { rig_id: string; rig_label: string; from_on: string; until_on?: string | null }[];
		};
		rigs: { id: string; label: string }[];
		message: string | undefined;
		error: string | undefined;
		enhance?: Action<HTMLFormElement>;
	} = $props();
</script>

<h2>Rig</h2>
<p>
	{#if d.rig}In <strong>{d.rig.rig_label}</strong> since {formatDay(d.rig.from_on)}.{:else}Not in a rig.{/if}
</p>
{#if !c.archived}
	{#if message === 'saved'}<p role="status">Rig updated.</p>{/if}
	<form method="POST" action="?/place" class="form" novalidate use:enhance>
		<FormError id="place-error" message={error} />
		<input type="hidden" name="version" value={c.version} />
		<FieldPair min="10rem">
			<div class="field">
				<label for="rig_id">Move to</label>
				<select id="rig_id" name="rig_id" required bind:value={fields.rig_id} aria-describedby={error ? 'place-error' : undefined}>
					<option value="" disabled>Choose…</option>
					{#if d.rig}<option value="none">Out of any rig</option>{/if}
					{#each rigs.filter((r) => r.id !== d.rig?.rig_id) as rig (rig.id)}
						<option value={rig.id}>{rig.label}</option>
					{/each}
				</select>
			</div>
			<div class="field">
				<label for="on">From</label>
				<input id="on" name="on" type="date" required bind:value={fields.on} aria-describedby={error ? 'place-error' : undefined} />
			</div>
		</FieldPair>
		<div class="form-actions"><button class="btn preset-tonal" type="submit">Update rig</button></div>
	</form>
	{#if rigs.length === 0}<p class="hint">Add a rig on the <a href="/gear">Gear</a> page first.</p>{/if}
{/if}
{#if d.rig_history.length > 0}
	<ul aria-label="Rig history">
		{#each d.rig_history as stint (stint.rig_id + stint.from_on)}
			<li>
				{stint.rig_label}: {formatDay(stint.from_on)} – {stint.until_on ? formatDay(stint.until_on) : 'now'}
			</li>
		{/each}
	</ul>
{/if}
