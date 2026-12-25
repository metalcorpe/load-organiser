<script lang="ts">
	import FormError from '#lib/ui/FormError.svelte';
	import PrivacyLabel from '#lib/ui/PrivacyLabel.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import CodeRequestForm from '#lib/features/account/CodeRequestForm.svelte';
	import FreshConfirmation from '#lib/features/account/FreshConfirmation.svelte';
	import { formatDay } from '#lib/features/explore/listings.ts';
	import { describeCounts, recordsMessage, spreadsheetMessage } from '#lib/features/records/records.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const errorFor = (name: string) =>
		form && form.form === name && 'error' in form ? recordsMessage(form.error) : undefined;
	const problem = $derived(form && 'problem' in form && form.problem ? form.problem : null);
	const check = $derived(form && form.form === 'check' && 'check' in form ? form.check : null);
	const result = $derived(form && form.form === 'restore' && 'result' in form ? form.result : null);
	const day = (instant: string) => formatDay(instant.slice(0, 10));
	const codeSent = $derived(Boolean(form && form.form === 'restore' && 'codeSent' in form && form.codeSent));
	const sheetError = $derived(spreadsheetMessage(data.sheet.error));
</script>

<svelte:head>
	<title>Your data · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p><a href="/profile">Me</a></p>
<h1>Your data</h1>
<PrivacyLabel />
<p class="lede">
	Copies of your records: a full export you can restore, a spreadsheet and a printable logbook.
	<a href="/records/import">Import a logbook</a> from a spreadsheet instead.
</p>

{#if !data.records.ok}
	<FormError id="form-error-1" message={recordsMessage(data.records.reason)} />
{:else}
	<p role="status">You hold: {describeCounts(data.records.counts)}.</p>
	{#if data.records.last_restore}
		<p class="hint">
			Last restored from a file on {day(data.records.last_restore.restored_at)}.
		</p>
	{/if}
{/if}

<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)] rounded-card border border-transparent bg-surface" aria-labelledby="export-heading">
	<h2 id="export-heading">Export</h2>
	<p>All your private records in one JSON file.</p>
	<p class="hint">
		It holds your private notes and serial numbers, so store it somewhere safe. One export every
		five minutes.
	</p>
	<details>
		<summary>What's included?</summary>
		<p class="mb-2 mt-0 text-[0.95rem]">
			Your jumps and their history, gear with rigs and service entries, your prior jump count,
			licence, private places, saved listings and visit plans, plus the names of the public dropzones
			and listings they point to.
		</p>
		<p class="mb-2 mt-0 text-[0.95rem]">
			It does not contain your sessions, email address or any other person's records.
		</p>
	</details>
	{#if data.exportRefused}
		<FormError id="form-error-2" message={recordsMessage(data.exportRefused)} />
	{/if}
	<form method="POST" action="/profile/data/export" class="form">
		<div class="form-actions">
			<button class="btn preset-filled-primary-500" type="submit">Download export</button>
		</div>
	</form>
</section>

<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)] rounded-card border border-transparent bg-surface" aria-labelledby="sheet-heading">
	<h2 id="sheet-heading">Spreadsheet (CSV)</h2>
	<p>Your jumps in one file for Excel, Numbers or Google Sheets.</p>
	<p class="hint">
		Not a full copy: exit time, time zone and the links on your jumps are left out, and gear is
		plain text. For everything, use the export above.
	</p>
	<details>
		<summary>What's included?</summary>
		<p class="mb-2 mt-0 text-[0.95rem]">
			Date, jump number, place, country, type, aircraft, altitudes and unit, freefall seconds, notes
			and gear used.
		</p>
		<p class="mb-2 mt-0 text-[0.95rem]">
			The columns are the ones the spreadsheet import reads, so the file can be imported into
			another account. On the way back gear used comes back as text, not as links to your gear, cut
			to 200 characters, and a jump number used twice comes back only once (the import skips the
			repeat).
		</p>
		<p class="mb-2 mt-0 text-[0.95rem]">If a download fails, you can try again straight away.</p>
	</details>
	{#if sheetError}<FormError id="sheet-error" message={sheetError} />{/if}
	<!-- novalidate: the server checks the dates and explains. -->
	<form method="POST" action="/records/spreadsheet" class="form grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] items-end" novalidate>
		<div class="field">
			<label for="sheet-from">From (optional)</label>
			<input
				id="sheet-from"
				name="from"
				type="date"
				defaultValue={data.sheet.from}
				aria-describedby={sheetError ? 'sheet-error' : undefined}
			/>
		</div>
		<div class="field">
			<label for="sheet-until">Until (optional)</label>
			<input
				id="sheet-until"
				name="until"
				type="date"
				defaultValue={data.sheet.until}
				aria-describedby={sheetError ? 'sheet-error' : undefined}
			/>
		</div>
		<div class="form-actions">
			<button class="btn preset-tonal" type="submit">Download as spreadsheet (CSV)</button>
		</div>
	</form>
	<p class="hint">Leave the dates empty for every jump. One download every five minutes.</p>
</section>

<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)] rounded-card border border-transparent bg-surface" aria-labelledby="print-heading">
	<h2 id="print-heading">Printable logbook</h2>
	<p>Your jumps on paper or as a PDF, twelve to a sheet, with a column for signatures.</p>
	<p><a class="btn preset-tonal" href="/records/print">Open the printable logbook</a></p>
</section>

<section class="card preset-filled-surface-100-900 p-4 my-4 shadow-[var(--shadow-card)] rounded-card border border-transparent bg-surface" aria-labelledby="restore-heading">
	<h2 id="restore-heading">Restore</h2>
	<p>
		Restore brings back an export of your records into <strong>empty</strong> records only. It never
		overwrites or merges. Restoring the same file again changes nothing.
	</p>
	<p class="hint">
		Check a file first to see what it holds. Dropzones and listings that are no longer published come
		back as private places or without their link.
	</p>

	{#if check}
		<Notice
			title={check.eligible ? 'Ready to restore' : 'This file cannot be restored here'}
			tone={check.eligible ? 'ok' : 'warn'}
		>
			<p role="status">
				Exported on {day(check.exported_at)}: {describeCounts(check.counts)}.
			</p>
			{#if check.venues_to_private_places > 0}
				<p>
					{check.venues_to_private_places} dropzone{check.venues_to_private_places === 1 ? ' is' : 's are'}
					no longer listed and will come back as private places.
				</p>
			{/if}
			{#if check.plan_links_dropped > 0}
				<p>{check.plan_links_dropped} plan link{check.plan_links_dropped === 1 ? '' : 's'} to a listing no longer published will be dropped; the plans stay.</p>
			{/if}
			{#if check.saved_not_restorable.length > 0}
				<p>Saved listings no longer published, not restored: {check.saved_not_restorable.join('; ')}.</p>
			{/if}
			{#if check.reason === 'already_restored' && check.already_restored_at}
				<p>This exact file was already restored on {day(check.already_restored_at)}. Restoring it again changes nothing.</p>
			{:else if check.reason === 'records_not_empty'}
				<p>{recordsMessage('records_not_empty')}</p>
			{:else}
				<p>
					Choose the same file again below and confirm with a code we email you to restore it.
				</p>
			{/if}
		</Notice>
	{/if}

	{#if result}
		<Notice
			title={result.outcome === 'restored' ? 'Restored' : 'Already restored'}
			tone="ok"
		>
			<p role="status">
				{#if result.outcome === 'restored'}
					Restored {describeCounts(result.counts)}.
				{:else}
					This exact file was already restored on {day(result.restored_at)}. Nothing was changed.
				{/if}
			</p>
			<p><a href="/jumps">Logbook</a> · <a href="/history">History</a> · <a href="/gear">Gear</a></p>
		</Notice>
	{/if}

	<form method="POST" action="?/check" class="form" enctype="multipart/form-data" novalidate>
		{#if errorFor('check')}
			<FormError id="form-error-4" message={errorFor('check')} />
			{#if problem}<p class="hint">Problem found at: <code>{problem}</code></p>{/if}
		{/if}
		<div class="field">
			<label for="check_archive">Export file to check</label>
			<input id="check_archive" name="archive" type="file" accept=".json,application/json" />
		</div>
		<div class="form-actions">
			<button class="btn preset-tonal" type="submit">Check file</button>
		</div>
	</form>

	<CodeRequestForm id="restore" form="restore" />
	<form method="POST" action="?/restore" class="form" enctype="multipart/form-data" novalidate>
		{#if errorFor('restore')}
			<FormError id="form-error-5" message={errorFor('restore')} />
			{#if problem}<p class="hint">Problem found at: <code>{problem}</code></p>{/if}
		{/if}
		{#if !data.emailVerified}
			<p class="hint">Confirm your email address on your <a href="/profile">profile</a> to restore.</p>
		{/if}
		<!-- The code first: asking for one reloads the page, which clears a chosen file. -->
		<FreshConfirmation id="restore" {codeSent} email={data.email} focusCode={codeSent && !errorFor('restore')} />
		<div class="field">
			<label for="restore_archive">Export file to restore</label>
			<input id="restore_archive" name="archive" type="file" accept=".json,application/json" />
		</div>
		<div class="form-actions">
			<button class="btn preset-filled-primary-500" type="submit" disabled={!data.emailVerified}>Restore into empty records</button>
		</div>
	</form>
</section>
