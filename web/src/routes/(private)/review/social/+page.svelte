<script lang="ts">
	import FormError from '#lib/ui/FormError.svelte';
	import DecideReport from './DecideReport.svelte';
	import ModerateProfile from './ModerateProfile.svelte';
	import { formatDay } from '#lib/features/explore/listings.ts';
	import { DECISIONS, REPORT_REASONS, disciplineLabel, socialMessage } from '#lib/features/social/social.ts';
	import type { PageProps } from './$types';
	import Meta from '#lib/ui/Meta.svelte';
	import PageTitle from '#lib/ui/PageTitle.svelte';

	let { data }: PageProps = $props();
	const day = (instant: string) => formatDay(instant.slice(0, 10));
	const text = (value: unknown) =>
		(typeof value === 'string' && value) || (typeof value === 'number' && String(value)) || '–';
	const reported = (snapshot: Record<string, unknown>) =>
		(snapshot.post && typeof snapshot.post === 'object' ? snapshot.post : {}) as Record<string, unknown>;
	const decisions = (isPost: boolean) =>
		Object.entries(DECISIONS).filter(([value]) => isPost || value !== 'remove_post');
	const TAB =
		'inline-flex min-h-[44px] items-center font-semibold aria-[current=page]:text-fg aria-[current=page]:no-underline';
</script>

<svelte:head>
	<title>Reports · Reviewer tools · Load Organiser</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p><a href="/review">Reviewer tools</a></p>
<h1>Reports</h1>
<p class="lede">
	Reports about profiles and shared jumps, separate from listing corrections. You see what was
	reported and the report, never anyone's logbook or gear. The reported person is not told who
	reported them.
</p>
<nav class="mb-4 mt-3 flex flex-wrap gap-x-5 gap-y-2" aria-label="Reports">
	<a class={TAB} href="/review/social" aria-current={data.status === 'open' && !data.paged ? 'page' : undefined}
		>Open{data.reports.ok ? ` (${data.reports.open})` : ''}</a
	>
	<a class={TAB} href="/review/social?status=closed" aria-current={data.status === 'closed' && !data.paged ? 'page' : undefined}
		>Decided</a
	>
</nav>
{#if data.reports.ok && data.reports.items.length > 0}
	<p class="hint">
		{data.status === 'open'
			? 'Oldest first: the report waiting longest is at the top.'
			: 'Newest first.'}
	</p>
{/if}

{#if !data.reports.ok}
	<FormError id="form-error-1" message={socialMessage(data.reports.reason)} />
{:else if data.reports.items.length === 0}
	<p class="hint">
		{data.paged
			? 'No more reports.'
			: data.status === 'open'
				? 'No open reports.'
				: 'No decided reports yet.'}
	</p>
{:else}
	<ul class="results rows" aria-label="Reports">
		{#each data.reports.items as report (report.id)}
			<li>
				<PageTitle class="wrap-anywhere"
					>{report.post_id ? 'Shared jump by ' : ''}@{report.target.handle} · {report.target.display_name}</PageTitle
				>
				<Meta>
					{REPORT_REASONS[report.reason] ?? report.reason} · reported {day(report.created_at)}
					by {report.reporter ? `@${report.reporter.handle}` : 'an account without a profile'}
				</Meta>
				{#if report.note}<Meta>“{report.note}”</Meta>{/if}
				{#if report.post_id}
					{@const post = reported(report.snapshot)}
					<Meta>
						As reported: jumped {text(post.jumped_on)}; type: {text(post.jump_type)}; dropzone:
						{text(post.venue)}; exit altitude: {text(post.exit_altitude)}
						{post.altitude_unit ? text(post.altitude_unit) : ''}; freefall: {text(post.freefall_seconds)};
						audience: {text(post.audience)}
					</Meta>
					<Meta>Caption: {text(post.caption)}; link: {text(post.link)}</Meta>
					<Meta>
						Now: post {report.post_live ? 'published' : 'no longer published'}; profile
						{report.target_hidden ? 'hidden' : 'visible'}{report.target_publishing_restricted ? ', publishing restricted' : ''}
					</Meta>
				{:else}
					<Meta>
						As reported: {text(report.snapshot.display_name)}; bio: {text(report.snapshot.bio)}; disciplines:
						{Array.isArray(report.snapshot.disciplines) && report.snapshot.disciplines.length
							? report.snapshot.disciplines.map((d) => disciplineLabel(String(d))).join(', ')
							: '–'}
					</Meta>
					<Meta>
						Now: {report.target_hidden ? 'hidden' : 'visible'}{report.target_publishing_restricted ? ', publishing restricted' : ''}
					</Meta>
				{/if}

				{#if report.status === 'open'}
					<DecideReport reportId={report.id} decisions={decisions(report.post_id !== null && report.post_id !== undefined)} />
				{:else}
					<Meta>
						Decided {report.decided_at ? day(report.decided_at) : ''}: {DECISIONS[report.decision ?? ''] ?? report.decision}{report.decision_reason
							? ` (${report.decision_reason})`
							: ''}
					</Meta>
					{#if report.target_hidden || report.target_publishing_restricted}
						<ModerateProfile
							reportId={report.id}
							handle={report.target.handle}
							hidden={report.target_hidden}
							restricted={report.target_publishing_restricted}
						/>
					{/if}
				{/if}
			</li>
		{/each}
	</ul>
	{#if data.reports.next}
		<p>
			<a class={TAB} href="/review/social?{data.status === 'closed' ? 'status=closed&' : ''}cursor={data.reports.next}"
				>{data.status === 'open' ? 'Next reports (newer)' : 'Next reports (older)'}</a
			>
		</p>
	{/if}
{/if}
{#if data.paged}
	<p><a href="/review/social{data.status === 'closed' ? '?status=closed' : ''}">Back to the first page</a></p>
{/if}
